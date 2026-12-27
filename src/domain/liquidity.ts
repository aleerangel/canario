import { addDaysToIsoDate, isValidIsoDate } from './date';
import { AppError } from './errors';
import { assertNonNegativeCents, assertPositiveCents, assertValidCents } from './money';

export const FREE_TO_SPEND_HORIZON_DAYS = 60 as const;

export interface PendingExpenseFlowItem {
  id?: string;
  label: string;
  dueDate: string;
  amountCents: number;
  reservedCents?: number;
}

export interface PendingIncomeFlowItem {
  id?: string;
  label: string;
  dueDate: string;
  pessimisticDueDate?: string | null;
  amountCents: number;
  /**
   * Vendas a prazo (fiados) em aberto nunca entram no Livre para Gastar (BR-005).
   */
  isFiado?: boolean;
}

export interface FreeToSpendInput {
  operationalTotalCents: number;
  todayIsoDate: string;
  horizonDays?: number;
  pendingExpenses: readonly PendingExpenseFlowItem[];
  pendingIncomes: readonly PendingIncomeFlowItem[];
}

export interface FreeToSpendCurvePoint {
  date: string;
  balanceCents: number;
}

export interface FreeToSpendResult {
  freeCents: number;
  deficitCents: number;
  bottleneckDate?: string;
  bottleneckLabel?: string;
  operationalTotalCents: number;
  upcomingUncoveredCents: number;
  curve60d: FreeToSpendCurvePoint[];
}

interface NormalizedExpenseEvent {
  label: string;
  dueDate: string;
  uncoveredCents: number;
}

interface DaySimulationRecord {
  date: string;
  hadExpenses: boolean;
  valleyAfterExpenses: number;
  endOfDayBalance: number;
}

function assertValidFlowDate(isoDate: string, fieldName: string): void {
  if (!isValidIsoDate(isoDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: `Data invalida em ${fieldName}: deve estar no formato YYYY-MM-DD.`,
      stateMutated: false,
    });
  }
}

/**
 * Motor puro do calculo "Livre para Gastar" (BR-005):
 * - Parte do saldo operacional atual (excluindo bills_pocket, goal_pocket e emergency_reserve);
 * - Desconta despesas vencidas descobertas em S0;
 * - Simula sequencialmente a janela de 60 dias em America/Sao_Paulo;
 * - No mesmo dia, processa despesas ANTES de receitas (ordenacao conservadora);
 * - Receitas usam data mais pessimista (max(dueDate, pessimisticDueDate)), excluem fiados e
 *   saem imediatamente da projecao se ficarem atrasadas (effectiveDate < todayIsoDate);
 * - Retorna curva diaria, vale minimo, deficit e data/evento gargalo.
 */
