import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  getDaysInMonth,
  isValidIsoDate,
} from './date';
import { AppError } from './errors';

export const RECURRENCE_KINDS = ['income', 'expense'] as const;
export type RecurrenceKind = (typeof RECURRENCE_KINDS)[number];

export const RECURRENCE_FREQUENCIES = ['monthly', 'yearly'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const BUDGET_KINDS = ['expense_cap', 'savings_goal'] as const;
export type BudgetKind = (typeof BUDGET_KINDS)[number];

export const BUDGET_SCOPES = ['all', 'personal', 'business'] as const;
export type BudgetScope = (typeof BUDGET_SCOPES)[number];

export const BUDGET_MODES = ['fixed_cents', 'percent_of_expected_income'] as const;
export type BudgetMode = (typeof BUDGET_MODES)[number];

export const ALLOCATION_RULE_MODES = ['fixed_cents', 'percent'] as const;
export type AllocationRuleMode = (typeof ALLOCATION_RULE_MODES)[number];

export const EXPENSE_CAP_STATUSES = ['ok', 'warning', 'exceeded'] as const;
export type ExpenseCapStatus = (typeof EXPENSE_CAP_STATUSES)[number];

export const SAVINGS_GOAL_STATUSES = ['behind', 'on_track', 'achieved'] as const;
export type SavingsGoalStatus = (typeof SAVINGS_GOAL_STATUSES)[number];

export const RECURRENCE_HORIZON_DAYS = 60 as const;
export const EXPENSE_CAP_WARNING_THRESHOLD_BPS = 8_000 as const;
export const MAX_PERCENT_BPS = 10_000 as const;

export interface AllocationRule {
  id: string;
  label: string;
  targetAccountId: string;
  mode: AllocationRuleMode;
  value: number;
  linkedRecurrenceId: string | null;
}

export interface PlannedOccurrence {
  /** Data canonica de identificacao da ocorrencia (usada na chave unica recurrence_id + recurrence_occurrence_date). */
  occurrenceDate: string;
  /** Data de vencimento efetiva da ocorrencia (mesmo valor de occurrenceDate na materializacao inicial). */
  dueDate: string;
  /** Data pessimista para receitas recorrentes (BR-005, REQ-010); null para despesas ou quando nao configurada. */
  pessimisticDueDate: string | null;
}

export function buildClampedIsoDate(year: number, month: number, day: number): string {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Ano ou mes invalido para calculo de data recorrente.',
      stateMutated: false,
    });
  }
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Dia do mes deve estar entre 1 e 31.',
      stateMutated: false,
    });
  }

  const maxDay = getDaysInMonth(year, month);
  const clampedDay = Math.min(day, maxDay);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function resolvePessimisticDueDate(params: {
  dueDate: string;
  expectedDay: number;
  pessimisticDay: number | null;
}): string | null {
  const { dueDate, expectedDay, pessimisticDay } = params;
  if (pessimisticDay === null) {
    return null;
  }

  if (!isValidIsoDate(dueDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Data de vencimento invalida para calculo da data pessimista.',
      stateMutated: false,
    });
  }

  const [yearStr, monthStr] = dueDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  if (pessimisticDay >= expectedDay) {
    return buildClampedIsoDate(year, month, pessimisticDay);
  }

  // Quando o dia pessimista e numericamente menor que expectedDay (ex.: previsto dia 28, pessimista dia 5),
  // o atraso cruza para o mes seguinte, garantindo pessimisticDueDate >= dueDate.
  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return buildClampedIsoDate(nextMonthYear, nextMonth, pessimisticDay);
}

/**
 * Calcula a data limite do horizonte de materializacao garantindo no minimo 60 dias e 2 meses a frente (BR-011).
 */
export function resolveRecurrenceHorizonEndDate(
  referenceDate: string,
  horizonDays: number = RECURRENCE_HORIZON_DAYS,
): string {
  const effectiveDays = Math.max(RECURRENCE_HORIZON_DAYS, horizonDays);
  const byDays = addDaysToIsoDate(referenceDate, effectiveDays);
  const byMonths = addMonthsToIsoDate(referenceDate, 2);
  return byDays >= byMonths ? byDays : byMonths;
}

