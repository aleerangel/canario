import { describe, expect, it } from 'vitest';
import {
  calculateCdiProjection,
  getRegressiveIrRateBps,
  resolveYieldAmountCents,
} from '../../../src/domain/cdi';
import { AppError } from '../../../src/domain/errors';

describe('domain/cdi (BR-009)', () => {
  it('aplica tabela regressiva de IR conforme prazo restante e fallback conservador de 22,5%', () => {
    expect(getRegressiveIrRateBps(null)).toBe(2250);
    expect(getRegressiveIrRateBps(0)).toBe(2250);
    expect(getRegressiveIrRateBps(180)).toBe(2250);
    expect(getRegressiveIrRateBps(181)).toBe(2000);
    expect(getRegressiveIrRateBps(360)).toBe(2000);
    expect(getRegressiveIrRateBps(361)).toBe(1750);
    expect(getRegressiveIrRateBps(720)).toBe(1750);
    expect(getRegressiveIrRateBps(721)).toBe(1500);
  });

  it('projeta rendimento liquido CDI e aporte mensal necessario com juros compostos', () => {
    const projection = calculateCdiProjection({
      currentBalanceCents: 1_000_000, // R$ 10.000,00
      annualCdiBps: 1200, // 12,00% a.a.
      cdiPercentBps: 10000, // 100% CDI
      targetAmountCents: 2_500_000, // R$ 25.000,00
      targetDate: '2027-05-01', // ~365 dias -> 17,5% IR
      todayIsoDate: '2026-05-01',
    });

    // 12% * (1 - 0.175) = 9.90% a.a. -> 990 bps
    expect(projection.irRateBps).toBe(1750);
    expect(projection.netAnnualRateBps).toBe(990);
    expect(projection.projected12MonthsYieldCents).toBe(99_000);
    expect(projection.projectedNextMonthYieldCents).toBeGreaterThan(7_500);
    expect(projection.projectedNextMonthYieldCents).toBeLessThan(8_500);
    expect(projection.progressBps).toBe(4000); // 40%
    expect(projection.requiredMonthlyContributionCents).not.toBeNull();
    expect(projection.requiredMonthlyContributionCents!).toBeGreaterThan(100_000);
    expect(projection.requiredMonthlyContributionCents!).toBeLessThan(125_000);
  });

  it('resolve rendimento em modo yield_amount e bank_balance bloqueando saldo inferior (YIELD_BALANCE_BELOW_CURRENT)', () => {
    expect(
      resolveYieldAmountCents({
        mode: 'yield_amount',
        valueCents: 12_345,
        currentBalanceCents: 100_000,
      }),
    ).toBe(12_345);

    expect(
      resolveYieldAmountCents({
        mode: 'bank_balance',
        valueCents: 115_000,
        currentBalanceCents: 100_000,
      }),
    ).toBe(15_000);

    try {
      resolveYieldAmountCents({
        mode: 'bank_balance',
        valueCents: 95_000,
        currentBalanceCents: 100_000,
      });
      expect.fail('Deveria lancar YIELD_BALANCE_BELOW_CURRENT');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.code).toBe('YIELD_BALANCE_BELOW_CURRENT');
      expect(appError.httpStatus).toBe(422);
      expect(appError.stateMutated).toBe(false);
    }
  });
});
