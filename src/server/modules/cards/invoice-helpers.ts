import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  calculateInvoiceFinancials,
  type InvoiceCycleDates,
  type InvoiceFinancials,
} from '../../../domain/cards';
import { AppError } from '../../../domain/errors';
import type { DbExecutor, DbTransaction } from '../../db/idempotency';
import {
  creditCardInvoices,
  creditCards,
  invoicePayments,
  transactions,
  type CreditCardInvoiceRow,
  type CreditCardRow,
} from '../../db/schema/index';
import {
  getInvoiceReservedTotalCents,
  rebalanceReservationsForInvoice,
} from '../wallet/pocket-helpers';

export async function lockCreditCardForUpdate(
  tx: DbTransaction,
  userId: string,
  cardId: string,
  fieldName = 'creditCardId',
): Promise<CreditCardRow> {
  const rows = await tx
    .select()
    .from(creditCards)
    .where(and(eq(creditCards.id, cardId), eq(creditCards.userId, userId)))
    .for('update')
    .limit(1);

  const card = rows[0];
  if (!card) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Cartao de credito nao encontrado ou sem permissao de acesso. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Cartao de credito nao encontrado.'],
        },
      },
    });
  }

  return card;
}

export async function lockInvoiceForUpdate(
  tx: DbTransaction,
  userId: string,
  invoiceId: string,
  fieldName = 'invoiceId',
): Promise<CreditCardInvoiceRow> {
  const rows = await tx
    .select()
    .from(creditCardInvoices)
    .where(and(eq(creditCardInvoices.id, invoiceId), eq(creditCardInvoices.userId, userId)))
    .for('update')
    .limit(1);

  const invoice = rows[0];
  if (!invoice) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Fatura nao encontrada ou sem permissao de acesso. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Fatura nao encontrada.'],
        },
      },
    });
  }

  return invoice;
}

/**
 * Busca ou cria a fatura para (creditCardId, billingMonth) de forma idempotente dentro da transacao.
 * Se a fatura ja existir, preserva suas datas closing_date e due_date originais (BR-008).
 */
export async function getOrCreateInvoiceForCycle(
  tx: DbTransaction,
  userId: string,
  card: Pick<CreditCardRow, 'id'>,
  cycle: InvoiceCycleDates,
  now: Date,
): Promise<CreditCardInvoiceRow> {
  await tx
    .insert(creditCardInvoices)
    .values({
      userId,
      creditCardId: card.id,
      billingMonth: cycle.billingMonth,
      closingDate: cycle.closingDate,
      dueDate: cycle.dueDate,
      status: 'open',
      version: 1,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [creditCardInvoices.creditCardId, creditCardInvoices.billingMonth],
    });

  const rows = await tx
    .select()
    .from(creditCardInvoices)
    .where(
      and(
        eq(creditCardInvoices.userId, userId),
        eq(creditCardInvoices.creditCardId, card.id),
        eq(creditCardInvoices.billingMonth, cycle.billingMonth),
      ),
    )
    .for('update')
    .limit(1);

  const invoice = rows[0];
  if (!invoice) {
    throw new AppError({
      code: 'INTERNAL_ERROR',
      message: 'Falha ao localizar ou criar fatura do cartao.',
      stateMutated: false,
    });
  }

  return invoice;
}

export async function computeInvoiceFinancialsInExecutor(
  executor: DbExecutor,
  userId: string,
  invoice: Pick<CreditCardInvoiceRow, 'id' | 'closingDate'>,
  todayIsoDate: string,
): Promise<InvoiceFinancials> {
  const [itemRows, paymentRows, reservedCents] = await Promise.all([
    executor
      .select({
        kind: transactions.kind,
        amountCents: transactions.amountCents,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.invoiceId, invoice.id),
          inArray(transactions.kind, ['expense', 'refund']),
        ),
      ),
    executor
      .select({
        amountCents: invoicePayments.amountCents,
      })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.userId, userId),
          eq(invoicePayments.invoiceId, invoice.id),
        ),
      ),
    getInvoiceReservedTotalCents(executor, userId, invoice.id),
  ]);

  const items = itemRows
    .filter((r): r is { kind: 'expense' | 'refund'; amountCents: number } =>
      r.kind === 'expense' || r.kind === 'refund',
    )
    .map((r) => ({ kind: r.kind, amountCents: r.amountCents }));

  return calculateInvoiceFinancials({
    items,
    payments: paymentRows,
    reservedCents,
    closingDate: invoice.closingDate,
    todayIsoDate,
  });
}

