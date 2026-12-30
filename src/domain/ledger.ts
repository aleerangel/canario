import { getYearMonthFromIsoDate } from './date';
import { AppError } from './errors';
import { assertNonNegativeCents, assertPositiveCents, assertValidCents } from './money';

export const ACCOUNT_ROLES = [
  'operational',
  'bills_pocket',
  'goal_pocket',
  'emergency_reserve',
] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export const TRANSACTION_KINDS = [
  'income',
  'expense',
  'refund',
  'transfer',
  'balance_adjustment',
  'yield',
] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

export const TRANSACTION_DIRECTIONS = ['in', 'out'] as const;
export type TransactionDirection = (typeof TRANSACTION_DIRECTIONS)[number];

export const TRANSACTION_SCOPES = ['personal', 'business'] as const;
export type TransactionScope = (typeof TRANSACTION_SCOPES)[number];

export const TRANSACTION_STATUSES = ['pending', 'paid'] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const COVERAGE_STATUSES = ['unreserved', 'partially_reserved', 'reserved'] as const;
export type CoverageStatus = (typeof COVERAGE_STATUSES)[number];

export const CATEGORY_TYPES = ['income', 'expense', 'both'] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];

export function isNeutralMovementKind(kind: TransactionKind): boolean {
  return kind === 'transfer' || kind === 'balance_adjustment';
}

export function isYieldSupportedRole(role: AccountRole): boolean {
  return role === 'bills_pocket' || role === 'goal_pocket' || role === 'emergency_reserve';
}

export function isYieldProjectionEligibleRole(role: AccountRole): boolean {
  return role === 'goal_pocket' || role === 'emergency_reserve';
}

export function isGoalTargetSupportedRole(role: AccountRole): boolean {
  return role === 'goal_pocket' || role === 'emergency_reserve';
}

export function resolveDirectionForKind(
  kind: TransactionKind,
  explicitDirection?: TransactionDirection,
): TransactionDirection {
  switch (kind) {
    case 'income':
    case 'refund':
    case 'yield':
      return 'in';
    case 'expense':
      return 'out';
    case 'transfer':
    case 'balance_adjustment':
      if (!explicitDirection) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: `Direcao explicita obrigatoria para lancamentos do tipo ${kind}.`,
          stateMutated: false,
        });
      }
      return explicitDirection;
  }
}

export interface PaidAccountMovement {
  direction: TransactionDirection;
  amountCents: number;
}

export function calculateAccountBalanceCents(
  initialBalanceCents: number,
  paidMovements: readonly PaidAccountMovement[],
): number {
  let balance = assertValidCents(initialBalanceCents, 'initialBalanceCents');

  for (const movement of paidMovements) {
    const amount = assertPositiveCents(movement.amountCents, 'amountCents');
    balance += movement.direction === 'in' ? amount : -amount;
  }

  return balance;
}

export interface MonthlyLedgerItem {
  kind: TransactionKind;
  status: TransactionStatus;
  amountCents: number;
  dueDate: string;
  paidDate: string | null;
  creditCardId?: string | null;
}

export interface CalculateMonthlySummaryOptions {
  /**
   * Quando true (padrao — regime de caixa estrito BR-002/BR-008), ignora itens individuais
   * de cartao de credito (creditCardId preenchido) para evitar dupla contagem com o
   * pagamento da fatura. Defina false apenas em visoes itemizadas (ex.: filtro por cartao/categoria).
   */
  excludeCreditCardItems?: boolean;
}

export interface MonthlySummaryResult {
  consolidated: {
    incomeCents: number;
    grossExpenseCents: number;
    refundCents: number;
    expenseCents: number;
    balanceCents: number;
    savingsRateBps: number | null;
  };
  planned: {
    incomeCents: number;
    expenseCents: number;
    balanceCents: number;
  };
}

