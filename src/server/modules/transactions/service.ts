import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import {
  resolveInstallmentInvoiceCycles,
  type InvoiceFinancials,
} from '../../../domain/cards';
import {
  decodeTransactionCursor,
  encodeTransactionCursor,
  type BatchInvoiceResultDto,
  type BatchTransactionsInput,
  type BatchTransactionsResponseDto,
  type CreateTransactionInput,
  type DeleteTransactionQuery,
  type ListTransactionsQuery,
  type SettleTransactionInput,
  type TransactionDto,
  type TransactionsSummaryDto,
  type UpdateTransactionInput,
} from '../../../domain/contracts/transactions';
import type { AllocationSuggestionDto } from '../../../domain/contracts/planning';
import {
  addMonthsToIsoDate,
  getMonthBounds,
  getTodayInSaoPaulo,
  resolvePaidTimestamp,
} from '../../../domain/date';
import { AppError } from '../../../domain/errors';
import {
  assertPocketFreeBalanceAvailable,
  calculateCoverageStatus,
  calculatePocketFreeBalanceCents,
  calculateRebalancedReservationCents,
  resolveDirectionForKind,
  splitInstallmentsCents,
} from '../../../domain/ledger';
import type { Database } from '../../db/client';
import {
  executeIdempotentTransaction,
  type DbTransaction,
  type IdempotentResult,
} from '../../db/idempotency';
import {
  categories,
  creditCardInvoices,
  creditCards,
  expenseReservations,
  recurrences,
  transactions,
  type CreditCardInvoiceRow,
  type CreditCardRow,
  type TransactionRow,
} from '../../db/schema/index';
import { buildAllocationSuggestionsForRecurrence } from '../planning/helpers';
import {
  assertPocketCanCoverDebit,
  getAccountCurrentBalanceCents,
  getPocketTotalReservedCents,
  getTransactionReservedTotalCents,
  lockAccountForUpdate,
  lockAccountsForUpdate,
  toTransactionDto,
} from '../wallet/pocket-helpers';
import {
  computeInvoiceFinancialsInExecutor,
  getOrCreateInvoiceForCycle,
  lockCreditCardForUpdate,
  lockInvoiceForUpdate,
  recalculateAndSyncInvoiceState,
  settleInvoiceFullInTx,
} from '../cards/invoice-helpers';

export interface ListTransactionsResponse {
  transactions: TransactionDto[];
  nextCursor: string | null;
  totalCount: number;
  summary: TransactionsSummaryDto;
}

function extractRawRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)) {
    return result.rows as T[];
  }
  return [];
}

async function getMonthOpenInvoicesRemainingCents(
  db: Database,
  userId: string,
  monthStartDate: string,
  monthEndDate: string,
): Promise<number> {
  const rawResult = await db.execute(sql`
    WITH invoice_items_agg AS (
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
        AND t.invoice_id IS NOT NULL
        AND t.kind IN ('expense', 'refund')
      GROUP BY t.invoice_id
    ),
    invoice_payments_agg AS (
      SELECT
        ip.invoice_id,
        COALESCE(SUM(ip.amount_cents), 0)::bigint AS paid_cents
      FROM invoice_payments ip
      WHERE ip.user_id = ${userId}::uuid
      GROUP BY ip.invoice_id
    )
    SELECT
      COALESCE(
        SUM(
          GREATEST(0, GREATEST(0, COALESCE(it.net_cents, 0)) - COALESCE(pm.paid_cents, 0))
        ),
        0
      )::bigint AS open_invoices_remaining_cents
    FROM credit_card_invoices i
    INNER JOIN credit_cards cc
      ON cc.id = i.credit_card_id
     AND cc.user_id = ${userId}::uuid
    LEFT JOIN invoice_items_agg it ON it.invoice_id = i.id
    LEFT JOIN invoice_payments_agg pm ON pm.invoice_id = i.id
    WHERE i.user_id = ${userId}::uuid
      AND i.due_date >= ${monthStartDate}::date
      AND i.due_date <= ${monthEndDate}::date
  `);

  const row = extractRawRows<{ open_invoices_remaining_cents: number | string }>(rawResult)[0];
  return Number(row?.open_invoices_remaining_cents ?? 0);
}

export interface SettleTransactionResponse {
  transaction: TransactionDto;
  consumedReservationCents: number;
  releasedReservationCents: number;
  allocationSuggestions: AllocationSuggestionDto[];
}

export type BatchTransactionsResponse = BatchTransactionsResponseDto;

