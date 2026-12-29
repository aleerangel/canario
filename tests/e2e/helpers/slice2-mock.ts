import type { Page } from '@playwright/test';
import type { CategoryDto } from '../../../src/domain/contracts/categories';
import type {
  CategoriesBreakdownDto,
  DashboardEvolutionPointDto,
  DashboardResponseDto,
  DashboardScope,
  FreeToSpendDto,
  MonthlySummaryDto,
  RadarItemDto,
  TodayPendingCardDto,
  TodayPendingItemDto,
  WalletCardSummaryDto,
} from '../../../src/domain/contracts/dashboard';
import type { AccountSummaryDto } from '../../../src/domain/contracts/wallet';
import { addDaysToIsoDate, addMonthsToYearMonth } from '../../../src/domain/date';
import { mockAuthenticatedSession, type MockUserProfile } from './auth-mock';

export const SLICE2_IDS = {
  operationalAccount: '11111111-2222-4111-8111-111111111111',
  billsPocket: '22222222-2222-4222-8222-222222222222',
  catHousing: '33333333-2222-4333-8333-333333333331',
  catFood: '33333333-2222-4333-8333-333333333332',
  catOpsBusiness: '33333333-2222-4333-8333-333333333333',
  catSalary: '33333333-2222-4333-8333-333333333334',
  catServices: '33333333-2222-4333-8333-333333333335',
  pendingOverdueExpense: '44444444-2222-4444-8444-444444444441',
  pendingTodayIncome: '44444444-2222-4444-8444-444444444442',
  radarReserved: '55555555-2222-4555-8555-555555555551',
  radarPartial: '55555555-2222-4555-8555-555555555552',
  radarUncoveredPersonal: '55555555-2222-4555-8555-555555555553',
  radarUncoveredBusiness: '55555555-2222-4555-8555-555555555554',
  cardNubank: '66666666-2222-4666-8666-666666666661',
  radarInvoiceNubank: '77777777-2222-4777-8777-777777777771',
} as const;

export type DashboardMockScenario = 'healthy' | 'deficit' | 'empty' | 'error';

export interface RecordedDashboardRequest {
  month: string | null;
  scope: string | null;
  evolutionMonths: string | null;
}

export interface RecordedSlice2Mutation {
  method: string;
  pathname: string;
  body: Record<string, unknown> | null;
  idempotencyKey: string | null;
}

export interface Slice2MockOptions {
  scenario?: DashboardMockScenario;
  user?: Partial<MockUserProfile>;
  settleDelayMs?: number;
  batchDelayMs?: number;
  failDashboardOnce?: boolean;
  includeRadarInvoice?: boolean;
}

export interface Slice2MockController {
  getDashboardRequests: () => RecordedDashboardRequest[];
  getMutations: () => RecordedSlice2Mutation[];
  setScenario: (scenario: DashboardMockScenario) => void;
  getReferenceDate: () => string;
}

