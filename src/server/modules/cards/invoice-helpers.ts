import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  calculateInvoiceFinancials,
  type InvoiceCycleDates,
  type InvoiceFinancials,
} from '../../../domain/cards';
import { getTodayInSaoPaulo, resolvePaidTimestamp } from '../../../domain/date';
import { AppError } from '../../../domain/errors';
import type { DbExecutor, DbTransaction } from '../../db/idempotency';
import {
  accounts,
  creditCardInvoices,
  creditCards,
  expenseReservations,
  invoicePayments,
  transactions,
  type AccountRow,
  type CreditCardInvoiceRow,
  type CreditCardRow,
  type InvoicePaymentRow,
  type TransactionRow,
} from '../../db/schema/index';
import {
  assertPocketCanCoverDebit,
  getInvoiceReservedTotalCents,
  lockAccountsForUpdate,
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

/**
 * Resolve a conta operacional padrao para quitar fatura quando accountId e omitido (BR-008).
 * Prioriza card.defaultAccountId se ativa e operational; senao primeira conta operational ativa
 * por (created_at ASC, id ASC). Nunca seleciona emergency_reserve ou goal_pocket.
 */
export async function resolveDefaultPayingAccount(
  tx: DbTransaction,
  userId: string,
  card: CreditCardRow,
): Promise<AccountRow> {
  if (card.defaultAccountId) {
    const preferredRows = await tx
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.id, card.defaultAccountId),
          eq(accounts.userId, userId),
          eq(accounts.role, 'operational'),
          isNull(accounts.archivedAt),
        ),
      )
      .limit(1);

    if (preferredRows[0]) {
      return preferredRows[0];
    }
  }

  // BR-008: conta padrao sugerida ao quitar fatura sem informar conta e sempre operacional
  const operationalRows = await tx
    .select()
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, userId),
        eq(accounts.role, 'operational'),
        isNull(accounts.archivedAt),
      ),
    )
    .orderBy(asc(accounts.createdAt), asc(accounts.id))
    .limit(1);

  const fallback = operationalRows[0];
  if (!fallback) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message:
        'Nenhuma conta operacional ativa encontrada para quitar a fatura. Informe uma conta pagadora. Nenhum saldo foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          accountId: ['Informe uma conta pagadora valida.'],
        },
      },
    });
  }

  return fallback;
}

export interface SettleInvoiceFullParams {
  userId: string;
  invoice: CreditCardInvoiceRow;
  card?: CreditCardRow;
  overrideAccountId?: string;
  paidDate?: string;
  notes?: string | null;
  now: Date;
}

export interface SettleInvoiceFullResult {
  paymentRow: InvoicePaymentRow;
  payingAccount: AccountRow;
  cashTx: TransactionRow;
  invoice: CreditCardInvoiceRow;
  financials: InvoiceFinancials;
  consumedReservationCents: number;
  releasedReservationCents: number;
}

/**
 * Executa a quitacao integral (paymentType: 'full') de uma fatura ja travada FOR UPDATE
 * dentro de uma transacao SQL ativa, garantindo paridade estrita entre pagamento individual
 * (POST /api/v1/invoices/:id/payments) e acoes em lote (POST /api/v1/transactions/batch) (BR-004, BR-008).
 */
