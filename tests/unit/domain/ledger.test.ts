import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/domain/errors';
import {
  assertPocketFreeBalanceAvailable,
  calculateAccountBalanceCents,
  calculateCoverageStatus,
  calculateEmergencyReserveCoverage,
  calculateMonthlySummary,
  calculatePatrimonyBreakdown,
  calculatePocketFreeBalanceCents,
  calculateRebalancedReservationCents,
  isGoalTargetSupportedRole,
  isNeutralMovementKind,
  isYieldProjectionEligibleRole,
  isYieldSupportedRole,
  resolveDirectionForKind,
  splitInstallmentsCents,
} from '../../../src/domain/ledger';

describe('domain/ledger (BR-002, BR-003, BR-004, BR-008, BR-013)', () => {
  it('calcula saldo de conta em centavos exatos e resolve direcao por tipo (BR-002)', () => {
    expect(resolveDirectionForKind('income')).toBe('in');
    expect(resolveDirectionForKind('refund')).toBe('in');
    expect(resolveDirectionForKind('yield')).toBe('in');
    expect(resolveDirectionForKind('expense')).toBe('out');
    expect(resolveDirectionForKind('transfer', 'out')).toBe('out');
    expect(() => resolveDirectionForKind('transfer')).toThrow(AppError);

    const balance = calculateAccountBalanceCents(100_000, [
      { direction: 'in', amountCents: 250_000 },
      { direction: 'out', amountCents: 45_050 },
      { direction: 'in', amountCents: 5_050 },
    ]);
    expect(balance).toBe(310_000);
  });

  it('calcula Consolidado vs. Previsto abatendo estornos e excluindo transferencias, ajustes e rendimentos (BR-002, BR-003)', () => {
    expect(isNeutralMovementKind('transfer')).toBe(true);
    expect(isNeutralMovementKind('balance_adjustment')).toBe(true);
    expect(isNeutralMovementKind('expense')).toBe(false);

    const summary = calculateMonthlySummary(
      [
        // Receita paga no mes (mesmo com vencimento no mes anterior)
        {
          kind: 'income',
          status: 'paid',
          amountCents: 500_000,
          dueDate: '2026-04-28',
          paidDate: '2026-05-02',
        },
        // Despesa paga no mes
        {
          kind: 'expense',
          status: 'paid',
          amountCents: 200_000,
          dueDate: '2026-05-05',
          paidDate: '2026-05-05',
        },
        // Estorno pago no mes -> abate despesas, NAO soma em receitas!
        {
          kind: 'refund',
          status: 'paid',
          amountCents: 50_000,
          dueDate: '2026-05-06',
          paidDate: '2026-05-06',
        },
        // Transferencia, ajuste e rendimento -> neutros no resumo operacional
        {
          kind: 'transfer',
          status: 'paid',
          amountCents: 100_000,
          dueDate: '2026-05-07',
          paidDate: '2026-05-07',
        },
        {
          kind: 'balance_adjustment',
          status: 'paid',
          amountCents: 20_000,
          dueDate: '2026-05-08',
          paidDate: '2026-05-08',
        },
        {
          kind: 'yield',
          status: 'paid',
          amountCents: 12_000,
          dueDate: '2026-05-09',
          paidDate: '2026-05-09',
        },
        // Pendencias do mes entram apenas no Previsto
        {
          kind: 'income',
          status: 'pending',
          amountCents: 100_000,
          dueDate: '2026-05-20',
          paidDate: null,
        },
        {
          kind: 'expense',
          status: 'pending',
          amountCents: 80_000,
          dueDate: '2026-05-25',
          paidDate: null,
        },
      ],
      '2026-05',
    );

    expect(summary.consolidated).toEqual({
      incomeCents: 500_000,
      grossExpenseCents: 200_000,
      refundCents: 50_000,
      expenseCents: 150_000,
      balanceCents: 350_000,
      savingsRateBps: 7000, // 70,00%
    });
    expect(summary.planned).toEqual({
      incomeCents: 600_000,
      expenseCents: 230_000,
      balanceCents: 370_000,
    });
  });

  it('exclui itens de cartao de credito no modo caixa padrao de calculateMonthlySummary e suporta modo itemizado (CR-007, BR-008)', () => {
    const cardId = '11111111-1111-4111-8111-111111111111';
    const items = [
      // Salario pago (sem creditCardId — compatibilidade com chamadores existentes)
      {
        kind: 'income' as const,
        status: 'paid' as const,
        amountCents: 400_000,
        dueDate: '2026-12-05',
        paidDate: '2026-12-05',
      },
      // Pagamento de fatura no caixa (creditCardId: null)
      {
        kind: 'expense' as const,
        status: 'paid' as const,
        amountCents: 120_000,
        dueDate: '2026-12-10',
        paidDate: '2026-12-10',
        creditCardId: null,
      },
      // Itens individuais da fatura paga (NAO devem duplicar no modo caixa)
      {
        kind: 'expense' as const,
        status: 'paid' as const,
        amountCents: 140_000,
        dueDate: '2026-12-10',
        paidDate: '2026-12-10',
        creditCardId: cardId,
      },
      {
        kind: 'refund' as const,
        status: 'paid' as const,
        amountCents: 20_000,
        dueDate: '2026-12-10',
        paidDate: '2026-12-10',
        creditCardId: cardId,
      },
      // Compra pendente em fatura aberta (NAO deve entrar na soma de itens no modo caixa)
      {
        kind: 'expense' as const,
        status: 'pending' as const,
        amountCents: 50_000,
        dueDate: '2026-12-20',
        paidDate: null,
        creditCardId: cardId,
      },
    ];

    const cashSummary = calculateMonthlySummary(items, '2026-12');
    expect(cashSummary.consolidated).toEqual({
      incomeCents: 400_000,
      grossExpenseCents: 120_000,
      refundCents: 0,
      expenseCents: 120_000,
      balanceCents: 280_000,
      savingsRateBps: 7000,
    });
    expect(cashSummary.planned).toEqual({
      incomeCents: 400_000,
      expenseCents: 120_000,
      balanceCents: 280_000,
    });

    // Modo itemizado (ex.: filtro por cartao ou categoria) inclui itens de cartao
    const cardOnlyItems = items.filter((i) => i.creditCardId === cardId);
    const itemizedSummary = calculateMonthlySummary(cardOnlyItems, '2026-12', {
      excludeCreditCardItems: false,
    });
    expect(itemizedSummary.consolidated).toEqual({
      incomeCents: 0,
      grossExpenseCents: 140_000,
      refundCents: 20_000,
      expenseCents: 120_000,
      balanceCents: -120_000,
      savingsRateBps: null,
    });
    expect(itemizedSummary.planned).toEqual({
      incomeCents: 0,
      expenseCents: 170_000,
      balanceCents: -170_000,
    });
  });

  it('valida invariantes de Caixinha de Contas, cobertura e reequilibrio de reserva (BR-004)', () => {
    expect(calculateCoverageStatus(10_000, 0)).toBe('unreserved');
    expect(calculateCoverageStatus(10_000, 4_000)).toBe('partially_reserved');
    expect(calculateCoverageStatus(10_000, 10_000)).toBe('reserved');

    expect(calculatePocketFreeBalanceCents(50_000, 35_000)).toBe(15_000);

    expect(() =>
      assertPocketFreeBalanceAvailable({
        currentBalanceCents: 50_000,
        totalReservedCents: 35_000,
        requestedCents: 15_000,
      }),
    ).not.toThrow();

    try {
      assertPocketFreeBalanceAvailable({
        currentBalanceCents: 50_000,
        totalReservedCents: 35_000,
        requestedCents: 15_001,
        actionLabel: 'transferencia',
      });
      expect.fail('Deveria bloquear saque acima do saldo livre');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.code).toBe('POCKET_INSUFFICIENT_FREE_BALANCE');
      expect(appError.httpStatus).toBe(409);
      expect(appError.stateMutated).toBe(false);
      expect(appError.details).toMatchObject({
        freeBalanceCents: 15_000,
        requestedCents: 15_001,
      });
    }

    // Reequilibrio automatico ao diminuir ou aumentar valor da despesa
    expect(calculateRebalancedReservationCents(8_000, 10_000)).toEqual({
      newReservedCents: 8_000,
      releasedCents: 2_000,
    });
    expect(calculateRebalancedReservationCents(12_000, 10_000)).toEqual({
      newReservedCents: 10_000,
      releasedCents: 0,
    });
  });

  it('divide parcelamento alocando diferenca de centavos na 1a parcela (BR-008)', () => {
    expect(splitInstallmentsCents(10_000, 3)).toEqual([3_334, 3_333, 3_333]);
    expect(splitInstallmentsCents(10_000, 4)).toEqual([2_500, 2_500, 2_500, 2_500]);
    expect(splitInstallmentsCents(101, 3)).toEqual([35, 33, 33]);
  });

  it('calcula Patrimonio Total por papel e Cobertura da Reserva de Emergencia (BR-013)', () => {
    const patrimony = calculatePatrimonyBreakdown([
      { role: 'operational', balanceCents: 120_000 },
      { role: 'bills_pocket', balanceCents: 80_000 },
      { role: 'goal_pocket', balanceCents: 250_000 },
      { role: 'emergency_reserve', balanceCents: 1_200_000 },
    ]);

    expect(patrimony.totalCents).toBe(1_650_000);
    expect(
      patrimony.byRole.operationalCents +
        patrimony.byRole.billsPocketCents +
        patrimony.byRole.goalPocketCents +
        patrimony.byRole.emergencyReserveCents,
    ).toBe(patrimony.totalCents);

    // Media consolidada (ignora meses <= 0)
    const coverageAvg = calculateEmergencyReserveCoverage({
      reserveBalanceCents: 1_200_000,
      recentMonthlyNetExpensesCents: [300_000, 200_000, 0, 400_000],
      overrideCostCents: null,
    });
    expect(coverageAvg).toEqual({
      totalBalanceCents: 1_200_000,
      averageMonthlyCostCents: 300_000,
      costSource: 'consolidated_average',
      coverageMonths: 4,
    });

    // Override configurado pelo usuario prevalece
    const coverageOverride = calculateEmergencyReserveCoverage({
      reserveBalanceCents: 1_200_000,
      recentMonthlyNetExpensesCents: [300_000],
      overrideCostCents: 400_000,
    });
    expect(coverageOverride).toEqual({
      totalBalanceCents: 1_200_000,
      averageMonthlyCostCents: 400_000,
      costSource: 'override',
      coverageMonths: 3,
    });
  });

  it('distingue papeis que suportam rendimento CDI, papeis elegiveis a projecao e papeis que suportam metas (CR-010, CR-019)', () => {
    expect(isYieldSupportedRole('operational')).toBe(false);
    expect(isYieldSupportedRole('bills_pocket')).toBe(true);
    expect(isYieldSupportedRole('goal_pocket')).toBe(true);
    expect(isYieldSupportedRole('emergency_reserve')).toBe(true);

    expect(isYieldProjectionEligibleRole('operational')).toBe(false);
    expect(isYieldProjectionEligibleRole('bills_pocket')).toBe(false);
    expect(isYieldProjectionEligibleRole('goal_pocket')).toBe(true);
    expect(isYieldProjectionEligibleRole('emergency_reserve')).toBe(true);

    expect(isGoalTargetSupportedRole('operational')).toBe(false);
    expect(isGoalTargetSupportedRole('bills_pocket')).toBe(false);
    expect(isGoalTargetSupportedRole('goal_pocket')).toBe(true);
    expect(isGoalTargetSupportedRole('emergency_reserve')).toBe(true);
  });
});
