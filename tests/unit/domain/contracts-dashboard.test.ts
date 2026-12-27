import { describe, expect, it } from 'vitest';
import {
  dashboardQuerySchema,
  dashboardResponseSchema,
} from '../../../src/domain/contracts/dashboard';

describe('domain/contracts/dashboard — CTR-API-001 secao 2.1', () => {
  it('aplica defaults canonicos em dashboardQuerySchema e valida parametros', () => {
    expect(dashboardQuerySchema.parse({})).toEqual({
      scope: 'all',
      evolutionMonths: 6,
    });

    expect(
      dashboardQuerySchema.parse({
        month: '2026-10',
        scope: 'business',
        evolutionMonths: '12',
      }),
    ).toEqual({
      month: '2026-10',
      scope: 'business',
      evolutionMonths: 12,
    });

    expect(() =>
      dashboardQuerySchema.parse({
        month: '2026-13',
      }),
    ).toThrow();

    expect(() =>
      dashboardQuerySchema.parse({
        evolutionMonths: '3',
      }),
    ).toThrow();
  });

  it('valida payload consolidado completo do Painel sem campos das Fatias 3 e 4', () => {
    const parsed = dashboardResponseSchema.parse({
      month: '2026-10',
      scope: 'all',
      evolutionMonths: 6,
      referenceDate: '2026-10-10',
      todayPendingCard: {
        count: 1,
        overdueCount: 1,
        items: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            description: 'Internet',
            amountCents: 12_990,
            dueDate: '2026-10-08',
            isOverdue: true,
            accountId: '22222222-2222-4222-8222-222222222222',
            accountName: 'Conta Principal',
            categoryId: null,
            categoryName: null,
            reservedCents: 0,
            uncoveredCents: 12_990,
            coverageStatus: 'unreserved',
            version: 1,
          },
        ],
      },
      freeToSpend: {
        freeCents: 100_000,
        deficitCents: 0,
        operationalTotalCents: 112_990,
        upcomingUncoveredCents: 12_990,
        curve60d: [{ date: '2026-10-10', balanceCents: 100_000 }],
      },
      walletCards: [],
      monthlySummary: {
        consolidated: {
          incomeCents: 500_000,
          expenseCents: 200_000,
          balanceCents: 300_000,
          savingsRateBps: 6000,
        },
        planned: {
          incomeCents: 500_000,
          expenseCents: 212_990,
          balanceCents: 287_010,
        },
      },
      categoriesBreakdown: {
        expenses: [
          {
            categoryId: null,
            name: 'Sem categoria',
            colorToken: null,
            consolidatedCents: 200_000,
            plannedTotalCents: 212_990,
            shareBps: 10_000,
          },
        ],
        incomes: [],
      },
      evolution: [
        {
          month: '2026-10',
          incomeCents: 500_000,
          expenseCents: 200_000,
          balanceCents: 300_000,
        },
      ],
      radar: [],
    });

    expect(parsed.walletCards).toEqual([]);
    expect(parsed.monthlySummary.savingsGoalProgress).toBeUndefined();
    expect(parsed.categoriesBreakdown.expenses[0]?.budgetAlert).toBeUndefined();
  });
});
