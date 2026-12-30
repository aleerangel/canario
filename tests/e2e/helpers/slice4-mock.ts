import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import type { CreditCardSummaryDto } from '../../../src/domain/contracts/cards';
import type { CategoryDto } from '../../../src/domain/contracts/categories';
import type {
  DashboardResponseDto,
  DashboardScope,
} from '../../../src/domain/contracts/dashboard';
import type {
  AllocationRuleDto,
  AllocationSuggestionDto,
  ApplyAllocationsResponse,
  BudgetWithProgressDto,
  PlanningOverviewResponseDto,
  RecurrenceDto,
} from '../../../src/domain/contracts/planning';
import type { AccountSummaryDto } from '../../../src/domain/contracts/wallet';
import {
  addDaysToIsoDate,
  addMonthsToYearMonth,
  getTodayInSaoPaulo,
} from '../../../src/domain/date';
import {
  aggregateSavingsGoalsProgress,
  MAX_PERCENT_BPS,
} from '../../../src/domain/planning';
import { mockAuthenticatedSession, type MockUserProfile } from './auth-mock';

export const SLICE4_IDS = {
  accItau: '11111111-4444-4111-8111-111111111111',
  accBillsPocket: '22222222-4444-4222-8222-222222222222',
  accEmergency: '22222222-4444-4222-8222-222222222223',
  accWedding: '22222222-4444-4222-8222-222222222224',
  cardNubank: '66666666-4444-4666-8666-666666666661',
  catFood: '33333333-4444-4333-8333-333333333331',
  catLeisure: '33333333-4444-4333-8333-333333333332',
  catTransport: '33333333-4444-4333-8333-333333333333',
  catBothPersonal: '33333333-4444-4333-8333-333333333334',
  catBothBusiness: '33333333-4444-4333-8333-333333333335',
  recSalary: '44444444-4444-4444-8444-444444444441',
  recRent: '44444444-4444-4444-8444-444444444442',
  recInternet: '44444444-4444-4444-8444-444444444443',
  ruleEmergency: '55555555-4444-4555-8555-555555555551',
  ruleWedding: '55555555-4444-4555-8555-555555555552',
  budgetFoodCap: '77777777-4444-4777-8777-777777777771',
  budgetLeisureCap: '77777777-4444-4777-8777-777777777772',
  budgetEmergencyGoal: '77777777-4444-4777-8777-777777777773',
} as const;

export type PlanningMockScenario = 'normal' | 'empty' | 'error';

export interface RecordedSlice4Mutation {
  method: string;
  pathname: string;
  body: Record<string, unknown> | null;
  idempotencyKey: string | null;
}

export interface Slice4MockOptions {
  scenario?: PlanningMockScenario;
  emptyBudgets?: boolean;
  savingsContributionsByAccountId?: Record<string, number>;
  user?: Partial<MockUserProfile>;
  archiveCategoryOnDeleteIds?: string[];
}

export interface Slice4MockController {
  getMutations: () => RecordedSlice4Mutation[];
  setScenario: (next: PlanningMockScenario) => void;
  getCurrentMonth: () => string;
}

function makeUuid(prefix: string, seq: number): string {
  const padded = String(seq).padStart(12, '0');
  return `${prefix}-4444-4444-8444-${padded}`;
}

export async function assertStrictSlice4A11y(
  page: Page,
  contextLabel: string,
): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const blocking = results.violations.filter(
    (v) =>
      v.impact === 'critical' ||
      v.impact === 'serious' ||
      v.impact === 'moderate' ||
      v.id === 'label-content-name-mismatch' ||
      v.id === 'nested-interactive',
  );

  const summary = blocking.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((node) => ({
      target: node.target,
      failureSummary: node.failureSummary,
    })),
  }));

  expect(
    summary,
    `Violações WCAG 2.1 AA / regras estritas em "${contextLabel}": ${JSON.stringify(summary, null, 2)}`,
  ).toEqual([]);
}

