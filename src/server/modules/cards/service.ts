import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  buildInvoiceCycleDates,
  calculateCardLimitSummary,
  calculateInvoiceFinancials,
  isCardVisualTheme,
  resolveCardVisualTheme,
  resolveInvoiceCycleForPurchaseDate,
  sortWalletCardsByNextDue,
  type CardVisualTheme,
  type InvoiceStatus,
} from '../../../domain/cards';
import type {
  CreateCreditCardInput,
  CreateInvoicePaymentInput,
  CreditCardSummaryDto,
  InvoiceDetailResponseDto,
  InvoicePaymentDto,
  InvoiceSummaryDto,
  ListCardInvoicesQuery,
  UpdateCreditCardInput,
} from '../../../domain/contracts/cards';
import type { TransactionDto } from '../../../domain/contracts/transactions';
import type { ReservationDto } from '../../../domain/contracts/wallet';
import { getTodayInSaoPaulo, resolvePaidTimestamp } from '../../../domain/date';
import { AppError } from '../../../domain/errors';
import type { Database } from '../../db/client';
import {
  executeIdempotentTransaction,
  type DbExecutor,
  type DbTransaction,
  type IdempotentResult,
} from '../../db/idempotency';
import {
  accounts,
  creditCardInvoices,
  creditCards,
  expenseReservations,
  invoicePayments,
  transactions,
  type AccountRow,
  type CreditCardRow,
  type ExpenseReservationRow,
  type InvoicePaymentRow,
} from '../../db/schema/index';
import {
  assertPocketCanCoverDebit,
  lockAccountsForUpdate,
  toTransactionDto,
} from '../wallet/pocket-helpers';
import {
  computeInvoiceFinancialsInExecutor,
  getCardUsedLimitCents,
  lockCreditCardForUpdate,
  lockInvoiceForUpdate,
  recalculateAndSyncInvoiceState,
} from './invoice-helpers';

export interface PayInvoiceResponse {
  payment: InvoicePaymentDto;
  transaction: TransactionDto;
  invoice: InvoiceSummaryDto & { id: string; version: number };
  consumedReservationCents: number;
  releasedReservationCents: number;
}

function toCardVisualTheme(value: string | null | undefined): CardVisualTheme | null {
  return isCardVisualTheme(value) ? value : null;
}

function toReservationDto(row: ExpenseReservationRow): ReservationDto {
  return {
    id: row.id,
    billsPocketAccountId: row.billsPocketAccountId,
    transactionId: row.transactionId,
    invoiceId: row.invoiceId,
    reservedAmountCents: row.reservedAmountCents,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toInvoicePaymentDto(
  row: InvoicePaymentRow,
  accountName: string | null,
): InvoicePaymentDto {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    accountId: row.accountId,
    accountName,
    transactionId: row.transactionId,
    paymentType: row.paymentType,
    amountCents: row.amountCents,
    paidDate: row.paidDate,
    paidAt: row.paidAt.toISOString(),
  };
}

async function assertDefaultOperationalAccount(
  tx: DbTransaction,
  userId: string,
  accountId: string | null | undefined,
): Promise<void> {
  if (!accountId) return;

  const rows = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);

  const account = rows[0];
  if (!account || account.archivedAt || account.role !== 'operational') {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message:
        'A conta padrao do cartao deve ser uma conta operacional ativa (nunca caixinha de meta ou reserva). Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          defaultAccountId: ['Selecione uma conta operacional ativa.'],
        },
      },
    });
  }
}

