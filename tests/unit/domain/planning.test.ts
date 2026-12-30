import { describe, expect, it } from 'vitest';
import {
  aggregateSavingsGoalsProgress,
  buildClampedIsoDate,
  calculateAllocationPlan,
  calculateBudgetTargetCents,
  calculateExpenseCapProgress,
  calculateSavingsGoalProgress,
  createBudgetSchema,
  createRecurrenceSchema,
  generateRecurrenceOccurrences,
  recalculateOccurrenceDueDates,
  resolvePessimisticDueDate,
  resolveRecurrenceHorizonEndDate,
  updateCategorySchema,
} from '../../../src/domain/index';

describe('Domain: Planejamento — Recorrencias (BR-011)', () => {
  it('ajusta dias 29/30/31 para o ultimo dia valido do mes (incluindo bissexto)', () => {
    expect(buildClampedIsoDate(2026, 2, 31)).toBe('2026-02-28');
    expect(buildClampedIsoDate(2028, 2, 31)).toBe('2028-02-29');
    expect(buildClampedIsoDate(2026, 4, 31)).toBe('2026-04-30');
    expect(buildClampedIsoDate(2026, 3, 31)).toBe('2026-03-31');

    expect(() => buildClampedIsoDate(2026, 13, 10)).toThrow();
    expect(() => buildClampedIsoDate(2026, 2, 32)).toThrow();
  });

  it('calcula data pessimista no mesmo mes ou no mes seguinte quando cruza a virada', () => {
    expect(
      resolvePessimisticDueDate({
        dueDate: '2026-05-05',
        expectedDay: 5,
        pessimisticDay: 10,
      }),
    ).toBe('2026-05-10');

    expect(
      resolvePessimisticDueDate({
        dueDate: '2026-12-28',
        expectedDay: 28,
        pessimisticDay: 5,
      }),
    ).toBe('2027-01-05');

    expect(
      resolvePessimisticDueDate({
        dueDate: '2026-01-31',
        expectedDay: 31,
        pessimisticDay: 30,
      }),
    ).toBe('2026-02-28');

    expect(
      resolvePessimisticDueDate({
        dueDate: '2026-05-05',
        expectedDay: 5,
        pessimisticDay: null,
      }),
    ).toBeNull();
  });

  it('garante horizonte minimo >= 60 dias e >= 2 meses a frente', () => {
    expect(resolveRecurrenceHorizonEndDate('2026-01-15')).toBe('2026-03-16');
    expect(resolveRecurrenceHorizonEndDate('2026-07-01')).toBe('2026-09-01');
  });

  it('materializa recorrencia mensal dia 31 respeitando fev/mar/abr com horizonte >= 60 dias', () => {
    const occurrences = generateRecurrenceOccurrences({
      kind: 'expense',
      frequency: 'monthly',
      expectedDay: 31,
      pessimisticDay: null,
      startDate: '2026-01-01',
      endDate: null,
      referenceDate: '2026-01-15',
    });

    expect(occurrences.map((o) => o.dueDate)).toEqual([
      '2026-01-31',
      '2026-02-28',
    ]);

    const longer = generateRecurrenceOccurrences({
      kind: 'expense',
      frequency: 'monthly',
      expectedDay: 31,
      pessimisticDay: null,
      startDate: '2026-01-01',
      endDate: null,
      referenceDate: '2026-02-01',
    });

    expect(longer.map((o) => o.dueDate)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
  });

  it('materializa receita recorrente com data pessimista e respeita endDate', () => {
    const occurrences = generateRecurrenceOccurrences({
      kind: 'income',
      frequency: 'monthly',
      expectedDay: 5,
      pessimisticDay: 10,
      startDate: '2026-03-01',
      endDate: '2026-04-30',
      referenceDate: '2026-03-01',
    });

    expect(occurrences).toEqual([
      { occurrenceDate: '2026-03-05', dueDate: '2026-03-05', pessimisticDueDate: '2026-03-10' },
      { occurrenceDate: '2026-04-05', dueDate: '2026-04-05', pessimisticDueDate: '2026-04-10' },
    ]);
  });

  it('materializa recorrencia anual em 29/02 ajustando anos nao bissextos', () => {
    const occurrences = generateRecurrenceOccurrences({
      kind: 'expense',
      frequency: 'yearly',
      expectedDay: 29,
      pessimisticDay: null,
      startDate: '2028-02-29',
      endDate: null,
      referenceDate: '2029-01-15',
      windowStartDate: '2029-01-15',
    });

    expect(occurrences).toEqual([
      { occurrenceDate: '2029-02-28', dueDate: '2029-02-28', pessimisticDueDate: null },
    ]);
  });

  it('recalcula dueDate e pessimisticDueDate preservando o mes da ocorrencia na edicao', () => {
    expect(
      recalculateOccurrenceDueDates({
        occurrenceDate: '2026-02-05',
        kind: 'income',
        expectedDay: 30,
        pessimisticDay: 5,
      }),
    ).toEqual({
      dueDate: '2026-02-28',
      pessimisticDueDate: '2026-03-05',
    });
  });
});

describe('Domain: Planejamento — Orcamentos, Metas e Distribuicao (BR-010)', () => {
  it('calcula alvo em valor fixo e em percentual da Receita Mensal Prevista', () => {
    expect(
      calculateBudgetTargetCents({
        mode: 'fixed_cents',
        targetValue: 150_000,
        expectedIncomeCents: 1_000_000,
      }),
    ).toBe(150_000);

    // 25% (2500 bps) de R$ 8.000,00 = R$ 2.000,00
    expect(
      calculateBudgetTargetCents({
        mode: 'percent_of_expected_income',
        targetValue: 2_500,
        expectedIncomeCents: 800_000,
      }),
    ).toBe(200_000);

    expect(
      calculateBudgetTargetCents({
        mode: 'percent_of_expected_income',
        targetValue: 2_500,
        expectedIncomeCents: 0,
      }),
    ).toBe(0);

    expect(() =>
      calculateBudgetTargetCents({
        mode: 'percent_of_expected_income',
        targetValue: 10_001,
        expectedIncomeCents: 500_000,
      }),
    ).toThrow();
  });

  it('classifica progresso de Teto de Despesa em ok, warning (>=80%) e exceeded (>100%)', () => {
    const ok = calculateExpenseCapProgress({
      targetCents: 100_000,
      consolidatedCents: 40_000,
      plannedTotalCents: 60_000,
    });
    expect(ok.status).toBe('ok');
    expect(ok.plannedPercentBps).toBe(6_000);
    expect(ok.remainingCents).toBe(40_000);

    const warning = calculateExpenseCapProgress({
      targetCents: 100_000,
      consolidatedCents: 50_000,
      plannedTotalCents: 85_000,
    });
    expect(warning.status).toBe('warning');
    expect(warning.plannedPercentBps).toBe(8_500);

    const exceeded = calculateExpenseCapProgress({
      targetCents: 100_000,
      consolidatedCents: 90_000,
      plannedTotalCents: 120_000,
    });
    expect(exceeded.status).toBe('exceeded');
    expect(exceeded.remainingCents).toBe(-20_000);
    expect(exceeded.plannedPercentBps).toBe(12_000);
  });

  it('classifica progresso de Meta de Dinheiro Guardado em behind, on_track e achieved', () => {
    expect(
      calculateSavingsGoalProgress({ targetCents: 200_000, achievedCents: 50_000 }),
    ).toMatchObject({ status: 'behind', percentBps: 2_500, remainingCents: 150_000 });

    expect(
      calculateSavingsGoalProgress({ targetCents: 200_000, achievedCents: 120_000 }),
    ).toMatchObject({ status: 'on_track', percentBps: 6_000, remainingCents: 80_000 });

    expect(
      calculateSavingsGoalProgress({ targetCents: 200_000, achievedCents: 250_000 }),
    ).toMatchObject({ status: 'achieved', percentBps: 12_500, remainingCents: 0 });
  });

  it('agrega multiplas metas de dinheiro guardado respeitando targetAccountId e evitando dupla contagem (CR-020)', () => {
    const accA = '11111111-1111-4111-8111-111111111111';
    const accB = '22222222-2222-4222-8222-222222222222';
    const byAccount = new Map<string, number>([
      [accA, 40_000],
      [accB, 60_000],
    ]);

    // Sem metas ativas -> undefined
    expect(
      aggregateSavingsGoalsProgress({
        goals: [],
        expectedIncomeCents: 500_000,
        savingsTotalCents: 100_000,
        savingsByAccountId: byAccount,
      }),
    ).toBeUndefined();

    // Meta percentual com receita prevista 0 -> alvo resolvido 0 -> undefined
    expect(
      aggregateSavingsGoalsProgress({
        goals: [{ mode: 'percent_of_expected_income', targetValue: 1_500, targetAccountId: null }],
        expectedIncomeCents: 0,
        savingsTotalCents: 100_000,
        savingsByAccountId: byAccount,
      }),
    ).toBeUndefined();

    // Meta especifica por caixinha contabiliza apenas aportes da caixinha alvo
    expect(
      aggregateSavingsGoalsProgress({
        goals: [{ mode: 'fixed_cents', targetValue: 100_000, targetAccountId: accA }],
        expectedIncomeCents: 500_000,
        savingsTotalCents: 100_000,
        savingsByAccountId: byAccount,
      }),
    ).toEqual({
      targetCents: 100_000,
      achievedCents: 40_000,
      percentBps: 4_000,
    });

    // Duas metas especificas na mesma caixinha somam os alvos sem duplicar o aporte da caixinha
    expect(
      aggregateSavingsGoalsProgress({
        goals: [
          { mode: 'fixed_cents', targetValue: 100_000, targetAccountId: accA },
          { mode: 'fixed_cents', targetValue: 60_000, targetAccountId: accA },
        ],
        expectedIncomeCents: 500_000,
        savingsTotalCents: 100_000,
        savingsByAccountId: byAccount,
      }),
    ).toEqual({
      targetCents: 160_000,
      achievedCents: 40_000,
      percentBps: 2_500,
    });

    // Duas metas especificas em caixinhas distintas somam alvos e aportes respectivos
    expect(
      aggregateSavingsGoalsProgress({
        goals: [
          { mode: 'fixed_cents', targetValue: 100_000, targetAccountId: accA },
          { mode: 'percent_of_expected_income', targetValue: 2_000, targetAccountId: accB },
        ],
        expectedIncomeCents: 500_000, // 20% = 100_000 -> total alvo = 200_000
        savingsTotalCents: 100_000,
        savingsByAccountId: byAccount,
      }),
    ).toEqual({
      targetCents: 200_000,
      achievedCents: 100_000,
      percentBps: 5_000,
    });

    // Meta global + meta especifica nao duplica aportes da caixinha especifica
    expect(
      aggregateSavingsGoalsProgress({
        goals: [
          { mode: 'fixed_cents', targetValue: 150_000, targetAccountId: null },
          { mode: 'fixed_cents', targetValue: 50_000, targetAccountId: accA },
        ],
        expectedIncomeCents: 500_000,
        savingsTotalCents: 100_000,
        savingsByAccountId: byAccount,
      }),
    ).toEqual({
      targetCents: 200_000,
      achievedCents: 100_000,
      percentBps: 5_000,
    });
  });

  it('calcula sugestoes de distribuicao misturando percentual e valor fixo', () => {
    const plan = calculateAllocationPlan({
      receivedAmountCents: 500_000, // R$ 5.000,00
      rules: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          label: 'Reserva de Emergencia 20%',
          targetAccountId: '22222222-2222-4222-8222-222222222222',
          mode: 'percent',
          value: 2_000,
          linkedRecurrenceId: null,
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          label: 'Caixinha Contas - Aluguel',
          targetAccountId: '44444444-4444-4444-8444-444444444444',
          mode: 'fixed_cents',
          value: 180_000,
          linkedRecurrenceId: '55555555-5555-4555-8555-555555555555',
        },
      ],
    });

    expect(plan.items).toHaveLength(2);
    expect(plan.items[0]?.suggestedAmountCents).toBe(100_000);
    expect(plan.items[1]?.suggestedAmountCents).toBe(180_000);
    expect(plan.totalSuggestedCents).toBe(280_000);
    expect(plan.remainingAfterAllocationCents).toBe(220_000);
    expect(plan.exceedsReceivedAmount).toBe(false);
  });

  it('valida contratos Zod de recorrencia, orcamento e categoria', () => {
    const validAccountId = '11111111-1111-4111-8111-111111111111';
    const validCardId = '22222222-2222-4222-8222-222222222222';

    // Rejeita receita em cartao de credito
    expect(
      createRecurrenceSchema.safeParse({
        kind: 'income',
        scope: 'personal',
        description: 'Salario',
        amountCents: 500_000,
        expectedDay: 5,
        startDate: '2026-04-01',
        creditCardId: validCardId,
      }).success,
    ).toBe(false);

    // Rejeita conta e cartao simultaneos
    expect(
      createRecurrenceSchema.safeParse({
        kind: 'expense',
        scope: 'personal',
        description: 'Internet',
        amountCents: 12_000,
        expectedDay: 10,
        startDate: '2026-04-01',
        accountId: validAccountId,
        creditCardId: validCardId,
      }).success,
    ).toBe(false);

    // Rejeita meta de economia com categoryId
    expect(
      createBudgetSchema.safeParse({
        budgetKind: 'savings_goal',
        scope: 'all',
        categoryId: validAccountId,
        mode: 'fixed_cents',
        targetValue: 100_000,
      }).success,
    ).toBe(false);

    // Aceita update de categoria para type = 'both'
    expect(
      updateCategorySchema.safeParse({
        type: 'both',
        archived: false,
        expectedVersion: 1,
      }).success,
    ).toBe(true);
  });
});