/**
 * Gera todas as ocorrencias de uma recorrencia dentro da janela [windowStartDate, horizonEndDate],
 * respeitando startDate, endDate, frequencia (monthly/yearly) e dias 29/30/31 (BR-011).
 */
export function generateRecurrenceOccurrences(params: {
  kind: RecurrenceKind;
  frequency: RecurrenceFrequency;
  expectedDay: number;
  pessimisticDay: number | null;
  startDate: string;
  endDate: string | null;
  referenceDate: string;
  windowStartDate?: string;
  horizonDays?: number;
}): PlannedOccurrence[] {
  const {
    kind,
    frequency,
    expectedDay,
    pessimisticDay,
    startDate,
    endDate,
    referenceDate,
    horizonDays = RECURRENCE_HORIZON_DAYS,
  } = params;

  if (!isValidIsoDate(startDate) || !isValidIsoDate(referenceDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Datas invalidas para materializacao de recorrencia.',
      stateMutated: false,
    });
  }
  if (endDate !== null && !isValidIsoDate(endDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Data de termino invalida para recorrencia.',
      stateMutated: false,
    });
  }
  if (endDate !== null && endDate < startDate) {
    return [];
  }

  const horizonEndDate = resolveRecurrenceHorizonEndDate(referenceDate, horizonDays);
  const effectiveEnd = endDate !== null && endDate < horizonEndDate ? endDate : horizonEndDate;
  const effectiveStart =
    params.windowStartDate && params.windowStartDate > startDate
      ? params.windowStartDate
      : startDate;

  if (effectiveStart > effectiveEnd) {
    return [];
  }

  const [startYearStr, startMonthStr] = startDate.split('-');
  const startYear = Number(startYearStr);
  const startMonth = Number(startMonthStr);

  const [endYearStr, endMonthStr] = effectiveEnd.split('-');
  const endYear = Number(endYearStr);
  const endMonth = Number(endMonthStr);

  const occurrences: PlannedOccurrence[] = [];

  if (frequency === 'monthly') {
    const [winStartYearStr, winStartMonthStr] = effectiveStart.split('-');
    let cursorYear = Number(winStartYearStr);
    let cursorMonth = Number(winStartMonthStr);

    while (cursorYear < endYear || (cursorYear === endYear && cursorMonth <= endMonth)) {
      const occDate = buildClampedIsoDate(cursorYear, cursorMonth, expectedDay);
      if (occDate >= effectiveStart && occDate <= effectiveEnd) {
        occurrences.push({
          occurrenceDate: occDate,
          dueDate: occDate,
          pessimisticDueDate:
            kind === 'income'
              ? resolvePessimisticDueDate({
                  dueDate: occDate,
                  expectedDay,
                  pessimisticDay,
                })
              : null,
        });
      }

      if (cursorMonth === 12) {
        cursorYear += 1;
        cursorMonth = 1;
      } else {
        cursorMonth += 1;
      }
    }
  } else {
    // yearly: repete sempre no mesmo mes de startDate com expectedDay (clamped para fev 28/29)
    const [winStartYearStr] = effectiveStart.split('-');
    const firstYear = Math.max(startYear, Number(winStartYearStr));
    for (let year = firstYear; year <= endYear; year += 1) {
      const occDate = buildClampedIsoDate(year, startMonth, expectedDay);
      if (occDate >= effectiveStart && occDate <= effectiveEnd) {
        occurrences.push({
          occurrenceDate: occDate,
          dueDate: occDate,
          pessimisticDueDate:
            kind === 'income'
              ? resolvePessimisticDueDate({
                  dueDate: occDate,
                  expectedDay,
                  pessimisticDay,
                })
              : null,
        });
      }
    }
  }

  return occurrences;
}

/**
 * Recalcula dueDate e pessimisticDueDate para um lancamento pendente ja materializado quando
 * expectedDay ou pessimisticDay da recorrencia sao alterados, preservando o mes da ocorrencia.
 */