async function buildCardSummaries(
  executor: DbExecutor,
  userId: string,
  cardRows: readonly CreditCardRow[],
  todayIsoDate: string,
): Promise<CreditCardSummaryDto[]> {
  if (cardRows.length === 0) {
    return [];
  }

  const cardIds = cardRows.map((c) => c.id);

  const invoiceRows = await executor
    .select()
    .from(creditCardInvoices)
    .where(
      and(
        eq(creditCardInvoices.userId, userId),
        inArray(creditCardInvoices.creditCardId, cardIds),
      ),
    )
    .orderBy(asc(creditCardInvoices.dueDate), asc(creditCardInvoices.billingMonth));

  const invoiceIds = invoiceRows.map((inv) => inv.id);

  const itemsByInvoice = new Map<string, Array<{ kind: 'expense' | 'refund'; amountCents: number }>>();
  const paymentsByInvoice = new Map<string, Array<{ amountCents: number }>>();
  const reservedByInvoice = new Map<string, number>();

  if (invoiceIds.length > 0) {
    const [itemRows, paymentRows, resRows] = await Promise.all([
      executor
        .select({
          invoiceId: transactions.invoiceId,
          kind: transactions.kind,
          amountCents: transactions.amountCents,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            inArray(transactions.invoiceId, invoiceIds),
            inArray(transactions.kind, ['expense', 'refund']),
          ),
        ),
      executor
        .select({
          invoiceId: invoicePayments.invoiceId,
          amountCents: invoicePayments.amountCents,
        })
        .from(invoicePayments)
        .where(
          and(
            eq(invoicePayments.userId, userId),
            inArray(invoicePayments.invoiceId, invoiceIds),
          ),
        ),
      executor
        .select({
          invoiceId: expenseReservations.invoiceId,
          totalReserved: sql<string>`COALESCE(SUM(${expenseReservations.reservedAmountCents}), 0)`,
        })
        .from(expenseReservations)
        .where(
          and(
            eq(expenseReservations.userId, userId),
            inArray(expenseReservations.invoiceId, invoiceIds),
          ),
        )
        .groupBy(expenseReservations.invoiceId),
    ]);

    for (const item of itemRows) {
      if (!item.invoiceId || (item.kind !== 'expense' && item.kind !== 'refund')) continue;
      const list = itemsByInvoice.get(item.invoiceId) ?? [];
      list.push({ kind: item.kind, amountCents: item.amountCents });
      itemsByInvoice.set(item.invoiceId, list);
    }

    for (const payment of paymentRows) {
      const list = paymentsByInvoice.get(payment.invoiceId) ?? [];
      list.push({ amountCents: payment.amountCents });
      paymentsByInvoice.set(payment.invoiceId, list);
    }

    for (const res of resRows) {
      if (res.invoiceId) {
        reservedByInvoice.set(res.invoiceId, Number(res.totalReserved ?? 0));
      }
    }
  }

  const invoicesByCard = new Map<string, InvoiceSummaryDto[]>();
  for (const inv of invoiceRows) {
    const financials = calculateInvoiceFinancials({
      items: itemsByInvoice.get(inv.id) ?? [],
      payments: paymentsByInvoice.get(inv.id) ?? [],
      reservedCents: reservedByInvoice.get(inv.id) ?? 0,
      closingDate: inv.closingDate,
      todayIsoDate,
    });

    const summary: InvoiceSummaryDto = {
      id: inv.id,
      creditCardId: inv.creditCardId,
      billingMonth: inv.billingMonth,
      closingDate: inv.closingDate,
      dueDate: inv.dueDate,
      status: financials.status,
      grossExpensesCents: financials.grossExpensesCents,
      refundsCents: financials.refundsCents,
      netTotalCents: financials.netTotalCents,
      paidTotalCents: financials.paidTotalCents,
      remainingCents: financials.remainingCents,
      reservedCents: financials.reservedCents,
      uncoveredCents: financials.uncoveredCents,
      coverageStatus: financials.coverageStatus,
      version: inv.version,
    };

    const list = invoicesByCard.get(inv.creditCardId) ?? [];
    list.push(summary);
    invoicesByCard.set(inv.creditCardId, list);
  }

  const summaries: CreditCardSummaryDto[] = cardRows.map((card) => {
    const cardInvoices = invoicesByCard.get(card.id) ?? [];
    const openInvoices = cardInvoices.filter((inv) => inv.remainingCents > 0);
    const limitSummary = calculateCardLimitSummary(
      card.limitCents,
      openInvoices.map((inv) => inv.remainingCents),
    );

    let currentInvoice: InvoiceSummaryDto;
    if (openInvoices.length > 0) {
      // Primeira fatura com saldo em aberto ordenada por dueDate ASC (BR-013)
      currentInvoice = openInvoices[0]!;
    } else {
      const currentCycle = resolveInvoiceCycleForPurchaseDate(
        todayIsoDate,
        card.closingDay,
        card.dueDay,
      );
      const existingCurrent = cardInvoices.find(
        (inv) => inv.billingMonth === currentCycle.billingMonth,
      );
      if (existingCurrent) {
        currentInvoice = existingCurrent;
      } else {
        const fallbackCycle = buildInvoiceCycleDates(
          currentCycle.billingMonth,
          card.closingDay,
          card.dueDay,
        );
        currentInvoice = {
          id: null,
          creditCardId: card.id,
          billingMonth: fallbackCycle.billingMonth,
          closingDate: fallbackCycle.closingDate,
          dueDate: fallbackCycle.dueDate,
          status: 'open',
          grossExpensesCents: 0,
          refundsCents: 0,
          netTotalCents: 0,
          paidTotalCents: 0,
          remainingCents: 0,
          reservedCents: 0,
          uncoveredCents: 0,
          coverageStatus: 'unreserved',
          version: null,
        };
      }
    }

    const visualTheme = toCardVisualTheme(card.visualTheme);

    return {
      id: card.id,
      name: card.name,
      limitCents: limitSummary.limitCents,
      usedLimitCents: limitSummary.usedLimitCents,
      availableLimitCents: limitSummary.availableLimitCents,
      closingDay: card.closingDay,
      dueDay: card.dueDay,
      defaultAccountId: card.defaultAccountId,
      visualTheme,
      resolvedVisualTheme: resolveCardVisualTheme(card.name, visualTheme),
      archivedAt: card.archivedAt ? card.archivedAt.toISOString() : null,
      openInvoicesCount: openInvoices.length,
      currentInvoice,
      version: card.version,
      createdAt: card.createdAt.toISOString(),
      updatedAt: card.updatedAt.toISOString(),
    };
  });

  // Ordenacao canonica BR-013 (ativos primeiro por proximo vencimento; arquivados no fim)
  const active = summaries.filter((c) => c.archivedAt === null);
  const archived = summaries.filter((c) => c.archivedAt !== null);

  const sortedActive = sortWalletCardsByNextDue(
    active.map((card) => ({
      card,
      name: card.name,
      dueDate: card.currentInvoice.dueDate,
      currentInvoiceCents: card.currentInvoice.remainingCents,
    })),
  ).map((entry) => entry.card);

  return [...sortedActive, ...archived];
}

