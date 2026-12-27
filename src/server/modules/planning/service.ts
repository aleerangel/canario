import crypto from 'node:crypto';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import type {
  AllocationRuleInput,
  AllocationSuggestionDto,
  AllocationSuggestionsQuery,
  ApplyAllocationsInput,
  ApplyAllocationsResponse,
  BudgetDto,
  BudgetWithProgressDto,
  CreateBudgetInput,
  CreateRecurrenceInput,
  PlanningOverviewResponseDto,
  PlanningQuery,
  RecurrenceDto,
  UpdateBudgetInput,
  UpdateRecurrenceInput,
} from '../../../domain/contracts/planning';
import {
  getMonthBounds,
  getTodayInSaoPaulo,
  getYearMonthFromIsoDate,
  resolvePaidTimestamp,
} from '../../../domain/date';
import { AppError } from '../../../domain/errors';
import { assertPocketFreeBalanceAvailable } from '../../../domain/ledger';
import {
  calculateBudgetTargetCents,
  calculateExpenseCapProgress,
  calculateSavingsGoalProgress,
  MAX_PERCENT_BPS,
  type AllocationRule,
} from '../../../domain/planning';
import type { Database } from '../../db/client';
import {
  executeIdempotentTransaction,
  type DbExecutor,
  type DbTransaction,
  type IdempotentResult,
} from '../../db/idempotency';
import {
  accounts,
  budgets,
  categories,
  creditCardInvoices,
  creditCards,
  expenseReservations,
  recurrences,
  transactions,
  type BudgetRow,
  type RecurrenceRow,
} from '../../db/schema/index';
import { listCategories } from '../categories/service';
import {
  assertPocketCanCoverDebit,
  getAccountCurrentBalanceCents,
  getInvoiceReservedTotalCents,
  getPocketTotalReservedCents,
  getTransactionReservedTotalCents,
  lockAccountsForUpdate,
} from '../wallet/pocket-helpers';
import {
  buildAllocationSuggestionsForRecurrence,
  materializeRecurrenceOccurrencesInTx,
  propagateRecurrenceUpdateInTx,
  removePendingFutureOccurrencesInTx,
} from './helpers';

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)) {
    return result.rows as T[];
  }
  return [];
}

function normalizeAllocationRules(rules: readonly AllocationRuleInput[]): AllocationRule[] {
  return rules.map((rule) => ({
    id: rule.id ?? crypto.randomUUID(),
    label: rule.label,
    targetAccountId: rule.targetAccountId,
    mode: rule.mode,
    value: rule.value,
    linkedRecurrenceId: rule.linkedRecurrenceId ?? null,
  }));
}

async function validateAllocationRulesOwnershipInTx(
  tx: DbTransaction,
  userId: string,
  rules: readonly AllocationRule[],
): Promise<void> {
  if (rules.length === 0) return;

  const accountIds = [...new Set(rules.map((r) => r.targetAccountId))];
  const foundAccounts = await tx
    .select({ id: accounts.id, archivedAt: accounts.archivedAt })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), inArray(accounts.id, accountIds)));

  const activeAccountIds = new Set(
    foundAccounts.filter((a) => !a.archivedAt).map((a) => a.id),
  );
  for (const id of accountIds) {
    if (!activeAccountIds.has(id)) {
      throw new AppError({
        code: 'VALIDATION_ERROR',
        message: 'Conta ou caixinha de destino da regra de distribuicao nao encontrada ou arquivada.',
        stateMutated: false,
        details: {
          fieldErrors: {
            allocationRules: ['Conta ou caixinha de destino invalida ou arquivada.'],
          },
        },
      });
    }
  }

  const linkedRecIds = [
    ...new Set(
      rules.map((r) => r.linkedRecurrenceId).filter((id): id is string => id !== null),
    ),
  ];
  if (linkedRecIds.length > 0) {
    const foundRecs = await tx
      .select({ id: recurrences.id, kind: recurrences.kind })
      .from(recurrences)
      .where(and(eq(recurrences.userId, userId), inArray(recurrences.id, linkedRecIds)));

    const expenseRecIds = new Set(
      foundRecs.filter((r) => r.kind === 'expense').map((r) => r.id),
    );
    for (const id of linkedRecIds) {
      if (!expenseRecIds.has(id)) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message:
            'Recorrencia vinculada a regra de distribuicao deve ser uma despesa recorrente valida.',
          stateMutated: false,
          details: {
            fieldErrors: {
              allocationRules: ['Recorrencia vinculada nao encontrada ou nao e despesa.'],
            },
          },
        });
      }
    }
  }
}

async function validateCategoryForRecurrenceInTx(
  tx: DbTransaction,
  userId: string,
  categoryId: string | null,
  kind: 'income' | 'expense',
): Promise<void> {
  if (!categoryId) return;

  const rows = await tx
    .select({ id: categories.id, type: categories.type, archivedAt: categories.archivedAt })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
    .limit(1);

  const cat = rows[0];
  if (!cat || cat.archivedAt) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Categoria nao encontrada ou arquivada. Nenhum dado foi alterado.',
      stateMutated: false,
      details: { fieldErrors: { categoryId: ['Categoria invalida ou arquivada.'] } },
    });
  }

  if (cat.type !== 'both' && cat.type !== kind) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Tipo da categoria incompativel com a recorrencia. Nenhum dado foi alterado.',
      stateMutated: false,
      details: { fieldErrors: { categoryId: ['Categoria incompativel com o tipo da recorrencia.'] } },
    });
  }
}