export async function listTransactions(
  db: Database,
  userId: string,
  query: ListTransactionsQuery,
): Promise<ListTransactionsResponse> {
  const effectiveDateExpr = sql<string>`COALESCE(${transactions.paidDate}, ${transactions.dueDate})`;
  const filterConditions = [eq(transactions.userId, userId)];
  const monthBounds = query.month ? getMonthBounds(query.month) : null;

  if (monthBounds) {
    filterConditions.push(
      or(
        and(
          eq(transactions.status, 'paid'),
          gte(transactions.paidDate, monthBounds.startDate),
          lte(transactions.paidDate, monthBounds.endDate),
        ),
        and(
          eq(transactions.status, 'pending'),
          gte(transactions.dueDate, monthBounds.startDate),
          lte(transactions.dueDate, monthBounds.endDate),
        ),
      )!,
    );
  }

  if (query.scope !== 'all') {
    filterConditions.push(eq(transactions.scope, query.scope));
  }

  if (query.status !== 'all') {
    filterConditions.push(eq(transactions.status, query.status));
  }

  if (query.kind) {
    filterConditions.push(eq(transactions.kind, query.kind));
  }

  if (query.accountId) {
    filterConditions.push(eq(transactions.accountId, query.accountId));
  }

  if (query.creditCardId) {
    filterConditions.push(eq(transactions.creditCardId, query.creditCardId));
  }

  if (query.invoiceId) {
    filterConditions.push(eq(transactions.invoiceId, query.invoiceId));
  }

  if (query.categoryId) {
    filterConditions.push(eq(transactions.categoryId, query.categoryId));
  }

  if (query.q && query.q.length > 0) {
    const pattern = `%${query.q}%`;
    filterConditions.push(
      or(ilike(transactions.description, pattern), ilike(transactions.notes, pattern))!,
    );
  }

  const pageConditions = [...filterConditions];
  if (query.cursor) {
    const decoded = decodeTransactionCursor(query.cursor);
    pageConditions.push(
      sql`(${effectiveDateExpr}, ${transactions.id}) < (${decoded.effectiveDate}::date, ${decoded.id}::uuid)`,
    );
  }

  const isItemizedMode = Boolean(
    query.creditCardId || query.invoiceId || query.categoryId || (query.q && query.q.length > 0),
  );
  const shouldIncludeOpenInvoices =
    !isItemizedMode &&
    monthBounds !== null &&
    query.status !== 'paid' &&
    !query.accountId &&
    query.scope !== 'business' &&
    (!query.kind || query.kind === 'expense');

  const notInvoicePaymentSql = sql`NOT EXISTS (SELECT 1 FROM invoice_payments ip WHERE ip.transaction_id = ${transactions.id} AND ip.user_id = ${userId}::uuid)`;

  const summarySelect = isItemizedMode
    ? {
        totalCount: sql<string>`COUNT(*)`,
        consolidatedIncomeCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'paid' AND ${transactions.kind} = 'income' AND ${notInvoicePaymentSql} THEN ${transactions.amountCents} ELSE 0 END), 0)`,
        consolidatedExpenseCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'paid' AND ${transactions.kind} = 'expense' AND ${notInvoicePaymentSql} THEN ${transactions.amountCents} WHEN ${transactions.status} = 'paid' AND ${transactions.kind} = 'refund' AND ${notInvoicePaymentSql} THEN -${transactions.amountCents} ELSE 0 END), 0)`,
        pendingIncomeCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'pending' AND ${transactions.kind} = 'income' THEN ${transactions.amountCents} ELSE 0 END), 0)`,
        pendingExpenseCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'pending' AND ${transactions.kind} = 'expense' THEN ${transactions.amountCents} WHEN ${transactions.status} = 'pending' AND ${transactions.kind} = 'refund' THEN -${transactions.amountCents} ELSE 0 END), 0)`,
      }
    : {
        totalCount: sql<string>`COUNT(*)`,
        consolidatedIncomeCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'paid' AND ${transactions.creditCardId} IS NULL AND ${transactions.kind} = 'income' THEN ${transactions.amountCents} ELSE 0 END), 0)`,
        consolidatedExpenseCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'paid' AND ${transactions.creditCardId} IS NULL AND ${transactions.kind} = 'expense' THEN ${transactions.amountCents} WHEN ${transactions.status} = 'paid' AND ${transactions.creditCardId} IS NULL AND ${transactions.kind} = 'refund' THEN -${transactions.amountCents} ELSE 0 END), 0)`,
        pendingIncomeCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'pending' AND ${transactions.creditCardId} IS NULL AND ${transactions.kind} = 'income' THEN ${transactions.amountCents} ELSE 0 END), 0)`,
        pendingExpenseCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.status} = 'pending' AND ${transactions.creditCardId} IS NULL AND ${transactions.kind} = 'expense' THEN ${transactions.amountCents} WHEN ${transactions.status} = 'pending' AND ${transactions.creditCardId} IS NULL AND ${transactions.kind} = 'refund' THEN -${transactions.amountCents} ELSE 0 END), 0)`,
      };

  const [rows, aggRows, monthOpenInvoicesExpenseCents] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(and(...pageConditions))
      .orderBy(desc(effectiveDateExpr), desc(transactions.id))
      .limit(query.limit + 1),
    db
      .select(summarySelect)
      .from(transactions)
      .where(and(...filterConditions)),
    shouldIncludeOpenInvoices && monthBounds
      ? getMonthOpenInvoicesRemainingCents(db, userId, monthBounds.startDate, monthBounds.endDate)
      : Promise.resolve(0),
  ]);

  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;

  const reservedByTxId = new Map<string, number>();
  if (pageRows.length > 0) {
    const txIds = pageRows.map((row) => row.id);
    const resRows = await db
      .select({
        transactionId: expenseReservations.transactionId,
        totalReserved: sql<string>`COALESCE(SUM(${expenseReservations.reservedAmountCents}), 0)`,
      })
      .from(expenseReservations)
      .where(
        and(
          eq(expenseReservations.userId, userId),
          inArray(expenseReservations.transactionId, txIds),
        ),
      )
      .groupBy(expenseReservations.transactionId);

    for (const res of resRows) {
      if (res.transactionId) {
        reservedByTxId.set(res.transactionId, Number(res.totalReserved ?? 0));
      }
    }
  }

  const items = pageRows.map((row) => toTransactionDto(row, reservedByTxId.get(row.id) ?? 0));
  const lastItem = items[items.length - 1];
  const nextCursor =
    hasMore && lastItem
      ? encodeTransactionCursor({
          effectiveDate: lastItem.effectiveDate,
          id: lastItem.id,
        })
      : null;

  const agg = aggRows[0];
  const totalCount = Number(agg?.totalCount ?? 0);
  const consolidatedIncomeCents = Number(agg?.consolidatedIncomeCents ?? 0);
  const consolidatedExpenseCents = Number(agg?.consolidatedExpenseCents ?? 0);
  const consolidatedBalanceCents = consolidatedIncomeCents - consolidatedExpenseCents;

  const plannedIncomeCents = consolidatedIncomeCents + Number(agg?.pendingIncomeCents ?? 0);
  const plannedExpenseCents =
    consolidatedExpenseCents + Number(agg?.pendingExpenseCents ?? 0) + monthOpenInvoicesExpenseCents;
  const plannedBalanceCents = plannedIncomeCents - plannedExpenseCents;

  return {
    transactions: items,
    nextCursor,
    totalCount,
    summary: {
      consolidated: {
        incomeCents: consolidatedIncomeCents,
        expenseCents: consolidatedExpenseCents,
        balanceCents: consolidatedBalanceCents,
      },
      planned: {
        incomeCents: plannedIncomeCents,
        expenseCents: plannedExpenseCents,
        balanceCents: plannedBalanceCents,
      },
    },
  };
}