export async function listCards(
  db: Database,
  userId: string,
  referenceNow: Date = new Date(),
): Promise<{ cards: CreditCardSummaryDto[] }> {
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);

  const cardRows = await db
    .select()
    .from(creditCards)
    .where(and(eq(creditCards.userId, userId), isNull(creditCards.archivedAt)))
    .orderBy(asc(creditCards.name));

  const cards = await buildCardSummaries(db, userId, cardRows, todayIsoDate);
  return { cards };
}

export async function createCard(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateCreditCardInput,
  now = new Date(),
): Promise<IdempotentResult<{ card: CreditCardSummaryDto }>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'cards.create',
      now,
    },
    async (tx) => {
      await assertDefaultOperationalAccount(tx, userId, input.defaultAccountId);

      const [inserted] = await tx
        .insert(creditCards)
        .values({
          userId,
          name: input.name,
          limitCents: input.limitCents,
          closingDay: input.closingDay,
          dueDay: input.dueDay,
          defaultAccountId: input.defaultAccountId ?? null,
          visualTheme: input.visualTheme ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const [summary] = await buildCardSummaries(tx, userId, [inserted!], todayIsoDate);
      return {
        status: 201,
        body: { card: summary! },
      };
    },
  );
}

export async function updateCard(
  db: Database,
  userId: string,
  cardId: string,
  idempotencyKey: string,
  input: UpdateCreditCardInput,
  now = new Date(),
): Promise<IdempotentResult<{ card: CreditCardSummaryDto }>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'cards.update',
      now,
    },
    async (tx) => {
      const existing = await lockCreditCardForUpdate(tx, userId, cardId, 'cardId');

      if (existing.version !== input.expectedVersion) {
        const [snapshot] = await buildCardSummaries(tx, userId, [existing], todayIsoDate);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Este cartao foi alterado por outra acao. Revise o estado atual do servidor.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: snapshot,
          },
        });
      }

      if (input.defaultAccountId !== undefined) {
        await assertDefaultOperationalAccount(tx, userId, input.defaultAccountId);
      }

      const patch: Partial<typeof creditCards.$inferInsert> = {
        version: existing.version + 1,
        updatedAt: now,
      };

      if (input.name !== undefined) patch.name = input.name;
      if (input.limitCents !== undefined) patch.limitCents = input.limitCents;
      // Alterar closingDay ou dueDay NUNCA modifica faturas ja criadas (BR-008: zero perda de compras)
      if (input.closingDay !== undefined) patch.closingDay = input.closingDay;
      if (input.dueDay !== undefined) patch.dueDay = input.dueDay;
      if (input.defaultAccountId !== undefined) patch.defaultAccountId = input.defaultAccountId;
      if (input.visualTheme !== undefined) patch.visualTheme = input.visualTheme;
      if (input.archived !== undefined) patch.archivedAt = input.archived ? now : null;

      const [updated] = await tx
        .update(creditCards)
        .set(patch)
        .where(and(eq(creditCards.id, cardId), eq(creditCards.userId, userId)))
        .returning();

      const [summary] = await buildCardSummaries(tx, userId, [updated!], todayIsoDate);
      return {
        status: 200,
        body: { card: summary! },
      };
    },
  );
}