async function hydrateRecurrenceDtos(
  executor: DbExecutor,
  userId: string,
  rows: readonly RecurrenceRow[],
  todayIsoDate: string,
): Promise<RecurrenceDto[]> {
  if (rows.length === 0) return [];

  const recIds = rows.map((r) => r.id);
  const accountIds = [
    ...new Set(rows.map((r) => r.accountId).filter((id): id is string => id !== null)),
  ];
  const cardIds = [
    ...new Set(rows.map((r) => r.creditCardId).filter((id): id is string => id !== null)),
  ];
  const categoryIds = [
    ...new Set(rows.map((r) => r.categoryId).filter((id): id is string => id !== null)),
  ];

  const [accountRows, cardRows, categoryRows, pendingStatsRows] = await Promise.all([
    accountIds.length > 0
      ? executor
          .select({ id: accounts.id, name: accounts.name })
          .from(accounts)
          .where(and(eq(accounts.userId, userId), inArray(accounts.id, accountIds)))
      : Promise.resolve([]),
    cardIds.length > 0
      ? executor
          .select({ id: creditCards.id, name: creditCards.name })
          .from(creditCards)
          .where(and(eq(creditCards.userId, userId), inArray(creditCards.id, cardIds)))
      : Promise.resolve([]),
    categoryIds.length > 0
      ? executor
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(and(eq(categories.userId, userId), inArray(categories.id, categoryIds)))
      : Promise.resolve([]),
    executor
      .select({
        recurrenceId: transactions.recurrenceId,
        pendingCount: sql<string>`COUNT(*)`,
        nextDueDate: sql<string | null>`MIN(${transactions.dueDate})`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.recurrenceId, recIds),
          eq(transactions.status, 'pending'),
          gte(transactions.dueDate, todayIsoDate),
        ),
      )
      .groupBy(transactions.recurrenceId),
  ]);

  const accountNames = new Map(accountRows.map((a) => [a.id, a.name]));
  const cardNames = new Map(cardRows.map((c) => [c.id, c.name]));
  const categoryNames = new Map(categoryRows.map((c) => [c.id, c.name]));
  const statsByRecId = new Map(
    pendingStatsRows
      .filter((s) => s.recurrenceId !== null)
      .map((s) => [
        s.recurrenceId!,
        {
          pendingCount: Number(s.pendingCount ?? 0),
          nextDueDate: s.nextDueDate ? String(s.nextDueDate).slice(0, 10) : null,
        },
      ]),
  );

  return rows.map((row) => {
    const stats = statsByRecId.get(row.id);
    return {
      id: row.id,
      kind: row.kind,
      scope: row.scope,
      description: row.description,
      amountCents: row.amountCents,
      frequency: row.frequency,
      expectedDay: row.expectedDay,
      pessimisticDay: row.pessimisticDay,
      startDate: row.startDate,
      endDate: row.endDate,
      accountId: row.accountId,
      accountName: row.accountId ? accountNames.get(row.accountId) ?? null : null,
      creditCardId: row.creditCardId,
      creditCardName: row.creditCardId ? cardNames.get(row.creditCardId) ?? null : null,
      categoryId: row.categoryId,
      categoryName: row.categoryId ? categoryNames.get(row.categoryId) ?? null : null,
      active: row.active,
      allocationRules: Array.isArray(row.allocationRules) ? row.allocationRules : [],
      pendingOccurrencesCount: stats?.pendingCount ?? 0,
      nextDueDate: stats?.nextDueDate ?? null,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

async function hydrateBudgetDtos(
  executor: DbExecutor,
  userId: string,
  rows: readonly BudgetRow[],
): Promise<BudgetDto[]> {
  if (rows.length === 0) return [];

  const categoryIds = [
    ...new Set(rows.map((r) => r.categoryId).filter((id): id is string => id !== null)),
  ];
  const accountIds = [
    ...new Set(rows.map((r) => r.targetAccountId).filter((id): id is string => id !== null)),
  ];

  const [catRows, accRows] = await Promise.all([
    categoryIds.length > 0
      ? executor
          .select({ id: categories.id, name: categories.name, colorToken: categories.colorToken })
          .from(categories)
          .where(and(eq(categories.userId, userId), inArray(categories.id, categoryIds)))
      : Promise.resolve([]),
    accountIds.length > 0
      ? executor
          .select({ id: accounts.id, name: accounts.name })
          .from(accounts)
          .where(and(eq(accounts.userId, userId), inArray(accounts.id, accountIds)))
      : Promise.resolve([]),
  ]);

  const catMap = new Map(catRows.map((c) => [c.id, c]));
  const accMap = new Map(accRows.map((a) => [a.id, a]));

  return rows.map((row) => {
    const cat = row.categoryId ? catMap.get(row.categoryId) : undefined;
    const acc = row.targetAccountId ? accMap.get(row.targetAccountId) : undefined;
    return {
      id: row.id,
      budgetKind: row.budgetKind,
      scope: row.scope,
      categoryId: row.categoryId,
      categoryName: cat?.name ?? null,
      categoryColorToken: cat?.colorToken ?? null,
      targetAccountId: row.targetAccountId,
      targetAccountName: acc?.name ?? null,
      mode: row.mode,
      targetValue: row.targetValue,
      active: row.active,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

interface MonthlyPlanningMetrics {
  expectedIncomeByScope: { all: number; personal: number; business: number };
  expenseByScope: {
    all: { consolidatedCents: number; plannedTotalCents: number };
    personal: { consolidatedCents: number; plannedTotalCents: number };
    business: { consolidatedCents: number; plannedTotalCents: number };
  };
  expenseByCategoryAndScope: Map<string, { consolidatedCents: number; plannedTotalCents: number }>;
  savingsTotalCents: number;
  savingsByAccountId: Map<string, number>;
}

/**
 * Calcula metricas mensais de planejamento em SQL puro (100% somente-leitura, indices SARGable).
 */
async function computeMonthlyPlanningMetrics(
  executor: DbExecutor,
  userId: string,
  targetMonth: string,
): Promise<MonthlyPlanningMetrics> {
  const { startDate, endDate } = getMonthBounds(targetMonth);

  const [incomeResult, expenseResult, savingsResult] = await Promise.all([
    // 1. Receita Mensal Prevista por escopo (BR-002: Consolidado por paid_date + Pendente por due_date)
    executor.execute(sql`
      SELECT
        t.scope::text AS scope,
        COALESCE(SUM(t.amount_cents), 0)::bigint AS total_cents
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.kind = 'income'
        AND t.credit_card_id IS NULL
        AND (
          (t.status = 'paid' AND t.paid_date >= ${startDate}::date AND t.paid_date <= ${endDate}::date)
          OR
          (t.status = 'pending' AND t.due_date >= ${startDate}::date AND t.due_date <= ${endDate}::date)
        )
      GROUP BY t.scope
    `),
    // 2. Despesas liquidas (expense - refund) por escopo e categoria no mes (consolidado e previsto)
    executor.execute(sql`
      SELECT
        t.scope::text AS scope,
        t.category_id::text AS category_id,
        COALESCE(
          SUM(
            CASE
              WHEN t.status = 'paid' AND t.credit_card_id IS NULL
                   AND t.paid_date >= ${startDate}::date AND t.paid_date <= ${endDate}::date
              THEN CASE WHEN t.kind = 'expense' THEN t.amount_cents ELSE -t.amount_cents END
              ELSE 0
            END
          ),
          0
        )::bigint AS consolidated_cents,
        COALESCE(
          SUM(
            CASE
              WHEN t.status = 'pending' AND t.credit_card_id IS NULL
                   AND t.due_date >= ${startDate}::date AND t.due_date <= ${endDate}::date
              THEN CASE WHEN t.kind = 'expense' THEN t.amount_cents ELSE -t.amount_cents END
              WHEN t.credit_card_id IS NOT NULL AND i.due_date >= ${startDate}::date AND i.due_date <= ${endDate}::date
              THEN CASE WHEN t.kind = 'expense' THEN t.amount_cents ELSE -t.amount_cents END
              ELSE 0
            END
          ),
          0
        )::bigint AS pending_or_card_cents
      FROM transactions t
      LEFT JOIN credit_card_invoices i ON i.id = t.invoice_id AND i.user_id = ${userId}::uuid
      WHERE t.user_id = ${userId}::uuid
        AND t.kind IN ('expense', 'refund')
        AND (
          (t.status = 'paid' AND t.credit_card_id IS NULL AND t.paid_date >= ${startDate}::date AND t.paid_date <= ${endDate}::date)
          OR (t.status = 'pending' AND t.credit_card_id IS NULL AND t.due_date >= ${startDate}::date AND t.due_date <= ${endDate}::date)
          OR (t.credit_card_id IS NOT NULL AND i.due_date >= ${startDate}::date AND i.due_date <= ${endDate}::date)
        )
      GROUP BY t.scope, t.category_id
    `),
    // 3. Aportes liquidos mensais em caixinhas de meta / reserva de emergencia (BR-010)
    executor.execute(sql`
      SELECT
        t.account_id::text AS account_id,
        COALESCE(
          SUM(CASE WHEN t.direction = 'in' THEN t.amount_cents ELSE -t.amount_cents END),
          0
        )::bigint AS net_contribution_cents
      FROM transactions t
      INNER JOIN accounts a ON a.id = t.account_id AND a.user_id = ${userId}::uuid
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.paid_date >= ${startDate}::date
        AND t.paid_date <= ${endDate}::date
        AND a.role IN ('goal_pocket', 'emergency_reserve')
        AND t.kind NOT IN ('yield', 'balance_adjustment')
      GROUP BY t.account_id
    `),
  ]);

  const incomeRows = extractRows<{ scope: 'personal' | 'business'; total_cents: string | number }>(
    incomeResult,
  );
  let personalIncome = 0;
  let businessIncome = 0;
  for (const row of incomeRows) {
    if (row.scope === 'personal') personalIncome = Number(row.total_cents);
    if (row.scope === 'business') businessIncome = Number(row.total_cents);
  }
  const expectedIncomeByScope = {
    all: personalIncome + businessIncome,
    personal: personalIncome,
    business: businessIncome,
  };

  const expenseRows = extractRows<{
    scope: 'personal' | 'business';
    category_id: string | null;
    consolidated_cents: string | number;
    pending_or_card_cents: string | number;
  }>(expenseResult);

  const expenseByScope = {
    all: { consolidatedCents: 0, plannedTotalCents: 0 },
    personal: { consolidatedCents: 0, plannedTotalCents: 0 },
    business: { consolidatedCents: 0, plannedTotalCents: 0 },
  };
  const expenseByCategoryAndScope = new Map<
    string,
    { consolidatedCents: number; plannedTotalCents: number }
  >();

  for (const row of expenseRows) {
    const consolidated = Number(row.consolidated_cents);
    const planned = consolidated + Number(row.pending_or_card_cents);

    expenseByScope.all.consolidatedCents += consolidated;
    expenseByScope.all.plannedTotalCents += planned;
    expenseByScope[row.scope].consolidatedCents += consolidated;
    expenseByScope[row.scope].plannedTotalCents += planned;

    if (row.category_id) {
      for (const sc of ['all', row.scope] as const) {
        const key = `${sc}:${row.category_id}`;
        const prev = expenseByCategoryAndScope.get(key) ?? {
          consolidatedCents: 0,
          plannedTotalCents: 0,
        };
        expenseByCategoryAndScope.set(key, {
          consolidatedCents: prev.consolidatedCents + consolidated,
          plannedTotalCents: prev.plannedTotalCents + planned,
        });
      }
    }
  }

  const savingsRows = extractRows<{ account_id: string; net_contribution_cents: string | number }>(
    savingsResult,
  );
  const savingsByAccountId = new Map<string, number>();
  let savingsTotalCents = 0;
  for (const row of savingsRows) {
    const net = Math.max(0, Number(row.net_contribution_cents));
    savingsByAccountId.set(row.account_id, net);
    savingsTotalCents += net;
  }

  return {
    expectedIncomeByScope,
    expenseByScope,
    expenseByCategoryAndScope,
    savingsTotalCents,
    savingsByAccountId,
  };
}

function attachProgressToBudgetDto(
  dto: BudgetDto,
  metrics: MonthlyPlanningMetrics,
): BudgetWithProgressDto {
  const expectedIncomeBaseCents = metrics.expectedIncomeByScope[dto.scope];
  const resolvedTargetCents = calculateBudgetTargetCents({
    mode: dto.mode,
    targetValue: dto.targetValue,
    expectedIncomeCents: expectedIncomeBaseCents,
  });

  if (dto.budgetKind === 'expense_cap') {
    const usage = dto.categoryId
      ? metrics.expenseByCategoryAndScope.get(`${dto.scope}:${dto.categoryId}`) ?? {
          consolidatedCents: 0,
          plannedTotalCents: 0,
        }
      : metrics.expenseByScope[dto.scope];

    const progress = calculateExpenseCapProgress({
      targetCents: resolvedTargetCents,
      consolidatedCents: usage.consolidatedCents,
      plannedTotalCents: usage.plannedTotalCents,
    });

    return {
      ...dto,
      expectedIncomeBaseCents,
      resolvedTargetCents: progress.targetCents,
      consolidatedCents: progress.consolidatedCents,
      plannedTotalCents: progress.plannedTotalCents,
      remainingCents: progress.remainingCents,
      consolidatedPercentBps: progress.consolidatedPercentBps,
      plannedPercentBps: progress.plannedPercentBps,
      status: progress.status,
    };
  }

  const achievedCents = dto.targetAccountId
    ? metrics.savingsByAccountId.get(dto.targetAccountId) ?? 0
    : metrics.savingsTotalCents;

  const progress = calculateSavingsGoalProgress({
    targetCents: resolvedTargetCents,
    achievedCents,
  });

  return {
    ...dto,
    expectedIncomeBaseCents,
    resolvedTargetCents: progress.targetCents,
    consolidatedCents: progress.achievedCents,
    plannedTotalCents: progress.achievedCents,
    remainingCents: progress.remainingCents,
    consolidatedPercentBps: progress.percentBps,
    plannedPercentBps: progress.percentBps,
    status: progress.status,
  };
}

// ============================================================================
// 1. Consulta Consolidada de Planejamento (GET /api/v1/planning — zero escrita)
// ============================================================================

export async function getPlanningOverview(
  db: Database,
  userId: string,
  query: PlanningQuery,
  referenceNow: Date = new Date(),
): Promise<PlanningOverviewResponseDto> {
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);
  const targetMonth = query.month ?? getYearMonthFromIsoDate(todayIsoDate);

  const budgetConditions = [eq(budgets.userId, userId)];
  if (!query.includeInactive) {
    budgetConditions.push(eq(budgets.active, true));
  }
  if (query.scope !== 'all') {
    budgetConditions.push(eq(budgets.scope, query.scope));
  }

  const recurrenceConditions = [eq(recurrences.userId, userId)];
  if (!query.includeInactive) {
    recurrenceConditions.push(eq(recurrences.active, true));
  }
  if (query.scope !== 'all') {
    recurrenceConditions.push(eq(recurrences.scope, query.scope));
  }

  const [categoriesResult, budgetRows, recurrenceRows, metrics] = await Promise.all([
    listCategories(db, userId, {
      scope: query.scope,
      type: 'all',
      includeArchived: query.includeArchivedCategories ?? false,
    }),
    db
      .select()
      .from(budgets)
      .where(and(...budgetConditions))
      .orderBy(asc(budgets.budgetKind), asc(budgets.createdAt), asc(budgets.id)),
    db
      .select()
      .from(recurrences)
      .where(and(...recurrenceConditions))
      .orderBy(asc(recurrences.kind), asc(recurrences.expectedDay), asc(recurrences.description)),
    computeMonthlyPlanningMetrics(db, userId, targetMonth),
  ]);

  const [budgetDtos, recurrenceDtos] = await Promise.all([
    hydrateBudgetDtos(db, userId, budgetRows),
    hydrateRecurrenceDtos(db, userId, recurrenceRows, todayIsoDate),
  ]);

  return {
    month: targetMonth,
    scope: query.scope,
    referenceDate: todayIsoDate,
    expectedIncomeByScope: metrics.expectedIncomeByScope,
    categories: categoriesResult.categories,
    budgets: budgetDtos.map((b) => attachProgressToBudgetDto(b, metrics)),
    recurrences: recurrenceDtos,
  };
}

// ============================================================================
// 2. CRUD de Orcamentos e Metas (BR-010, REQ-011)
// ============================================================================

export async function listBudgets(
  db: Database,
  userId: string,
  month?: string,
  referenceNow: Date = new Date(),
): Promise<{ month: string; budgets: BudgetWithProgressDto[] }> {
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);
  const targetMonth = month ?? getYearMonthFromIsoDate(todayIsoDate);

  const [rows, metrics] = await Promise.all([
    db
      .select()
      .from(budgets)
      .where(eq(budgets.userId, userId))
      .orderBy(asc(budgets.budgetKind), asc(budgets.createdAt), asc(budgets.id)),
    computeMonthlyPlanningMetrics(db, userId, targetMonth),
  ]);

  const dtos = await hydrateBudgetDtos(db, userId, rows);
  return {
    month: targetMonth,
    budgets: dtos.map((b) => attachProgressToBudgetDto(b, metrics)),
  };
}

export async function createBudget(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateBudgetInput,
  now = new Date(),
): Promise<IdempotentResult<{ budget: BudgetDto }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'budgets.create',
      now,
    },
    async (tx) => {
      if (input.categoryId) {
        const catRows = await tx
          .select({ id: categories.id, type: categories.type, archivedAt: categories.archivedAt })
          .from(categories)
          .where(and(eq(categories.id, input.categoryId), eq(categories.userId, userId)))
          .limit(1);
        const cat = catRows[0];
        if (!cat || cat.archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Categoria nao encontrada ou arquivada. Nenhum dado foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { categoryId: ['Categoria invalida ou arquivada.'] } },
          });
        }
        if (cat.type === 'income') {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Teto de despesa exige categoria de despesa ou mista (both).',
            stateMutated: false,
            details: {
              fieldErrors: {
                categoryId: ['Categoria exclusivamente de entrada nao aceita teto de despesa.'],
              },
            },
          });
        }
      }

      if (input.targetAccountId) {
        const accRows = await tx
          .select({ id: accounts.id, role: accounts.role, archivedAt: accounts.archivedAt })
          .from(accounts)
          .where(and(eq(accounts.id, input.targetAccountId), eq(accounts.userId, userId)))
          .limit(1);
        const acc = accRows[0];
        if (!acc || acc.archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Caixinha alvo nao encontrada ou arquivada. Nenhum dado foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { targetAccountId: ['Caixinha alvo invalida ou arquivada.'] } },
          });
        }
        if (acc.role !== 'goal_pocket' && acc.role !== 'emergency_reserve') {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'Meta de dinheiro guardado deve apontar para Caixinha de Meta ou Reserva de Emergencia.',
            stateMutated: false,
            details: {
              fieldErrors: {
                targetAccountId: ['Selecione uma Caixinha de Meta ou Reserva de Emergencia.'],
              },
            },
          });
        }
      }

      const [inserted] = await tx
        .insert(budgets)
        .values({
          userId,
          budgetKind: input.budgetKind,
          scope: input.scope,
          categoryId: input.categoryId ?? null,
          targetAccountId: input.targetAccountId ?? null,
          mode: input.mode,
          targetValue: input.targetValue,
          active: input.active,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const [dto] = await hydrateBudgetDtos(tx, userId, [inserted!]);
      return {
        status: 201,
        body: { budget: dto! },
      };
    },
  );
}