async function assertCategoryOwnership(
  tx: DbTransaction,
  userId: string,
  categoryId: string | null | undefined,
): Promise<void> {
  if (!categoryId) return;

  const rows = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        eq(categories.id, categoryId),
        eq(categories.userId, userId),
        isNull(categories.archivedAt),
      ),
    )
    .limit(1);

  if (rows.length === 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Categoria nao encontrada ou arquivada. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          categoryId: ['Categoria invalida.'],
        },
      },
    });
  }
}

export async function createTransaction(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateTransactionInput,
  now = new Date(),
): Promise<IdempotentResult<{ transaction: TransactionDto; transactions: TransactionDto[] }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'transactions.create',
      now,
    },
    async (tx) => {
      await assertCategoryOwnership(tx, userId, input.categoryId);
      const direction = resolveDirectionForKind(input.kind);
      const todayIsoDate = getTodayInSaoPaulo(now);

      // Fluxo de lancamento em Cartao de Credito (a vista, parcelado ou estorno — BR-008)
      if (input.creditCardId) {
        const card = await lockCreditCardForUpdate(tx, userId, input.creditCardId, 'creditCardId');
        if (card.archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Nao e possivel lancar em um cartao arquivado. Nenhum dado foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { creditCardId: ['Cartao arquivado.'] } },
          });
        }

        const installmentTotal = input.installmentTotal;
        const installmentAmounts = splitInstallmentsCents(input.amountCents, installmentTotal);
        const cycles = resolveInstallmentInvoiceCycles(
          input.dueDate,
          card.closingDay,
          card.dueDay,
          installmentTotal,
        );
        const installmentGroupId = installmentTotal > 1 ? crypto.randomUUID() : null;

        const insertedRows: TransactionRow[] = [];
        for (let idx = 0; idx < installmentTotal; idx += 1) {
          const cycle = cycles[idx]!;
          const invoice = await getOrCreateInvoiceForCycle(tx, userId, card, cycle, now);

          const [inserted] = await tx
            .insert(transactions)
            .values({
              userId,
              kind: input.kind,
              direction,
              scope: input.scope,
              status: 'pending',
              amountCents: installmentAmounts[idx]!,
              description:
                installmentTotal > 1
                  ? `${input.description} (${idx + 1}/${installmentTotal})`
                  : input.description,
              notes: input.notes ?? null,
              dueDate: invoice.dueDate,
              paidDate: null,
              paidAt: null,
              accountId: null,
              creditCardId: card.id,
              invoiceId: invoice.id,
              categoryId: input.categoryId ?? null,
              installmentGroupId,
              installmentNumber: installmentTotal > 1 ? idx + 1 : null,
              installmentTotal: installmentTotal > 1 ? installmentTotal : null,
              version: 1,
              createdAt: now,
              updatedAt: now,
            })
            .returning();

          insertedRows.push(inserted!);
          await recalculateAndSyncInvoiceState(tx, userId, invoice, todayIsoDate, now);
        }

        const dtos = insertedRows.map((row) => toTransactionDto(row, 0));
        return {
          status: 201,
          body: {
            transaction: dtos[0]!,
            transactions: dtos,
          },
        };
      }

      const account = await lockAccountForUpdate(tx, userId, input.accountId!, 'accountId');
      if (account.archivedAt) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Nao e possivel lancar em uma conta arquivada. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { accountId: ['Conta arquivada.'] } },
        });
      }

      if (input.status === 'paid' && direction === 'out') {
        await assertPocketCanCoverDebit(
          tx,
          userId,
          account,
          input.amountCents,
          'registrar despesa paga na Caixinha de Contas',
        );
      }

      if (input.installmentTotal > 1) {
        const installmentAmounts = splitInstallmentsCents(
          input.amountCents,
          input.installmentTotal,
        );
        const installmentGroupId = crypto.randomUUID();
        const values = installmentAmounts.map((cents, idx) => ({
          userId,
          kind: input.kind,
          direction,
          scope: input.scope,
          status: 'pending' as const,
          amountCents: cents,
          description: `${input.description} (${idx + 1}/${input.installmentTotal})`,
          notes: input.notes ?? null,
          dueDate: addMonthsToIsoDate(input.dueDate, idx),
          paidDate: null,
          paidAt: null,
          accountId: account.id,
          categoryId: input.categoryId ?? null,
          installmentGroupId,
          installmentNumber: idx + 1,
          installmentTotal: input.installmentTotal,
          version: 1,
          createdAt: now,
          updatedAt: now,
        }));

        const inserted = await tx.insert(transactions).values(values).returning();
        const dtos = inserted.map((row) => toTransactionDto(row, 0));
        return {
          status: 201,
          body: {
            transaction: dtos[0]!,
            transactions: dtos,
          },
        };
      }

      let paidAt: Date | null = null;
      let paidDate: string | null = null;
      if (input.status === 'paid') {
        const resolved = resolvePaidTimestamp(input.paidDate ?? input.dueDate, now);
        paidAt = resolved.paidAt;
        paidDate = resolved.paidDate;
      }

      const [inserted] = await tx
        .insert(transactions)
        .values({
          userId,
          kind: input.kind,
          direction,
          scope: input.scope,
          status: input.status,
          amountCents: input.amountCents,
          description: input.description,
          notes: input.notes ?? null,
          dueDate: input.dueDate,
          paidDate,
          paidAt,
          accountId: account.id,
          categoryId: input.categoryId ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const dto = toTransactionDto(inserted!, 0);
      return {
        status: 201,
        body: {
          transaction: dto,
          transactions: [dto],
        },
      };
    },
  );
}