export async function deleteCard(
  db: Database,
  userId: string,
  cardId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<{ deleted: boolean; archived: boolean; cardId: string }>> {
  return executeIdempotentTransaction<{ deleted: boolean; archived: boolean; cardId: string }>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'cards.delete',
      now,
    },
    async (tx) => {
      const existing = await lockCreditCardForUpdate(tx, userId, cardId, 'cardId');

      if (existing.version !== expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Este cartao foi alterado por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
          },
        });
      }

      const [linkedTx, linkedInvoices] = await Promise.all([
        tx
          .select({ id: transactions.id })
          .from(transactions)
          .where(and(eq(transactions.userId, userId), eq(transactions.creditCardId, cardId)))
          .limit(1),
        tx
          .select({ id: creditCardInvoices.id })
          .from(creditCardInvoices)
          .where(
            and(
              eq(creditCardInvoices.userId, userId),
              eq(creditCardInvoices.creditCardId, cardId),
            ),
          )
          .limit(1),
      ]);

      if (linkedTx.length > 0 || linkedInvoices.length > 0) {
        await tx
          .update(creditCards)
          .set({
            archivedAt: now,
            version: existing.version + 1,
            updatedAt: now,
          })
          .where(and(eq(creditCards.id, cardId), eq(creditCards.userId, userId)));

        return {
          status: 200,
          body: { deleted: false, archived: true, cardId },
        };
      }

      await tx
        .delete(creditCards)
        .where(and(eq(creditCards.id, cardId), eq(creditCards.userId, userId)));

      return {
        status: 200,
        body: { deleted: true, archived: false, cardId },
      };
    },
  );
}