export async function updateBudget(
  db: Database,
  userId: string,
  budgetId: string,
  idempotencyKey: string,
  input: UpdateBudgetInput,
  now = new Date(),
): Promise<IdempotentResult<{ budget: BudgetDto }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'budgets.update',
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(budgets)
        .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Orcamento nao encontrado. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { budgetId: ['Orcamento nao encontrado.'] } },
        });
      }

      if (existing.version !== input.expectedVersion) {
        const [snapshot] = await hydrateBudgetDtos(tx, userId, [existing]);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'Este orcamento foi alterado por outra acao. Revise o estado atual do servidor.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: snapshot,
          },
        });
      }

      const nextMode = input.mode ?? existing.mode;
      const nextTargetValue = input.targetValue ?? existing.targetValue;
      if (nextMode === 'percent_of_expected_income' && nextTargetValue > MAX_PERCENT_BPS) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Percentual do orcamento nao pode exceder 100% (10000 bps).',
          stateMutated: false,
          details: { fieldErrors: { targetValue: ['Percentual maximo e 10000 bps (100%).'] } },
        });
      }

      if (existing.budgetKind === 'expense_cap' && input.targetAccountId) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Teto de despesa nao pode apontar para caixinha alvo.',
          stateMutated: false,
          details: { fieldErrors: { targetAccountId: ['Campo invalido para teto de despesa.'] } },
        });
      }
      if (existing.budgetKind === 'savings_goal' && input.categoryId) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Meta de dinheiro guardado nao pode apontar para categoria.',
          stateMutated: false,
          details: { fieldErrors: { categoryId: ['Campo invalido para meta de dinheiro guardado.'] } },
        });
      }

      if (input.categoryId) {
        const catRows = await tx
          .select({ id: categories.id, type: categories.type, archivedAt: categories.archivedAt })
          .from(categories)
          .where(and(eq(categories.id, input.categoryId), eq(categories.userId, userId)))
          .limit(1);
        const cat = catRows[0];
        if (!cat || cat.archivedAt || cat.type === 'income') {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Categoria invalida para teto de despesa. Nenhum dado foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { categoryId: ['Categoria invalida ou arquivada.'] } },
          });
        }
      }

      if (input.targetAccountId) {
        const accRows = await tx
          .select({ id: accounts.id, role: accounts.role, archivedAt: accounts.archivedAt })
          .from(accounts)
          .where(and(eq(accounts.id, input.targetAccountId), eq(accounts.userId, userId)))
          .limit(1);
        const acc = accRows[0];
        if (
          !acc ||
          acc.archivedAt ||
          (acc.role !== 'goal_pocket' && acc.role !== 'emergency_reserve')
        ) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Caixinha alvo invalida para meta de dinheiro guardado.',
            stateMutated: false,
            details: { fieldErrors: { targetAccountId: ['Caixinha alvo invalida ou arquivada.'] } },
          });
        }
      }

      const patch: Partial<typeof budgets.$inferInsert> = {
        version: existing.version + 1,
        updatedAt: now,
      };
      if (input.scope !== undefined) patch.scope = input.scope;
      if (input.categoryId !== undefined) patch.categoryId = input.categoryId;
      if (input.targetAccountId !== undefined) patch.targetAccountId = input.targetAccountId;
      if (input.mode !== undefined) patch.mode = input.mode;
      if (input.targetValue !== undefined) patch.targetValue = input.targetValue;
      if (input.active !== undefined) patch.active = input.active;

      const [updated] = await tx
        .update(budgets)
        .set(patch)
        .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)))
        .returning();

      const [dto] = await hydrateBudgetDtos(tx, userId, [updated!]);
      return {
        status: 200,
        body: { budget: dto! },
      };
    },
  );
}