async function rebalanceReservationsForTransaction(
  tx: DbTransaction,
  userId: string,
  transactionId: string,
  newAmountCents: number,
  now: Date,
): Promise<{ totalReservedCents: number; releasedCents: number }> {
  const existingReservations = await tx
    .select()
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.transactionId, transactionId),
      ),
    )
    .orderBy(desc(expenseReservations.createdAt), desc(expenseReservations.id))
    .for('update');

  if (existingReservations.length === 0) {
    return { totalReservedCents: 0, releasedCents: 0 };
  }

  const currentTotal = existingReservations.reduce((sum, r) => sum + r.reservedAmountCents, 0);
  const { newReservedCents, releasedCents } = calculateRebalancedReservationCents(
    newAmountCents,
    currentTotal,
  );

  if (releasedCents === 0) {
    return { totalReservedCents: currentTotal, releasedCents: 0 };
  }

  let toReduce = releasedCents;
  for (const res of existingReservations) {
    if (toReduce <= 0) break;
    if (res.reservedAmountCents <= toReduce) {
      toReduce -= res.reservedAmountCents;
      await tx
        .delete(expenseReservations)
        .where(and(eq(expenseReservations.id, res.id), eq(expenseReservations.userId, userId)));
    } else {
      const updatedAmount = res.reservedAmountCents - toReduce;
      toReduce = 0;
      await tx
        .update(expenseReservations)
        .set({
          reservedAmountCents: updatedAmount,
          version: res.version + 1,
          updatedAt: now,
        })
        .where(and(eq(expenseReservations.id, res.id), eq(expenseReservations.userId, userId)));
    }
  }

  return { totalReservedCents: newReservedCents, releasedCents };
}