export function recalculateOccurrenceDueDates(params: {
  occurrenceDate: string;
  kind: RecurrenceKind;
  expectedDay: number;
  pessimisticDay: number | null;
}): { dueDate: string; pessimisticDueDate: string | null } {
  const [yearStr, monthStr] = params.occurrenceDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const dueDate = buildClampedIsoDate(year, month, params.expectedDay);
  const pessimisticDueDate =
    params.kind === 'income'
      ? resolvePessimisticDueDate({
          dueDate,
          expectedDay: params.expectedDay,
          pessimisticDay: params.pessimisticDay,
        })
      : null;

  return { dueDate, pessimisticDueDate };
}

/**
 * Resolve o valor-alvo em centavos de um teto de despesa ou meta de dinheiro guardado (BR-010).
 * Quando mode = 'percent_of_expected_income', targetValue e expresso em basis points (10000 = 100%).
 */
export function calculateBudgetTargetCents(params: {
  mode: BudgetMode;
  targetValue: number;
  expectedIncomeCents: number;
}): number {
  const { mode, targetValue, expectedIncomeCents } = params;
  if (!Number.isInteger(targetValue) || targetValue <= 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Valor-alvo do orcamento deve ser maior que zero.',
      stateMutated: false,
    });
  }

  if (mode === 'fixed_cents') {
    return targetValue;
  }

  if (targetValue > MAX_PERCENT_BPS) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Percentual do orcamento nao pode exceder 100% (10000 bps).',
      stateMutated: false,
    });
  }

  if (expectedIncomeCents <= 0) {
    return 0;
  }

  return Math.round((expectedIncomeCents * targetValue) / MAX_PERCENT_BPS);
}

export interface ExpenseCapProgress {
  targetCents: number;
  consolidatedCents: number;
  plannedTotalCents: number;
  remainingCents: number;
  consolidatedPercentBps: number;
  plannedPercentBps: number;
  status: ExpenseCapStatus;
}

export function calculateExpenseCapProgress(params: {
  targetCents: number;
  consolidatedCents: number;
  plannedTotalCents: number;
}): ExpenseCapProgress {
  const targetCents = Math.max(0, params.targetCents);
  const consolidatedCents = Math.max(0, params.consolidatedCents);
  const plannedTotalCents = Math.max(0, params.plannedTotalCents);
  const remainingCents = targetCents - plannedTotalCents;

  const consolidatedPercentBps =
    targetCents > 0 ? Math.round((consolidatedCents / targetCents) * MAX_PERCENT_BPS) : 0;
  const plannedPercentBps =
    targetCents > 0 ? Math.round((plannedTotalCents / targetCents) * MAX_PERCENT_BPS) : 0;

  let status: ExpenseCapStatus = 'ok';
  if (targetCents > 0) {
    if (plannedTotalCents > targetCents) {
      status = 'exceeded';
    } else if (plannedPercentBps >= EXPENSE_CAP_WARNING_THRESHOLD_BPS) {
      status = 'warning';
    }
  } else if (plannedTotalCents > 0) {
    status = 'exceeded';
  }

  return {
    targetCents,
    consolidatedCents,
    plannedTotalCents,
    remainingCents,
    consolidatedPercentBps,
    plannedPercentBps,
    status,
  };
}

export interface SavingsGoalProgress {
  targetCents: number;
  achievedCents: number;
  remainingCents: number;
  percentBps: number;
  status: SavingsGoalStatus;
}

export function calculateSavingsGoalProgress(params: {
  targetCents: number;
  achievedCents: number;
}): SavingsGoalProgress {
  const targetCents = Math.max(0, params.targetCents);
  const achievedCents = Math.max(0, params.achievedCents);
  const remainingCents = Math.max(0, targetCents - achievedCents);
  const percentBps =
    targetCents > 0 ? Math.round((achievedCents / targetCents) * MAX_PERCENT_BPS) : 0;

  let status: SavingsGoalStatus = 'behind';
  if (targetCents > 0 && achievedCents >= targetCents) {
    status = 'achieved';
  } else if (percentBps >= 5_000) {
    status = 'on_track';
  }

  return {
    targetCents,
    achievedCents,
    remainingCents,
    percentBps,
    status,
  };
}