export async function settleInvoiceFullInTx(
  tx: DbTransaction,
  params: SettleInvoiceFullParams,
): Promise<SettleInvoiceFullResult> {
  const { userId, invoice, now } = params;
  const todayIsoDate = getTodayInSaoPaulo(now);

  const card =
    params.card ?? (await lockCreditCardForUpdate(tx, userId, invoice.creditCardId, 'creditCardId'));
  const currentFinancials = await computeInvoiceFinancialsInExecutor(
    tx,
    userId,
    invoice,
    todayIsoDate,
  );

  if (currentFinancials.remainingCents <= 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Esta fatura nao possui saldo em aberto para pagamento. Nenhum saldo foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          invoiceId: ['Fatura ja esta quitada ou zerada.'],
        },
      },
    });
  }

  const paymentAmountCents = currentFinancials.remainingCents;
  const pendingItems = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.invoiceId, invoice.id),
        eq(transactions.status, 'pending'),
      ),
    )
    .orderBy(asc(transactions.id))
    .for('update');
  const itemIdsToMarkPaid = pendingItems.map((i) => i.id);

  // Resolver conta pagadora e bloquear contas envolvidas + reservas da fatura em ordem deterministica
  const invoiceReservations = await tx
    .select()
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.invoiceId, invoice.id),
      ),
    )
    .orderBy(asc(expenseReservations.id))
    .for('update');

  let payingAccountId = params.overrideAccountId;
  if (!payingAccountId) {
    const defaultAcc = await resolveDefaultPayingAccount(tx, userId, card);
    payingAccountId = defaultAcc.id;
  }

  const accountsToLock = [
    payingAccountId,
    ...invoiceReservations.map((r) => r.billsPocketAccountId),
  ];
  const lockedAccounts = await lockAccountsForUpdate(tx, userId, accountsToLock);

  const payingAccount = lockedAccounts.get(payingAccountId);
  if (!payingAccount || payingAccount.archivedAt) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Conta pagadora nao encontrada ou arquivada. Nenhum saldo foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          accountId: ['Conta pagadora invalida.'],
        },
      },
    });
  }

  // Consumo proporcional de reserva na bills_pocket pagadora (BR-004)
  let consumedReservationCents = 0;
  const reservationFromPayingPocket =
    payingAccount.role === 'bills_pocket'
      ? invoiceReservations.find((r) => r.billsPocketAccountId === payingAccount.id)
      : undefined;

  if (payingAccount.role === 'bills_pocket') {
    const availableFromThisReservation = reservationFromPayingPocket?.reservedAmountCents ?? 0;
    consumedReservationCents = Math.min(paymentAmountCents, availableFromThisReservation);
    const uncoveredDebitCents = Math.max(0, paymentAmountCents - consumedReservationCents);

    if (uncoveredDebitCents > 0) {
      await assertPocketCanCoverDebit(
        tx,
        userId,
        payingAccount,
        uncoveredDebitCents,
        'pagar fatura pela Caixinha de Contas',
      );
    }

    if (reservationFromPayingPocket && consumedReservationCents > 0) {
      const remainingOnRes =
        reservationFromPayingPocket.reservedAmountCents - consumedReservationCents;
      if (remainingOnRes <= 0) {
        await tx
          .delete(expenseReservations)
          .where(
            and(
              eq(expenseReservations.id, reservationFromPayingPocket.id),
              eq(expenseReservations.userId, userId),
            ),
          );
      } else {
        await tx
          .update(expenseReservations)
          .set({
            reservedAmountCents: remainingOnRes,
            version: reservationFromPayingPocket.version + 1,
            updatedAt: now,
          })
          .where(
            and(
              eq(expenseReservations.id, reservationFromPayingPocket.id),
              eq(expenseReservations.userId, userId),
            ),
          );
      }
    }
  }

  const effectivePaidDate = params.paidDate ?? todayIsoDate;
  const { paidAt, paidDate } = resolvePaidTimestamp(effectivePaidDate, now);

  // 1. Cria transacao de caixa na conta pagadora (debita saldo da conta na data efetiva)
  const [cashTx] = await tx
    .insert(transactions)
    .values({
      userId,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'paid',
      amountCents: paymentAmountCents,
      description: `Pagamento fatura ${card.name} (${invoice.billingMonth})`,
      notes: params.notes ?? null,
      dueDate: invoice.dueDate,
      paidDate,
      paidAt,
      accountId: payingAccount.id,
      creditCardId: null,
      invoiceId: null,
      categoryId: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  // 2. Cria registro estrutural em invoice_payments
  const [paymentRow] = await tx
    .insert(invoicePayments)
    .values({
      userId,
      invoiceId: invoice.id,
      accountId: payingAccount.id,
      transactionId: cashTx!.id,
      paymentType: 'full',
      amountCents: paymentAmountCents,
      paidDate,
      paidAt,
    })
    .returning();

  // 3. Marca apenas itens pendentes como pagos, preservando paid_at e account_id de itens ja quitados
  if (itemIdsToMarkPaid.length > 0) {
    await tx
      .update(transactions)
      .set({
        status: 'paid',
        paidDate,
        paidAt,
        invoicePaymentId: paymentRow!.id,
        version: sql`${transactions.version} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.invoiceId, invoice.id),
          eq(transactions.status, 'pending'),
          inArray(transactions.id, itemIdsToMarkPaid),
        ),
      );
  }

  // 4. Recalcula status da fatura e libera automaticamente eventuais reservas restantes (BR-004)
  const synced = await recalculateAndSyncInvoiceState(tx, userId, invoice, todayIsoDate, now);

  return {
    paymentRow: paymentRow!,
    payingAccount,
    cashTx: cashTx!,
    invoice: synced.invoice,
    financials: synced.financials,
    consumedReservationCents,
    releasedReservationCents: synced.releasedReservationCents,
  };
}
