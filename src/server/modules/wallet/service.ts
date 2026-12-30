import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import {
  buildWalletYieldOverview,
  calculateCdiProjection,
  DEFAULT_FALLBACK_CDI_ANNUAL_BPS,
  DEFAULT_FALLBACK_CDI_REFERENCE_DATE,
  resolveYieldAmountCents,
  type WalletYieldOverview,
} from '../../../domain/cdi';
import type { TransactionDto } from '../../../domain/contracts/transactions';
import type {
  AccountSummaryDto,
  CreateAccountInput,
  CreateReservationInput,
  CreateTransferInput,
  ReconcileAccountInput,
  RecordYieldInput,
  ReservationDto,
  ReservationMutationResponse,
  UpdateAccountInput,
  UpdateReservationInput,
  WalletQuery,
  WalletReservationItemDto,
} from '../../../domain/contracts/wallet';
import {
  getMonthBounds,
  getTodayInSaoPaulo,
  getYearMonthFromIsoDate,
  listRecentYearMonths,
  resolvePaidTimestamp,
} from '../../../domain/date';
import { AppError } from '../../../domain/errors';
import {
  assertPocketFreeBalanceAvailable,
  calculateCoverageStatus,
  calculateEmergencyReserveCoverage,
  calculatePatrimonyBreakdown,
  calculatePocketFreeBalanceCents,
  isGoalTargetSupportedRole,
  isYieldProjectionEligibleRole,
  isYieldSupportedRole,
  type AccountRole,
  type CoverageStatus,
  type EmergencyReserveCoverage,
  type PatrimonyBreakdown,
} from '../../../domain/ledger';
import type { Database } from '../../db/client';
import {
  executeIdempotentTransaction,
  type DbExecutor,
  type IdempotentResult,
} from '../../db/idempotency';
import {
  accounts,
  economicIndicators,
  expenseReservations,
  transactions,
  users,
  type AccountRow,
  type ExpenseReservationRow,
} from '../../db/schema/index';
import {
  assertPocketCanCoverDebit,
  getAccountCurrentBalanceCents,
  getInvoiceReservedTotalCents,
  getPocketTotalReservedCents,
  getTransactionReservedTotalCents,
  lockAccountForUpdate,
  lockAccountsForUpdate,
  toTransactionDto,
} from './pocket-helpers';
import {
  computeInvoiceFinancialsInExecutor,
  lockInvoiceForUpdate,
} from '../cards/invoice-helpers';

export interface WalletEvolutionPoint {
  month: string;
  totalCents: number;
  operationalCents: number;
  billsPocketCents: number;
  goalPocketCents: number;
  emergencyReserveCents: number;
}

export interface WalletOverviewResponse {
  patrimony: PatrimonyBreakdown & {
    evolution: WalletEvolutionPoint[];
  };
  cdi: {
    annualRateBps: number;
    referenceDate: string;
    isFallback: boolean;
  };
  emergencyReserve: EmergencyReserveCoverage;
  accounts: AccountSummaryDto[];
  reservations: WalletReservationItemDto[];
  yields: WalletYieldOverview;
}

export interface ReconcileAccountResponse {
  accountId: string;
  confirmed: boolean;
  previousBalanceCents: number;
  bankBalanceCents: number;
  differenceCents: number;
  newBalanceCents: number;
  adjustmentTransaction: TransactionDto | null;
  pendingTransactions: TransactionDto[];
}

export interface RecordYieldResponse {
  accountId: string;
  previousBalanceCents: number;
  yieldCents: number;
  newBalanceCents: number;
  transaction: TransactionDto;
  destinationType: 'keep_in_pocket' | 'transfer' | 'apply_reservation';
  pocketFreeBalanceCents: number | null;
  transfer: {
    transferGroupId: string;
    destinationAccountId: string;
    outTransaction: TransactionDto;
    inTransaction: TransactionDto;
  } | null;
  reservation: {
    reservation: ReservationDto;
    appliedCents: number;
    unallocatedRemainderCents: number;
    targetCoverageStatus: CoverageStatus;
    targetReservedTotalCents: number;
  } | null;
}

export interface CreateTransferResponse {
  transferGroupId: string;
  outTransaction: TransactionDto;
  inTransaction: TransactionDto;
}

export function toReservationDto(row: ExpenseReservationRow): ReservationDto {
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

async function resolveCurrentCdiIndicator(executor: DbExecutor): Promise<{
  annualRateBps: number;
  referenceDate: string;
  isFallback: boolean;
}> {
  const rows = await executor
    .select()
    .from(economicIndicators)
    .where(eq(economicIndicators.code, 'CDI_ANNUAL'))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return {
      annualRateBps: DEFAULT_FALLBACK_CDI_ANNUAL_BPS,
      referenceDate: DEFAULT_FALLBACK_CDI_REFERENCE_DATE,
      isFallback: true,
    };
  }

  return {
    annualRateBps: row.rateBps,
    referenceDate: row.referenceDate,
    isFallback: false,
  };
}