export function calculateMonthlySummary(
  items: readonly MonthlyLedgerItem[],
  targetMonth: string,
  options: CalculateMonthlySummaryOptions = {},
): MonthlySummaryResult {
  const excludeCreditCardItems = options.excludeCreditCardItems ?? true;

  let consolidatedIncome = 0;
  let consolidatedGrossExpense = 0;
  let consolidatedRefund = 0;

  let pendingIncome = 0;
  let pendingGrossExpense = 0;
  let pendingRefund = 0;

  for (const item of items) {
    if (isNeutralMovementKind(item.kind) || item.kind === 'yield') {
      continue;
    }

    if (excludeCreditCardItems && item.creditCardId != null) {
      continue;
    }

    const amount = assertPositiveCents(item.amountCents, 'amountCents');

    if (item.status === 'paid') {
      if (!item.paidDate || getYearMonthFromIsoDate(item.paidDate) !== targetMonth) {
        continue;
      }
      if (item.kind === 'income') {
        consolidatedIncome += amount;
      } else if (item.kind === 'expense') {
        consolidatedGrossExpense += amount;
      } else if (item.kind === 'refund') {
        consolidatedRefund += amount;
      }
    } else {
      if (getYearMonthFromIsoDate(item.dueDate) !== targetMonth) {
        continue;
      }
      if (item.kind === 'income') {
        pendingIncome += amount;
      } else if (item.kind === 'expense') {
        pendingGrossExpense += amount;
      } else if (item.kind === 'refund') {
        pendingRefund += amount;
      }
    }
  }

  const consolidatedExpense = consolidatedGrossExpense - consolidatedRefund;
  const consolidatedBalance = consolidatedIncome - consolidatedExpense;
  const savingsRateBps =
    consolidatedIncome > 0
      ? Math.round((consolidatedBalance / consolidatedIncome) * 10_000)
      : null;

  const plannedIncome = consolidatedIncome + pendingIncome;
  const plannedExpense = consolidatedExpense + (pendingGrossExpense - pendingRefund);
  const plannedBalance = plannedIncome - plannedExpense;

  return {
    consolidated: {
      incomeCents: consolidatedIncome,
      grossExpenseCents: consolidatedGrossExpense,
      refundCents: consolidatedRefund,
      expenseCents: consolidatedExpense,
      balanceCents: consolidatedBalance,
      savingsRateBps,
    },
    planned: {
      incomeCents: plannedIncome,
      expenseCents: plannedExpense,
      balanceCents: plannedBalance,
    },
  };
}

export function calculateCoverageStatus(
  totalAmountCents: number,
  reservedAmountCents: number,
): CoverageStatus {
  const total = assertPositiveCents(totalAmountCents, 'totalAmountCents');
  const reserved = assertNonNegativeCents(reservedAmountCents, 'reservedAmountCents');

  if (reserved <= 0) {
    return 'unreserved';
  }
  if (reserved >= total) {
    return 'reserved';
  }
  return 'partially_reserved';
}

export function calculatePocketFreeBalanceCents(
  currentBalanceCents: number,
  totalReservedCents: number,
): number {
  const balance = assertValidCents(currentBalanceCents, 'currentBalanceCents');
  const reserved = assertNonNegativeCents(totalReservedCents, 'totalReservedCents');
  return balance - reserved;
}

export function assertPocketFreeBalanceAvailable(input: {
  currentBalanceCents: number;
  totalReservedCents: number;
  requestedCents: number;
  actionLabel?: string;
}): void {
  const requested = assertNonNegativeCents(input.requestedCents, 'requestedCents');
  if (requested === 0) {
    return;
  }

  const freeBalanceCents = calculatePocketFreeBalanceCents(
    input.currentBalanceCents,
    input.totalReservedCents,
  );

  if (requested > freeBalanceCents) {
    const context = input.actionLabel ? ` para ${input.actionLabel}` : '';
    throw new AppError({
      code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
      message: `Saldo livre insuficiente na Caixinha de Contas${context}. Reduza ou desreserve pendencias antes de continuar. Nenhum saldo foi alterado.`,
      stateMutated: false,
      details: {
        freeBalanceCents: Math.max(0, freeBalanceCents),
        currentBalanceCents: input.currentBalanceCents,
        totalReservedCents: input.totalReservedCents,
        requestedCents: requested,
      },
    });
  }
}