export async function deleteBudget(
  db: Database,
  userId: string,
  budgetId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<{ deletedId: string }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'budgets.delete',
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(budgets)
        .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Orcamento nao encontrado. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { budgetId: ['Orcamento nao encontrado.'] } },
        });
      }

      if (existing.version !== expectedVersion) {
        const [snapshot] = await hydrateBudgetDtos(tx, userId, [existing]);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Este orcamento foi alterado por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: snapshot,
          },
        });
      }

      await tx
        .delete(budgets)
        .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)));

      return {
        status: 200,
        body: { deletedId: budgetId },
      };
    },
  );
}

// ============================================================================
// 3. CRUD de Recorrencias com Materializacao >= 60 dias e Propagacao (BR-011)
// ============================================================================

export async function listRecurrences(
  db: Database,
  userId: string,
  referenceNow: Date = new Date(),
): Promise<{ recurrences: RecurrenceDto[] }> {
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);
  const rows = await db
    .select()
    .from(recurrences)
    .where(eq(recurrences.userId, userId))
    .orderBy(asc(recurrences.kind), asc(recurrences.expectedDay), asc(recurrences.description));

  return {
    recurrences: await hydrateRecurrenceDtos(db, userId, rows, todayIsoDate),
  };
}

export async function createRecurrence(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateRecurrenceInput,
  now = new Date(),
): Promise<IdempotentResult<{ recurrence: RecurrenceDto; materializedCount: number }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'recurrences.create',
      now,
    },
    async (tx) => {
      if (input.accountId) {
        const accRows = await tx
          .select({ id: accounts.id, archivedAt: accounts.archivedAt })
          .from(accounts)
          .where(and(eq(accounts.id, input.accountId), eq(accounts.userId, userId)))
          .limit(1);
        if (!accRows[0] || accRows[0].archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta da recorrencia nao encontrada ou arquivada. Nenhum dado foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { accountId: ['Conta invalida ou arquivada.'] } },
          });
        }
      }

      if (input.creditCardId) {
        const cardRows = await tx
          .select({ id: creditCards.id, archivedAt: creditCards.archivedAt })
          .from(creditCards)
          .where(and(eq(creditCards.id, input.creditCardId), eq(creditCards.userId, userId)))
          .limit(1);
        if (!cardRows[0] || cardRows[0].archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Cartao de credito nao encontrado ou arquivado. Nenhum dado foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { creditCardId: ['Cartao invalido ou arquivado.'] } },
          });
        }
      }

      await validateCategoryForRecurrenceInTx(tx, userId, input.categoryId ?? null, input.kind);

      const normalizedRules = normalizeAllocationRules(input.allocationRules);
      await validateAllocationRulesOwnershipInTx(tx, userId, normalizedRules);

      const [inserted] = await tx
        .insert(recurrences)
        .values({
          userId,
          kind: input.kind,
          scope: input.scope,
          description: input.description,
          amountCents: input.amountCents,
          frequency: input.frequency,
          expectedDay: input.expectedDay,
          pessimisticDay: input.kind === 'income' ? (input.pessimisticDay ?? null) : null,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          accountId: input.accountId ?? null,
          creditCardId: input.creditCardId ?? null,
          categoryId: input.categoryId ?? null,
          active: input.active,
          allocationRules: normalizedRules,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const todayIsoDate = getTodayInSaoPaulo(now);
      const { createdCount } = await materializeRecurrenceOccurrencesInTx(tx, {
        userId,
        recurrence: inserted!,
        referenceDate: todayIsoDate,
        windowStartDate: inserted!.startDate,
        now,
      });

      const [dto] = await hydrateRecurrenceDtos(tx, userId, [inserted!], todayIsoDate);

      return {
        status: 201,
        body: {
          recurrence: dto!,
          materializedCount: createdCount,
        },
      };
    },
  );
}