export async function updateTransaction(
  db: Database,
  userId: string,
  transactionId: string,
  idempotencyKey: string,
  input: UpdateTransactionInput,
  now = new Date(),
): Promise<IdempotentResult<{ transaction: TransactionDto; releasedReservationCents: number }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'transactions.update',
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Lancamento nao encontrado. Nenhum dado foi alterado.',
          stateMutated: false,
        });
      }

      if (existing.version !== input.expectedVersion) {
        const reserved = await getTransactionReservedTotalCents(tx, userId, existing.id);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'Este lancamento foi alterado por outra acao. Revise o estado atual do servidor.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toTransactionDto(existing, reserved),
          },
        });
      }

      // Edicao pareada atomica de transferencia (BR-003)
      if (existing.kind === 'transfer' && existing.transferGroupId) {
        const legs = await tx
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.transferGroupId, existing.transferGroupId),
            ),
          )
          .for('update');

        const accountIds = legs.map((l) => l.accountId).filter((id): id is string => id !== null);
        const lockedAccounts = await lockAccountsForUpdate(tx, userId, accountIds);

        const newAmountCents = input.amountCents ?? existing.amountCents;
        const deltaAmount = newAmountCents - existing.amountCents;

        const outLeg = legs.find((l) => l.direction === 'out');
        const inLeg = legs.find((l) => l.direction === 'in');

        if (deltaAmount > 0 && outLeg?.accountId) {
          const sourceAccount = lockedAccounts.get(outLeg.accountId);
          if (sourceAccount) {
            await assertPocketCanCoverDebit(
              tx,
              userId,
              sourceAccount,
              deltaAmount,
              'aumentar valor da transferencia',
            );
          }
        } else if (deltaAmount < 0 && inLeg?.accountId) {
          const destAccount = lockedAccounts.get(inLeg.accountId);
          if (destAccount) {
            await assertPocketCanCoverDebit(
              tx,
              userId,
              destAccount,
              Math.abs(deltaAmount),
              'reduzir valor recebido na transferencia',
            );
          }
        }

        const effectiveDate = input.paidDate ?? input.dueDate ?? existing.paidDate ?? existing.dueDate;
        const { paidAt, paidDate } = resolvePaidTimestamp(effectiveDate, now);

        let updatedPrimary: TransactionRow | undefined;
        for (const leg of legs) {
          const [updatedLeg] = await tx
            .update(transactions)
            .set({
              amountCents: newAmountCents,
              description: input.description ?? leg.description,
              notes: input.notes !== undefined ? input.notes : leg.notes,
              dueDate: paidDate,
              paidDate,
              paidAt,
              version: leg.version + 1,
              updatedAt: now,
            })
            .where(and(eq(transactions.id, leg.id), eq(transactions.userId, userId)))
            .returning();

          if (leg.id === existing.id) {
            updatedPrimary = updatedLeg;
          }
        }

        return {
          status: 200,
          body: {
            transaction: toTransactionDto(updatedPrimary!, 0),
            releasedReservationCents: 0,
          },
        };
      }

      if (input.categoryId !== undefined) {
        await assertCategoryOwnership(tx, userId, input.categoryId);
      }

      if (existing.creditCardId !== null && input.accountId !== undefined) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Lancamentos de cartao de credito nao podem ser movidos para conta bancaria diretamente. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { accountId: ['Lancamento pertence a um cartao de credito.'] } },
        });
      }

      const targetAccountId = input.accountId ?? existing.accountId;
      const newAmountCents = input.amountCents ?? existing.amountCents;

      const accountsToLock = [existing.accountId, targetAccountId].filter(
        (id): id is string => id !== null,
      );
      const lockedAccounts = await lockAccountsForUpdate(tx, userId, accountsToLock);

      if (targetAccountId) {
        const targetAccount = lockedAccounts.get(targetAccountId);
        if (!targetAccount || targetAccount.archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta de destino nao encontrada ou arquivada. Nenhum dado foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { accountId: ['Conta invalida.'] } },
          });
        }
      }

      // Validacao de saldo livre em bills_pocket para lancamentos pagos
      if (existing.status === 'paid') {
        const oldAccount = existing.accountId ? lockedAccounts.get(existing.accountId) : undefined;
        const newAccount = targetAccountId ? lockedAccounts.get(targetAccountId) : undefined;

        if (existing.accountId === targetAccountId && newAccount) {
          const delta = newAmountCents - existing.amountCents;
          if (existing.direction === 'out' && delta > 0) {
            await assertPocketCanCoverDebit(tx, userId, newAccount, delta, 'aumentar saida paga');
          } else if (existing.direction === 'in' && delta < 0) {
            await assertPocketCanCoverDebit(
              tx,
              userId,
              newAccount,
              Math.abs(delta),
              'reduzir entrada paga',
            );
          }
        } else {
          if (oldAccount && existing.direction === 'in') {
            await assertPocketCanCoverDebit(
              tx,
              userId,
              oldAccount,
              existing.amountCents,
              'mover entrada paga para outra conta',
            );
          }
          if (newAccount && existing.direction === 'out') {
            await assertPocketCanCoverDebit(
              tx,
              userId,
              newAccount,
              newAmountCents,
              'mover saida paga para esta caixinha',
            );
          }
        }
      }

      const patch: Partial<typeof transactions.$inferInsert> = {
        version: existing.version + 1,
        updatedAt: now,
      };

      if (input.description !== undefined) patch.description = input.description;
      if (input.notes !== undefined) patch.notes = input.notes;
      if (input.amountCents !== undefined) patch.amountCents = input.amountCents;
      if (input.scope !== undefined) patch.scope = input.scope;
      if (input.dueDate !== undefined) patch.dueDate = input.dueDate;
      if (input.accountId !== undefined) patch.accountId = input.accountId;
      if (input.categoryId !== undefined) patch.categoryId = input.categoryId;

      if (existing.status === 'paid' && input.paidDate !== undefined) {
        const resolved = resolvePaidTimestamp(input.paidDate, now);
        patch.paidDate = resolved.paidDate;
        patch.paidAt = resolved.paidAt;
      }

      const [updated] = await tx
        .update(transactions)
        .set(patch)
        .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)))
        .returning();

      let reservedTotal = 0;
      let releasedReservationCents = 0;

      if (updated!.invoiceId) {
        const invoice = await lockInvoiceForUpdate(tx, userId, updated!.invoiceId, 'invoiceId');
        const synced = await recalculateAndSyncInvoiceState(
          tx,
          userId,
          invoice,
          getTodayInSaoPaulo(now),
          now,
        );
        releasedReservationCents = synced.releasedReservationCents;
      } else if (updated!.status === 'pending' && updated!.kind === 'expense') {
        const rebalanced = await rebalanceReservationsForTransaction(
          tx,
          userId,
          updated!.id,
          updated!.amountCents,
          now,
        );
        reservedTotal = rebalanced.totalReservedCents;
        releasedReservationCents = rebalanced.releasedCents;
      }

      return {
        status: 200,
        body: {
          transaction: toTransactionDto(updated!, reservedTotal),
          releasedReservationCents,
        },
      };
    },
  );
}

export async function deleteTransaction(
  db: Database,
  userId: string,
  transactionId: string,
  idempotencyKey: string,
  query: DeleteTransactionQuery,
  now = new Date(),
): Promise<IdempotentResult<{ deletedIds: string[] }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'transactions.delete',
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Lancamento nao encontrado. Nenhum dado foi alterado.',
          stateMutated: false,
        });
      }

      if (existing.version !== query.expectedVersion) {
        const reserved = await getTransactionReservedTotalCents(tx, userId, existing.id);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'Este lancamento foi alterado por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion: query.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toTransactionDto(existing, reserved),
          },
        });
      }

      let targets: TransactionRow[] = [existing];

      if (existing.kind === 'transfer' && existing.transferGroupId) {
        targets = await tx
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.transferGroupId, existing.transferGroupId),
            ),
          )
          .for('update');
      } else if (query.scope === 'all_installments' && existing.installmentGroupId) {
        targets = await tx
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.installmentGroupId, existing.installmentGroupId),
            ),
          )
          .for('update');
      }

      // Verifica se excluir alguma perna 'in' paga em bills_pocket violaria reservas ativas (BR-004)
      const affectedAccountIds = targets
        .filter((t) => t.status === 'paid' && t.direction === 'in' && t.accountId !== null)
        .map((t) => t.accountId!);

      if (affectedAccountIds.length > 0) {
        const lockedAccounts = await lockAccountsForUpdate(tx, userId, affectedAccountIds);
        const removedInByAccount = new Map<string, number>();
        for (const t of targets) {
          if (t.status === 'paid' && t.direction === 'in' && t.accountId) {
            removedInByAccount.set(
              t.accountId,
              (removedInByAccount.get(t.accountId) ?? 0) + t.amountCents,
            );
          }
        }
        for (const [accId, removedCents] of removedInByAccount.entries()) {
          const account = lockedAccounts.get(accId);
          if (account) {
            await assertPocketCanCoverDebit(
              tx,
              userId,
              account,
              removedCents,
              'excluir entrada em Caixinha de Contas',
            );
          }
        }
      }

      const affectedInvoiceIds = [
        ...new Set(targets.map((t) => t.invoiceId).filter((id): id is string => id !== null)),
      ];

      const deletedIds = targets.map((t) => t.id);
      await tx
        .delete(transactions)
        .where(and(eq(transactions.userId, userId), inArray(transactions.id, deletedIds)));

      const todayIsoDate = getTodayInSaoPaulo(now);
      for (const invId of affectedInvoiceIds) {
        const invoice = await lockInvoiceForUpdate(tx, userId, invId, 'invoiceId');
        await recalculateAndSyncInvoiceState(tx, userId, invoice, todayIsoDate, now);
      }

      return {
        status: 200,
        body: { deletedIds },
      };
    },
  );
}