export async function listCardInvoices(
  db: Database,
  userId: string,
  cardId: string,
  query: ListCardInvoicesQuery,
  referenceNow: Date = new Date(),
): Promise<{ invoices: InvoiceSummaryDto[] }> {
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);

  const cardRows = await db
    .select()
    .from(creditCards)
    .where(and(eq(creditCards.id, cardId), eq(creditCards.userId, userId)))
    .limit(1);

  if (cardRows.length === 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Cartao de credito nao encontrado.',
      stateMutated: false,
    });
  }

  const conditions = [
    eq(creditCardInvoices.userId, userId),
    eq(creditCardInvoices.creditCardId, cardId),
  ];

  if (query.month) {
    conditions.push(eq(creditCardInvoices.billingMonth, query.month));
  }

  const invoiceRows = await db
    .select()
    .from(creditCardInvoices)
    .where(and(...conditions))
    .orderBy(desc(creditCardInvoices.billingMonth));

  const summaries: InvoiceSummaryDto[] = [];
  for (const inv of invoiceRows) {
    const financials = await computeInvoiceFinancialsInExecutor(db, userId, inv, todayIsoDate);
    summaries.push({
      id: inv.id,
      creditCardId: inv.creditCardId,
      billingMonth: inv.billingMonth,
      closingDate: inv.closingDate,
      dueDate: inv.dueDate,
      status: financials.status,
      grossExpensesCents: financials.grossExpensesCents,
      refundsCents: financials.refundsCents,
      netTotalCents: financials.netTotalCents,
      paidTotalCents: financials.paidTotalCents,
      remainingCents: financials.remainingCents,
      reservedCents: financials.reservedCents,
      uncoveredCents: financials.uncoveredCents,
      coverageStatus: financials.coverageStatus,
      version: inv.version,
    });
  }

  return { invoices: summaries };
}

export async function getInvoiceDetail(
  db: Database,
  userId: string,
  invoiceId: string,
  referenceNow: Date = new Date(),
): Promise<InvoiceDetailResponseDto> {
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);

  const invRows = await db
    .select()
    .from(creditCardInvoices)
    .where(and(eq(creditCardInvoices.id, invoiceId), eq(creditCardInvoices.userId, userId)))
    .limit(1);

  const invoice = invRows[0];
  if (!invoice) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Fatura nao encontrada ou sem permissao de acesso.',
      stateMutated: false,
    });
  }

  const [cardRows, itemRows, paymentRows, reservationRows, usedLimitCents] = await Promise.all([
    db
      .select()
      .from(creditCards)
      .where(and(eq(creditCards.id, invoice.creditCardId), eq(creditCards.userId, userId)))
      .limit(1),
    db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.invoiceId, invoice.id)))
      .orderBy(desc(transactions.createdAt), desc(transactions.id)),
    db
      .select({
        payment: invoicePayments,
        accountName: accounts.name,
      })
      .from(invoicePayments)
      .leftJoin(
        accounts,
        and(eq(accounts.id, invoicePayments.accountId), eq(accounts.userId, userId)),
      )
      .where(and(eq(invoicePayments.userId, userId), eq(invoicePayments.invoiceId, invoice.id)))
      .orderBy(desc(invoicePayments.paidDate), desc(invoicePayments.paidAt)),
    db
      .select()
      .from(expenseReservations)
      .where(
        and(
          eq(expenseReservations.userId, userId),
          eq(expenseReservations.invoiceId, invoice.id),
        ),
      )
      .orderBy(asc(expenseReservations.createdAt)),
    getCardUsedLimitCents(db, userId, invoice.creditCardId),
  ]);

  const card = cardRows[0];
  if (!card) {
    throw new AppError({
      code: 'INTERNAL_ERROR',
      message: 'Cartao vinculado a fatura nao encontrado.',
      stateMutated: false,
    });
  }

  const reservedCents = reservationRows.reduce((sum, r) => sum + r.reservedAmountCents, 0);
  const financials = calculateInvoiceFinancials({
    items: itemRows
      .filter((r): r is typeof r & { kind: 'expense' | 'refund' } =>
        r.kind === 'expense' || r.kind === 'refund',
      )
      .map((r) => ({ kind: r.kind, amountCents: r.amountCents })),
    payments: paymentRows.map((p) => ({ amountCents: p.payment.amountCents })),
    reservedCents,
    closingDate: invoice.closingDate,
    todayIsoDate,
  });

  return {
    invoice: {
      id: invoice.id,
      creditCardId: invoice.creditCardId,
      billingMonth: invoice.billingMonth,
      closingDate: invoice.closingDate,
      dueDate: invoice.dueDate,
      status: financials.status,
      grossExpensesCents: financials.grossExpensesCents,
      refundsCents: financials.refundsCents,
      netTotalCents: financials.netTotalCents,
      paidTotalCents: financials.paidTotalCents,
      remainingCents: financials.remainingCents,
      reservedCents: financials.reservedCents,
      uncoveredCents: financials.uncoveredCents,
      coverageStatus: financials.coverageStatus,
      version: invoice.version,
    },
    card: {
      id: card.id,
      name: card.name,
      limitCents: card.limitCents,
      usedLimitCents,
      availableLimitCents: card.limitCents - usedLimitCents,
      closingDay: card.closingDay,
      dueDay: card.dueDay,
      defaultAccountId: card.defaultAccountId,
      visualTheme: toCardVisualTheme(card.visualTheme),
      resolvedVisualTheme: resolveCardVisualTheme(card.name, toCardVisualTheme(card.visualTheme)),
    },
    items: itemRows.map((row) => toTransactionDto(row, 0)),
    payments: paymentRows.map((row) => toInvoicePaymentDto(row.payment, row.accountName)),
    reservations: reservationRows.map(toReservationDto),
  };
}