export async function updateRecurrence(
  db: Database,
  userId: string,
  recurrenceId: string,
  idempotencyKey: string,
  input: UpdateRecurrenceInput,
  now = new Date(),
): Promise<
  IdempotentResult<{
    recurrence: RecurrenceDto;
    updatedPendingCount: number;
    removedPendingCount: number;
    createdPendingCount: number;
  }>
> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'recurrences.update',
      now,
    },
    async (tx) => {
      const todayIsoDate = getTodayInSaoPaulo(now);

      const rows = await tx
        .select()
        .from(recurrences)
        .where(and(eq(recurrences.id, recurrenceId), eq(recurrences.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Recorrencia nao encontrada. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { recurrenceId: ['Recorrencia nao encontrada.'] } },
        });
      }

      if (existing.version !== input.expectedVersion) {
        const [snapshot] = await hydrateRecurrenceDtos(tx, userId, [existing], todayIsoDate);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'Esta recorrencia foi alterada por outra acao. Revise o estado atual do servidor.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: snapshot,
          },
        });
      }

      const nextAccountId =
        input.accountId !== undefined ? input.accountId : existing.accountId;
      const nextCardId =
        input.creditCardId !== undefined ? input.creditCardId : existing.creditCardId;
      const nextStartDate = input.startDate ?? existing.startDate;
      const nextEndDate = input.endDate !== undefined ? input.endDate : existing.endDate;

      if ((nextAccountId !== null) === (nextCardId !== null)) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Recorrencia deve apontar para exatamente uma conta ou um cartao de credito.',
          stateMutated: false,
          details: { fieldErrors: { accountId: ['Informe conta ou cartao de credito.'] } },
        });
      }

      if (existing.kind === 'income' && nextCardId !== null) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Receita recorrente nao pode ser vinculada a cartao de credito.',
          stateMutated: false,
          details: { fieldErrors: { creditCardId: ['Receita nao aceita cartao de credito.'] } },
        });
      }

      if (existing.kind === 'expense' && input.pessimisticDay) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Data pessimista aplica-se apenas a receitas recorrentes.',
          stateMutated: false,
          details: { fieldErrors: { pessimisticDay: ['Campo invalido para despesa.'] } },
        });
      }

      if (existing.kind === 'expense' && input.allocationRules && input.allocationRules.length > 0) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Regras de distribuicao aplicam-se apenas a receitas recorrentes.',
          stateMutated: false,
          details: { fieldErrors: { allocationRules: ['Campo invalido para despesa.'] } },
        });
      }

      if (nextEndDate !== null && nextEndDate < nextStartDate) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Data de termino deve ser maior ou igual a data de inicio.',
          stateMutated: false,
          details: { fieldErrors: { endDate: ['Data de termino anterior ao inicio.'] } },
        });
      }

      if (nextAccountId) {
        const accRows = await tx
          .select({ id: accounts.id, archivedAt: accounts.archivedAt })
          .from(accounts)
          .where(and(eq(accounts.id, nextAccountId), eq(accounts.userId, userId)))
          .limit(1);
        if (!accRows[0] || accRows[0].archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta da recorrencia nao encontrada ou arquivada.',
            stateMutated: false,
            details: { fieldErrors: { accountId: ['Conta invalida ou arquivada.'] } },
          });
        }
      }

      if (nextCardId) {
        const cardRows = await tx
          .select({ id: creditCards.id, archivedAt: creditCards.archivedAt })
          .from(creditCards)
          .where(and(eq(creditCards.id, nextCardId), eq(creditCards.userId, userId)))
          .limit(1);
        if (!cardRows[0] || cardRows[0].archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Cartao de credito da recorrencia nao encontrado ou arquivado.',
            stateMutated: false,
            details: { fieldErrors: { creditCardId: ['Cartao invalido ou arquivado.'] } },
          });
        }
      }

      if (input.categoryId !== undefined) {
        await validateCategoryForRecurrenceInTx(tx, userId, input.categoryId, existing.kind);
      }

      const normalizedRules =
        input.allocationRules !== undefined
          ? normalizeAllocationRules(input.allocationRules)
          : undefined;
      if (normalizedRules) {
        await validateAllocationRulesOwnershipInTx(tx, userId, normalizedRules);
      }

      const patch: Partial<typeof recurrences.$inferInsert> = {
        version: existing.version + 1,
        updatedAt: now,
      };
      if (input.scope !== undefined) patch.scope = input.scope;
      if (input.description !== undefined) patch.description = input.description;
      if (input.amountCents !== undefined) patch.amountCents = input.amountCents;
      if (input.frequency !== undefined) patch.frequency = input.frequency;
      if (input.expectedDay !== undefined) patch.expectedDay = input.expectedDay;
      if (input.pessimisticDay !== undefined) patch.pessimisticDay = input.pessimisticDay;
      if (input.startDate !== undefined) patch.startDate = input.startDate;
      if (input.endDate !== undefined) patch.endDate = input.endDate;
      if (input.accountId !== undefined) patch.accountId = input.accountId;
      if (input.creditCardId !== undefined) patch.creditCardId = input.creditCardId;
      if (input.categoryId !== undefined) patch.categoryId = input.categoryId;
      if (input.active !== undefined) patch.active = input.active;
      if (normalizedRules !== undefined) patch.allocationRules = normalizedRules;

      const [updated] = await tx
        .update(recurrences)
        .set(patch)
        .where(and(eq(recurrences.id, recurrenceId), eq(recurrences.userId, userId)))
        .returning();

      const propagation = await propagateRecurrenceUpdateInTx(tx, {
        userId,
        recurrence: updated!,
        todayIsoDate,
        now,
      });

      const [dto] = await hydrateRecurrenceDtos(tx, userId, [updated!], todayIsoDate);

      return {
        status: 200,
        body: {
          recurrence: dto!,
          ...propagation,
        },
      };
    },
  );
}

