import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { TransactionDto } from '../../../domain/contracts/transactions';
import { AppError } from '../../../domain/errors';
import {
  assertPocketFreeBalanceAvailable,
  calculateCoverageStatus,
  calculateRebalancedReservationCents,
} from '../../../domain/ledger';
import type { DbExecutor, DbTransaction } from '../../db/idempotency';
import {
  accounts,
  expenseReservations,
  transactions,
  type AccountRow,
  type TransactionRow,
} from '../../db/schema/index';

export async function lockAccountForUpdate(
  tx: DbTransaction,
  userId: string,
  accountId: string,
  fieldName = 'accountId',
): Promise<AccountRow> {
  const rows = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .for('update')
    .limit(1);

  const account = rows[0];
  if (!account) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Conta nao encontrada ou sem permissao de acesso. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Conta nao encontrada.'],
        },
      },
    });
  }

  return account;
}

export async function lockAccountsForUpdate(
  tx: DbTransaction,
  userId: string,
  accountIds: readonly string[],
): Promise<Map<string, AccountRow>> {
  const uniqueSorted = [...new Set(accountIds)].sort();
  if (uniqueSorted.length === 0) {
    return new Map();
  }

  const rows = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), inArray(accounts.id, uniqueSorted)))
    .orderBy(asc(accounts.id))
    .for('update');

  const map = new Map<string, AccountRow>();
  for (const row of rows) {
    map.set(row.id, row);
  }
  return map;
}

export async function getAccountPaidDeltaCents(
  executor: DbExecutor,
  userId: string,
  accountId: string,
): Promise<number> {
  const rows = await executor
    .select({
      delta: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.direction} = 'in' THEN ${transactions.amountCents} ELSE -${transactions.amountCents} END), 0)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        eq(transactions.status, 'paid'),
      ),
    );

  return Number(rows[0]?.delta ?? 0);
}

export async function getAccountCurrentBalanceCents(
  executor: DbExecutor,
  userId: string,
  account: Pick<AccountRow, 'id' | 'initialBalanceCents'>,
): Promise<number> {
  const delta = await getAccountPaidDeltaCents(executor, userId, account.id);
  return account.initialBalanceCents + delta;
}

export async function getPocketTotalReservedCents(
  executor: DbExecutor,
  userId: string,
  billsPocketAccountId: string,
): Promise<number> {
  const rows = await executor
    .select({
      total: sql<string>`COALESCE(SUM(${expenseReservations.reservedAmountCents}), 0)`,
    })
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.billsPocketAccountId, billsPocketAccountId),
      ),
    );

  return Number(rows[0]?.total ?? 0);
}

export async function getTransactionReservedTotalCents(
  executor: DbExecutor,
  userId: string,
  transactionId: string,
): Promise<number> {
  const rows = await executor
    .select({
      total: sql<string>`COALESCE(SUM(${expenseReservations.reservedAmountCents}), 0)`,
    })
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.transactionId, transactionId),
      ),
    );

  return Number(rows[0]?.total ?? 0);
}

export async function getInvoiceReservedTotalCents(
  executor: DbExecutor,
  userId: string,
  invoiceId: string,
): Promise<number> {
  const rows = await executor
    .select({
      total: sql<string>`COALESCE(SUM(${expenseReservations.reservedAmountCents}), 0)`,
    })
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.invoiceId, invoiceId),
      ),
    );

  return Number(rows[0]?.total ?? 0);
}

/**
 * Reequilibra automaticamente reservas de fatura quando o saldo em aberto (remainingCents)
 * diminui abaixo do valor reservado (BR-004). Se remainingCents === 0, libera todas as reservas.
 */
export async function rebalanceReservationsForInvoice(
  tx: DbTransaction,
  userId: string,
  invoiceId: string,
  newRemainingCents: number,
  now: Date,
): Promise<{ totalReservedCents: number; releasedCents: number }> {
  const existingReservations = await tx
    .select()
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.invoiceId, invoiceId),
      ),
    )
    .orderBy(desc(expenseReservations.createdAt), desc(expenseReservations.id))
    .for('update');

  if (existingReservations.length === 0) {
    return { totalReservedCents: 0, releasedCents: 0 };
  }

  const currentTotal = existingReservations.reduce((sum, r) => sum + r.reservedAmountCents, 0);

  if (newRemainingCents <= 0) {
    await tx
      .delete(expenseReservations)
      .where(
        and(
          eq(expenseReservations.userId, userId),
          eq(expenseReservations.invoiceId, invoiceId),
        ),
      );
    return { totalReservedCents: 0, releasedCents: currentTotal };
  }

  const { newReservedCents, releasedCents } = calculateRebalancedReservationCents(
    newRemainingCents,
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

export async function assertPocketCanCoverDebit(
  tx: DbTransaction,
  userId: string,
  account: AccountRow,
  debitCents: number,
  actionLabel: string,
): Promise<{ currentBalanceCents: number; totalReservedCents: number }> {
  const currentBalanceCents = await getAccountCurrentBalanceCents(tx, userId, account);
  if (account.role !== 'bills_pocket') {
    return { currentBalanceCents, totalReservedCents: 0 };
  }

  const totalReservedCents = await getPocketTotalReservedCents(tx, userId, account.id);
  assertPocketFreeBalanceAvailable({
    currentBalanceCents,
    totalReservedCents,
    requestedCents: debitCents,
    actionLabel,
  });

  return { currentBalanceCents, totalReservedCents };
}

export function toTransactionDto(row: TransactionRow, reservedAmountCents = 0): TransactionDto {
  const effectiveDate = row.paidDate ?? row.dueDate;
  const coverageStatus =
    row.kind === 'expense' && row.status === 'pending'
      ? calculateCoverageStatus(row.amountCents, reservedAmountCents)
      : 'unreserved';

  return {
    id: row.id,
    kind: row.kind,
    direction: row.direction,
    scope: row.scope,
    status: row.status,
    amountCents: row.amountCents,
    description: row.description,
    notes: row.notes,
    dueDate: row.dueDate,
    paidDate: row.paidDate,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    effectiveDate,
    accountId: row.accountId,
    creditCardId: row.creditCardId,
    invoiceId: row.invoiceId,
    invoicePaymentId: row.invoicePaymentId,
    categoryId: row.categoryId,
    transferGroupId: row.transferGroupId,
    installmentGroupId: row.installmentGroupId,
    installmentNumber: row.installmentNumber,
    installmentTotal: row.installmentTotal,
    recurrenceId: row.recurrenceId,
    recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
    reservedAmountCents,
    coverageStatus,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
