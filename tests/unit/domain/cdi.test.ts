import { describe, expect, it } from 'vitest';
import {
  buildWalletYieldOverview,
  calculateCdiProjection,
  getRegressiveIrRateBps,
  resolveYieldAmountCents,
} from '../../../src/domain/cdi';
import { walletYieldOverviewSchema } from '../../../src/domain/contracts/wallet';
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

  it('consolida rendimentos realizados e projecoes liquidas com paridade exata ao centavo, ordenacao e exclusoes (CR-016)', () => {
    const todayIsoDate = '2026-12-15';
    const annualCdiBps = 1415; // 14,15% a.a.

    const reserveProj = calculateCdiProjection({
      currentBalanceCents: 2_000_000, // R$ 20.000,00
      annualCdiBps,
      cdiPercentBps: 10_000, // 100% CDI
      targetAmountCents: null,
      targetDate: null, // IR 22,5%
      todayIsoDate,
    });
    const goalProj = calculateCdiProjection({
      currentBalanceCents: 1_500_000, // R$ 15.000,00
      annualCdiBps,
      cdiPercentBps: 11_000, // 110% CDI
      targetAmountCents: 3_000_000,
      targetDate: '2029-06-01', // >720 dias -> IR 15,0%
      todayIsoDate,
    });
    const billsProj = calculateCdiProjection({
      currentBalanceCents: 500_000, // R$ 5.000,00
      annualCdiBps,
      cdiPercentBps: 10_000, // 100% CDI
      targetAmountCents: null,
      targetDate: null, // IR 22,5%
      todayIsoDate,
    });
    const zeroBalanceProj = calculateCdiProjection({
      currentBalanceCents: 0,
      annualCdiBps,
      cdiPercentBps: 10_000,
      targetAmountCents: null,
      targetDate: null,
      todayIsoDate,
    });
    const archivedProj = calculateCdiProjection({
      currentBalanceCents: 800_000,
      annualCdiBps,
      cdiPercentBps: 10_000,
      targetAmountCents: null,
      targetDate: null,
      todayIsoDate,
    });

    const result = buildWalletYieldOverview({
      referenceMonth: '2026-12',
      realizedByAccount: [
        // Empate em yearCents (30_000) desempatado por monthCents desc
        {
          accountId: '00000000-0000-4000-8000-000000000001',
          accountName: 'Caixinha de Contas',
          accountRole: 'bills_pocket',
          isArchived: false,
          monthCents: 4_000,
          yearCents: 30_000,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000002',
          accountName: 'Meta Arquivada',
          accountRole: 'goal_pocket',
          isArchived: true,
          monthCents: 8_000,
          yearCents: 30_000,
        },
        // Empate em yearCents e monthCents desempatado por accountName asc
        {
          accountId: '00000000-0000-4000-8000-000000000003',
          accountName: 'Viagem Europa',
          accountRole: 'goal_pocket',
          isArchived: false,
          monthCents: 12_500,
          yearCents: 120_000,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000004',
          accountName: 'Reserva de Emergencia',
          accountRole: 'emergency_reserve',
          isArchived: false,
          monthCents: 12_500,
          yearCents: 120_000,
        },
        // Entrada zerada deve ser ignorada
        {
          accountId: '00000000-0000-4000-8000-000000000005',
          accountName: 'Sem Rendimento',
          accountRole: 'goal_pocket',
          isArchived: false,
          monthCents: 0,
          yearCents: 0,
        },
      ],
      accounts: [
        {
          accountId: '00000000-0000-4000-8000-000000000010',
          accountName: 'Conta Corrente',
          accountRole: 'operational',
          currentBalanceCents: 1_000_000,
          cdiProjection: reserveProj, // operational nunca entra na projecao
        },
        {
          accountId: '00000000-0000-4000-8000-000000000001',
          accountName: 'Caixinha de Contas',
          accountRole: 'bills_pocket',
          currentBalanceCents: 500_000,
          cdiProjection: billsProj,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000003',
          accountName: 'Viagem Europa',
          accountRole: 'goal_pocket',
          currentBalanceCents: 1_500_000,
          cdiProjection: goalProj,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000004',
          accountName: 'Reserva de Emergencia',
          accountRole: 'emergency_reserve',
          currentBalanceCents: 2_000_000,
          cdiProjection: reserveProj,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000006',
          accountName: 'Caixinha Sem CDI',
          accountRole: 'bills_pocket',
          currentBalanceCents: 400_000,
          cdiProjection: null,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000007',
          accountName: 'Meta Zerada',
          accountRole: 'goal_pocket',
          currentBalanceCents: 0,
          cdiProjection: zeroBalanceProj,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000008',
          accountName: 'Meta Negativa',
          accountRole: 'goal_pocket',
          currentBalanceCents: -10_000,
          cdiProjection: zeroBalanceProj,
        },
        {
          accountId: '00000000-0000-4000-8000-000000000002',
          accountName: 'Meta Arquivada',
          accountRole: 'goal_pocket',
          isArchived: true,
          currentBalanceCents: 800_000,
          cdiProjection: archivedProj,
        },
      ],
    });

    expect(walletYieldOverviewSchema.parse(result)).toEqual(result);
    expect(result.referenceMonth).toBe('2026-12');
    expect(result.referenceYear).toBe(2026);

    // Realizado: inclui arquivada e ordena por yearCents desc, monthCents desc, accountName asc
    expect(result.realized.monthCents).toBe(4_000 + 8_000 + 12_500 + 12_500);
    expect(result.realized.yearCents).toBe(30_000 + 30_000 + 120_000 + 120_000);
    expect(result.realized.byAccount.map((item) => item.accountName)).toEqual([
      'Reserva de Emergencia',
      'Viagem Europa',
      'Meta Arquivada',
      'Caixinha de Contas',
    ]);
    expect(result.realized.byAccount.find((item) => item.accountName === 'Meta Arquivada')?.isArchived).toBe(
      true,
    );

    // Projetado: somente 2 contas ativas elegiveis (goal_pocket e emergency_reserve) com saldo > 0;
    // bills_pocket nunca entra nas projecoes mesmo com saldo alto e cdiProjection preenchido (CR-019)
    expect(result.projected.eligibleAccountsCount).toBe(2);
    expect(result.projected.eligibleBalanceCents).toBe(2_000_000 + 1_500_000);
    expect(result.projected.nextMonthCents).toBe(
      reserveProj.projectedNextMonthYieldCents + goalProj.projectedNextMonthYieldCents,
    );
    expect(result.projected.next12MonthsCents).toBe(
      reserveProj.projected12MonthsYieldCents + goalProj.projected12MonthsYieldCents,
    );
    expect(result.projected.byAccount.map((item) => item.accountName)).toEqual([
      'Reserva de Emergencia',
      'Viagem Europa',
    ]);
    expect(result.projected.byAccount.map((item) => item.irRateBps)).toEqual([2250, 1500]);
  });

  it('mantem bills_pocket no realizado e zera projecoes quando nao ha goal_pocket ou emergency_reserve elegivel (CR-019)', () => {
    const billsProj = calculateCdiProjection({
      currentBalanceCents: 1_200_000, // R$ 12.000,00 volateis
      annualCdiBps: 1415,
      cdiPercentBps: 10_000,
      targetAmountCents: null,
      targetDate: null,
      todayIsoDate: '2026-12-15',
    });

    const result = buildWalletYieldOverview({
      referenceMonth: '2026-12',
      realizedByAccount: [
        {
          accountId: '00000000-0000-4000-8000-000000000001',
          accountName: 'Caixinha de Contas',
          accountRole: 'bills_pocket',
          isArchived: false,
          monthCents: 3_500,
          yearCents: 21_000,
        },
      ],
      accounts: [
        {
          accountId: '00000000-0000-4000-8000-000000000001',
          accountName: 'Caixinha de Contas',
          accountRole: 'bills_pocket',
          currentBalanceCents: 1_200_000,
          cdiProjection: billsProj,
        },
      ],
    });

    expect(walletYieldOverviewSchema.parse(result)).toEqual(result);
    expect(result.realized).toEqual({
      monthCents: 3_500,
      yearCents: 21_000,
      byAccount: [
        {
          accountId: '00000000-0000-4000-8000-000000000001',
          accountName: 'Caixinha de Contas',
          accountRole: 'bills_pocket',
          isArchived: false,
          monthCents: 3_500,
          yearCents: 21_000,
        },
      ],
    });
    expect(result.projected).toEqual({
      nextMonthCents: 0,
      next12MonthsCents: 0,
      eligibleAccountsCount: 0,
      eligibleBalanceCents: 0,
      byAccount: [],
    });
  });

  it('retorna estrutura zerada valida quando nao ha rendimentos nem contas elegiveis', () => {
    const empty = buildWalletYieldOverview({
      referenceMonth: '2026-01',
      realizedByAccount: [],
      accounts: [],
    });

    expect(walletYieldOverviewSchema.parse(empty)).toEqual(empty);
    expect(empty).toEqual({
      referenceMonth: '2026-01',
      referenceYear: 2026,
      realized: {
        monthCents: 0,
        yearCents: 0,
        byAccount: [],
      },
      projected: {
        nextMonthCents: 0,
        next12MonthsCents: 0,
        eligibleAccountsCount: 0,
        eligibleBalanceCents: 0,
        byAccount: [],
      },
    });
  });

  it('rejeita competencia mensal ou ano de referencia invalidos em buildWalletYieldOverview', () => {
    expect(() =>
      buildWalletYieldOverview({
        referenceMonth: '2026-13',
        realizedByAccount: [],
        accounts: [],
      }),
    ).toThrow(AppError);

    expect(() =>
      buildWalletYieldOverview({
        referenceMonth: '2026-12',
        referenceYear: 1999,
        realizedByAccount: [],
        accounts: [],
      }),
    ).toThrow(AppError);
  });
});
