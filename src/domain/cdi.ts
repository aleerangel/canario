import { diffDaysIsoDate } from './date';
import { AppError } from './errors';
import {
  assertBasisPoints,
  assertNonNegativeCents,
  assertPositiveCents,
  assertValidCents,
} from './money';

// Fallback conservador caso economic_indicators ainda nao tenha sido sincronizado pelo Cron CDI (BR-009).
export const DEFAULT_FALLBACK_CDI_ANNUAL_BPS = 1050; // 10,50% a.a.
export const DEFAULT_FALLBACK_CDI_REFERENCE_DATE = '2026-01-01';

const AVG_DAYS_PER_MONTH = 30.4375;

export function getRegressiveIrRateBps(daysRemaining: number | null): number {
  if (daysRemaining === null) {
    return 2250; // 22,5% fallback conservador sem target_date (BR-009)
  }
  if (daysRemaining <= 180) {
    return 2250; // 22,5%
  }
  if (daysRemaining <= 360) {
    return 2000; // 20,0%
  }
  if (daysRemaining <= 720) {
    return 1750; // 17,5%
  }
  return 1500; // 15,0%
}

export interface CdiProjectionInput {
  currentBalanceCents: number;
  annualCdiBps: number;
  cdiPercentBps: number;
  targetAmountCents: number | null;
  targetDate: string | null;
  todayIsoDate: string;
}

export interface CdiProjectionResult {
  annualCdiBps: number;
  cdiPercentBps: number;
  irRateBps: number;
  netAnnualRateBps: number;
  projectedNextMonthYieldCents: number;
  projected12MonthsYieldCents: number;
  progressBps: number | null;
  requiredMonthlyContributionCents: number | null;
}

export function calculateCdiProjection(input: CdiProjectionInput): CdiProjectionResult {
  const balance = assertValidCents(input.currentBalanceCents, 'currentBalanceCents');
  const annualCdiBps = assertBasisPoints(input.annualCdiBps, 'annualCdiBps');
  const cdiPercentBps = assertBasisPoints(input.cdiPercentBps, 'cdiPercentBps');

  const daysRemaining =
    input.targetDate !== null
      ? Math.max(0, diffDaysIsoDate(input.todayIsoDate, input.targetDate))
      : null;

  const irRateBps = getRegressiveIrRateBps(daysRemaining);
  const grossAnnualRate = (annualCdiBps / 10_000) * (cdiPercentBps / 10_000);
  const netAnnualRate = grossAnnualRate * (1 - irRateBps / 10_000);
  const netAnnualRateBps = Math.round(netAnnualRate * 10_000);
  const netMonthlyRate = netAnnualRate > 0 ? Math.pow(1 + netAnnualRate, 1 / 12) - 1 : 0;

  const positiveBalance = Math.max(0, balance);
  const projectedNextMonthYieldCents =
    positiveBalance > 0 ? Math.round(positiveBalance * netMonthlyRate) : 0;
  const projected12MonthsYieldCents =
    positiveBalance > 0 ? Math.round(positiveBalance * netAnnualRate) : 0;

  let progressBps: number | null = null;
  let requiredMonthlyContributionCents: number | null = null;

  if (input.targetAmountCents !== null) {
    const target = assertPositiveCents(input.targetAmountCents, 'targetAmountCents');
    progressBps = Math.round((positiveBalance / target) * 10_000);

    if (daysRemaining !== null) {
      if (daysRemaining === 0) {
        requiredMonthlyContributionCents = Math.max(0, target - positiveBalance);
      } else {
        const months = Math.max(1, Math.ceil(daysRemaining / AVG_DAYS_PER_MONTH));
        const compoundedCurrent = positiveBalance * Math.pow(1 + netMonthlyRate, months);

        if (compoundedCurrent >= target) {
          requiredMonthlyContributionCents = 0;
        } else {
          const shortfall = target - compoundedCurrent;
          if (netMonthlyRate > 0) {
            const factor = (Math.pow(1 + netMonthlyRate, months) - 1) / netMonthlyRate;
            requiredMonthlyContributionCents = Math.ceil(shortfall / factor);
          } else {
            requiredMonthlyContributionCents = Math.ceil(shortfall / months);
          }
        }
      }
    }
  }

  return {
    annualCdiBps,
    cdiPercentBps,
    irRateBps,
    netAnnualRateBps,
    projectedNextMonthYieldCents,
    projected12MonthsYieldCents,
    progressBps,
    requiredMonthlyContributionCents,
  };
}

export interface ResolveYieldInput {
  mode: 'yield_amount' | 'bank_balance';
  valueCents: number;
  currentBalanceCents: number;
}

export function resolveYieldAmountCents(input: ResolveYieldInput): number {
  const currentBalance = assertValidCents(input.currentBalanceCents, 'currentBalanceCents');

  if (input.mode === 'yield_amount') {
    return assertPositiveCents(input.valueCents, 'valueCents');
  }

  const informedBalance = assertNonNegativeCents(input.valueCents, 'valueCents');
  const diff = informedBalance - currentBalance;

  if (diff < 0) {
    throw new AppError({
      code: 'YIELD_BALANCE_BELOW_CURRENT',
      message:
        'O saldo informado no banco e menor que o saldo atual da caixinha. Registre um resgate ou ajuste de saldo. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        currentBalanceCents: currentBalance,
        informedBalanceCents: informedBalance,
      },
    });
  }

  if (diff === 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message:
        'O saldo informado e igual ao saldo atual da caixinha. Informe um valor superior para lancar rendimento. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          valueCents: ['O saldo informado deve ser maior que o saldo atual da caixinha.'],
        },
      },
    });
  }

  return diff;
}