/**
 * Recalcula status da fatura e reequilibra reservas apos alteracao de itens ou pagamentos (BR-004, BR-008).
 */
export async function recalculateAndSyncInvoiceState(
  tx: DbTransaction,
  userId: string,
  invoice: CreditCardInvoiceRow,
  todayIsoDate: string,
  now: Date,
): Promise<{
  invoice: CreditCardInvoiceRow;
  financials: InvoiceFinancials;
  releasedReservationCents: number;
}> {
  const preFinancials = await computeInvoiceFinancialsInExecutor(tx, userId, invoice, todayIsoDate);

  const rebalanced = await rebalanceReservationsForInvoice(
    tx,
    userId,
    invoice.id,
    preFinancials.remainingCents,
    now,
  );

  const financials =
    rebalanced.releasedCents > 0
      ? await computeInvoiceFinancialsInExecutor(tx, userId, invoice, todayIsoDate)
      : preFinancials;

  let currentInvoice = invoice;
  if (invoice.status !== financials.status) {
    const [updated] = await tx
      .update(creditCardInvoices)
      .set({
        status: financials.status,
        version: invoice.version + 1,
        updatedAt: now,
      })
      .where(
        and(
          eq(creditCardInvoices.id, invoice.id),
          eq(creditCardInvoices.userId, userId),
        ),
      )
      .returning();

    if (updated) {
      currentInvoice = updated;
    }
  }

  return {
    invoice: currentInvoice,
    financials,
    releasedReservationCents: rebalanced.releasedCents,
  };
}

export async function getCardUsedLimitCents(
  executor: DbExecutor,
  userId: string,
  creditCardId: string,
): Promise<number> {
  const result = await executor.execute(sql`
    WITH inv_items AS (
      SELECT
        t.invoice_id,
        COALESCE(
          SUM(
            CASE
              WHEN t.kind = 'expense' THEN t.amount_cents
              WHEN t.kind = 'refund' THEN -t.amount_cents
              ELSE 0
            END
          ),
          0
        )::bigint AS net_cents
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.credit_card_id = ${creditCardId}::uuid
        AND t.invoice_id IS NOT NULL
        AND t.kind IN ('expense', 'refund')
      GROUP BY t.invoice_id
    ),
    inv_payments AS (
      SELECT
        ip.invoice_id,
        COALESCE(SUM(ip.amount_cents), 0)::bigint AS paid_cents
      FROM invoice_payments ip
      INNER JOIN credit_card_invoices i ON i.id = ip.invoice_id
      WHERE ip.user_id = ${userId}::uuid
        AND i.credit_card_id = ${creditCardId}::uuid
      GROUP BY ip.invoice_id
    )
    SELECT
      COALESCE(
        SUM(
          GREATEST(0, GREATEST(0, COALESCE(it.net_cents, 0)) - COALESCE(pm.paid_cents, 0))
        ),
        0
      )::bigint AS used_cents
    FROM credit_card_invoices i
    LEFT JOIN inv_items it ON it.invoice_id = i.id
    LEFT JOIN inv_payments pm ON pm.invoice_id = i.id
    WHERE i.user_id = ${userId}::uuid
      AND i.credit_card_id = ${creditCardId}::uuid
  `);

  const rows = Array.isArray(result)
    ? result
    : result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)
      ? result.rows
      : [];

  const first = rows[0] as { used_cents?: number | string } | undefined;
  return Number(first?.used_cents ?? 0);
}