async function buildAccountSummaries(
  executor: DbExecutor,
  userId: string,
  options: {
    includeArchived?: boolean;
    todayIsoDate: string;
    annualCdiBps: number;
  },
): Promise<AccountSummaryDto[]> {
  const accountRows = await executor
    .select()
    .from(accounts)
    .where(
      options.includeArchived
        ? eq(accounts.userId, userId)
        : and(eq(accounts.userId, userId), isNull(accounts.archivedAt)),
    )
    .orderBy(asc(accounts.createdAt), asc(accounts.id));

  if (accountRows.length === 0) {
    return [];
  }

  const [paidAggRows, reservedAggRows, contributionRows] = await Promise.all([
    executor
      .select({
        accountId: transactions.accountId,
        deltaCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.direction} = 'in' THEN ${transactions.amountCents} ELSE -${transactions.amountCents} END), 0)`,
        totalYieldCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.kind} = 'yield' THEN ${transactions.amountCents} ELSE 0 END), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.status, 'paid'),
          sql`${transactions.accountId} IS NOT NULL`,
        ),
      )
      .groupBy(transactions.accountId),
    executor
      .select({
        billsPocketAccountId: expenseReservations.billsPocketAccountId,
        reservedTotalCents: sql<string>`COALESCE(SUM(${expenseReservations.reservedAmountCents}), 0)`,
      })
      .from(expenseReservations)
      .where(eq(expenseReservations.userId, userId))
      .groupBy(expenseReservations.billsPocketAccountId),
    executor
      .select({
        accountId: transactions.accountId,
        month: sql<string>`TO_CHAR(${transactions.paidDate}, 'YYYY-MM')`,
        inflowCents: sql<string>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.status, 'paid'),
          eq(transactions.direction, 'in'),
          sql`${transactions.kind} NOT IN ('yield', 'balance_adjustment')`,
          sql`${transactions.accountId} IS NOT NULL`,
        ),
      )
      .groupBy(transactions.accountId, sql`TO_CHAR(${transactions.paidDate}, 'YYYY-MM')`),
  ]);

  const paidByAccount = new Map<string, { deltaCents: number; totalYieldCents: number }>();
  for (const row of paidAggRows) {
    if (row.accountId) {
      paidByAccount.set(row.accountId, {
        deltaCents: Number(row.deltaCents ?? 0),
        totalYieldCents: Number(row.totalYieldCents ?? 0),
      });
    }
  }

  const reservedByAccount = new Map<string, number>();
  for (const row of reservedAggRows) {
    reservedByAccount.set(row.billsPocketAccountId, Number(row.reservedTotalCents ?? 0));
  }

  const monthlyInflowsByAccount = new Map<string, number[]>();
  for (const row of contributionRows) {
    if (!row.accountId) continue;
    const inflow = Number(row.inflowCents ?? 0);
    if (inflow <= 0) continue;
    const list = monthlyInflowsByAccount.get(row.accountId);
    if (list) {
      list.push(inflow);
    } else {
      monthlyInflowsByAccount.set(row.accountId, [inflow]);
    }
  }

  return accountRows.map((row) =>
    buildSingleAccountSummary(row, {
      deltaCents: paidByAccount.get(row.id)?.deltaCents ?? 0,
      totalYieldCents: paidByAccount.get(row.id)?.totalYieldCents ?? 0,
      reservedTotalCents: reservedByAccount.get(row.id) ?? 0,
      monthlyInflows: monthlyInflowsByAccount.get(row.id) ?? [],
      todayIsoDate: options.todayIsoDate,
      annualCdiBps: options.annualCdiBps,
    }),
  );
}

function buildSingleAccountSummary(
  row: AccountRow,
  metrics: {
    deltaCents: number;
    totalYieldCents: number;
    reservedTotalCents: number;
    monthlyInflows: readonly number[];
    todayIsoDate: string;
    annualCdiBps: number;
  },
): AccountSummaryDto {
  const currentBalanceCents = row.initialBalanceCents + metrics.deltaCents;
  const reservedTotalCents = row.role === 'bills_pocket' ? metrics.reservedTotalCents : 0;
  const freeBalanceCents =
    row.role === 'bills_pocket'
      ? calculatePocketFreeBalanceCents(currentBalanceCents, reservedTotalCents)
      : currentBalanceCents;

  const averageMonthlyContributionCents =
    metrics.monthlyInflows.length > 0
      ? Math.round(
          metrics.monthlyInflows.reduce((sum, val) => sum + val, 0) /
            metrics.monthlyInflows.length,
        )
      : 0;

  const cdiProjection =
    isYieldProjectionEligibleRole(row.role) && row.cdiPercentBps !== null
      ? calculateCdiProjection({
          currentBalanceCents,
          annualCdiBps: metrics.annualCdiBps,
          cdiPercentBps: row.cdiPercentBps,
          targetAmountCents: row.targetAmountCents,
          targetDate: row.targetDate,
          todayIsoDate: metrics.todayIsoDate,
        })
      : null;

  return {
    id: row.id,
    name: row.name,
    role: row.role,
    initialBalanceCents: row.initialBalanceCents,
    currentBalanceCents,
    reservedTotalCents,
    freeBalanceCents,
    cdiPercentBps: row.cdiPercentBps,
    targetAmountCents: row.targetAmountCents,
    targetDate: row.targetDate,
    targetMonths: row.targetMonths,
    totalYieldCents: metrics.totalYieldCents,
    averageMonthlyContributionCents,
    cdiProjection,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

interface WalletReservationQueryRow {
  id: string;
  billsPocketAccountId: string;
  targetType: 'transaction' | 'invoice';
  transactionId: string | null;
  invoiceId: string | null;
  description: string | null;
  dueDate: string | null;
  targetAmountCents: number | string;
  reservedAmountCents: number | string;
  totalReservedCents: number | string;
  version: number | string;
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)) {
    return result.rows as T[];
  }
  return [];
}

async function listActiveWalletReservations(
  executor: DbExecutor,
  userId: string,
): Promise<WalletReservationItemDto[]> {
  // Consulta somente-leitura SARGable (idx_res_pocket) retornando todas as reservas ativas
  // (despesas e faturas, parciais ou totais) com formula canonica de saldo em aberto de faturas.
  const rawResult = await executor.execute(sql`
    WITH user_reservations AS (
      SELECT
        er.id,
        er.bills_pocket_account_id,
        er.transaction_id,
        er.invoice_id,
        er.reserved_amount_cents,
        er.version,
        SUM(er.reserved_amount_cents) OVER (
          PARTITION BY er.transaction_id, er.invoice_id
        )::bigint AS total_reserved_cents
      FROM expense_reservations er
      WHERE er.user_id = ${userId}::uuid
    ),
    invoice_items_agg AS (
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
        AND t.invoice_id IN (
          SELECT DISTINCT ur.invoice_id
          FROM user_reservations ur
          WHERE ur.invoice_id IS NOT NULL
        )
        AND t.kind IN ('expense', 'refund')
      GROUP BY t.invoice_id
    ),
    invoice_payments_agg AS (
      SELECT
        ip.invoice_id,
        COALESCE(SUM(ip.amount_cents), 0)::bigint AS paid_cents
      FROM invoice_payments ip
      WHERE ip.user_id = ${userId}::uuid
        AND ip.invoice_id IN (
          SELECT DISTINCT ur.invoice_id
          FROM user_reservations ur
          WHERE ur.invoice_id IS NOT NULL
        )
      GROUP BY ip.invoice_id
    )
    SELECT
      ur.id,
      ur.bills_pocket_account_id AS "billsPocketAccountId",
      CASE
        WHEN ur.invoice_id IS NOT NULL THEN 'invoice'
        ELSE 'transaction'
      END AS "targetType",
      ur.transaction_id AS "transactionId",
      ur.invoice_id AS "invoiceId",
      CASE
        WHEN ur.invoice_id IS NOT NULL
          THEN 'Fatura ' || cc.name || ' (' || i.billing_month || ')'
        ELSE t.description
      END AS "description",
      to_char(COALESCE(i.due_date, t.due_date), 'YYYY-MM-DD') AS "dueDate",
      CASE
        WHEN ur.invoice_id IS NOT NULL
          THEN GREATEST(0, GREATEST(0, COALESCE(it.net_cents, 0)) - COALESCE(pm.paid_cents, 0))::bigint
        ELSE COALESCE(t.amount_cents, 0)::bigint
      END AS "targetAmountCents",
      ur.reserved_amount_cents::bigint AS "reservedAmountCents",
      ur.total_reserved_cents::bigint AS "totalReservedCents",
      ur.version
    FROM user_reservations ur
    LEFT JOIN transactions t
      ON t.id = ur.transaction_id AND t.user_id = ${userId}::uuid
    LEFT JOIN credit_card_invoices i
      ON i.id = ur.invoice_id AND i.user_id = ${userId}::uuid
    LEFT JOIN credit_cards cc
      ON cc.id = i.credit_card_id AND cc.user_id = ${userId}::uuid
    LEFT JOIN invoice_items_agg it
      ON it.invoice_id = ur.invoice_id
    LEFT JOIN invoice_payments_agg pm
      ON pm.invoice_id = ur.invoice_id
    ORDER BY COALESCE(i.due_date, t.due_date) ASC, ur.id ASC
  `);

  const rows = extractRows<WalletReservationQueryRow>(rawResult);

  return rows.map((row) => {
    const targetAmountCents = Number(row.targetAmountCents ?? 0);
    const reservedAmountCents = Number(row.reservedAmountCents ?? 0);
    const totalReservedCents = Number(row.totalReservedCents ?? 0);
    const uncoveredCents = Math.max(0, targetAmountCents - totalReservedCents);
    const coverageStatus: CoverageStatus =
      targetAmountCents > 0
        ? calculateCoverageStatus(targetAmountCents, totalReservedCents)
        : totalReservedCents > 0
          ? 'reserved'
          : 'unreserved';

    return {
      id: row.id,
      billsPocketAccountId: row.billsPocketAccountId,
      targetType: row.targetType,
      transactionId: row.transactionId,
      invoiceId: row.invoiceId,
      description: row.description ?? '',
      dueDate: row.dueDate ?? '',
      targetAmountCents,
      reservedAmountCents,
      totalReservedCents,
      uncoveredCents,
      coverageStatus,
      version: Number(row.version),
    };
  });
}

export async function getWalletOverview(
  db: Database,
  userId: string,
  query: WalletQuery,
  now = new Date(),
): Promise<WalletOverviewResponse> {
  const todayIsoDate = getTodayInSaoPaulo(now);
  const currentMonth = getYearMonthFromIsoDate(todayIsoDate);
  const currentMonthBounds = getMonthBounds(currentMonth);
  const referenceYear = Number(todayIsoDate.slice(0, 4));
  const yearStart = `${referenceYear}-01-01`;
  const yearEnd = `${referenceYear}-12-31`;
  const evolutionMonths = listRecentYearMonths(currentMonth, query.evolutionMonths);
  const firstMonthStart = getMonthBounds(evolutionMonths[0]!).startDate;
  const lastMonthEnd = getMonthBounds(evolutionMonths[evolutionMonths.length - 1]!).endDate;

  const cdi = await resolveCurrentCdiIndicator(db);

  const [
    userRows,
    accountSummaries,
    preWindowRoleRows,
    monthlyRoleRows,
    monthlyExpenseRows,
    reservations,
    realizedYieldRows,
  ] = await Promise.all([
      db
        .select({ emergencyCostOverrideCents: users.emergencyCostOverrideCents })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
      buildAccountSummaries(db, userId, {
        includeArchived: false,
        todayIsoDate,
        annualCdiBps: cdi.annualRateBps,
      }),
      // Soma de saldos iniciais + movimentacoes pagas ANTES do inicio da janela de evolucao
      db
        .select({
          role: accounts.role,
          deltaBeforeCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.direction} = 'in' THEN ${transactions.amountCents} ELSE -${transactions.amountCents} END), 0)`,
        })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            eq(transactions.userId, userId),
            eq(accounts.userId, userId),
            isNull(accounts.archivedAt),
            eq(transactions.status, 'paid'),
            sql`${transactions.paidDate} < ${firstMonthStart}`,
          ),
        )
        .groupBy(accounts.role),
      // Movimentacoes pagas por mes dentro da janela de evolucao
      db
        .select({
          role: accounts.role,
          month: sql<string>`TO_CHAR(${transactions.paidDate}, 'YYYY-MM')`,
          deltaCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.direction} = 'in' THEN ${transactions.amountCents} ELSE -${transactions.amountCents} END), 0)`,
        })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            eq(transactions.userId, userId),
            eq(accounts.userId, userId),
            isNull(accounts.archivedAt),
            eq(transactions.status, 'paid'),
            gte(transactions.paidDate, firstMonthStart),
            lte(transactions.paidDate, lastMonthEnd),
          ),
        )
        .groupBy(accounts.role, sql`TO_CHAR(${transactions.paidDate}, 'YYYY-MM')`),
      // Despesas liquidas consolidadas recentes (ultimos 6 meses) para Cobertura da Reserva (BR-013)
      db
        .select({
          month: sql<string>`TO_CHAR(${transactions.paidDate}, 'YYYY-MM')`,
          netExpenseCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.kind} = 'expense' THEN ${transactions.amountCents} WHEN ${transactions.kind} = 'refund' THEN -${transactions.amountCents} ELSE 0 END), 0)`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.status, 'paid'),
            sql`${transactions.kind} IN ('expense', 'refund')`,
          ),
        )
        .groupBy(sql`TO_CHAR(${transactions.paidDate}, 'YYYY-MM')`)
        .orderBy(desc(sql`TO_CHAR(${transactions.paidDate}, 'YYYY-MM')`))
        .limit(6),
      listActiveWalletReservations(db, userId),
      // Rendimentos realizados no mes e ano correntes (America/Sao_Paulo) via idx_tx_paid_month (CR-016)
      db
        .select({
          accountId: accounts.id,
          accountName: accounts.name,
          accountRole: accounts.role,
          isArchived: sql<boolean>`${accounts.archivedAt} IS NOT NULL`,
          monthCents: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.paidDate} >= ${currentMonthBounds.startDate} AND ${transactions.paidDate} <= ${currentMonthBounds.endDate} THEN ${transactions.amountCents} ELSE 0 END), 0)`,
          yearCents: sql<string>`COALESCE(SUM(${transactions.amountCents}), 0)`,
        })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            eq(transactions.userId, userId),
            eq(accounts.userId, userId),
            eq(transactions.status, 'paid'),
            eq(transactions.kind, 'yield'),
            sql`${transactions.accountId} IS NOT NULL`,
            gte(transactions.paidDate, yearStart),
            lte(transactions.paidDate, yearEnd),
          ),
        )
        .groupBy(accounts.id, accounts.name, accounts.role, accounts.archivedAt),
    ]);

  const patrimonyBreakdown = calculatePatrimonyBreakdown(
    accountSummaries.map((a) => ({ role: a.role, balanceCents: a.currentBalanceCents })),
  );

  // Construcao da serie historica cumulativa por papel
  const runningByRole: Record<AccountRole, number> = {
    operational: 0,
    bills_pocket: 0,
    goal_pocket: 0,
    emergency_reserve: 0,
  };

  for (const account of accountSummaries) {
    runningByRole[account.role] += account.initialBalanceCents;
  }
  for (const row of preWindowRoleRows) {
    runningByRole[row.role] += Number(row.deltaBeforeCents ?? 0);
  }

  const monthlyDeltaMap = new Map<string, Record<AccountRole, number>>();
  for (const row of monthlyRoleRows) {
    let bucket = monthlyDeltaMap.get(row.month);
    if (!bucket) {
      bucket = {
        operational: 0,
        bills_pocket: 0,
        goal_pocket: 0,
        emergency_reserve: 0,
      };
      monthlyDeltaMap.set(row.month, bucket);
    }
    bucket[row.role] += Number(row.deltaCents ?? 0);
  }

  const evolution: WalletEvolutionPoint[] = evolutionMonths.map((month) => {
    const delta = monthlyDeltaMap.get(month);
    if (delta) {
      runningByRole.operational += delta.operational;
      runningByRole.bills_pocket += delta.bills_pocket;
      runningByRole.goal_pocket += delta.goal_pocket;
      runningByRole.emergency_reserve += delta.emergency_reserve;
    }

    return {
      month,
      totalCents:
        runningByRole.operational +
        runningByRole.bills_pocket +
        runningByRole.goal_pocket +
        runningByRole.emergency_reserve,
      operationalCents: runningByRole.operational,
      billsPocketCents: runningByRole.bills_pocket,
      goalPocketCents: runningByRole.goal_pocket,
      emergencyReserveCents: runningByRole.emergency_reserve,
    };
  });

  const emergencyReserve = calculateEmergencyReserveCoverage({
    reserveBalanceCents: patrimonyBreakdown.byRole.emergencyReserveCents,
    recentMonthlyNetExpensesCents: monthlyExpenseRows.map((row) =>
      Number(row.netExpenseCents ?? 0),
    ),
    overrideCostCents: userRows[0]?.emergencyCostOverrideCents ?? null,
  });

  const yields = buildWalletYieldOverview({
    referenceMonth: currentMonth,
    referenceYear,
    realizedByAccount: realizedYieldRows.map((row) => ({
      accountId: row.accountId,
      accountName: row.accountName,
      accountRole: row.accountRole,
      isArchived: Boolean(row.isArchived),
      monthCents: Number(row.monthCents ?? 0),
      yearCents: Number(row.yearCents ?? 0),
    })),
    accounts: accountSummaries.map((account) => ({
      accountId: account.id,
      accountName: account.name,
      accountRole: account.role,
      isArchived: account.archivedAt !== null,
      currentBalanceCents: account.currentBalanceCents,
      cdiProjection: account.cdiProjection,
    })),
  });

  return {
    patrimony: {
      ...patrimonyBreakdown,
      evolution,
    },
    cdi,
    emergencyReserve,
    accounts: accountSummaries,
    reservations,
    yields,
  };
}

export async function listAccounts(
  db: Database,
  userId: string,
  now = new Date(),
): Promise<{ accounts: AccountSummaryDto[] }> {
  const todayIsoDate = getTodayInSaoPaulo(now);
  const cdi = await resolveCurrentCdiIndicator(db);
  const summaries = await buildAccountSummaries(db, userId, {
    includeArchived: false,
    todayIsoDate,
    annualCdiBps: cdi.annualRateBps,
  });
  return { accounts: summaries };
}

export async function createAccount(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateAccountInput,
  now = new Date(),
): Promise<IdempotentResult<{ account: AccountSummaryDto }>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'accounts.create',
      now,
    },
    async (tx) => {
      const cdi = await resolveCurrentCdiIndicator(tx);
      const [inserted] = await tx
        .insert(accounts)
        .values({
          userId,
          name: input.name,
          role: input.role,
          initialBalanceCents: input.initialBalanceCents,
          cdiPercentBps: isGoalTargetSupportedRole(input.role)
            ? (input.cdiPercentBps ?? 10_000)
            : input.role === 'bills_pocket'
              ? (input.cdiPercentBps ?? null)
              : null,
          targetAmountCents: isGoalTargetSupportedRole(input.role)
            ? (input.targetAmountCents ?? null)
            : null,
          targetDate: isGoalTargetSupportedRole(input.role) ? (input.targetDate ?? null) : null,
          targetMonths:
            input.role === 'emergency_reserve' ? (input.targetMonths ?? null) : null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const summary = buildSingleAccountSummary(inserted!, {
        deltaCents: 0,
        totalYieldCents: 0,
        reservedTotalCents: 0,
        monthlyInflows: [],
        todayIsoDate,
        annualCdiBps: cdi.annualRateBps,
      });

      return {
        status: 201,
        body: { account: summary },
      };
    },
  );
}

export async function updateAccount(
  db: Database,
  userId: string,
  accountId: string,
  idempotencyKey: string,
  input: UpdateAccountInput,
  now = new Date(),
): Promise<IdempotentResult<{ account: AccountSummaryDto }>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'accounts.update',
      now,
    },
    async (tx) => {
      const existing = await lockAccountForUpdate(tx, userId, accountId, 'accountId');
      const cdi = await resolveCurrentCdiIndicator(tx);

      if (existing.version !== input.expectedVersion) {
        const deltaCents = (await getAccountCurrentBalanceCents(tx, userId, existing)) - existing.initialBalanceCents;
        const reservedTotalCents =
          existing.role === 'bills_pocket'
            ? await getPocketTotalReservedCents(tx, userId, existing.id)
            : 0;
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'A conta foi alterada por outra acao. Revise o estado atual do servidor antes de reaplicar.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: buildSingleAccountSummary(existing, {
              deltaCents,
              totalYieldCents: 0,
              reservedTotalCents,
              monthlyInflows: [],
              todayIsoDate,
              annualCdiBps: cdi.annualRateBps,
            }),
          },
        });
      }

      if (input.archived === true && existing.role === 'bills_pocket') {
        const reserved = await getPocketTotalReservedCents(tx, userId, existing.id);
        if (reserved > 0) {
          throw new AppError({
            code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
            message:
              'Nao e possivel arquivar a Caixinha de Contas enquanto houver reservas ativas. Libere as reservas antes. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: { totalReservedCents: reserved },
          });
        }
      }

      const patch: Partial<typeof accounts.$inferInsert> = {
        version: existing.version + 1,
        updatedAt: now,
      };

      if (input.name !== undefined) patch.name = input.name;
      if (input.cdiPercentBps !== undefined && isYieldSupportedRole(existing.role)) {
        patch.cdiPercentBps = input.cdiPercentBps;
      }
      if (input.targetAmountCents !== undefined && isGoalTargetSupportedRole(existing.role)) {
        patch.targetAmountCents = input.targetAmountCents;
      }
      if (input.targetDate !== undefined && isGoalTargetSupportedRole(existing.role)) {
        patch.targetDate = input.targetDate;
      }
      if (input.targetMonths !== undefined && existing.role === 'emergency_reserve') {
        patch.targetMonths = input.targetMonths;
      }
      if (input.archived !== undefined) {
        patch.archivedAt = input.archived ? now : null;
      }

      const [updated] = await tx
        .update(accounts)
        .set(patch)
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
        .returning();

      const currentBalanceCents = await getAccountCurrentBalanceCents(tx, userId, updated!);
      const reservedTotalCents =
        updated!.role === 'bills_pocket'
          ? await getPocketTotalReservedCents(tx, userId, updated!.id)
          : 0;

      const summary = buildSingleAccountSummary(updated!, {
        deltaCents: currentBalanceCents - updated!.initialBalanceCents,
        totalYieldCents: 0,
        reservedTotalCents,
        monthlyInflows: [],
        todayIsoDate,
        annualCdiBps: cdi.annualRateBps,
      });

      return {
        status: 200,
        body: { account: summary },
      };
    },
  );
}

export async function deleteAccount(
  db: Database,
  userId: string,
  accountId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<{ deleted: boolean; archived: boolean; accountId: string }>> {
  return executeIdempotentTransaction<{ deleted: boolean; archived: boolean; accountId: string }>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'accounts.delete',
      now,
    },
    async (tx) => {
      const existing = await lockAccountForUpdate(tx, userId, accountId, 'accountId');

      if (existing.version !== expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'A conta foi alterada por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
          },
        });
      }

      if (existing.role === 'bills_pocket') {
        const reserved = await getPocketTotalReservedCents(tx, userId, existing.id);
        if (reserved > 0) {
          throw new AppError({
            code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
            message:
              'Nao e possivel excluir a Caixinha de Contas enquanto houver reservas ativas. Libere as reservas antes. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: { totalReservedCents: reserved },
          });
        }
      }

      const linkedTx = await tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.accountId, accountId)))
        .limit(1);

      if (linkedTx.length > 0) {
        await tx
          .update(accounts)
          .set({
            archivedAt: now,
            version: existing.version + 1,
            updatedAt: now,
          })
          .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));

        return {
          status: 200,
          body: { deleted: false, archived: true, accountId },
        };
      }

      await tx
        .delete(accounts)
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));

      return {
        status: 200,
        body: { deleted: true, archived: false, accountId },
      };
    },
  );
}

export async function reconcileAccount(
  db: Database,
  userId: string,
  accountId: string,
  idempotencyKey: string,
  input: ReconcileAccountInput,
  now = new Date(),
): Promise<IdempotentResult<ReconcileAccountResponse>> {
  const effectiveDate = input.date ?? getTodayInSaoPaulo(now);

  if (!input.confirm) {
    // Modo preview: zero escrita no banco
    const accountRows = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
      .limit(1);

    const account = accountRows[0];
    if (!account) {
      throw new AppError({
        code: 'VALIDATION_ERROR',
        message: 'Conta nao encontrada.',
        stateMutated: false,
      });
    }

    const [currentBalanceCents, pendingRows] = await Promise.all([
      getAccountCurrentBalanceCents(db, userId, account),
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, accountId),
            eq(transactions.status, 'pending'),
          ),
        )
        .orderBy(asc(transactions.dueDate), asc(transactions.id))
        .limit(20),
    ]);

    const differenceCents = input.bankBalanceCents - currentBalanceCents;
    return {
      status: 200,
      replayed: false,
      body: {
        accountId,
        confirmed: false,
        previousBalanceCents: currentBalanceCents,
        bankBalanceCents: input.bankBalanceCents,
        differenceCents,
        newBalanceCents: currentBalanceCents,
        adjustmentTransaction: null,
        pendingTransactions: pendingRows.map((row) => toTransactionDto(row, 0)),
      },
    };
  }

  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'accounts.reconcile',
      now,
    },
    async (tx) => {
      const account = await lockAccountForUpdate(tx, userId, accountId, 'accountId');
      const previousBalanceCents = await getAccountCurrentBalanceCents(tx, userId, account);
      const differenceCents = input.bankBalanceCents - previousBalanceCents;

      const pendingRows = await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, accountId),
            eq(transactions.status, 'pending'),
          ),
        )
        .orderBy(asc(transactions.dueDate), asc(transactions.id))
        .limit(20);

      let adjustmentTransaction: TransactionDto | null = null;

      if (differenceCents !== 0) {
        const direction = differenceCents > 0 ? 'in' : 'out';
        const absDiff = Math.abs(differenceCents);

        if (direction === 'out') {
          await assertPocketCanCoverDebit(
            tx,
            userId,
            account,
            absDiff,
            'ajuste negativo de saldo',
          );
        }

        const { paidAt, paidDate } = resolvePaidTimestamp(effectiveDate, now);
        const [inserted] = await tx
          .insert(transactions)
          .values({
            userId,
            kind: 'balance_adjustment',
            direction,
            scope: 'personal',
            status: 'paid',
            amountCents: absDiff,
            description: `Ajuste de saldo — ${account.name}`,
            notes: input.notes ?? null,
            dueDate: paidDate,
            paidDate,
            paidAt,
            accountId: account.id,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        adjustmentTransaction = toTransactionDto(inserted!, 0);
      }

      return {
        status: 200,
        body: {
          accountId,
          confirmed: true,
          previousBalanceCents,
          bankBalanceCents: input.bankBalanceCents,
          differenceCents,
          newBalanceCents: input.bankBalanceCents,
          adjustmentTransaction,
          pendingTransactions: pendingRows.map((row) => toTransactionDto(row, 0)),
        },
      };
    },
  );
}

export async function recordAccountYield(
  db: Database,
  userId: string,
  accountId: string,
  idempotencyKey: string,
  input: RecordYieldInput,
  now = new Date(),
): Promise<IdempotentResult<RecordYieldResponse>> {
  const effectiveDate = input.date ?? getTodayInSaoPaulo(now);
  const destination = input.destination ?? { type: 'keep_in_pocket' as const };

  return executeIdempotentTransaction<RecordYieldResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'accounts.yield',
      now,
    },
    async (tx) => {
      let account: AccountRow;
      let destinationAccount: AccountRow | null = null;

      if (destination.type === 'transfer') {
        if (destination.destinationAccountId === accountId) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta de origem e destino devem ser diferentes. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                destinationAccountId: ['Conta de destino deve ser diferente da caixinha de origem.'],
              },
            },
          });
        }

        const lockedAccounts = await lockAccountsForUpdate(tx, userId, [
          accountId,
          destination.destinationAccountId,
        ]);
        const sourceRow = lockedAccounts.get(accountId);
        if (!sourceRow) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta nao encontrada ou sem permissao de acesso. Nenhum dado foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                accountId: ['Conta nao encontrada.'],
              },
            },
          });
        }
        account = sourceRow;
        destinationAccount = lockedAccounts.get(destination.destinationAccountId) ?? null;
      } else {
        account = await lockAccountForUpdate(tx, userId, accountId, 'accountId');
      }

      if (account.archivedAt) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Nao e possivel lancar rendimento em uma conta arquivada. Nenhum dado foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              accountId: ['Conta arquivada.'],
            },
          },
        });
      }

      if (!isYieldSupportedRole(account.role)) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Lancamento de rendimento e permitido apenas para Caixinha de Contas, Caixinha de Meta ou Reserva de Emergencia. Nenhum dado foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              accountId: ['Esta conta nao suporta lancamento de rendimento CDI.'],
            },
          },
        });
      }

      if (account.role !== 'bills_pocket' && destination.type !== 'keep_in_pocket') {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Escolha de destino do rendimento e exclusiva para Caixinha de Contas. Nenhum dado foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              destination: ['Destino personalizado e permitido apenas para Caixinha de Contas.'],
            },
          },
        });
      }

      const previousBalanceCents = await getAccountCurrentBalanceCents(tx, userId, account);
      const yieldCents = resolveYieldAmountCents({
        mode: input.mode,
        valueCents: input.valueCents,
        currentBalanceCents: previousBalanceCents,
      });

      // Pre-validacoes do destino antes de gravar o yield para falhar cedo e limpo
      let reservationTarget:
        | {
            kind: 'invoice';
            invoiceId: string;
            targetTotalCents: number;
            currentReservedOnTarget: number;
            uncoveredCents: number;
          }
        | {
            kind: 'transaction';
            transactionId: string;
            targetTotalCents: number;
            currentReservedOnTarget: number;
            uncoveredCents: number;
          }
        | null = null;

      if (destination.type === 'transfer') {
        if (!destinationAccount || destinationAccount.archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta de destino nao encontrada ou arquivada. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                destinationAccountId: ['Conta de destino invalida.'],
              },
            },
          });
        }
      } else if (destination.type === 'apply_reservation') {
        if (destination.invoiceId) {
          const invoice = await lockInvoiceForUpdate(tx, userId, destination.invoiceId, 'invoiceId');
          const financials = await computeInvoiceFinancialsInExecutor(
            tx,
            userId,
            invoice,
            getTodayInSaoPaulo(now),
          );

          if (financials.remainingCents <= 0) {
            throw new AppError({
              code: 'VALIDATION_ERROR',
              message:
                'A fatura selecionada ja esta quitada ou zerada. Nenhum saldo foi alterado.',
              stateMutated: false,
              details: {
                fieldErrors: {
                  invoiceId: ['Fatura ja esta quitada ou zerada.'],
                },
              },
            });
          }

          const currentReservedOnTarget = await getInvoiceReservedTotalCents(tx, userId, invoice.id);
          const uncoveredCents = Math.max(0, financials.remainingCents - currentReservedOnTarget);
          if (uncoveredCents <= 0) {
            throw new AppError({
              code: 'VALIDATION_ERROR',
              message: 'A fatura selecionada ja esta 100% reservada. Nenhum saldo foi alterado.',
              stateMutated: false,
              details: {
                fieldErrors: {
                  invoiceId: ['Fatura ja esta 100% reservada.'],
                },
              },
            });
          }

          reservationTarget = {
            kind: 'invoice',
            invoiceId: invoice.id,
            targetTotalCents: financials.remainingCents,
            currentReservedOnTarget,
            uncoveredCents,
          };
        } else {
          const txRows = await tx
            .select()
            .from(transactions)
            .where(
              and(eq(transactions.id, destination.transactionId!), eq(transactions.userId, userId)),
            )
            .for('update')
            .limit(1);

          const targetTx = txRows[0];
          if (!targetTx || targetTx.kind !== 'expense' || targetTx.status !== 'pending') {
            throw new AppError({
              code: 'VALIDATION_ERROR',
              message:
                'Somente despesas pendentes podem receber reserva em Caixinha de Contas. Nenhum saldo foi alterado.',
              stateMutated: false,
              details: {
                fieldErrors: {
                  transactionId: ['Lancamento alvo deve ser uma despesa pendente.'],
                },
              },
            });
          }

          const currentReservedOnTarget = await getTransactionReservedTotalCents(
            tx,
            userId,
            targetTx.id,
          );
          const uncoveredCents = Math.max(0, targetTx.amountCents - currentReservedOnTarget);
          if (uncoveredCents <= 0) {
            throw new AppError({
              code: 'VALIDATION_ERROR',
              message: 'A despesa selecionada ja esta 100% reservada. Nenhum saldo foi alterado.',
              stateMutated: false,
              details: {
                fieldErrors: {
                  transactionId: ['Despesa ja esta 100% reservada.'],
                },
              },
            });
          }

          reservationTarget = {
            kind: 'transaction',
            transactionId: targetTx.id,
            targetTotalCents: targetTx.amountCents,
            currentReservedOnTarget,
            uncoveredCents,
          };
        }
      }

      const { paidAt, paidDate } = resolvePaidTimestamp(effectiveDate, now);
      const [inserted] = await tx
        .insert(transactions)
        .values({
          userId,
          kind: 'yield',
          direction: 'in',
          scope: 'personal',
          status: 'paid',
          amountCents: yieldCents,
          description: `Rendimento — ${account.name}`,
          notes: input.notes ?? null,
          dueDate: paidDate,
          paidDate,
          paidAt,
          accountId: account.id,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const yieldTransactionDto = toTransactionDto(inserted!, 0);

      if (destination.type === 'keep_in_pocket') {
        const newBalanceCents = previousBalanceCents + yieldCents;
        const pocketFreeBalanceCents =
          account.role === 'bills_pocket'
            ? calculatePocketFreeBalanceCents(
                newBalanceCents,
                await getPocketTotalReservedCents(tx, userId, account.id),
              )
            : null;

        return {
          status: 201,
          body: {
            accountId: account.id,
            previousBalanceCents,
            yieldCents,
            newBalanceCents,
            transaction: yieldTransactionDto,
            destinationType: 'keep_in_pocket',
            pocketFreeBalanceCents,
            transfer: null,
            reservation: null,
          },
        };
      }

      if (destination.type === 'transfer') {
        const { currentBalanceCents: postYieldBalanceCents, totalReservedCents } =
          await assertPocketCanCoverDebit(
            tx,
            userId,
            account,
            yieldCents,
            'transferir rendimento da caixinha',
          );

        const transferGroupId = crypto.randomUUID();
        const transferDescription = `Transferencia de rendimento: ${account.name} → ${destinationAccount!.name}`;

        const [outLeg, inLeg] = await tx
          .insert(transactions)
          .values([
            {
              userId,
              kind: 'transfer',
              direction: 'out',
              scope: 'personal',
              status: 'paid',
              amountCents: yieldCents,
              description: transferDescription,
              notes: input.notes ?? null,
              dueDate: paidDate,
              paidDate,
              paidAt,
              accountId: account.id,
              transferGroupId,
              version: 1,
              createdAt: now,
              updatedAt: now,
            },
            {
              userId,
              kind: 'transfer',
              direction: 'in',
              scope: 'personal',
              status: 'paid',
              amountCents: yieldCents,
              description: transferDescription,
              notes: input.notes ?? null,
              dueDate: paidDate,
              paidDate,
              paidAt,
              accountId: destinationAccount!.id,
              transferGroupId,
              version: 1,
              createdAt: now,
              updatedAt: now,
            },
          ])
          .returning();

        const newBalanceCents = postYieldBalanceCents - yieldCents;
        const pocketFreeBalanceCents = calculatePocketFreeBalanceCents(
          newBalanceCents,
          totalReservedCents,
        );

        return {
          status: 201,
          body: {
            accountId: account.id,
            previousBalanceCents,
            yieldCents,
            newBalanceCents,
            transaction: yieldTransactionDto,
            destinationType: 'transfer',
            pocketFreeBalanceCents,
            transfer: {
              transferGroupId,
              destinationAccountId: destinationAccount!.id,
              outTransaction: toTransactionDto(outLeg!, 0),
              inTransaction: toTransactionDto(inLeg!, 0),
            },
            reservation: null,
          },
        };
      }

      // destination.type === 'apply_reservation'
      const target = reservationTarget!;
      const appliedCents = Math.min(yieldCents, target.uncoveredCents);
      const unallocatedRemainderCents = yieldCents - appliedCents;
      const postYieldBalanceCents = previousBalanceCents + yieldCents;
      const totalReservedInPocket = await getPocketTotalReservedCents(tx, userId, account.id);

      assertPocketFreeBalanceAvailable({
        currentBalanceCents: postYieldBalanceCents,
        totalReservedCents: totalReservedInPocket,
        requestedCents: appliedCents,
        actionLabel: 'aplicar rendimento em reserva',
      });

      const existingPairRows = await tx
        .select()
        .from(expenseReservations)
        .where(
          target.kind === 'invoice'
            ? and(
                eq(expenseReservations.userId, userId),
                eq(expenseReservations.billsPocketAccountId, account.id),
                eq(expenseReservations.invoiceId, target.invoiceId),
              )
            : and(
                eq(expenseReservations.userId, userId),
                eq(expenseReservations.billsPocketAccountId, account.id),
                eq(expenseReservations.transactionId, target.transactionId),
              ),
        )
        .for('update')
        .limit(1);

      const existingPair = existingPairRows[0];
      let upsertedReservation: ExpenseReservationRow;

      if (existingPair) {
        const [updated] = await tx
          .update(expenseReservations)
          .set({
            reservedAmountCents: existingPair.reservedAmountCents + appliedCents,
            version: existingPair.version + 1,
            updatedAt: now,
          })
          .where(
            and(
              eq(expenseReservations.id, existingPair.id),
              eq(expenseReservations.userId, userId),
            ),
          )
          .returning();
        upsertedReservation = updated!;
      } else {
        const [created] = await tx
          .insert(expenseReservations)
          .values({
            userId,
            billsPocketAccountId: account.id,
            transactionId: target.kind === 'transaction' ? target.transactionId : null,
            invoiceId: target.kind === 'invoice' ? target.invoiceId : null,
            reservedAmountCents: appliedCents,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        upsertedReservation = created!;
      }

      const targetReservedTotalCents = target.currentReservedOnTarget + appliedCents;
      const targetCoverageStatus = calculateCoverageStatus(
        target.targetTotalCents,
        targetReservedTotalCents,
      );
      const pocketFreeBalanceCents = calculatePocketFreeBalanceCents(
        postYieldBalanceCents,
        totalReservedInPocket + appliedCents,
      );

      return {
        status: 201,
        body: {
          accountId: account.id,
          previousBalanceCents,
          yieldCents,
          newBalanceCents: postYieldBalanceCents,
          transaction: yieldTransactionDto,
          destinationType: 'apply_reservation',
          pocketFreeBalanceCents,
          transfer: null,
          reservation: {
            reservation: toReservationDto(upsertedReservation),
            appliedCents,
            unallocatedRemainderCents,
            targetCoverageStatus,
            targetReservedTotalCents,
          },
        },
      };
    },
  );
}

export async function createTransfer(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateTransferInput,
  now = new Date(),
): Promise<IdempotentResult<CreateTransferResponse>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'transfers.create',
      now,
    },
    async (tx) => {
      const lockedAccounts = await lockAccountsForUpdate(tx, userId, [
        input.sourceAccountId,
        input.destinationAccountId,
      ]);

      const sourceAccount = lockedAccounts.get(input.sourceAccountId);
      const destinationAccount = lockedAccounts.get(input.destinationAccountId);

      if (!sourceAccount || sourceAccount.archivedAt) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Conta de origem nao encontrada ou arquivada. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { sourceAccountId: ['Conta de origem invalida.'] } },
        });
      }

      if (!destinationAccount || destinationAccount.archivedAt) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Conta de destino nao encontrada ou arquivada. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { destinationAccountId: ['Conta de destino invalida.'] } },
        });
      }

      await assertPocketCanCoverDebit(
        tx,
        userId,
        sourceAccount,
        input.amountCents,
        'transferencia de saida',
      );

      const transferGroupId = crypto.randomUUID();
      const { paidAt, paidDate } = resolvePaidTimestamp(input.date, now);
      const description =
        input.description ?? `Transferencia: ${sourceAccount.name} → ${destinationAccount.name}`;

      const [outLeg, inLeg] = await tx
        .insert(transactions)
        .values([
          {
            userId,
            kind: 'transfer',
            direction: 'out',
            scope: 'personal',
            status: 'paid',
            amountCents: input.amountCents,
            description,
            notes: input.notes ?? null,
            dueDate: paidDate,
            paidDate,
            paidAt,
            accountId: sourceAccount.id,
            transferGroupId,
            version: 1,
            createdAt: now,
            updatedAt: now,
          },
          {
            userId,
            kind: 'transfer',
            direction: 'in',
            scope: 'personal',
            status: 'paid',
            amountCents: input.amountCents,
            description,
            notes: input.notes ?? null,
            dueDate: paidDate,
            paidDate,
            paidAt,
            accountId: destinationAccount.id,
            transferGroupId,
            version: 1,
            createdAt: now,
            updatedAt: now,
          },
        ])
        .returning();

      return {
        status: 201,
        body: {
          transferGroupId,
          outTransaction: toTransactionDto(outLeg!, 0),
          inTransaction: toTransactionDto(inLeg!, 0),
        },
      };
    },
  );
}

export async function createReservation(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateReservationInput,
  now = new Date(),
): Promise<IdempotentResult<ReservationMutationResponse>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'reservations.create',
      now,
    },
    async (tx) => {
      const pocket = await lockAccountForUpdate(
        tx,
        userId,
        input.billsPocketAccountId,
        'billsPocketAccountId',
      );

      if (pocket.role !== 'bills_pocket' || pocket.archivedAt) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Reservas so podem ser vinculadas a uma Caixinha de Contas ativa. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              billsPocketAccountId: ['Selecione uma Caixinha de Contas ativa.'],
            },
          },
        });
      }

      if (input.invoiceId) {
        const invoice = await lockInvoiceForUpdate(tx, userId, input.invoiceId, 'invoiceId');
        const todayIsoDate = getTodayInSaoPaulo(now);
        const financials = await computeInvoiceFinancialsInExecutor(
          tx,
          userId,
          invoice,
          todayIsoDate,
        );

        if (financials.remainingCents <= 0) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'Somente faturas com saldo em aberto podem receber reserva em Caixinha de Contas. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                invoiceId: ['Fatura ja esta quitada ou zerada.'],
              },
            },
          });
        }

        const existingPair = await tx
          .select()
          .from(expenseReservations)
          .where(
            and(
              eq(expenseReservations.userId, userId),
              eq(expenseReservations.billsPocketAccountId, pocket.id),
              eq(expenseReservations.invoiceId, invoice.id),
            ),
          )
          .limit(1);

        if (existingPair.length > 0) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'Ja existe uma reserva desta caixinha para esta fatura. Atualize a reserva existente. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                invoiceId: ['Ja existe reserva desta caixinha para esta fatura.'],
              },
            },
          });
        }

        const currentReservedOnInvoice = await getInvoiceReservedTotalCents(tx, userId, invoice.id);
        if (currentReservedOnInvoice + input.reservedAmountCents > financials.remainingCents) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'O valor reservado excede o saldo em aberto da fatura. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                reservedAmountCents: ['Reserva excede o saldo em aberto da fatura.'],
              },
              remainingUncoveredCents: Math.max(
                0,
                financials.remainingCents - currentReservedOnInvoice,
              ),
            },
          });
        }

        const currentBalanceCents = await getAccountCurrentBalanceCents(tx, userId, pocket);
        const totalReservedInPocket = await getPocketTotalReservedCents(tx, userId, pocket.id);

        assertPocketFreeBalanceAvailable({
          currentBalanceCents,
          totalReservedCents: totalReservedInPocket,
          requestedCents: input.reservedAmountCents,
          actionLabel: 'reservar fatura de cartao',
        });

        const [inserted] = await tx
          .insert(expenseReservations)
          .values({
            userId,
            billsPocketAccountId: pocket.id,
            transactionId: null,
            invoiceId: invoice.id,
            reservedAmountCents: input.reservedAmountCents,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        const newInvoiceReservedTotal = currentReservedOnInvoice + input.reservedAmountCents;
        const newPocketFreeBalance = calculatePocketFreeBalanceCents(
          currentBalanceCents,
          totalReservedInPocket + input.reservedAmountCents,
        );

        return {
          status: 201,
          body: {
            reservation: toReservationDto(inserted!),
            transactionCoverageStatus: calculateCoverageStatus(
              financials.remainingCents,
              newInvoiceReservedTotal,
            ),
            transactionReservedTotalCents: newInvoiceReservedTotal,
            pocketFreeBalanceCents: newPocketFreeBalance,
          },
        };
      }

      const txRows = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, input.transactionId!), eq(transactions.userId, userId)))
        .for('update')
        .limit(1);

      const targetTx = txRows[0];
      if (!targetTx || targetTx.kind !== 'expense' || targetTx.status !== 'pending') {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Somente despesas pendentes podem receber reserva em Caixinha de Contas. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              transactionId: ['Lancamento alvo deve ser uma despesa pendente.'],
            },
          },
        });
      }

      const existingPair = await tx
        .select()
        .from(expenseReservations)
        .where(
          and(
            eq(expenseReservations.userId, userId),
            eq(expenseReservations.billsPocketAccountId, pocket.id),
            eq(expenseReservations.transactionId, targetTx.id),
          ),
        )
        .limit(1);

      if (existingPair.length > 0) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Ja existe uma reserva desta caixinha para esta despesa. Atualize a reserva existente. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              transactionId: ['Ja existe reserva desta caixinha para este lancamento.'],
            },
          },
        });
      }

      const currentReservedOnTx = await getTransactionReservedTotalCents(tx, userId, targetTx.id);
      if (currentReservedOnTx + input.reservedAmountCents > targetTx.amountCents) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'O valor reservado excede o valor pendente da despesa. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              reservedAmountCents: ['Reserva excede o valor total da despesa.'],
            },
            remainingUncoveredCents: Math.max(0, targetTx.amountCents - currentReservedOnTx),
          },
        });
      }

      const currentBalanceCents = await getAccountCurrentBalanceCents(tx, userId, pocket);
      const totalReservedInPocket = await getPocketTotalReservedCents(tx, userId, pocket.id);

      assertPocketFreeBalanceAvailable({
        currentBalanceCents,
        totalReservedCents: totalReservedInPocket,
        requestedCents: input.reservedAmountCents,
        actionLabel: 'reservar despesa',
      });

      const [inserted] = await tx
        .insert(expenseReservations)
        .values({
          userId,
          billsPocketAccountId: pocket.id,
          transactionId: targetTx.id,
          invoiceId: null,
          reservedAmountCents: input.reservedAmountCents,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const newTransactionReservedTotal = currentReservedOnTx + input.reservedAmountCents;
      const newPocketFreeBalance = calculatePocketFreeBalanceCents(
        currentBalanceCents,
        totalReservedInPocket + input.reservedAmountCents,
      );

      return {
        status: 201,
        body: {
          reservation: toReservationDto(inserted!),
          transactionCoverageStatus: calculateCoverageStatus(
            targetTx.amountCents,
            newTransactionReservedTotal,
          ),
          transactionReservedTotalCents: newTransactionReservedTotal,
          pocketFreeBalanceCents: newPocketFreeBalance,
        },
      };
    },
  );
}

export async function updateReservation(
  db: Database,
  userId: string,
  reservationId: string,
  idempotencyKey: string,
  input: UpdateReservationInput,
  now = new Date(),
): Promise<IdempotentResult<ReservationMutationResponse>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'reservations.update',
      now,
    },
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(expenseReservations)
        .where(
          and(
            eq(expenseReservations.id, reservationId),
            eq(expenseReservations.userId, userId),
          ),
        )
        .for('update')
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Reserva nao encontrada. Nenhum saldo foi alterado.',
          stateMutated: false,
        });
      }

      if (existing.version !== input.expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'A reserva foi alterada por outra acao. Revise o estado atual do servidor.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toReservationDto(existing),
          },
        });
      }

      const pocket = await lockAccountForUpdate(
        tx,
        userId,
        existing.billsPocketAccountId,
        'billsPocketAccountId',
      );

      let targetAmountCents = 0;
      let currentReservedOnTarget = 0;

      if (existing.invoiceId) {
        const invoice = await lockInvoiceForUpdate(tx, userId, existing.invoiceId, 'invoiceId');
        const financials = await computeInvoiceFinancialsInExecutor(
          tx,
          userId,
          invoice,
          getTodayInSaoPaulo(now),
        );
        targetAmountCents = financials.remainingCents;
        currentReservedOnTarget = await getInvoiceReservedTotalCents(tx, userId, invoice.id);
      } else {
        const txRows = existing.transactionId
          ? await tx
              .select()
              .from(transactions)
              .where(and(eq(transactions.id, existing.transactionId), eq(transactions.userId, userId)))
              .for('update')
              .limit(1)
          : [];
        const targetTx = txRows[0];
        if (!targetTx) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Lancamento vinculado a reserva nao encontrado.',
            stateMutated: false,
          });
        }
        targetAmountCents = targetTx.amountCents;
        currentReservedOnTarget = await getTransactionReservedTotalCents(tx, userId, targetTx.id);
      }

      const deltaCents = input.reservedAmountCents - existing.reservedAmountCents;
      const newTransactionReservedTotal = currentReservedOnTarget + deltaCents;

      if (newTransactionReservedTotal > targetAmountCents) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: existing.invoiceId
            ? 'O valor reservado excede o saldo em aberto da fatura. Nenhum saldo foi alterado.'
            : 'O valor reservado excede o valor pendente da despesa. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              reservedAmountCents: [
                existing.invoiceId
                  ? 'Reserva excede o saldo em aberto da fatura.'
                  : 'Reserva excede o valor total da despesa.',
              ],
            },
          },
        });
      }

      const currentBalanceCents = await getAccountCurrentBalanceCents(tx, userId, pocket);
      const totalReservedInPocket = await getPocketTotalReservedCents(tx, userId, pocket.id);

      if (deltaCents > 0) {
        assertPocketFreeBalanceAvailable({
          currentBalanceCents,
          totalReservedCents: totalReservedInPocket,
          requestedCents: deltaCents,
          actionLabel: 'aumentar reserva',
        });
      }

      const [updated] = await tx
        .update(expenseReservations)
        .set({
          reservedAmountCents: input.reservedAmountCents,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(
          and(
            eq(expenseReservations.id, reservationId),
            eq(expenseReservations.userId, userId),
          ),
        )
        .returning();

      const newPocketFreeBalance = calculatePocketFreeBalanceCents(
        currentBalanceCents,
        totalReservedInPocket + deltaCents,
      );

      return {
        status: 200,
        body: {
          reservation: toReservationDto(updated!),
          transactionCoverageStatus: calculateCoverageStatus(
            targetAmountCents,
            newTransactionReservedTotal,
          ),
          transactionReservedTotalCents: newTransactionReservedTotal,
          pocketFreeBalanceCents: newPocketFreeBalance,
        },
      };
    },
  );
}

export async function deleteReservation(
  db: Database,
  userId: string,
  reservationId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<
  IdempotentResult<{
    deleted: true;
    reservationId: string;
    releasedCents: number;
    pocketFreeBalanceCents: number;
  }>
> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'reservations.delete',
      now,
    },
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(expenseReservations)
        .where(
          and(
            eq(expenseReservations.id, reservationId),
            eq(expenseReservations.userId, userId),
          ),
        )
        .for('update')
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Reserva nao encontrada. Nenhum saldo foi alterado.',
          stateMutated: false,
        });
      }

      if (existing.version !== expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'A reserva foi alterada por outra acao. Atualize antes de desreservar.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toReservationDto(existing),
          },
        });
      }

      const pocket = await lockAccountForUpdate(
        tx,
        userId,
        existing.billsPocketAccountId,
        'billsPocketAccountId',
      );

      await tx
        .delete(expenseReservations)
        .where(
          and(
            eq(expenseReservations.id, reservationId),
            eq(expenseReservations.userId, userId),
          ),
        );

      const currentBalanceCents = await getAccountCurrentBalanceCents(tx, userId, pocket);
      const totalReservedInPocket = await getPocketTotalReservedCents(tx, userId, pocket.id);

      return {
        status: 200,
        body: {
          deleted: true,
          reservationId,
          releasedCents: existing.reservedAmountCents,
          pocketFreeBalanceCents: calculatePocketFreeBalanceCents(
            currentBalanceCents,
            totalReservedInPocket,
          ),
        },
      };
    },
  );
}