export function calculateFreeToSpend(input: FreeToSpendInput): FreeToSpendResult {
  const operationalTotalCents = assertValidCents(
    input.operationalTotalCents,
    'operationalTotalCents',
  );
  assertValidFlowDate(input.todayIsoDate, 'todayIsoDate');

  const horizonDays = input.horizonDays ?? FREE_TO_SPEND_HORIZON_DAYS;
  if (!Number.isInteger(horizonDays) || horizonDays < 1 || horizonDays > 365) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Horizonte de projecao deve ser um inteiro entre 1 e 365 dias.',
      stateMutated: false,
    });
  }

  const todayIsoDate = input.todayIsoDate;
  const horizonEndDate = addDaysToIsoDate(todayIsoDate, horizonDays);

  const overdueExpenses: NormalizedExpenseEvent[] = [];
  const expensesByDate = new Map<string, NormalizedExpenseEvent[]>();
  let upcomingUncoveredCents = 0;

  for (const item of input.pendingExpenses) {
    assertValidFlowDate(item.dueDate, 'pendingExpenses.dueDate');
    const amountCents = assertPositiveCents(item.amountCents, 'pendingExpenses.amountCents');
    const reservedCents = assertNonNegativeCents(
      item.reservedCents ?? 0,
      'pendingExpenses.reservedCents',
    );
    const uncoveredCents = Math.max(0, amountCents - reservedCents);

    if (uncoveredCents === 0 || item.dueDate > horizonEndDate) {
      continue;
    }

    upcomingUncoveredCents += uncoveredCents;
    const normalized: NormalizedExpenseEvent = {
      label: item.label.trim() || 'Despesa prevista',
      dueDate: item.dueDate,
      uncoveredCents,
    };

    if (item.dueDate < todayIsoDate) {
      overdueExpenses.push(normalized);
    } else {
      const list = expensesByDate.get(item.dueDate) ?? [];
      list.push(normalized);
      expensesByDate.set(item.dueDate, list);
    }
  }

  const incomesByDate = new Map<string, number>();

  for (const item of input.pendingIncomes) {
    assertValidFlowDate(item.dueDate, 'pendingIncomes.dueDate');
    const amountCents = assertPositiveCents(item.amountCents, 'pendingIncomes.amountCents');

    if (item.pessimisticDueDate) {
      assertValidFlowDate(item.pessimisticDueDate, 'pendingIncomes.pessimisticDueDate');
    }

    // Exclusao de fiados (BR-005): vendas a prazo em aberto nunca entram na projecao.
    if (item.isFiado) {
      continue;
    }

    const effectiveDate =
      item.pessimisticDueDate && item.pessimisticDueDate > item.dueDate
        ? item.pessimisticDueDate
        : item.dueDate;

    // Regra de atraso de receitas (BR-005): receita prevista atrasada sai imediatamente da projecao.
    if (effectiveDate < todayIsoDate || effectiveDate > horizonEndDate) {
      continue;
    }

    incomesByDate.set(effectiveDate, (incomesByDate.get(effectiveDate) ?? 0) + amountCents);
  }

  // Ordenacao deterministica das despesas vencidas (mais antigas primeiro, depois maior valor).
  overdueExpenses.sort((a, b) => {
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.uncoveredCents !== b.uncoveredCents) {
      return b.uncoveredCents - a.uncoveredCents;
    }
    return a.label.localeCompare(b.label);
  });

  let runningBalance = operationalTotalCents;
  let minBalance = runningBalance;
  let bottleneckDate: string | undefined;
  let bottleneckLabel: string | undefined;

  if (runningBalance < 0) {
    bottleneckDate = todayIsoDate;
    bottleneckLabel = 'Saldo operacional negativo';
  }

  // S0: saldo operacional - despesas vencidas descobertas.
  for (const expense of overdueExpenses) {
    runningBalance -= expense.uncoveredCents;
    if (runningBalance < minBalance) {
      minBalance = runningBalance;
      bottleneckDate = expense.dueDate;
      bottleneckLabel = expense.label;
    }
  }

  const dayRecords: DaySimulationRecord[] = [];

  for (let offset = 0; offset <= horizonDays; offset += 1) {
    const date = addDaysToIsoDate(todayIsoDate, offset);
    const dayExpenses = expensesByDate.get(date);

    if (dayExpenses && dayExpenses.length > 0) {
      dayExpenses.sort((a, b) => {
        if (a.uncoveredCents !== b.uncoveredCents) {
          return b.uncoveredCents - a.uncoveredCents;
        }
        return a.label.localeCompare(b.label);
      });

      // Ordenacao conservadora (BR-005): despesas do dia sao processadas ANTES de receitas.
      for (const expense of dayExpenses) {
        runningBalance -= expense.uncoveredCents;
        if (runningBalance < minBalance) {
          minBalance = runningBalance;
          bottleneckDate = date;
          bottleneckLabel = expense.label;
        }
      }
    }

    const hadExpenses =
      (offset === 0 && overdueExpenses.length > 0) ||
      Boolean(dayExpenses && dayExpenses.length > 0);
    const valleyAfterExpenses = runningBalance;
    const dayIncome = incomesByDate.get(date) ?? 0;
    runningBalance += dayIncome;

    dayRecords.push({
      date,
      hadExpenses,
      valleyAfterExpenses,
      endOfDayBalance: runningBalance,
    });
  }

  const curve60d: FreeToSpendCurvePoint[] = dayRecords.map((record) => {
    const isIntraDayValleyCritical =
      record.hadExpenses &&
      record.valleyAfterExpenses < record.endOfDayBalance &&
      (record.valleyAfterExpenses === minBalance || record.valleyAfterExpenses < 0);

    return {
      date: record.date,
      balanceCents: isIntraDayValleyCritical
        ? record.valleyAfterExpenses
        : record.endOfDayBalance,
    };
  });

  const freeCents = Math.max(0, minBalance);
  const deficitCents = minBalance < 0 ? Math.abs(minBalance) : 0;

  return {
    freeCents,
    deficitCents,
    ...(bottleneckDate !== undefined ? { bottleneckDate } : {}),
    ...(bottleneckLabel !== undefined ? { bottleneckLabel } : {}),
    operationalTotalCents,
    upcomingUncoveredCents,
    curve60d,
  };
}