export function calculateRebalancedReservationCents(
  newExpenseAmountCents: number,
  currentReservedCents: number,
): { newReservedCents: number; releasedCents: number } {
  const expenseAmount = assertPositiveCents(newExpenseAmountCents, 'newExpenseAmountCents');
  const reserved = assertNonNegativeCents(currentReservedCents, 'currentReservedCents');

  if (reserved <= expenseAmount) {
    return { newReservedCents: reserved, releasedCents: 0 };
  }

  return {
    newReservedCents: expenseAmount,
    releasedCents: reserved - expenseAmount,
  };
}

export function splitInstallmentsCents(
  totalAmountCents: number,
  installmentTotal: number,
): number[] {
  const total = assertPositiveCents(totalAmountCents, 'totalAmountCents');
  if (!Number.isInteger(installmentTotal) || installmentTotal < 1 || installmentTotal > 120) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Quantidade de parcelas deve ser um inteiro entre 1 e 120.',
      stateMutated: false,
    });
  }

  if (total < installmentTotal) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Valor total insuficiente para dividir no numero de parcelas informado.',
      stateMutated: false,
    });
  }

  const base = Math.floor(total / installmentTotal);
  const remainder = total % installmentTotal;

  const installments: number[] = [];
  for (let idx = 0; idx < installmentTotal; idx += 1) {
    installments.push(idx === 0 ? base + remainder : base);
  }

  return installments;
}

export interface PatrimonyAccountInput {
  role: AccountRole;
  balanceCents: number;
}

export interface PatrimonyBreakdown {
  totalCents: number;
  byRole: {
    operationalCents: number;
    billsPocketCents: number;
    goalPocketCents: number;
    emergencyReserveCents: number;
  };
}

export function calculatePatrimonyBreakdown(
  accounts: readonly PatrimonyAccountInput[],
): PatrimonyBreakdown {
  let operationalCents = 0;
  let billsPocketCents = 0;
  let goalPocketCents = 0;
  let emergencyReserveCents = 0;

  for (const account of accounts) {
    const balance = assertValidCents(account.balanceCents, 'balanceCents');
    switch (account.role) {
      case 'operational':
        operationalCents += balance;
        break;
      case 'bills_pocket':
        billsPocketCents += balance;
        break;
      case 'goal_pocket':
        goalPocketCents += balance;
        break;
      case 'emergency_reserve':
        emergencyReserveCents += balance;
        break;
    }
  }

  return {
    totalCents: operationalCents + billsPocketCents + goalPocketCents + emergencyReserveCents,
    byRole: {
      operationalCents,
      billsPocketCents,
      goalPocketCents,
      emergencyReserveCents,
    },
  };
}

export interface EmergencyReserveCoverage {
  totalBalanceCents: number;
  averageMonthlyCostCents: number | null;
  costSource: 'override' | 'consolidated_average' | 'none';
  coverageMonths: number | null;
}

export function calculateEmergencyReserveCoverage(input: {
  reserveBalanceCents: number;
  recentMonthlyNetExpensesCents: readonly number[];
  overrideCostCents: number | null;
}): EmergencyReserveCoverage {
  const reserveBalanceCents = assertValidCents(input.reserveBalanceCents, 'reserveBalanceCents');

  let averageMonthlyCostCents: number | null = null;
  let costSource: 'override' | 'consolidated_average' | 'none' = 'none';

  if (input.overrideCostCents !== null && input.overrideCostCents > 0) {
    averageMonthlyCostCents = assertPositiveCents(
      input.overrideCostCents,
      'emergencyCostOverrideCents',
    );
    costSource = 'override';
  } else {
    const positiveMonths = input.recentMonthlyNetExpensesCents.filter((value) => value > 0);
    if (positiveMonths.length > 0) {
      const sum = positiveMonths.reduce((acc, value) => acc + value, 0);
      averageMonthlyCostCents = Math.round(sum / positiveMonths.length);
      costSource = 'consolidated_average';
    }
  }

  const coverageMonths =
    averageMonthlyCostCents !== null && averageMonthlyCostCents > 0
      ? Math.round((Math.max(0, reserveBalanceCents) / averageMonthlyCostCents) * 10) / 10
      : null;

  return {
    totalBalanceCents: reserveBalanceCents,
    averageMonthlyCostCents,
    costSource,
    coverageMonths,
  };
}