export async function deleteRecurrence(
  db: Database,
  userId: string,
  recurrenceId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<{ deletedId: string; removedPendingCount: number }>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'recurrences.delete',
      now,
    },
    async (tx) => {
      const todayIsoDate = getTodayInSaoPaulo(now);

      const rows = await tx
        .select()
        .from(recurrences)
        .where(and(eq(recurrences.id, recurrenceId), eq(recurrences.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Recorrencia nao encontrada. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { recurrenceId: ['Recorrencia nao encontrada.'] } },
        });
      }

      if (existing.version !== expectedVersion) {
        const [snapshot] = await hydrateRecurrenceDtos(tx, userId, [existing], todayIsoDate);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Esta recorrencia foi alterada por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: snapshot,
          },
        });
      }

      // BR-011: remove apenas lancamentos futuros pendentes, preservando 100% do historico pago (ON DELETE SET NULL).
      const { removedCount } = await removePendingFutureOccurrencesInTx(tx, {
        userId,
        recurrenceId,
        fromIsoDate: todayIsoDate,
        todayIsoDate,
        now,
      });

      await tx
        .delete(recurrences)
        .where(and(eq(recurrences.id, recurrenceId), eq(recurrences.userId, userId)));

      return {
        status: 200,
        body: {
          deletedId: recurrenceId,
          removedPendingCount: removedCount,
        },
      };
    },
  );
}