export async function mockSlice4PlanningApi(
  page: Page,
  options: Slice4MockOptions = {},
): Promise<Slice4MockController> {
  await mockAuthenticatedSession(page, {
    businessModeEnabled: true,
    ...options.user,
  });

  const referenceDate = getTodayInSaoPaulo();
  const currentMonth = referenceDate.slice(0, 7);
  let scenario: PlanningMockScenario = options.scenario ?? 'normal';
  const mutations: RecordedSlice4Mutation[] = [];
  const archiveOnDeleteIds = new Set<string>(options.archiveCategoryOnDeleteIds ?? []);
  let seq = 100;

  const expectedIncomeByScope = {
    all: 1_625_000,
    personal: 1_200_000,
    business: 425_000,
  };

  const accounts: AccountSummaryDto[] = [
    {
      id: SLICE4_IDS.accItau,
      name: 'Itaú Conta',
      role: 'operational',
      initialBalanceCents: 1_450_000,
      currentBalanceCents: 1_450_000,
      reservedTotalCents: 0,
      freeBalanceCents: 1_450_000,
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
      totalYieldCents: 0,
      averageMonthlyContributionCents: 0,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.accBillsPocket,
      name: 'Caixinha de Contas',
      role: 'bills_pocket',
      initialBalanceCents: 380_000,
      currentBalanceCents: 380_000,
      reservedTotalCents: 0,
      freeBalanceCents: 380_000,
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
      totalYieldCents: 0,
      averageMonthlyContributionCents: 0,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.accEmergency,
      name: 'Reserva de Emergência',
      role: 'emergency_reserve',
      initialBalanceCents: 3_600_000,
      currentBalanceCents: 3_600_000,
      reservedTotalCents: 0,
      freeBalanceCents: 3_600_000,
      cdiPercentBps: 10_000,
      targetAmountCents: 6_000_000,
      targetDate: null,
      targetMonths: 6,
      totalYieldCents: 120_000,
      averageMonthlyContributionCents: 150_000,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.accWedding,
      name: 'Caixinha Casamento',
      role: 'goal_pocket',
      initialBalanceCents: 1_850_000,
      currentBalanceCents: 1_850_000,
      reservedTotalCents: 0,
      freeBalanceCents: 1_850_000,
      cdiPercentBps: 11_500,
      targetAmountCents: 4_500_000,
      targetDate: '2028-06-01',
      targetMonths: null,
      totalYieldCents: 64_000,
      averageMonthlyContributionCents: 150_000,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  const cards: CreditCardSummaryDto[] = [
    {
      id: SLICE4_IDS.cardNubank,
      name: 'Nubank Ultravioleta',
      limitCents: 1_000_000,
      closingDay: 25,
      dueDay: 5,
      defaultAccountId: SLICE4_IDS.accItau,
      visualTheme: null,
      resolvedVisualTheme: 'purple',
      archivedAt: null,
      version: 1,
      usedLimitCents: 150_000,
      availableLimitCents: 850_000,
      openInvoicesCount: 0,
      currentInvoice: {
        id: null,
        creditCardId: SLICE4_IDS.cardNubank,
        billingMonth: currentMonth,
        closingDate: `${currentMonth}-25`,
        dueDate: `${currentMonth}-05`,
        status: 'open',
        grossExpensesCents: 0,
        refundsCents: 0,
        netTotalCents: 0,
        paidTotalCents: 0,
        remainingCents: 0,
        reservedCents: 0,
        uncoveredCents: 0,
        coverageStatus: 'unreserved',
        version: null,
      },
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  let categories: CategoryDto[] = [
    {
      id: SLICE4_IDS.catFood,
      name: 'Alimentação',
      type: 'expense',
      scope: 'personal',
      colorToken: 'accent.interactive',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.catLeisure,
      name: 'Lazer & Saídas',
      type: 'expense',
      scope: 'personal',
      colorToken: 'semantic.warning',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.catTransport,
      name: 'Transporte',
      type: 'expense',
      scope: 'personal',
      colorToken: 'semantic.info',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.catBothPersonal,
      name: 'Reembolsos & Ajustes',
      type: 'both',
      scope: 'personal',
      colorToken: 'semantic.info',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.catBothBusiness,
      name: 'Vendas & Serviços',
      type: 'both',
      scope: 'business',
      colorToken: 'semantic.positive',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  let recurrences: RecurrenceDto[] = [
    {
      id: SLICE4_IDS.recSalary,
      kind: 'income',
      scope: 'personal',
      description: 'Salário Mensal',
      amountCents: 1_200_000,
      frequency: 'monthly',
      expectedDay: 5,
      pessimisticDay: 7,
      startDate: '2026-01-05',
      endDate: null,
      accountId: SLICE4_IDS.accItau,
      accountName: 'Itaú Conta',
      creditCardId: null,
      creditCardName: null,
      categoryId: SLICE4_IDS.catBothPersonal,
      categoryName: 'Reembolsos & Ajustes',
      active: true,
      allocationRules: [
        {
          id: SLICE4_IDS.ruleEmergency,
          label: 'Reserva de Emergência',
          targetAccountId: SLICE4_IDS.accEmergency,
          mode: 'percent',
          value: 1000, // 10%
          linkedRecurrenceId: null,
        },
        {
          id: SLICE4_IDS.ruleWedding,
          label: 'Caixinha Casamento',
          targetAccountId: SLICE4_IDS.accWedding,
          mode: 'fixed_cents',
          value: 150_000,
          linkedRecurrenceId: null,
        },
      ],
      pendingOccurrencesCount: 3,
      nextDueDate: addDaysToIsoDate(referenceDate, 5),
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.recRent,
      kind: 'expense',
      scope: 'personal',
      description: 'Aluguel',
      amountCents: 280_000,
      frequency: 'monthly',
      expectedDay: 10,
      pessimisticDay: null,
      startDate: '2026-01-10',
      endDate: null,
      accountId: SLICE4_IDS.accItau,
      accountName: 'Itaú Conta',
      creditCardId: null,
      creditCardName: null,
      categoryId: SLICE4_IDS.catFood,
      categoryName: 'Alimentação',
      active: true,
      allocationRules: [],
      pendingOccurrencesCount: 3,
      nextDueDate: addDaysToIsoDate(referenceDate, 10),
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE4_IDS.recInternet,
      kind: 'expense',
      scope: 'personal',
      description: 'Internet Fibra',
      amountCents: 14_990,
      frequency: 'monthly',
      expectedDay: 15,
      pessimisticDay: null,
      startDate: '2026-01-15',
      endDate: null,
      accountId: null,
      accountName: null,
      creditCardId: SLICE4_IDS.cardNubank,
      creditCardName: 'Nubank Ultravioleta',
      categoryId: null,
      categoryName: null,
      active: true,
      allocationRules: [],
      pendingOccurrencesCount: 3,
      nextDueDate: addDaysToIsoDate(referenceDate, 15),
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  interface InternalBudget {
    id: string;
    budgetKind: 'expense_cap' | 'savings_goal';
    scope: 'all' | 'personal' | 'business';
    categoryId: string | null;
    targetAccountId: string | null;
    mode: 'fixed_cents' | 'percent_of_expected_income';
    targetValue: number;
    consolidatedCents: number;
    plannedTotalCents: number;
    active: boolean;
    version: number;
    createdAt: string;
    updatedAt: string;
  }

  let budgets: InternalBudget[] = options.emptyBudgets
    ? []
    : [
        {
          id: SLICE4_IDS.budgetFoodCap,
          budgetKind: 'expense_cap',
          scope: 'all',
          categoryId: SLICE4_IDS.catFood,
          targetAccountId: null,
          mode: 'fixed_cents',
          targetValue: 200_000,
          consolidatedCents: 132_000,
          plannedTotalCents: 152_000,
          active: true,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
        {
          id: SLICE4_IDS.budgetLeisureCap,
          budgetKind: 'expense_cap',
          scope: 'all',
          categoryId: SLICE4_IDS.catLeisure,
          targetAccountId: null,
          mode: 'percent_of_expected_income',
          targetValue: 1000, // 10%
          consolidatedCents: 148_000,
          plannedTotalCents: 148_000,
          active: true,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
        {
          id: SLICE4_IDS.budgetEmergencyGoal,
          budgetKind: 'savings_goal',
          scope: 'all',
          categoryId: null,
          targetAccountId: SLICE4_IDS.accEmergency,
          mode: 'percent_of_expected_income',
          targetValue: 1500, // 15%
          consolidatedCents: 150_000,
          plannedTotalCents: 150_000,
          active: true,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ];

  const savingsByAccountId = new Map<string, number>(
    Object.entries(options.savingsContributionsByAccountId ?? {}),
  );
  const savingsTotalCents = Array.from(savingsByAccountId.values()).reduce(
    (sum, cents) => sum + Math.max(0, cents),
    0,
  );

  function toBudgetWithProgress(b: InternalBudget): BudgetWithProgressDto {
    const cat = b.categoryId ? categories.find((c) => c.id === b.categoryId) : null;
    const acc = b.targetAccountId ? accounts.find((a) => a.id === b.targetAccountId) : null;
    const baseIncome = expectedIncomeByScope[b.scope];
    const resolvedTargetCents =
      b.mode === 'fixed_cents'
        ? b.targetValue
        : Math.round((baseIncome * b.targetValue) / MAX_PERCENT_BPS);
    const consolidatedPercentBps =
      resolvedTargetCents > 0
        ? Math.min(100_000, Math.round((b.consolidatedCents * MAX_PERCENT_BPS) / resolvedTargetCents))
        : 0;
    const plannedPercentBps =
      resolvedTargetCents > 0
        ? Math.min(100_000, Math.round((b.plannedTotalCents * MAX_PERCENT_BPS) / resolvedTargetCents))
        : 0;

    let status: BudgetWithProgressDto['status'];
    if (b.budgetKind === 'expense_cap') {
      if (plannedPercentBps >= 10_000) status = 'exceeded';
      else if (plannedPercentBps >= 8_000) status = 'warning';
      else status = 'ok';
    } else {
      if (consolidatedPercentBps >= 10_000) status = 'achieved';
      else if (consolidatedPercentBps >= 5_000) status = 'on_track';
      else status = 'behind';
    }

    return {
      id: b.id,
      budgetKind: b.budgetKind,
      scope: b.scope,
      categoryId: b.categoryId,
      categoryName: cat?.name ?? null,
      categoryColorToken: cat?.colorToken ?? null,
      targetAccountId: b.targetAccountId,
      targetAccountName: acc?.name ?? null,
      mode: b.mode,
      targetValue: b.targetValue,
      active: b.active,
      version: b.version,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
      expectedIncomeBaseCents: baseIncome,
      resolvedTargetCents,
      consolidatedCents: b.consolidatedCents,
      plannedTotalCents: b.plannedTotalCents,
      remainingCents: resolvedTargetCents - b.plannedTotalCents,
      consolidatedPercentBps,
      plannedPercentBps,
      status,
    };
  }

  // ---- Interceptação de rotas ----

  await page.route('**/api/v1/accounts', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accounts }),
      });
      return;
    }
    await route.fallback();
  });

  await page.route('**/api/v1/cards', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ cards }),
      });
      return;
    }
    await route.fallback();
  });

  await page.route('**/api/v1/planning**', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }

    if (scenario === 'error') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Falha simulada ao carregar planejamento.',
          },
        }),
      });
      return;
    }

    const url = new URL(route.request().url());
    const month = url.searchParams.get('month') ?? currentMonth;
    const scope = (url.searchParams.get('scope') ?? 'all') as 'all' | 'personal' | 'business';
    const includeArchived = url.searchParams.get('includeArchivedCategories') === 'true';

    if (scenario === 'empty') {
      const emptyPayload: PlanningOverviewResponseDto = {
        month,
        scope,
        referenceDate,
        expectedIncomeByScope: { all: 0, personal: 0, business: 0 },
        categories: [],
        budgets: [],
        recurrences: [],
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(emptyPayload),
      });
      return;
    }

    const visibleCategories = includeArchived
      ? categories
      : categories.filter((c) => c.archivedAt === null);

    const visibleBudgets = budgets
      .filter((b) => scope === 'all' || b.scope === 'all' || b.scope === scope)
      .map(toBudgetWithProgress);

    const payload: PlanningOverviewResponseDto = {
      month,
      scope,
      referenceDate,
      expectedIncomeByScope,
      categories: visibleCategories,
      budgets: visibleBudgets,
      recurrences,
    };

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  // ---- Categorias CRUD ----
  await page.route('**/api/v1/categories**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const pathname = url.pathname;
    const idempotencyKey = req.headers()['idempotency-key'] ?? null;

    if (method === 'GET' && pathname === '/api/v1/categories') {
      const includeArchived = url.searchParams.get('includeArchived') === 'true';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          categories: includeArchived
            ? categories
            : categories.filter((c) => c.archivedAt === null),
        }),
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/v1/categories') {
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      mutations.push({ method, pathname, body, idempotencyKey });
      seq += 1;
      const nowIso = new Date().toISOString();
      const created: CategoryDto = {
        id: makeUuid('33333333', seq),
        name: String(body.name ?? ''),
        type: (body.type as CategoryDto['type']) ?? 'expense',
        scope: (body.scope as CategoryDto['scope']) ?? 'personal',
        colorToken: (body.colorToken as string) ?? 'accent.interactive',
        icon: null,
        archivedAt: null,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      categories = [...categories, created];
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ category: created }),
      });
      return;
    }

    const match = pathname.match(/^\/api\/v1\/categories\/([^/]+)$/);
    if (match) {
      const catId = match[1]!;
      const existing = categories.find((c) => c.id === catId);
      if (!existing) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Categoria não encontrada.' } }),
        });
        return;
      }

      if (method === 'PATCH') {
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        mutations.push({ method, pathname, body, idempotencyKey });
        const updated: CategoryDto = {
          ...existing,
          name: body.name !== undefined ? String(body.name) : existing.name,
          type: body.type !== undefined ? (body.type as CategoryDto['type']) : existing.type,
          scope: body.scope !== undefined ? (body.scope as CategoryDto['scope']) : existing.scope,
          archivedAt:
            body.archived === true
              ? new Date().toISOString()
              : body.archived === false
                ? null
                : existing.archivedAt,
          version: existing.version + 1,
        };
        categories = categories.map((c) => (c.id === catId ? updated : c));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ category: updated }),
        });
        return;
      }

      if (method === 'DELETE') {
        mutations.push({ method, pathname, body: null, idempotencyKey });
        const shouldArchive =
          archiveOnDeleteIds.has(catId) ||
          catId === SLICE4_IDS.catFood ||
          catId === SLICE4_IDS.catBothPersonal;
        if (shouldArchive) {
          const archived: CategoryDto = {
            ...existing,
            archivedAt: new Date().toISOString(),
            version: existing.version + 1,
          };
          categories = categories.map((c) => (c.id === catId ? archived : c));
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ deleted: false, archived: true, category: archived }),
          });
        } else {
          categories = categories.filter((c) => c.id !== catId);
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ deleted: true, archived: false }),
          });
        }
        return;
      }
    }

    await route.fallback();
  });

  // ---- Orçamentos CRUD ----
  await page.route('**/api/v1/budgets**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const pathname = url.pathname;
    const idempotencyKey = req.headers()['idempotency-key'] ?? null;

    if (method === 'POST' && pathname === '/api/v1/budgets') {
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      mutations.push({ method, pathname, body, idempotencyKey });
      seq += 1;
      const nowIso = new Date().toISOString();
      const budgetKind = (body.budgetKind as 'expense_cap' | 'savings_goal') ?? 'expense_cap';
      const targetAccountId = (body.targetAccountId as string | null) ?? null;
      const initialSavedCents =
        budgetKind === 'savings_goal'
          ? targetAccountId
            ? Math.max(0, savingsByAccountId.get(targetAccountId) ?? 0)
            : savingsTotalCents
          : 0;
      const created: InternalBudget = {
        id: makeUuid('77777777', seq),
        budgetKind,
        scope: (body.scope as 'all' | 'personal' | 'business') ?? 'all',
        categoryId: (body.categoryId as string | null) ?? null,
        targetAccountId,
        mode: (body.mode as 'fixed_cents' | 'percent_of_expected_income') ?? 'fixed_cents',
        targetValue: Number(body.targetValue ?? 0),
        consolidatedCents: initialSavedCents,
        plannedTotalCents: initialSavedCents,
        active: body.active !== false,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      budgets = [...budgets, created];
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ budget: toBudgetWithProgress(created) }),
      });
      return;
    }

    const match = pathname.match(/^\/api\/v1\/budgets\/([^/]+)$/);
    if (match) {
      const budgetId = match[1]!;
      const existing = budgets.find((b) => b.id === budgetId);
      if (!existing) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Orçamento não encontrado.' } }),
        });
        return;
      }

      if (method === 'PATCH') {
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        mutations.push({ method, pathname, body, idempotencyKey });
        const updated: InternalBudget = {
          ...existing,
          scope: body.scope !== undefined ? (body.scope as InternalBudget['scope']) : existing.scope,
          categoryId:
            body.categoryId !== undefined ? (body.categoryId as string | null) : existing.categoryId,
          targetAccountId:
            body.targetAccountId !== undefined
              ? (body.targetAccountId as string | null)
              : existing.targetAccountId,
          mode: body.mode !== undefined ? (body.mode as InternalBudget['mode']) : existing.mode,
          targetValue:
            body.targetValue !== undefined ? Number(body.targetValue) : existing.targetValue,
          version: existing.version + 1,
          updatedAt: new Date().toISOString(),
        };
        budgets = budgets.map((b) => (b.id === budgetId ? updated : b));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ budget: toBudgetWithProgress(updated) }),
        });
        return;
      }

      if (method === 'DELETE') {
        mutations.push({ method, pathname, body: null, idempotencyKey });
        budgets = budgets.filter((b) => b.id !== budgetId);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ deleted: true }),
        });
        return;
      }
    }

    await route.fallback();
  });

  // ---- Recorrências & Distribuição ----
  await page.route('**/api/v1/recurrences**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const pathname = url.pathname;
    const idempotencyKey = req.headers()['idempotency-key'] ?? null;

    // GET /api/v1/recurrences/:id/allocation-suggestions
    const sugMatch = pathname.match(/^\/api\/v1\/recurrences\/([^/]+)\/allocation-suggestions$/);
    if (sugMatch && method === 'GET') {
      const recId = sugMatch[1]!;
      const rec = recurrences.find((r) => r.id === recId);
      if (!rec) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Recorrência não encontrada.' } }),
        });
        return;
      }

      const amountParam = Number(url.searchParams.get('amountCents') ?? rec.amountCents);
      const receivedAmountCents = Number.isFinite(amountParam) && amountParam > 0 ? amountParam : rec.amountCents;

      const suggestions: AllocationSuggestionDto[] = rec.allocationRules.map((rule) => {
        const targetAcc = accounts.find((a) => a.id === rule.targetAccountId);
        const suggestedAmountCents =
          rule.mode === 'fixed_cents'
            ? rule.value
            : Math.round((receivedAmountCents * rule.value) / MAX_PERCENT_BPS);
        return {
          ruleId: rule.id,
          label: rule.label,
          sourceAccountId: rec.accountId,
          targetAccountId: rule.targetAccountId,
          targetAccountName: targetAcc?.name ?? 'Caixinha',
          targetAccountRole: targetAcc?.role ?? 'goal_pocket',
          mode: rule.mode,
          ruleValue: rule.value,
          suggestedAmountCents,
          linkedRecurrenceId: rule.linkedRecurrenceId,
          linkedTransactionId: null,
          linkedTransactionDescription: null,
          linkedTransactionDueDate: null,
          linkedTransactionAmountCents: null,
        };
      });

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          recurrenceId: rec.id,
          sourceAccountId: rec.accountId,
          receivedAmountCents,
          suggestions,
        }),
      });
      return;
    }

    // POST /api/v1/recurrences/:id/apply-allocations
    const applyMatch = pathname.match(/^\/api\/v1\/recurrences\/([^/]+)\/apply-allocations$/);
    if (applyMatch && method === 'POST') {
      const recId = applyMatch[1]!;
      const body = (req.postDataJSON() ?? {}) as {
        sourceAccountId: string;
        date?: string;
        items: Array<{ targetAccountId: string; amountCents: number; reserveTransactionId?: string | null }>;
      };
      mutations.push({ method, pathname, body: body as unknown as Record<string, unknown>, idempotencyKey });

      const totalAllocatedCents = body.items.reduce((sum, item) => sum + item.amountCents, 0);
      const transfers = body.items.map((item) => {
        seq += 1;
        return {
          transferGroupId: makeUuid('99999999', seq),
          targetAccountId: item.targetAccountId,
          amountCents: item.amountCents,
          reservationId: item.reserveTransactionId ? makeUuid('88888888', seq) : null,
        };
      });

      const response: ApplyAllocationsResponse = {
        recurrenceId: recId,
        sourceAccountId: body.sourceAccountId,
        date: body.date ?? referenceDate,
        totalAllocatedCents,
        transfers,
      };

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(response),
      });
      return;
    }

    // POST /api/v1/recurrences
    if (method === 'POST' && pathname === '/api/v1/recurrences') {
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      mutations.push({ method, pathname, body, idempotencyKey });
      seq += 1;
      const nowIso = new Date().toISOString();
      const accountId = (body.accountId as string | null) ?? null;
      const creditCardId = (body.creditCardId as string | null) ?? null;
      const categoryId = (body.categoryId as string | null) ?? null;
      const acc = accountId ? accounts.find((a) => a.id === accountId) : null;
      const card = creditCardId ? cards.find((c) => c.id === creditCardId) : null;
      const cat = categoryId ? categories.find((c) => c.id === categoryId) : null;

      const created: RecurrenceDto = {
        id: makeUuid('44444444', seq),
        kind: (body.kind as 'income' | 'expense') ?? 'expense',
        scope: (body.scope as 'personal' | 'business') ?? 'personal',
        description: String(body.description ?? ''),
        amountCents: Number(body.amountCents ?? 0),
        frequency: (body.frequency as 'monthly' | 'yearly') ?? 'monthly',
        expectedDay: Number(body.expectedDay ?? 5),
        pessimisticDay: (body.pessimisticDay as number | null) ?? null,
        startDate: String(body.startDate ?? referenceDate),
        endDate: (body.endDate as string | null) ?? null,
        accountId,
        accountName: acc?.name ?? null,
        creditCardId,
        creditCardName: card?.name ?? null,
        categoryId,
        categoryName: cat?.name ?? null,
        active: body.active !== false,
        allocationRules: [],
        pendingOccurrencesCount: 3, // >= 60 dias materializados (BR-011)
        nextDueDate: addDaysToIsoDate(referenceDate, 7),
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      recurrences = [...recurrences, created];

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          recurrence: created,
          materializedCount: 3,
        }),
      });
      return;
    }

    // PATCH / DELETE /api/v1/recurrences/:id
    const recMatch = pathname.match(/^\/api\/v1\/recurrences\/([^/]+)$/);
    if (recMatch) {
      const recId = recMatch[1]!;
      const existing = recurrences.find((r) => r.id === recId);
      if (!existing) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Recorrência não encontrada.' } }),
        });
        return;
      }

      if (method === 'PATCH') {
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        mutations.push({ method, pathname, body, idempotencyKey });

        let nextRules: AllocationRuleDto[] = existing.allocationRules;
        if (Array.isArray(body.allocationRules)) {
          nextRules = body.allocationRules.map((raw) => {
            const item = raw as Record<string, unknown>;
            seq += 1;
            return {
              id: typeof item.id === 'string' ? item.id : makeUuid('55555555', seq),
              label: String(item.label ?? ''),
              targetAccountId: String(item.targetAccountId ?? ''),
              mode: (item.mode as 'fixed_cents' | 'percent') ?? 'fixed_cents',
              value: Number(item.value ?? 0),
              linkedRecurrenceId: (item.linkedRecurrenceId as string | null) ?? null,
            };
          });
        }

        const nextActive = body.active !== undefined ? Boolean(body.active) : existing.active;
        const updated: RecurrenceDto = {
          ...existing,
          description: body.description !== undefined ? String(body.description) : existing.description,
          amountCents: body.amountCents !== undefined ? Number(body.amountCents) : existing.amountCents,
          expectedDay: body.expectedDay !== undefined ? Number(body.expectedDay) : existing.expectedDay,
          pessimisticDay:
            body.pessimisticDay !== undefined
              ? (body.pessimisticDay as number | null)
              : existing.pessimisticDay,
          active: nextActive,
          allocationRules: nextRules,
          pendingOccurrencesCount: nextActive ? Math.max(2, existing.pendingOccurrencesCount) : 0,
          version: existing.version + 1,
          updatedAt: new Date().toISOString(),
        };
        recurrences = recurrences.map((r) => (r.id === recId ? updated : r));

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            recurrence: updated,
            updatedPendingCount: nextActive ? 2 : 0,
            removedPendingCount: nextActive ? 0 : 3,
          }),
        });
        return;
      }

      if (method === 'DELETE') {
        mutations.push({ method, pathname, body: null, idempotencyKey });
        recurrences = recurrences.filter((r) => r.id !== recId);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            deleted: true,
            removedPendingCount: 3,
          }),
        });
        return;
      }
    }

    await route.fallback();
  });

  // ---- Dashboard (/painel) refletindo metas ativas de dinheiro guardado ----
  await page.route('**/api/v1/dashboard**', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }

    const url = new URL(route.request().url());
    const month = url.searchParams.get('month') ?? currentMonth;
    const rawScope = url.searchParams.get('scope') ?? 'all';
    const scope: DashboardScope =
      rawScope === 'personal' || rawScope === 'business' ? rawScope : 'all';
    const evolutionMonths = url.searchParams.get('evolutionMonths') === '12' ? 12 : 6;

    const plannedIncomeCents = expectedIncomeByScope[scope];
    const consolidatedIncomeCents =
      scope === 'business' ? 300_000 : scope === 'personal' ? 1_200_000 : 1_500_000;
    const consolidatedExpenseCents =
      scope === 'business' ? 120_000 : scope === 'personal' ? 420_000 : 540_000;
    const plannedExpenseCents =
      scope === 'business' ? 155_000 : scope === 'personal' ? 520_000 : 675_000;
    const consolidatedBalanceCents = consolidatedIncomeCents - consolidatedExpenseCents;
    const savingsRateBps =
      consolidatedIncomeCents > 0
        ? Math.round((consolidatedBalanceCents * MAX_PERCENT_BPS) / consolidatedIncomeCents)
        : null;

    const activeGoals =
      scope === 'business'
        ? []
        : budgets
            .filter(
              (b) =>
                b.active &&
                b.budgetKind === 'savings_goal' &&
                (b.scope === 'all' || b.scope === 'personal'),
            )
            .map((b) => ({
              mode: b.mode,
              targetValue: b.targetValue,
              targetAccountId: b.targetAccountId,
            }));

    const savingsGoalProgress =
      scope !== 'business' && activeGoals.length > 0
        ? aggregateSavingsGoalsProgress({
            goals: activeGoals,
            expectedIncomeCents: plannedIncomeCents,
            savingsTotalCents,
            savingsByAccountId,
          })
        : undefined;

    const payload: DashboardResponseDto = {
      month,
      scope,
      evolutionMonths,
      referenceDate,
      todayPendingCard: { count: 0, overdueCount: 0, items: [] },
      freeToSpend: {
        freeCents: 1_450_000,
        deficitCents: 0,
        operationalTotalCents: 1_450_000,
        upcomingUncoveredCents: 0,
        curve60d: [{ date: referenceDate, balanceCents: 1_450_000 }],
      },
      walletCards: [],
      monthlySummary: {
        consolidated: {
          incomeCents: consolidatedIncomeCents,
          expenseCents: consolidatedExpenseCents,
          balanceCents: consolidatedBalanceCents,
          savingsRateBps,
        },
        planned: {
          incomeCents: plannedIncomeCents,
          expenseCents: plannedExpenseCents,
          balanceCents: plannedIncomeCents - plannedExpenseCents,
        },
        ...(savingsGoalProgress ? { savingsGoalProgress } : {}),
      },
      categoriesBreakdown: { expenses: [], incomes: [] },
      evolution: Array.from({ length: evolutionMonths }, (_, idx) => ({
        month: addMonthsToYearMonth(month, -(evolutionMonths - 1 - idx)),
        incomeCents: consolidatedIncomeCents,
        expenseCents: consolidatedExpenseCents,
        balanceCents: consolidatedBalanceCents,
      })),
      radar: [],
    };

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  return {
    getMutations: () => [...mutations],
    setScenario: (next) => {
      scenario = next;
    },
    getCurrentMonth: () => currentMonth,
  };
}