async function settleSingleTransactionInTx(
  tx: DbTransaction,
  params: {
    userId: string;
    existing: TransactionRow;
    overrideAccountId?: string;
    paidDate?: string;
    now: Date;
  },
): Promise<SettleTransactionResponse> {
  const { userId, existing, now } = params;

  if (existing.creditCardId !== null && existing.invoiceId !== null) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message:
        'Lancamentos de cartao de credito devem ser quitados pelo pagamento da fatura. Nenhum saldo foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          invoiceId: ['Use o pagamento de fatura para quitar itens do cartao.'],
        },
      },
    });
  }

  if (existing.status !== 'pending') {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Este lancamento ja esta consolidado (pago). Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          status: ['Lancamento ja esta pago.'],
        },
      },
    });
  }

  const targetAccountId = params.overrideAccountId ?? existing.accountId;
  if (!targetAccountId) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Conta de liquidacao obrigatoria. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          accountId: ['Informe a conta para quitar o lancamento.'],
        },
      },
    });
  }

  const existingReservations = await tx
    .select()
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.transactionId, existing.id),
      ),
    )
    .for('update');

  const accountsToLock = [
    targetAccountId,
    ...existingReservations.map((r) => r.billsPocketAccountId),
  ];
  const lockedAccounts = await lockAccountsForUpdate(tx, userId, accountsToLock);

  const targetAccount = lockedAccounts.get(targetAccountId);
  if (!targetAccount || targetAccount.archivedAt) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Conta de liquidacao nao encontrada ou arquivada. Nenhum saldo foi alterado.',
      stateMutated: false,
      details: { fieldErrors: { accountId: ['Conta de liquidacao invalida.'] } },
    });
  }

  let consumedReservationCents = 0;
  let releasedReservationCents = 0;

  if (existing.direction === 'out') {
    if (targetAccount.role === 'bills_pocket') {
      // Quitar pela bills_pocket: consome reserva desta caixinha e libera eventual reserva de outras caixinhas (BR-004)
      for (const res of existingReservations) {
        if (res.billsPocketAccountId === targetAccount.id) {
          consumedReservationCents += res.reservedAmountCents;
        } else {
          releasedReservationCents += res.reservedAmountCents;
        }
      }

      const uncoveredDebitCents = Math.max(0, existing.amountCents - consumedReservationCents);
      if (uncoveredDebitCents > 0) {
        await assertPocketCanCoverDebit(
          tx,
          userId,
          targetAccount,
          uncoveredDebitCents,
          'quitar despesa pela Caixinha de Contas',
        );
      }
    } else {
      // Quitar por outra conta: libera automaticamente todas as reservas na(s) bills_pocket (BR-004)
      for (const res of existingReservations) {
        releasedReservationCents += res.reservedAmountCents;
      }
    }
  }

  if (existingReservations.length > 0) {
    await tx
      .delete(expenseReservations)
      .where(
        and(
          eq(expenseReservations.userId, userId),
          eq(expenseReservations.transactionId, existing.id),
        ),
      );
  }

  const effectivePaidDate = params.paidDate ?? getTodayInSaoPaulo(now);
  const { paidAt, paidDate } = resolvePaidTimestamp(effectivePaidDate, now);

  const [updated] = await tx
    .update(transactions)
    .set({
      status: 'paid',
      accountId: targetAccount.id,
      paidDate,
      paidAt,
      version: existing.version + 1,
      updatedAt: now,
    })
    .where(and(eq(transactions.id, existing.id), eq(transactions.userId, userId)))
    .returning();

  let allocationSuggestions: AllocationSuggestionDto[] = [];
  if (updated!.kind === 'income' && updated!.recurrenceId) {
    const recRows = await tx
      .select({
        allocationRules: recurrences.allocationRules,
      })
      .from(recurrences)
      .where(and(eq(recurrences.id, updated!.recurrenceId), eq(recurrences.userId, userId)))
      .limit(1);

    const rules = recRows[0]?.allocationRules;
    if (Array.isArray(rules) && rules.length > 0) {
      allocationSuggestions = await buildAllocationSuggestionsForRecurrence(tx, {
        userId,
        rules,
        receivedAmountCents: updated!.amountCents,
        sourceAccountId: updated!.accountId,
        todayIsoDate: getTodayInSaoPaulo(now),
      });
    }
  }

  return {
    transaction: toTransactionDto(updated!, 0),
    consumedReservationCents,
    releasedReservationCents,
    allocationSuggestions,
  };
}