export interface ActiveSavingsGoalInput {
  mode: BudgetMode;
  targetValue: number;
  targetAccountId: string | null;
}

export interface AggregatedSavingsGoalProgress {
  targetCents: number;
  achievedCents: number;
  percentBps: number;
}

/**
 * Consolida multiplas metas ativas de dinheiro guardado (BR-010) para o resumo mensal do Painel,
 * respeitando targetAccountId e evitando dupla contagem de aportes quando ha meta global + especifica
 * ou multiplas metas apontando para a mesma caixinha.
 */
export function aggregateSavingsGoalsProgress(params: {
  goals: readonly ActiveSavingsGoalInput[];
  expectedIncomeCents: number;
  savingsTotalCents: number;
  savingsByAccountId: ReadonlyMap<string, number>;
}): AggregatedSavingsGoalProgress | undefined {
  let totalTargetCents = 0;
  let hasGlobalGoal = false;
  const targetedAccountIds = new Set<string>();

  for (const goal of params.goals) {
    const resolvedTargetCents = calculateBudgetTargetCents({
      mode: goal.mode,
      targetValue: goal.targetValue,
      expectedIncomeCents: params.expectedIncomeCents,
    });

    if (resolvedTargetCents <= 0) {
      continue;
    }

    totalTargetCents += resolvedTargetCents;
    if (goal.targetAccountId === null) {
      hasGlobalGoal = true;
    } else {
      targetedAccountIds.add(goal.targetAccountId);
    }
  }

  if (totalTargetCents <= 0) {
    return undefined;
  }

  let achievedCents = 0;
  if (hasGlobalGoal) {
    achievedCents = Math.max(0, params.savingsTotalCents);
  } else {
    for (const accountId of targetedAccountIds) {
      achievedCents += Math.max(0, params.savingsByAccountId.get(accountId) ?? 0);
    }
  }

  const progress = calculateSavingsGoalProgress({
    targetCents: totalTargetCents,
    achievedCents,
  });

  return {
    targetCents: progress.targetCents,
    achievedCents: progress.achievedCents,
    percentBps: progress.percentBps,
  };
}

export interface ComputedAllocationItem {
  ruleId: string;
  label: string;
  targetAccountId: string;
  mode: AllocationRuleMode;
  ruleValue: number;
  suggestedAmountCents: number;
  linkedRecurrenceId: string | null;
}

export interface ComputedAllocationPlan {
  receivedAmountCents: number;
  items: ComputedAllocationItem[];
  totalSuggestedCents: number;
  remainingAfterAllocationCents: number;
  exceedsReceivedAmount: boolean;
}

/**
 * Calcula sugestoes de distribuicao a partir de uma entrada recebida e das allocation_rules da recorrencia (BR-010, UX-FLOW-001).
 */
export function calculateAllocationPlan(params: {
  receivedAmountCents: number;
  rules: readonly AllocationRule[];
}): ComputedAllocationPlan {
  const { receivedAmountCents, rules } = params;
  if (!Number.isInteger(receivedAmountCents) || receivedAmountCents <= 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Valor recebido deve ser positivo em centavos para calcular distribuicao.',
      stateMutated: false,
    });
  }

  const items: ComputedAllocationItem[] = [];
  let totalSuggestedCents = 0;

  for (const rule of rules) {
    const suggestedAmountCents =
      rule.mode === 'fixed_cents'
        ? rule.value
        : Math.round((receivedAmountCents * rule.value) / MAX_PERCENT_BPS);

    if (suggestedAmountCents <= 0) {
      continue;
    }

    totalSuggestedCents += suggestedAmountCents;
    items.push({
      ruleId: rule.id,
      label: rule.label,
      targetAccountId: rule.targetAccountId,
      mode: rule.mode,
      ruleValue: rule.value,
      suggestedAmountCents,
      linkedRecurrenceId: rule.linkedRecurrenceId,
    });
  }

  const remainingAfterAllocationCents = receivedAmountCents - totalSuggestedCents;

  return {
    receivedAmountCents,
    items,
    totalSuggestedCents,
    remainingAfterAllocationCents,
    exceedsReceivedAmount: totalSuggestedCents > receivedAmountCents,
  };
}