// ============================================================================
// 4. Sugestoes e Execucao Atomica de Distribuicao (REQ-010, UX-FLOW-001, DB-TX-001)
// ============================================================================

export async function getRecurrenceAllocationSuggestions(
  db: Database,
  userId: string,
  recurrenceId: string,
  query: AllocationSuggestionsQuery,
  referenceNow: Date = new Date(),
): Promise<{
  recurrenceId: string;
  receivedAmountCents: number;
  sourceAccountId: string | null;
  suggestions: AllocationSuggestionDto[];
}> {
  const rows = await db
    .select()
    .from(recurrences)
    .where(and(eq(recurrences.id, recurrenceId), eq(recurrences.userId, userId)))
    .limit(1);

  const rec = rows[0];
  if (!rec) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Recorrencia nao encontrada.',
      stateMutated: false,
      details: { fieldErrors: { recurrenceId: ['Recorrencia nao encontrada.'] } },
    });
  }

  const receivedAmountCents = query.amountCents ?? rec.amountCents;
  const sourceAccountId = query.sourceAccountId ?? rec.accountId;
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);

  const suggestions = await buildAllocationSuggestionsForRecurrence(db, {
    userId,
    rules: Array.isArray(rec.allocationRules) ? rec.allocationRules : [],
    receivedAmountCents,
    sourceAccountId,
    todayIsoDate,
  });

  return {
    recurrenceId: rec.id,
    receivedAmountCents,
    sourceAccountId,
    suggestions,
  };
}

/**
 * Executa todas as transferencias e reservas sugeridas da folha de distribuicao em 1 unica transacao ACID (DB-TX-001 item 8).
 */