export async function settleTransaction(
  db: Database,
  userId: string,
  transactionId: string,
  idempotencyKey: string,
  input: SettleTransactionInput,
  now = new Date(),
): Promise<IdempotentResult<SettleTransactionResponse>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'transactions.settle',
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Lancamento nao encontrado. Nenhum saldo foi alterado.',
          stateMutated: false,
        });
      }

      if (existing.version !== input.expectedVersion) {
        const reserved = await getTransactionReservedTotalCents(tx, userId, existing.id);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'Este lancamento foi alterado por outra acao. Revise o estado atual do servidor.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toTransactionDto(existing, reserved),
          },
        });
      }

      const settled = await settleSingleTransactionInTx(tx, {
        userId,
        existing,
        overrideAccountId: input.accountId,
        paidDate: input.paidDate,
        now,
      });

      return {
        status: 200,
        body: settled,
      };
    },
  );
}

export async function batchTransactions(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: BatchTransactionsInput,
  now = new Date(),
): Promise<IdempotentResult<BatchTransactionsResponse>> {
  return executeIdempotentTransaction<BatchTransactionsResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: `transactions.batch.${input.action}`,
      now,
    },
    async (tx) => {
      const uniqueTransactionIds = [...new Set(input.transactionIds ?? [])].sort();
      const uniqueInvoiceIds = [...new Set(input.invoiceIds ?? [])].sort();

      const txRows =
        uniqueTransactionIds.length > 0
          ? await tx
              .select()
              .from(transactions)
              .where(
                and(
                  eq(transactions.userId, userId),
                  inArray(transactions.id, uniqueTransactionIds),
                ),
              )
              .orderBy(asc(transactions.id))
              .for('update')
          : [];

      if (txRows.length !== uniqueTransactionIds.length) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Um ou mais lancamentos selecionados nao foram encontrados. Nenhum registro foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              transactionIds: ['Um ou mais lancamentos nao foram encontrados.'],
            },
          },
        });
      }

      const invoiceRows =
        uniqueInvoiceIds.length > 0
          ? await tx
              .select()
              .from(creditCardInvoices)
              .where(
                and(
                  eq(creditCardInvoices.userId, userId),
                  inArray(creditCardInvoices.id, uniqueInvoiceIds),
                ),
              )
              .orderBy(asc(creditCardInvoices.id))
              .for('update')
          : [];

      if (invoiceRows.length !== uniqueInvoiceIds.length) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Uma ou mais faturas selecionadas nao foram encontradas. Nenhum registro foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              invoiceIds: ['Uma ou mais faturas nao foram encontradas.'],
            },
          },
        });
      }

      if (input.action === 'settle') {
        const cardMap = new Map<string, CreditCardRow>();
        if (invoiceRows.length > 0) {
          const uniqueCardIds = [...new Set(invoiceRows.map((inv) => inv.creditCardId))].sort();
          const cardRows = await tx
            .select()
            .from(creditCards)
            .where(and(eq(creditCards.userId, userId), inArray(creditCards.id, uniqueCardIds)))
            .orderBy(asc(creditCards.id))
            .for('update');
          for (const card of cardRows) {
            cardMap.set(card.id, card);
          }
        }

        const settledTxDtos: TransactionDto[] = [];
        for (const row of txRows) {
          const settled = await settleSingleTransactionInTx(tx, {
            userId,
            existing: row,
            overrideAccountId: input.accountId,
            paidDate: input.paidDate,
            now,
          });
          settledTxDtos.push(settled.transaction);
        }

        const settledInvoiceDtos: BatchInvoiceResultDto[] = [];
        for (const inv of invoiceRows) {
          const settledInv = await settleInvoiceFullInTx(tx, {
            userId,
            invoice: inv,
            card: cardMap.get(inv.creditCardId),
            overrideAccountId: input.accountId,
            paidDate: input.paidDate,
            now,
          });
          settledInvoiceDtos.push({
            id: settledInv.invoice.id,
            status: settledInv.financials.status,
            remainingCents: settledInv.financials.remainingCents,
            reservedCents: settledInv.financials.reservedCents,
            uncoveredCents: settledInv.financials.uncoveredCents,
            coverageStatus: settledInv.financials.coverageStatus,
            version: settledInv.invoice.version,
          });
        }

        return {
          status: 200,
          body: {
            action: 'settle',
            processedCount: settledTxDtos.length + settledInvoiceDtos.length,
            transactions: settledTxDtos,
            invoices: settledInvoiceDtos,
          },
        };
      }

      // action === 'reserve' (all-or-nothing)
      const pocket = await lockAccountForUpdate(
        tx,
        userId,
        input.billsPocketAccountId!,
        'billsPocketAccountId',
      );
      if (pocket.role !== 'bills_pocket' || pocket.archivedAt) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'A reserva em lote exige uma Caixinha de Contas ativa. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              billsPocketAccountId: ['Selecione uma Caixinha de Contas ativa.'],
            },
          },
        });
      }

      let totalNeededCents = 0;
      const txPlan: Array<{
        row: TransactionRow;
        existingPocketRes: { id: string; reservedAmountCents: number; version: number } | null;
        addCents: number;
        finalReservedOnTx: number;
      }> = [];

      for (const row of txRows) {
        if (row.kind !== 'expense' || row.status !== 'pending') {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'Apenas despesas pendentes podem ser reservadas em lote. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                transactionIds: [
                  `Lancamento "${row.description}" nao e uma despesa pendente.`,
                ],
              },
            },
          });
        }

        const currentReservedOnTx = await getTransactionReservedTotalCents(tx, userId, row.id);
        const uncoveredCents = Math.max(0, row.amountCents - currentReservedOnTx);
        if (uncoveredCents === 0) {
          txPlan.push({
            row,
            existingPocketRes: null,
            addCents: 0,
            finalReservedOnTx: currentReservedOnTx,
          });
          continue;
        }

        const existingPocketResRows = await tx
          .select({
            id: expenseReservations.id,
            reservedAmountCents: expenseReservations.reservedAmountCents,
            version: expenseReservations.version,
          })
          .from(expenseReservations)
          .where(
            and(
              eq(expenseReservations.userId, userId),
              eq(expenseReservations.billsPocketAccountId, pocket.id),
              eq(expenseReservations.transactionId, row.id),
            ),
          )
          .for('update')
          .limit(1);

        totalNeededCents += uncoveredCents;
        txPlan.push({
          row,
          existingPocketRes: existingPocketResRows[0] ?? null,
          addCents: uncoveredCents,
          finalReservedOnTx: currentReservedOnTx + uncoveredCents,
        });
      }

      const todayIsoDate = getTodayInSaoPaulo(now);
      const invoicePlan: Array<{
        invoice: CreditCardInvoiceRow;
        financials: InvoiceFinancials;
        existingPocketRes: { id: string; reservedAmountCents: number; version: number } | null;
        addCents: number;
        finalReservedOnInvoice: number;
      }> = [];

      for (const inv of invoiceRows) {
        const financials = await computeInvoiceFinancialsInExecutor(
          tx,
          userId,
          inv,
          todayIsoDate,
        );

        if (financials.remainingCents <= 0) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'Uma ou mais faturas selecionadas ja estao quitadas ou zeradas. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                invoiceIds: ['Fatura ja esta quitada ou zerada.'],
              },
            },
          });
        }

        const uncoveredCents = financials.uncoveredCents;
        if (uncoveredCents === 0) {
          invoicePlan.push({
            invoice: inv,
            financials,
            existingPocketRes: null,
            addCents: 0,
            finalReservedOnInvoice: financials.reservedCents,
          });
          continue;
        }

        const existingPocketResRows = await tx
          .select({
            id: expenseReservations.id,
            reservedAmountCents: expenseReservations.reservedAmountCents,
            version: expenseReservations.version,
          })
          .from(expenseReservations)
          .where(
            and(
              eq(expenseReservations.userId, userId),
              eq(expenseReservations.billsPocketAccountId, pocket.id),
              eq(expenseReservations.invoiceId, inv.id),
            ),
          )
          .for('update')
          .limit(1);

        totalNeededCents += uncoveredCents;
        invoicePlan.push({
          invoice: inv,
          financials,
          existingPocketRes: existingPocketResRows[0] ?? null,
          addCents: uncoveredCents,
          finalReservedOnInvoice: financials.reservedCents + uncoveredCents,
        });
      }

      const currentBalanceCents = await getAccountCurrentBalanceCents(tx, userId, pocket);
      const totalReservedInPocket = await getPocketTotalReservedCents(tx, userId, pocket.id);

      assertPocketFreeBalanceAvailable({
        currentBalanceCents,
        totalReservedCents: totalReservedInPocket,
        requestedCents: totalNeededCents,
        actionLabel: 'reservar lancamentos em lote',
      });

      const updatedTxDtos: TransactionDto[] = [];
      for (const item of txPlan) {
        if (item.addCents > 0) {
          if (item.existingPocketRes) {
            await tx
              .update(expenseReservations)
              .set({
                reservedAmountCents: item.existingPocketRes.reservedAmountCents + item.addCents,
                version: item.existingPocketRes.version + 1,
                updatedAt: now,
              })
              .where(
                and(
                  eq(expenseReservations.id, item.existingPocketRes.id),
                  eq(expenseReservations.userId, userId),
                ),
              );
          } else {
            await tx.insert(expenseReservations).values({
              userId,
              billsPocketAccountId: pocket.id,
              transactionId: item.row.id,
              invoiceId: null,
              reservedAmountCents: item.addCents,
              version: 1,
              createdAt: now,
              updatedAt: now,
            });
          }
        }

        updatedTxDtos.push(toTransactionDto(item.row, item.finalReservedOnTx));
      }

      const updatedInvoiceDtos: BatchInvoiceResultDto[] = [];
      for (const item of invoicePlan) {
        if (item.addCents > 0) {
          if (item.existingPocketRes) {
            await tx
              .update(expenseReservations)
              .set({
                reservedAmountCents: item.existingPocketRes.reservedAmountCents + item.addCents,
                version: item.existingPocketRes.version + 1,
                updatedAt: now,
              })
              .where(
                and(
                  eq(expenseReservations.id, item.existingPocketRes.id),
                  eq(expenseReservations.userId, userId),
                ),
              );
          } else {
            await tx.insert(expenseReservations).values({
              userId,
              billsPocketAccountId: pocket.id,
              transactionId: null,
              invoiceId: item.invoice.id,
              reservedAmountCents: item.addCents,
              version: 1,
              createdAt: now,
              updatedAt: now,
            });
          }
        }

        const finalUncoveredCents = Math.max(
          0,
          item.financials.remainingCents - item.finalReservedOnInvoice,
        );
        updatedInvoiceDtos.push({
          id: item.invoice.id,
          status: item.financials.status,
          remainingCents: item.financials.remainingCents,
          reservedCents: item.finalReservedOnInvoice,
          uncoveredCents: finalUncoveredCents,
          coverageStatus: calculateCoverageStatus(
            item.financials.remainingCents,
            item.finalReservedOnInvoice,
          ),
          version: item.invoice.version,
        });
      }

      // Garante invariante final apos o lote
      const finalFreeBalance = calculatePocketFreeBalanceCents(
        currentBalanceCents,
        totalReservedInPocket + totalNeededCents,
      );
      if (finalFreeBalance < 0) {
        throw new AppError({
          code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
          message: 'Saldo livre insuficiente na Caixinha de Contas. Nenhum saldo foi alterado.',
          stateMutated: false,
        });
      }

      return {
        status: 200,
        body: {
          action: 'reserve',
          processedCount: updatedTxDtos.length + updatedInvoiceDtos.length,
          transactions: updatedTxDtos,
          invoices: updatedInvoiceDtos,
        },
      };
    },
  );
}