function getTodayIsoSaoPaulo(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

function createAccounts(): AccountSummaryDto[] {
  return [
    {
      id: SLICE2_IDS.operationalAccount,
      name: 'Itaú Conta',
      role: 'operational',
      initialBalanceCents: 650_000,
      currentBalanceCents: 650_000,
      reservedTotalCents: 0,
      freeBalanceCents: 650_000,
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
      id: SLICE2_IDS.billsPocket,
      name: 'Caixinha de Contas',
      role: 'bills_pocket',
      initialBalanceCents: 500_000,
      currentBalanceCents: 500_000,
      reservedTotalCents: 180_000,
      freeBalanceCents: 320_000,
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
  ];
}

function createCategories(): CategoryDto[] {
  return [
    {
      id: SLICE2_IDS.catHousing,
      name: 'Moradia',
      type: 'expense',
      scope: 'personal',
      colorToken: 'neutral',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE2_IDS.catFood,
      name: 'Alimentação',
      type: 'expense',
      scope: 'personal',
      colorToken: 'neutral',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE2_IDS.catOpsBusiness,
      name: 'Operação Comercial',
      type: 'expense',
      scope: 'business',
      colorToken: 'neutral',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE2_IDS.catSalary,
      name: 'Salário',
      type: 'income',
      scope: 'personal',
      colorToken: 'positive',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE2_IDS.catServices,
      name: 'Serviços',
      type: 'income',
      scope: 'business',
      colorToken: 'positive',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];
}

function buildEvolutionSeries(
  anchorMonth: string,
  count: 6 | 12,
  scope: DashboardScope,
): DashboardEvolutionPointDto[] {
  const multiplier = scope === 'personal' ? 0.65 : scope === 'business' ? 0.35 : 1;
  const points: DashboardEvolutionPointDto[] = [];

  for (let i = count - 1; i >= 0; i -= 1) {
    const month = addMonthsToYearMonth(anchorMonth, -i);
    const baseIncome = (750_000 + (count - i) * 20_000) * multiplier;
    const baseExpense = (460_000 + ((i % 3) * 15_000)) * multiplier;
    const incomeCents = Math.round(baseIncome);
    const expenseCents = Math.round(baseExpense);
    points.push({
      month,
      incomeCents,
      expenseCents,
      balanceCents: incomeCents - expenseCents,
    });
  }

  return points;
}

export async function mockSlice2DashboardApi(
  page: Page,
  options: Slice2MockOptions = {},
): Promise<Slice2MockController> {
  await mockAuthenticatedSession(page, {
    businessModeEnabled: true,
    ...options.user,
  });

  const referenceDate = getTodayIsoSaoPaulo();
  const currentMonth = referenceDate.slice(0, 7);
  let scenario: DashboardMockScenario = options.scenario ?? 'healthy';
  let remainingDashboardFailures = options.failDashboardOnce ? 1 : 0;

  const dashboardRequests: RecordedDashboardRequest[] = [];
  const mutations: RecordedSlice2Mutation[] = [];

  const accounts = createAccounts();
  const categories = createCategories();

  // Estado mutável das pendências do card retrátil (Global)
  let pendingItems: TodayPendingItemDto[] = [
    {
      id: SLICE2_IDS.pendingOverdueExpense,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      description: 'Energia Elétrica',
      amountCents: 24_550,
      dueDate: addDaysToIsoDate(referenceDate, -2),
      isOverdue: true,
      accountId: SLICE2_IDS.operationalAccount,
      accountName: 'Itaú Conta',
      categoryId: SLICE2_IDS.catHousing,
      categoryName: 'Moradia',
      reservedCents: 0,
      uncoveredCents: 24_550,
      coverageStatus: 'unreserved',
      version: 1,
    },
    {
      id: SLICE2_IDS.pendingTodayIncome,
      kind: 'income',
      direction: 'in',
      scope: 'business',
      description: 'Consultoria Mensal',
      amountCents: 150_000,
      dueDate: referenceDate,
      isOverdue: false,
      accountId: SLICE2_IDS.operationalAccount,
      accountName: 'Itaú Conta',
      categoryId: SLICE2_IDS.catServices,
      categoryName: 'Serviços',
      reservedCents: 0,
      uncoveredCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
    },
  ];

  // Estado mutável do Radar de Próximos Vencimentos
  let radarItems: RadarItemDto[] = [
    {
      id: SLICE2_IDS.radarReserved,
      kind: 'expense',
      scope: 'personal',
      description: 'Internet Fibra',
      amountCents: 12_000,
      dueDate: addDaysToIsoDate(referenceDate, 3),
      isOverdue: false,
      accountId: SLICE2_IDS.operationalAccount,
      accountName: 'Itaú Conta',
      categoryId: SLICE2_IDS.catHousing,
      categoryName: 'Moradia',
      coverageStatus: 'reserved',
      reservedCents: 12_000,
      uncoveredCents: 0,
      version: 1,
    },
    {
      id: SLICE2_IDS.radarPartial,
      kind: 'expense',
      scope: 'personal',
      description: 'Aluguel Apartamento',
      amountCents: 200_000,
      dueDate: addDaysToIsoDate(referenceDate, 7),
      isOverdue: false,
      accountId: SLICE2_IDS.operationalAccount,
      accountName: 'Itaú Conta',
      categoryId: SLICE2_IDS.catHousing,
      categoryName: 'Moradia',
      coverageStatus: 'partially_reserved',
      reservedCents: 100_000,
      uncoveredCents: 100_000,
      version: 1,
    },
    {
      id: SLICE2_IDS.radarUncoveredPersonal,
      kind: 'expense',
      scope: 'personal',
      description: 'Plano de Saúde',
      amountCents: 45_000,
      dueDate: addDaysToIsoDate(referenceDate, 10),
      isOverdue: false,
      accountId: SLICE2_IDS.operationalAccount,
      accountName: 'Itaú Conta',
      categoryId: SLICE2_IDS.catHousing,
      categoryName: 'Moradia',
      coverageStatus: 'unreserved',
      reservedCents: 0,
      uncoveredCents: 45_000,
      version: 1,
    },
    {
      id: SLICE2_IDS.radarUncoveredBusiness,
      kind: 'expense',
      scope: 'business',
      description: 'Hospedagem Servidor',
      amountCents: 35_000,
      dueDate: addDaysToIsoDate(referenceDate, 12),
      isOverdue: false,
      accountId: SLICE2_IDS.operationalAccount,
      accountName: 'Itaú Conta',
      categoryId: SLICE2_IDS.catOpsBusiness,
      categoryName: 'Operação Comercial',
      coverageStatus: 'unreserved',
      reservedCents: 0,
      uncoveredCents: 35_000,
      version: 1,
    },
    ...(options.includeRadarInvoice
      ? [
          {
            id: SLICE2_IDS.radarInvoiceNubank,
            itemType: 'invoice' as const,
            invoiceId: SLICE2_IDS.radarInvoiceNubank,
            kind: 'expense' as const,
            scope: 'personal' as const,
            description: 'Fatura Nubank (2027-01)',
            amountCents: 80_000,
            dueDate: addDaysToIsoDate(referenceDate, 5),
            isOverdue: false,
            accountId: null,
            accountName: 'Nubank',
            categoryId: null,
            categoryName: 'Fatura de cartão',
            coverageStatus: 'unreserved' as const,
            reservedCents: 0,
            uncoveredCents: 80_000,
            version: 1,
          },
        ]
      : []),
  ];

  // Estado mutável da Wallet de Cartões (quando habilitado no cenário CR-014)
  let walletCards: WalletCardSummaryDto[] = options.includeRadarInvoice
    ? [
        {
          cardId: SLICE2_IDS.cardNubank,
          name: 'Nubank',
          visualTheme: 'purple',
          resolvedVisualTheme: 'purple',
          invoiceId: SLICE2_IDS.radarInvoiceNubank,
          billingMonth: '2027-01',
          currentInvoiceCents: 80_000,
          closingDate: addDaysToIsoDate(referenceDate, -2),
          dueDate: addDaysToIsoDate(referenceDate, 5),
          usedLimitCents: 80_000,
          availableLimitCents: 420_000,
          limitCents: 500_000,
          invoiceStatus: 'closed',
          reservedCents: 0,
          uncoveredCents: 80_000,
          coverageStatus: 'unreserved',
        },
      ]
    : [];

  // Totais mutáveis para refletir quitações e reservas imediatamente
  let settledExtraIncomeBusinessCents = 0;
  let settledExtraExpensePersonalCents = 0;
  let operationalBalanceCents = 650_000;

  function buildFreeToSpend(): FreeToSpendDto {
    if (scenario === 'deficit') {
      const bottleneckDate = addDaysToIsoDate(referenceDate, 14);
      const opCents = 120_000;
      const upcomingUncoveredCents = 285_000;
      const deficitCents = upcomingUncoveredCents - opCents; // 165_000 (R$ 1.650,00)
      return {
        freeCents: 0,
        deficitCents,
        bottleneckDate,
        operationalTotalCents: opCents,
        upcomingUncoveredCents,
        curve60d: [
          { date: referenceDate, balanceCents: opCents },
          { date: addDaysToIsoDate(referenceDate, 7), balanceCents: 40_000 },
          { date: bottleneckDate, balanceCents: -deficitCents },
          { date: addDaysToIsoDate(referenceDate, 28), balanceCents: 85_000 },
          { date: addDaysToIsoDate(referenceDate, 60), balanceCents: 110_000 },
        ],
      };
    }

    const overdueUncovered = pendingItems
      .filter((item) => item.kind === 'expense')
      .reduce((sum, item) => sum + item.uncoveredCents, 0);
    const futureUncovered = radarItems.reduce((sum, item) => sum + item.uncoveredCents, 0);
    const upcomingUncoveredCents = overdueUncovered + futureUncovered;
    const freeCents = Math.max(0, operationalBalanceCents - upcomingUncoveredCents);
    const valleyDate = addDaysToIsoDate(referenceDate, 12);

    return {
      freeCents,
      deficitCents: 0,
      bottleneckDate: valleyDate,
      operationalTotalCents: operationalBalanceCents,
      upcomingUncoveredCents,
      curve60d: [
        { date: referenceDate, balanceCents: operationalBalanceCents - overdueUncovered },
        { date: addDaysToIsoDate(referenceDate, 7), balanceCents: freeCents + 80_000 },
        { date: valleyDate, balanceCents: freeCents },
        { date: addDaysToIsoDate(referenceDate, 30), balanceCents: freeCents + 190_000 },
        { date: addDaysToIsoDate(referenceDate, 60), balanceCents: freeCents + 260_000 },
      ],
    };
  }

  function buildMonthlySummary(scope: DashboardScope): MonthlySummaryDto {
    const personalConsolidatedIncome = 600_000;
    const personalConsolidatedExpense = 320_000 + settledExtraExpensePersonalCents;
    const businessConsolidatedIncome = 300_000 + settledExtraIncomeBusinessCents;
    const businessConsolidatedExpense = 120_000;

    const personalPendingExpense =
      pendingItems
        .filter((i) => i.scope === 'personal' && i.kind === 'expense')
        .reduce((s, i) => s + i.amountCents, 0) +
      radarItems
        .filter((i) => i.scope === 'personal')
        .reduce((s, i) => s + i.amountCents, 0);

    const businessPendingIncome = pendingItems
      .filter((i) => i.scope === 'business' && i.kind === 'income')
      .reduce((s, i) => s + i.amountCents, 0);
    const businessPendingExpense = radarItems
      .filter((i) => i.scope === 'business')
      .reduce((s, i) => s + i.amountCents, 0);

    let incCons = personalConsolidatedIncome + businessConsolidatedIncome;
    let expCons = personalConsolidatedExpense + businessConsolidatedExpense;
    let incPlan = incCons + businessPendingIncome;
    let expPlan = expCons + personalPendingExpense + businessPendingExpense;

    if (scope === 'personal') {
      incCons = personalConsolidatedIncome;
      expCons = personalConsolidatedExpense;
      incPlan = personalConsolidatedIncome;
      expPlan = personalConsolidatedExpense + personalPendingExpense;
    } else if (scope === 'business') {
      incCons = businessConsolidatedIncome;
      expCons = businessConsolidatedExpense;
      incPlan = businessConsolidatedIncome + businessPendingIncome;
      expPlan = businessConsolidatedExpense + businessPendingExpense;
    }

    const balCons = incCons - expCons;
    const savingsRateBps = incCons > 0 ? Math.round((balCons / incCons) * 10_000) : null;

    return {
      consolidated: {
        incomeCents: incCons,
        expenseCents: expCons,
        balanceCents: balCons,
        savingsRateBps,
      },
      planned: {
        incomeCents: incPlan,
        expenseCents: expPlan,
        balanceCents: incPlan - expPlan,
      },
    };
  }

  function buildCategoriesBreakdown(scope: DashboardScope): CategoriesBreakdownDto {
    if (scope === 'personal') {
      return {
        expenses: [
          {
            categoryId: SLICE2_IDS.catHousing,
            name: 'Moradia',
            colorToken: 'neutral',
            consolidatedCents: 220_000 + settledExtraExpensePersonalCents,
            plannedTotalCents: 320_000,
            shareBps: 7000,
          },
          {
            categoryId: SLICE2_IDS.catFood,
            name: 'Alimentação',
            colorToken: 'neutral',
            consolidatedCents: 100_000,
            plannedTotalCents: 100_000,
            shareBps: 3000,
          },
        ],
        incomes: [
          {
            categoryId: SLICE2_IDS.catSalary,
            name: 'Salário',
            colorToken: 'positive',
            consolidatedCents: 600_000,
            plannedTotalCents: 600_000,
            shareBps: 10_000,
          },
        ],
      };
    }

    if (scope === 'business') {
      return {
        expenses: [
          {
            categoryId: SLICE2_IDS.catOpsBusiness,
            name: 'Operação Comercial',
            colorToken: 'neutral',
            consolidatedCents: 120_000,
            plannedTotalCents: 155_000,
            shareBps: 10_000,
          },
        ],
        incomes: [
          {
            categoryId: SLICE2_IDS.catServices,
            name: 'Serviços',
            colorToken: 'positive',
            consolidatedCents: 300_000 + settledExtraIncomeBusinessCents,
            plannedTotalCents: 450_000,
            shareBps: 10_000,
          },
        ],
      };
    }

    return {
      expenses: [
        {
          categoryId: SLICE2_IDS.catHousing,
          name: 'Moradia',
          colorToken: 'neutral',
          consolidatedCents: 220_000 + settledExtraExpensePersonalCents,
          plannedTotalCents: 320_000,
          shareBps: 5600,
        },
        {
          categoryId: SLICE2_IDS.catOpsBusiness,
          name: 'Operação Comercial',
          colorToken: 'neutral',
          consolidatedCents: 120_000,
          plannedTotalCents: 155_000,
          shareBps: 2700,
        },
        {
          categoryId: SLICE2_IDS.catFood,
          name: 'Alimentação',
          colorToken: 'neutral',
          consolidatedCents: 100_000,
          plannedTotalCents: 100_000,
          shareBps: 1700,
        },
      ],
      incomes: [
        {
          categoryId: SLICE2_IDS.catSalary,
          name: 'Salário',
          colorToken: 'positive',
          consolidatedCents: 600_000,
          plannedTotalCents: 600_000,
          shareBps: 5714,
        },
        {
          categoryId: SLICE2_IDS.catServices,
          name: 'Serviços',
          colorToken: 'positive',
          consolidatedCents: 300_000 + settledExtraIncomeBusinessCents,
          plannedTotalCents: 450_000,
          shareBps: 4286,
        },
      ],
    };
  }

  function buildDashboardPayload(
    month: string,
    scope: DashboardScope,
    evolutionMonths: 6 | 12,
  ): DashboardResponseDto {
    if (scenario === 'empty') {
      return {
        month,
        scope,
        evolutionMonths,
        referenceDate,
        todayPendingCard: { count: 0, overdueCount: 0, items: [] },
        freeToSpend: {
          freeCents: 0,
          deficitCents: 0,
          operationalTotalCents: 0,
          upcomingUncoveredCents: 0,
          curve60d: [{ date: referenceDate, balanceCents: 0 }],
        },
        walletCards: [],
        monthlySummary: {
          consolidated: {
            incomeCents: 0,
            expenseCents: 0,
            balanceCents: 0,
            savingsRateBps: null,
          },
          planned: { incomeCents: 0, expenseCents: 0, balanceCents: 0 },
        },
        categoriesBreakdown: { expenses: [], incomes: [] },
        evolution: Array.from({ length: evolutionMonths }, (_, idx) => ({
          month: addMonthsToYearMonth(month, -(evolutionMonths - 1 - idx)),
          incomeCents: 0,
          expenseCents: 0,
          balanceCents: 0,
        })),
        radar: [],
      };
    }

    const todayPendingCard: TodayPendingCardDto = {
      count: pendingItems.length,
      overdueCount: pendingItems.filter((item) => item.isOverdue).length,
      items: pendingItems,
    };

    const filteredRadar =
      scope === 'all'
        ? radarItems
        : radarItems.filter((item) => item.scope === scope);

    return {
      month,
      scope,
      evolutionMonths,
      referenceDate,
      todayPendingCard,
      freeToSpend: buildFreeToSpend(),
      walletCards,
      monthlySummary: buildMonthlySummary(scope),
      categoriesBreakdown: buildCategoriesBreakdown(scope),
      evolution: buildEvolutionSeries(month, evolutionMonths, scope),
      radar: filteredRadar,
    };
  }

  await page.route('**/api/v1/dashboard**', async (route) => {
    const url = new URL(route.request().url());
    const month = url.searchParams.get('month') ?? currentMonth;
    const rawScope = url.searchParams.get('scope') ?? 'all';
    const scope: DashboardScope =
      rawScope === 'personal' || rawScope === 'business' ? rawScope : 'all';
    const evolutionMonths: 6 | 12 =
      url.searchParams.get('evolutionMonths') === '12' ? 12 : 6;

    dashboardRequests.push({
      month: url.searchParams.get('month'),
      scope: url.searchParams.get('scope'),
      evolutionMonths: url.searchParams.get('evolutionMonths'),
    });

    if (scenario === 'error' || remainingDashboardFailures > 0) {
      if (remainingDashboardFailures > 0) {
        remainingDashboardFailures -= 1;
      }
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Falha temporária ao carregar o painel.',
            stateMutated: false,
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildDashboardPayload(month, scope, evolutionMonths)),
    });
  });

  await page.route('**/api/v1/accounts', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accounts }),
    });
  });

  await page.route('**/api/v1/categories', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categories }),
    });
  });

  await page.route('**/api/v1/transactions/*/settle', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }

    if (options.settleDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, options.settleDelayMs));
    }

    const url = new URL(route.request().url());
    const id = url.pathname.split('/').at(-2) ?? '';
    const body = (route.request().postDataJSON() ?? null) as Record<string, unknown> | null;
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;

    mutations.push({
      method: 'POST',
      pathname: url.pathname,
      body,
      idempotencyKey,
    });

    const settled = pendingItems.find((item) => item.id === id);
    if (settled) {
      pendingItems = pendingItems.filter((item) => item.id !== id);
      if (settled.kind === 'income') {
        operationalBalanceCents += settled.amountCents;
        if (settled.scope === 'business') {
          settledExtraIncomeBusinessCents += settled.amountCents;
        }
      } else {
        operationalBalanceCents -= settled.amountCents;
        if (settled.scope === 'personal') {
          settledExtraExpensePersonalCents += settled.amountCents;
        }
      }
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        transaction: {
          id,
          status: 'paid',
          version: (settled?.version ?? 1) + 1,
        },
      }),
    });
  });

  await page.route('**/api/v1/transactions/batch', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }

    if (options.batchDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, options.batchDelayMs));
    }

    const url = new URL(route.request().url());
    const body = (route.request().postDataJSON() ?? null) as {
      action?: 'reserve' | 'settle';
      transactionIds?: string[];
      invoiceIds?: string[];
      billsPocketAccountId?: string;
    } | null;
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;

    mutations.push({
      method: 'POST',
      pathname: url.pathname,
      body: body as Record<string, unknown> | null,
      idempotencyKey,
    });

    const txIds = new Set(body?.transactionIds ?? []);
    const invIds = new Set(body?.invoiceIds ?? []);
    const allIds = new Set([...txIds, ...invIds]);
    const invoiceResults: Array<{
      id: string;
      status: 'open' | 'closed' | 'partially_paid' | 'paid';
      remainingCents: number;
      reservedCents: number;
      uncoveredCents: number;
      coverageStatus: 'reserved' | 'partially_reserved' | 'unreserved';
      version: number;
    }> = [];

    if (body?.action === 'reserve') {
      radarItems = radarItems.map((item) => {
        if (!allIds.has(item.id)) {
          return item;
        }
        const nextItem: RadarItemDto = {
          ...item,
          coverageStatus: 'reserved',
          reservedCents: item.amountCents,
          uncoveredCents: 0,
          version: item.version + 1,
        };
        if (item.itemType === 'invoice') {
          invoiceResults.push({
            id: item.id,
            status: 'closed',
            remainingCents: item.amountCents,
            reservedCents: item.amountCents,
            uncoveredCents: 0,
            coverageStatus: 'reserved',
            version: nextItem.version,
          });
        }
        return nextItem;
      });

      if (invIds.size > 0) {
        walletCards = walletCards.map((card) =>
          card.invoiceId && invIds.has(card.invoiceId)
            ? {
                ...card,
                reservedCents: card.currentInvoiceCents,
                uncoveredCents: 0,
                coverageStatus: 'reserved',
              }
            : card,
        );
      }
    } else if (body?.action === 'settle') {
      const settledRadar = radarItems.filter((item) => allIds.has(item.id));
      for (const item of settledRadar) {
        operationalBalanceCents -= item.amountCents;
        if (item.scope === 'personal') {
          settledExtraExpensePersonalCents += item.amountCents;
        }
        if (item.itemType === 'invoice') {
          invoiceResults.push({
            id: item.id,
            status: 'paid',
            remainingCents: 0,
            reservedCents: 0,
            uncoveredCents: 0,
            coverageStatus: 'reserved',
            version: item.version + 1,
          });
        }
      }
      radarItems = radarItems.filter((item) => !allIds.has(item.id));

      if (invIds.size > 0) {
        walletCards = walletCards.map((card) =>
          card.invoiceId && invIds.has(card.invoiceId)
            ? {
                ...card,
                currentInvoiceCents: 0,
                usedLimitCents: 0,
                availableLimitCents: card.limitCents,
                invoiceStatus: 'paid',
                reservedCents: 0,
                uncoveredCents: 0,
                coverageStatus: 'reserved',
              }
            : card,
        );
      }
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        action: body?.action ?? 'settle',
        processedCount: txIds.size + invIds.size,
        transactions: Array.from(txIds).map((id) => ({ id })),
        invoices: invoiceResults,
      }),
    });
  });

  return {
    getDashboardRequests: () => dashboardRequests,
    getMutations: () => mutations,
    setScenario: (nextScenario) => {
      scenario = nextScenario;
    },
    getReferenceDate: () => referenceDate,
  };
}