export async function applyRecurrenceAllocations(
  db: Database,
  userId: string,
  recurrenceId: string,
  idempotencyKey: string,
  input: ApplyAllocationsInput,
  now = new Date(),
): Promise<IdempotentResult<ApplyAllocationsResponse>> {
  return executeIdempotentTransaction(
    db,
    {
      userId,
      idempotencyKey,
      operationType: 'recurrences.apply_allocations',
      now,
    },
    async (tx) => {
      const recRows = await tx
        .select({ id: recurrences.id, description: recurrences.description, scope: recurrences.scope })
        .from(recurrences)
        .where(and(eq(recurrences.id, recurrenceId), eq(recurrences.userId, userId)))
        .limit(1);

      const rec = recRows[0];
      if (!rec) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Recorrencia nao encontrada. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { recurrenceId: ['Recorrencia nao encontrada.'] } },
        });
      }

      const allAccountIds = [
        input.sourceAccountId,
        ...input.items.map((item) => item.targetAccountId),
      ];
      const lockedAccounts = await lockAccountsForUpdate(tx, userId, allAccountIds);

      const sourceAccount = lockedAccounts.get(input.sourceAccountId);
      if (!sourceAccount || sourceAccount.archivedAt) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Conta de origem nao encontrada ou arquivada. Nenhum saldo foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { sourceAccountId: ['Conta de origem invalida.'] } },
        });
      }

      let totalAllocatedCents = 0;
      for (const item of input.items) {
        if (item.targetAccountId === input.sourceAccountId) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta de destino deve ser diferente da conta de origem. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { items: ['Conta de destino igual a conta de origem.'] } },
          });
        }

        const targetAccount = lockedAccounts.get(item.targetAccountId);
        if (!targetAccount || targetAccount.archivedAt) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Conta ou caixinha de destino nao encontrada ou arquivada. Nenhum saldo foi alterado.',
            stateMutated: false,
            details: { fieldErrors: { items: ['Conta de destino invalida ou arquivada.'] } },
          });
        }

        if ((item.reserveTransactionId || item.reserveInvoiceId) && targetAccount.role !== 'bills_pocket') {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'Reserva automatica na distribuicao exige que a conta de destino seja uma Caixinha de Contas (bills_pocket). Nenhum saldo foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                items: ['Reserva exige destino do tipo Caixinha de Contas.'],
              },
            },
          });
        }

        totalAllocatedCents += item.amountCents;
      }

      // Garante BR-004 caso a conta de origem seja uma bills_pocket
      await assertPocketCanCoverDebit(
        tx,
        userId,
        sourceAccount,
        totalAllocatedCents,
        'aplicar distribuicao de entrada',
      );

      const effectiveDate = input.date ?? getTodayInSaoPaulo(now);
      const { paidAt, paidDate } = resolvePaidTimestamp(effectiveDate, now);

      const createdTransfers: ApplyAllocationsResponse['transfers'] = [];

      for (const item of input.items) {
        const targetAccount = lockedAccounts.get(item.targetAccountId)!;
        const transferGroupId = crypto.randomUUID();
        const description =
          item.description ?? `Distribuicao (${rec.description}) -> ${targetAccount.name}`;

        // Perna de saida (sourceAccount) e perna de entrada (targetAccount) — BR-003
        await tx.insert(transactions).values([
          {
            userId,
            kind: 'transfer',
            direction: 'out',
            scope: rec.scope,
            status: 'paid',
            amountCents: item.amountCents,
            description,
            notes: null,
            dueDate: paidDate,
            pessimisticDueDate: null,
            paidAt,
            paidDate,
            accountId: sourceAccount.id,
            creditCardId: null,
            invoiceId: null,
            categoryId: null,
            transferGroupId,
            version: 1,
            createdAt: now,
            updatedAt: now,
          },
          {
            userId,
            kind: 'transfer',
            direction: 'in',
            scope: rec.scope,
            status: 'paid',
            amountCents: item.amountCents,
            description,
            notes: null,
            dueDate: paidDate,
            pessimisticDueDate: null,
            paidAt,
            paidDate,
            accountId: targetAccount.id,
            creditCardId: null,
            invoiceId: null,
            categoryId: null,
            transferGroupId,
            version: 1,
            createdAt: now,
            updatedAt: now,
          },
        ]);

        let reservationId: string | null = null;

        if (item.reserveTransactionId) {
          const txRows = await tx
            .select()
            .from(transactions)
            .where(
              and(
                eq(transactions.id, item.reserveTransactionId),
                eq(transactions.userId, userId),
              ),
            )
            .for('update')
            .limit(1);

          const targetTx = txRows[0];
          if (!targetTx || targetTx.kind !== 'expense' || targetTx.status !== 'pending') {
            throw new AppError({
              code: 'VALIDATION_ERROR',
              message:
                'Lancamento indicado para reserva nao e uma despesa pendente valida. Nenhum saldo foi alterado.',
              stateMutated: false,
              details: { fieldErrors: { items: ['Despesa para reserva invalida.'] } },
            });
          }

          const currentTxReserved = await getTransactionReservedTotalCents(tx, userId, targetTx.id);
          const uncoveredCents = Math.max(0, targetTx.amountCents - currentTxReserved);
          const toReserveCents = Math.min(item.amountCents, uncoveredCents);

          if (toReserveCents > 0) {
            const pocketBalance = await getAccountCurrentBalanceCents(tx, userId, targetAccount);
            const pocketReserved = await getPocketTotalReservedCents(tx, userId, targetAccount.id);
            assertPocketFreeBalanceAvailable({
              currentBalanceCents: pocketBalance,
              totalReservedCents: pocketReserved,
              requestedCents: toReserveCents,
              actionLabel: 'reservar despesa na distribuicao',
            });

            const existingResRows = await tx
              .select()
              .from(expenseReservations)
              .where(
                and(
                  eq(expenseReservations.userId, userId),
                  eq(expenseReservations.billsPocketAccountId, targetAccount.id),
                  eq(expenseReservations.transactionId, targetTx.id),
                ),
              )
              .limit(1);

            if (existingResRows[0]) {
              const [updatedRes] = await tx
                .update(expenseReservations)
                .set({
                  reservedAmountCents: existingResRows[0].reservedAmountCents + toReserveCents,
                  version: existingResRows[0].version + 1,
                  updatedAt: now,
                })
                .where(
                  and(
                    eq(expenseReservations.id, existingResRows[0].id),
                    eq(expenseReservations.userId, userId),
                  ),
                )
                .returning();
              reservationId = updatedRes!.id;
            } else {
              const [insertedRes] = await tx
                .insert(expenseReservations)
                .values({
                  userId,
                  billsPocketAccountId: targetAccount.id,
                  transactionId: targetTx.id,
                  invoiceId: null,
                  reservedAmountCents: toReserveCents,
                  version: 1,
                  createdAt: now,
                  updatedAt: now,
                })
                .returning();
              reservationId = insertedRes!.id;
            }
          }
        } else if (item.reserveInvoiceId) {
          const invRows = await tx
            .select()
            .from(creditCardInvoices)
            .where(
              and(
                eq(creditCardInvoices.id, item.reserveInvoiceId),
                eq(creditCardInvoices.userId, userId),
              ),
            )
            .for('update')
            .limit(1);

          const inv = invRows[0];
          if (!inv || inv.status === 'paid') {
            throw new AppError({
              code: 'VALIDATION_ERROR',
              message: 'Fatura indicada para reserva nao encontrada ou ja quitada. Nenhum saldo foi alterado.',
              stateMutated: false,
              details: { fieldErrors: { items: ['Fatura para reserva invalida.'] } },
            });
          }

          const currentInvReserved = await getInvoiceReservedTotalCents(tx, userId, inv.id);
          const pocketBalance = await getAccountCurrentBalanceCents(tx, userId, targetAccount);
          const pocketReserved = await getPocketTotalReservedCents(tx, userId, targetAccount.id);
          assertPocketFreeBalanceAvailable({
            currentBalanceCents: pocketBalance,
            totalReservedCents: pocketReserved,
            requestedCents: item.amountCents,
            actionLabel: 'reservar fatura na distribuicao',
          });

          const existingResRows = await tx
            .select()
            .from(expenseReservations)
            .where(
              and(
                eq(expenseReservations.userId, userId),
                eq(expenseReservations.billsPocketAccountId, targetAccount.id),
                eq(expenseReservations.invoiceId, inv.id),
              ),
            )
            .limit(1);

          if (existingResRows[0]) {
            const [updatedRes] = await tx
              .update(expenseReservations)
              .set({
                reservedAmountCents: existingResRows[0].reservedAmountCents + item.amountCents,
                version: existingResRows[0].version + 1,
                updatedAt: now,
              })
              .where(
                and(
                  eq(expenseReservations.id, existingResRows[0].id),
                  eq(expenseReservations.userId, userId),
                ),
              )
              .returning();
            reservationId = updatedRes!.id;
          } else {
            const [insertedRes] = await tx
              .insert(expenseReservations)
              .values({
                userId,
                billsPocketAccountId: targetAccount.id,
                transactionId: null,
                invoiceId: inv.id,
                reservedAmountCents: item.amountCents,
                version: 1,
                createdAt: now,
                updatedAt: now,
              })
              .returning();
            reservationId = insertedRes!.id;
          }
          void currentInvReserved;
        }

        createdTransfers.push({
          transferGroupId,
          targetAccountId: targetAccount.id,
          amountCents: item.amountCents,
          reservationId,
        });
      }

      return {
        status: 201,
        body: {
          recurrenceId: rec.id,
          sourceAccountId: sourceAccount.id,
          date: paidDate,
          totalAllocatedCents,
          transfers: createdTransfers,
        },
      };
    },
  );
}