async function resolveDefaultPayingAccount(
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

export async function payInvoice(
  db: Database,
  userId: string,
  invoiceId: string,
  idempotencyKey: string,
  input: CreateInvoicePaymentInput,
  now = new Date(),
): Promise<IdempotentResult<PayInvoiceResponse>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: `invoices.pay.${input.paymentType}`,
      now,
    },
    async (tx) => {
      const invoice = await lockInvoiceForUpdate(tx, userId, invoiceId, 'invoiceId');

      if (input.expectedVersion !== undefined && invoice.version !== input.expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Esta fatura foi alterada por outra acao. Atualize antes de registrar o pagamento.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: invoice.version,
          },
        });
      }

      const card = await lockCreditCardForUpdate(tx, userId, invoice.creditCardId, 'creditCardId');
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

      let paymentAmountCents = 0;
      let itemIdsToMarkPaid: string[] = [];

      if (input.paymentType === 'full') {
        paymentAmountCents = currentFinancials.remainingCents;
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
          .for('update');
        itemIdsToMarkPaid = pendingItems.map((i) => i.id);
      } else if (input.paymentType === 'specific_items') {
        const uniqueItemIds = [...new Set(input.itemIds!)];
        const selectedRows = await tx
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.invoiceId, invoice.id),
              inArray(transactions.id, uniqueItemIds),
            ),
          )
          .for('update');

        if (selectedRows.length !== uniqueItemIds.length) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'Um ou mais itens selecionados nao pertencem a esta fatura. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                itemIds: ['Itens selecionados invalidos para esta fatura.'],
              },
            },
          });
        }

        const alreadyPaid = selectedRows.find((r) => r.status === 'paid');
        if (alreadyPaid) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: `O item "${alreadyPaid.description}" ja foi quitado anteriormente. Nenhum saldo foi alterado.`,
            stateMutated: false,
            details: {
              fieldErrors: {
                itemIds: ['Nao e possivel quitar novamente um item ja pago.'],
              },
            },
          });
        }

        const selectedNetCents = selectedRows.reduce(
          (sum, r) => sum + (r.kind === 'refund' ? -r.amountCents : r.amountCents),
          0,
        );

        if (selectedNetCents <= 0) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'A soma liquida dos itens selecionados deve ser maior que zero. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                itemIds: ['Valor liquido dos itens deve ser positivo.'],
              },
            },
          });
        }

        if (selectedNetCents > currentFinancials.remainingCents) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'A soma dos itens selecionados excede o saldo em aberto da fatura (apos estornos/pagamentos anteriores). Use quitacao integral ou pagamento parcial. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                itemIds: ['Valor excede o saldo restante da fatura.'],
              },
              remainingCents: currentFinancials.remainingCents,
              requestedCents: selectedNetCents,
            },
          });
        }

        paymentAmountCents = selectedNetCents;
        itemIdsToMarkPaid = selectedRows.map((r) => r.id);

        if (paymentAmountCents === currentFinancials.remainingCents) {
          const allPending = await tx
            .select({ id: transactions.id })
            .from(transactions)
            .where(
              and(
                eq(transactions.userId, userId),
                eq(transactions.invoiceId, invoice.id),
                eq(transactions.status, 'pending'),
              ),
            )
            .for('update');
          itemIdsToMarkPaid = allPending.map((r) => r.id);
        }
      } else {
        // generic_partial
        const requested = input.amountCents!;
        if (requested > currentFinancials.remainingCents) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'O valor do pagamento parcial excede o saldo restante da fatura. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                amountCents: ['Valor excede o saldo restante da fatura.'],
              },
              remainingCents: currentFinancials.remainingCents,
              requestedCents: requested,
            },
          });
        }

        paymentAmountCents = requested;
        if (paymentAmountCents === currentFinancials.remainingCents) {
          const allPending = await tx
            .select({ id: transactions.id })
            .from(transactions)
            .where(
              and(
                eq(transactions.userId, userId),
                eq(transactions.invoiceId, invoice.id),
                eq(transactions.status, 'pending'),
              ),
            )
            .for('update');
          itemIdsToMarkPaid = allPending.map((r) => r.id);
        }
      }

      // Resolver conta pagadora e bloquear contas envolvidas + reservas da fatura
      const invoiceReservations = await tx
        .select()
        .from(expenseReservations)
        .where(
          and(
            eq(expenseReservations.userId, userId),
            eq(expenseReservations.invoiceId, invoice.id),
          ),
        )
        .for('update');

      let payingAccountId = input.accountId;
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

      const effectivePaidDate = input.paidDate ?? todayIsoDate;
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
          notes: input.notes ?? null,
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
          paymentType: input.paymentType,
          amountCents: paymentAmountCents,
          paidDate,
          paidAt,
        })
        .returning();

      // 3. Marca itens selecionados/pendentes como pagos preservando paid_at de itens ja quitados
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

      // 4. Recalcula status da fatura e libera/reequilibra eventuais reservas excedentes (BR-004)
      const synced = await recalculateAndSyncInvoiceState(tx, userId, invoice, todayIsoDate, now);

      const invoiceSummary: InvoiceSummaryDto & { id: string; version: number } = {
        id: synced.invoice.id,
        creditCardId: synced.invoice.creditCardId,
        billingMonth: synced.invoice.billingMonth,
        closingDate: synced.invoice.closingDate,
        dueDate: synced.invoice.dueDate,
        status: synced.financials.status as InvoiceStatus,
        grossExpensesCents: synced.financials.grossExpensesCents,
        refundsCents: synced.financials.refundsCents,
        netTotalCents: synced.financials.netTotalCents,
        paidTotalCents: synced.financials.paidTotalCents,
        remainingCents: synced.financials.remainingCents,
        reservedCents: synced.financials.reservedCents,
        uncoveredCents: synced.financials.uncoveredCents,
        coverageStatus: synced.financials.coverageStatus,
        version: synced.invoice.version,
      };

      return {
        status: 201,
        body: {
          payment: toInvoicePaymentDto(paymentRow!, payingAccount.name),
          transaction: toTransactionDto(cashTx!, 0),
          invoice: invoiceSummary,
          consumedReservationCents,
          releasedReservationCents: synced.releasedReservationCents,
        },
      };
    },
  );
}
