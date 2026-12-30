import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CategoryDto } from '@domain/contracts/categories';
import type { TodayPendingCardDto } from '@domain/contracts/dashboard';
import type { UserProfile } from '@domain/contracts/me';
import type {
  AllocationSuggestionDto,
  PlanningOverviewResponseDto,
} from '@domain/contracts/planning';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { TodayPendingCard } from '@web/features/dashboard/today-pending-card';
import { PlanningPage } from '@web/features/planning/planning-page';
import { ToastProvider } from '@web/lib/toast-context';
import { expectNoA11yViolations } from '../ui/a11y';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => {};
  }
});

const OP_ACC_ID = '11111111-1111-4111-8111-111111111111';
const RESERVE_ACC_ID = '22222222-2222-4222-8222-222222222222';
const BILLS_ACC_ID = '33333333-3333-4333-8333-333333333333';
const GOAL_ACC_ID = '44444444-4444-4444-8444-444444444444';

const CAT_FOOD_ID = '55555555-5555-4555-8555-555555555551';
const CAT_SALARY_ID = '55555555-5555-4555-8555-555555555552';
const CAT_SERVICES_ID = '55555555-5555-4555-8555-555555555553';
const CAT_LEISURE_ID = '55555555-5555-4555-8555-555555555554';

const REC_SALARY_ID = '66666666-6666-4666-8666-666666666661';
const REC_RENT_ID = '66666666-6666-4666-8666-666666666662';
const RULE_1_ID = '77777777-7777-4777-8777-777777777771';
const RULE_2_ID = '77777777-7777-4777-8777-777777777772';
const BUDGET_CAP_ID = '88888888-8888-4888-8888-888888888881';
const BUDGET_WARN_ID = '88888888-8888-4888-8888-888888888882';
const BUDGET_GOAL_ID = '88888888-8888-4888-8888-888888888883';
const TX_SALARY_ID = '99999999-9999-4999-8999-999999999991';

const USER_FIXTURE: UserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'alexandre@gmail.com',
  name: 'Alexandre Rangel',
  businessModeEnabled: true,
  businessDisplayName: 'Estúdio Rangel',
  emergencyCostOverrideCents: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
};

const ACCOUNTS_FIXTURE: AccountSummaryDto[] = [
  {
    id: OP_ACC_ID,
    name: 'Itaú Conta',
    role: 'operational',
    initialBalanceCents: 600_000,
    currentBalanceCents: 600_000,
    reservedTotalCents: 0,
    freeBalanceCents: 600_000,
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
    id: RESERVE_ACC_ID,
    name: 'Reserva de Emergência',
    role: 'emergency_reserve',
    initialBalanceCents: 2_500_000,
    currentBalanceCents: 2_500_000,
    reservedTotalCents: 0,
    freeBalanceCents: 2_500_000,
    cdiPercentBps: 10000,
    targetAmountCents: null,
    targetDate: null,
    targetMonths: 6,
    totalYieldCents: 20_000,
    averageMonthlyContributionCents: 100_000,
    cdiProjection: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: BILLS_ACC_ID,
    name: 'Caixinha de Contas',
    role: 'bills_pocket',
    initialBalanceCents: 300_000,
    currentBalanceCents: 300_000,
    reservedTotalCents: 100_000,
    freeBalanceCents: 200_000,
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
    id: GOAL_ACC_ID,
    name: 'Caixinha Casamento',
    role: 'goal_pocket',
    initialBalanceCents: 800_000,
    currentBalanceCents: 800_000,
    reservedTotalCents: 0,
    freeBalanceCents: 800_000,
    cdiPercentBps: 10200,
    targetAmountCents: 3_000_000,
    targetDate: '2028-06-01',
    targetMonths: null,
    totalYieldCents: 15_000,
    averageMonthlyContributionCents: 80_000,
    cdiProjection: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
];

const CATEGORIES_FIXTURE: CategoryDto[] = [
  {
    id: CAT_FOOD_ID,
    name: 'Alimentação',
    type: 'expense',
    scope: 'personal',
    colorToken: null,
    icon: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  },
  {
    id: CAT_SALARY_ID,
    name: 'Salário',
    type: 'income',
    scope: 'personal',
    colorToken: null,
    icon: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  },
  {
    id: CAT_SERVICES_ID,
    name: 'Serviços',
    type: 'both',
    scope: 'business',
    colorToken: null,
    icon: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  },
  {
    id: CAT_LEISURE_ID,
    name: 'Lazer & Saídas',
    type: 'expense',
    scope: 'personal',
    colorToken: null,
    icon: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  },
];

const PLANNING_POPULATED: PlanningOverviewResponseDto = {
  month: '2026-12',
  scope: 'all',
  referenceDate: '2026-12-27',
  expectedIncomeByScope: {
    all: 1_000_000,
    personal: 800_000,
    business: 200_000,
  },
  categories: CATEGORIES_FIXTURE,
  budgets: [
    {
      id: BUDGET_CAP_ID,
      budgetKind: 'expense_cap',
      scope: 'personal',
      categoryId: CAT_FOOD_ID,
      categoryName: 'Alimentação',
      categoryColorToken: null,
      targetAccountId: null,
      targetAccountName: null,
      mode: 'fixed_cents',
      targetValue: 200_000,
      active: true,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
      expectedIncomeBaseCents: 800_000,
      resolvedTargetCents: 200_000,
      consolidatedCents: 128_000,
      plannedTotalCents: 128_000,
      remainingCents: 72_000,
      consolidatedPercentBps: 6400,
      plannedPercentBps: 6400,
      status: 'ok',
    },
    {
      id: BUDGET_WARN_ID,
      budgetKind: 'expense_cap',
      scope: 'personal',
      categoryId: CAT_LEISURE_ID,
      categoryName: 'Lazer & Saídas',
      categoryColorToken: null,
      targetAccountId: null,
      targetAccountName: null,
      mode: 'percent_of_expected_income',
      targetValue: 1000,
      active: true,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
      expectedIncomeBaseCents: 800_000,
      resolvedTargetCents: 80_000,
      consolidatedCents: 72_000,
      plannedTotalCents: 72_000,
      remainingCents: 8_000,
      consolidatedPercentBps: 9000,
      plannedPercentBps: 9000,
      status: 'warning',
    },
    {
      id: BUDGET_GOAL_ID,
      budgetKind: 'savings_goal',
      scope: 'all',
      categoryId: null,
      categoryName: null,
      categoryColorToken: null,
      targetAccountId: null,
      targetAccountName: null,
      mode: 'percent_of_expected_income',
      targetValue: 1500,
      active: true,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
      expectedIncomeBaseCents: 1_000_000,
      resolvedTargetCents: 150_000,
      consolidatedCents: 120_000,
      plannedTotalCents: 120_000,
      remainingCents: 30_000,
      consolidatedPercentBps: 8000,
      plannedPercentBps: 8000,
      status: 'on_track',
    },
  ],
  recurrences: [
    {
      id: REC_SALARY_ID,
      kind: 'income',
      scope: 'personal',
      description: 'Salário Mensal',
      amountCents: 680_000,
      frequency: 'monthly',
      expectedDay: 5,
      pessimisticDay: 7,
      startDate: '2026-01-05',
      endDate: null,
      accountId: OP_ACC_ID,
      accountName: 'Itaú Conta',
      creditCardId: null,
      creditCardName: null,
      categoryId: CAT_SALARY_ID,
      categoryName: 'Salário',
      active: true,
      allocationRules: [
        {
          id: RULE_1_ID,
          label: 'Reserva de Emergência',
          targetAccountId: RESERVE_ACC_ID,
          mode: 'percent',
          value: 1500,
          linkedRecurrenceId: null,
        },
        {
          id: RULE_2_ID,
          label: 'Caixinha Casamento',
          targetAccountId: GOAL_ACC_ID,
          mode: 'fixed_cents',
          value: 80_000,
          linkedRecurrenceId: null,
        },
      ],
      pendingOccurrencesCount: 2,
      nextDueDate: '2027-01-05',
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: REC_RENT_ID,
      kind: 'expense',
      scope: 'personal',
      description: 'Aluguel Apartamento',
      amountCents: 185_000,
      frequency: 'monthly',
      expectedDay: 25,
      pessimisticDay: null,
      startDate: '2026-01-25',
      endDate: null,
      accountId: OP_ACC_ID,
      accountName: 'Itaú Conta',
      creditCardId: null,
      creditCardName: null,
      categoryId: null,
      categoryName: null,
      active: true,
      allocationRules: [],
      pendingOccurrencesCount: 2,
      nextDueDate: '2027-01-25',
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ],
};

const SUGGESTIONS_FIXTURE: AllocationSuggestionDto[] = [
  {
    ruleId: RULE_1_ID,
    label: 'Reserva de Emergência',
    sourceAccountId: OP_ACC_ID,
    targetAccountId: RESERVE_ACC_ID,
    targetAccountName: 'Reserva de Emergência',
    targetAccountRole: 'emergency_reserve',
    mode: 'percent',
    ruleValue: 1500,
    suggestedAmountCents: 102_000,
    linkedRecurrenceId: null,
    linkedTransactionId: null,
    linkedTransactionDescription: null,
    linkedTransactionDueDate: null,
    linkedTransactionAmountCents: null,
  },
  {
    ruleId: RULE_2_ID,
    label: 'Caixinha Casamento',
    sourceAccountId: OP_ACC_ID,
    targetAccountId: GOAL_ACC_ID,
    targetAccountName: 'Caixinha Casamento',
    targetAccountRole: 'goal_pocket',
    mode: 'fixed_cents',
    ruleValue: 80_000,
    suggestedAmountCents: 80_000,
    linkedRecurrenceId: null,
    linkedTransactionId: null,
    linkedTransactionDescription: null,
    linkedTransactionDueDate: null,
    linkedTransactionAmountCents: null,
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Tela Planejar (/planejar) e Folha de Sugestão de Distribuição (Fatia 4)', () => {
  it('renderiza as 3 sub-abas populadas (Recorrências, Orçamentos e Categorias) sem violações axe-core', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: USER_FIXTURE });
      if (url.includes('/api/v1/planning')) return jsonResponse(PLANNING_POPULATED);
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    const view = renderWithProviders(<PlanningPage />);

    // Aba 1: Recorrências
    expect(await screen.findByText('Salário Mensal')).toBeInTheDocument();
    expect(screen.getByText('Aluguel Apartamento')).toBeInTheDocument();
    expect(screen.getByText('2 regras')).toBeInTheDocument();
    expect(screen.getByText(/pessimista dia 07/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Distribuir Salário Mensal/i }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(view.container);

    // Aba 2: Orçamentos
    await user.click(screen.getByRole('tab', { name: 'Orçamentos' }));
    expect(await screen.findByText('Receita prevista do mês')).toBeInTheDocument();
    expect(screen.getByText('R$ 10.000,00')).toBeInTheDocument();
    expect(screen.getByText('Alimentação')).toBeInTheDocument();
    expect(screen.getByText('Lazer & Saídas')).toBeInTheDocument();
    expect(screen.getByText('Aportes mensais em caixinhas')).toBeInTheDocument();
    await expectNoA11yViolations(view.container);

    // Aba 3: Categorias
    await user.click(screen.getByRole('tab', { name: 'Categorias' }));
    expect(await screen.findByText('Serviços')).toBeInTheDocument();
    expect(screen.getByText('Entrada e saída')).toBeInTheDocument();
    expect(screen.getByText('Entrada')).toBeInTheDocument();
    await expectNoA11yViolations(view.container);

    // Filtro por escopo Comercial em Categorias
    await user.click(screen.getByRole('button', { name: 'Comercial' }));
    expect(screen.getByText('Serviços')).toBeInTheDocument();
    expect(screen.queryByText('Salário')).not.toBeInTheDocument();
  });

  it('exibe estados vazio e erro (com retentativa) sem violações axe-core', async () => {
    let shouldFail = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: USER_FIXTURE });
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      if (url.includes('/api/v1/planning')) {
        if (shouldFail) {
          return jsonResponse(
            {
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Falha temporária.',
                stateMutated: false,
              },
            },
            500,
          );
        }
        return jsonResponse({
          ...PLANNING_POPULATED,
          recurrences: [],
          budgets: [],
          categories: [],
        });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    const view = renderWithProviders(<PlanningPage />);

    // Estado de erro
    expect(
      await screen.findByRole('heading', { name: 'Erro ao carregar planejamento' }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(view.container);

    // Retentativa leva ao estado vazio
    shouldFail = false;
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(
      await screen.findByRole('heading', { name: 'Nenhuma recorrência cadastrada' }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(view.container);
  });

  it('cria teto de despesa em modo % da receita com preview em tempo real e Idempotency-Key', async () => {
    const postBudgetCalls: Array<{ body: unknown; idempotencyKey: string | null }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/v1/me')) return jsonResponse({ user: USER_FIXTURE });
      if (url.includes('/api/v1/planning')) return jsonResponse(PLANNING_POPULATED);
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      if (url.includes('/api/v1/budgets') && method === 'POST') {
        const headers = new Headers(init?.headers);
        postBudgetCalls.push({
          body: init?.body ? JSON.parse(String(init.body)) : null,
          idempotencyKey: headers.get('Idempotency-Key'),
        });
        return jsonResponse({ budget: PLANNING_POPULATED.budgets[0] }, 201);
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderWithProviders(<PlanningPage />);

    await screen.findByText('Salário Mensal');
    await user.click(screen.getByRole('tab', { name: 'Orçamentos' }));
    await screen.findByText('Tetos de despesas');

    await user.click(screen.getAllByRole('button', { name: 'Teto' })[0]!);

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: '% da receita' }));

    const pctInput = within(dialog).getByLabelText(/Percentual da receita prevista/i);
    await user.clear(pctInput);
    await user.type(pctInput, '12');

    // 12% de R$ 10.000,00 = R$ 1.200,00
    expect(within(dialog).getByText(/Equivale a R\$ 1\.200,00 neste mês/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(postBudgetCalls).toHaveLength(1);
    });
    expect(postBudgetCalls[0]?.idempotencyKey).toBeTruthy();
    expect(postBudgetCalls[0]?.body).toMatchObject({
      budgetKind: 'expense_cap',
      mode: 'percent_of_expected_income',
      targetValue: 1200,
    });
  });

  it('abre Folha de Sugestão de Distribuição em /planejar e aplica transferências com Idempotency-Key', async () => {
    const applyCalls: Array<{ body: unknown; idempotencyKey: string | null }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/v1/me')) return jsonResponse({ user: USER_FIXTURE });
      if (url.includes('/api/v1/planning')) return jsonResponse(PLANNING_POPULATED);
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      if (url.includes(`/api/v1/recurrences/${REC_SALARY_ID}/allocation-suggestions`)) {
        return jsonResponse({
          recurrenceId: REC_SALARY_ID,
          receivedAmountCents: 680_000,
          sourceAccountId: OP_ACC_ID,
          suggestions: SUGGESTIONS_FIXTURE,
        });
      }
      if (
        url.includes(`/api/v1/recurrences/${REC_SALARY_ID}/apply-allocations`) &&
        method === 'POST'
      ) {
        const headers = new Headers(init?.headers);
        applyCalls.push({
          body: init?.body ? JSON.parse(String(init.body)) : null,
          idempotencyKey: headers.get('Idempotency-Key'),
        });
        return jsonResponse(
          {
            recurrenceId: REC_SALARY_ID,
            sourceAccountId: OP_ACC_ID,
            date: '2026-12-27',
            totalAllocatedCents: 102_000,
            transfers: [
              {
                transferGroupId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                targetAccountId: RESERVE_ACC_ID,
                amountCents: 102_000,
                reservationId: null,
              },
            ],
          },
          201,
        );
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderWithProviders(<PlanningPage />);

    const distributeBtn = await screen.findByRole('button', {
      name: /Distribuir Salário Mensal/i,
    });
    await user.click(distributeBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Sugestão de distribuição')).toBeInTheDocument();
    expect(await within(dialog).findByText('Reserva de Emergência')).toBeInTheDocument();
    expect(within(dialog).getByText('Caixinha Casamento')).toBeInTheDocument();
    await expectNoA11yViolations(dialog);

    // Desmarca a segunda sugestão (Caixinha Casamento)
    await user.click(within(dialog).getByRole('checkbox', { name: /Caixinha Casamento/i }));

    // Confirma apenas a primeira (R$ 1.020,00)
    await user.click(
      within(dialog).getByRole('button', { name: 'Confirmar distribuição' }),
    );

    await waitFor(() => {
      expect(applyCalls).toHaveLength(1);
    });
    expect(applyCalls[0]?.idempotencyKey).toBeTruthy();
    expect(applyCalls[0]?.body).toMatchObject({
      sourceAccountId: OP_ACC_ID,
      items: [
        expect.objectContaining({
          targetAccountId: RESERVE_ACC_ID,
          amountCents: 102_000,
        }),
      ],
    });
  });

  it('abre automaticamente a Folha de Sugestão de Distribuição ao confirmar receita recorrente no Card de Pendências (UX-FLOW-001)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      }
      if (url.includes(`/api/v1/transactions/${TX_SALARY_ID}/settle`) && method === 'POST') {
        return jsonResponse({
          transaction: {
            id: TX_SALARY_ID,
            kind: 'income',
            direction: 'in',
            scope: 'personal',
            status: 'paid',
            amountCents: 680_000,
            description: 'Salário Mensal',
            notes: null,
            dueDate: '2026-12-27',
            paidDate: '2026-12-27',
            paidAt: '2026-12-27T12:00:00.000Z',
            effectiveDate: '2026-12-27',
            accountId: OP_ACC_ID,
            categoryId: CAT_SALARY_ID,
            transferGroupId: null,
            installmentGroupId: null,
            installmentNumber: null,
            installmentTotal: null,
            recurrenceId: REC_SALARY_ID,
            recurrenceOccurrenceDate: '2026-12-05',
            reservedAmountCents: 0,
            coverageStatus: 'unreserved',
            version: 2,
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-27T12:00:00.000Z',
          },
          consumedReservationCents: 0,
          releasedReservationCents: 0,
          allocationSuggestions: SUGGESTIONS_FIXTURE,
        });
      }
      return jsonResponse({}, 404);
    });

    const card: TodayPendingCardDto = {
      count: 1,
      overdueCount: 0,
      items: [
        {
          id: TX_SALARY_ID,
          itemType: 'transaction',
          kind: 'income',
          direction: 'in',
          scope: 'personal',
          description: 'Salário Mensal',
          amountCents: 680_000,
          dueDate: '2026-12-27',
          isOverdue: false,
          accountId: OP_ACC_ID,
          accountName: 'Itaú Conta',
          categoryId: CAT_SALARY_ID,
          categoryName: 'Salário',
          invoiceId: null,
          coverageStatus: 'unreserved',
          reservedCents: 0,
          uncoveredCents: 680_000,
          version: 1,
        },
      ],
    };

    const user = userEvent.setup();
    renderWithProviders(
      <TodayPendingCard card={card} referenceDate="2026-12-27" />,
    );

    await user.click(screen.getByRole('button', { name: 'Receber Salário Mensal' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Sugestão de distribuição')).toBeInTheDocument();
    expect(within(dialog).getByText('Reserva de Emergência')).toBeInTheDocument();
    expect(within(dialog).getByText('Caixinha Casamento')).toBeInTheDocument();
  });

  it('permite criar Meta de aporte a partir do estado vazio e do botão + Orçamento com alternância dinâmica de tipo (CR-020)', async () => {
    const postBudgetCalls: Array<{ body: unknown; idempotencyKey: string | null }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/v1/me')) return jsonResponse({ user: USER_FIXTURE });
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      if (url.includes('/api/v1/planning')) {
        return jsonResponse({
          ...PLANNING_POPULATED,
          budgets: [],
        });
      }
      if (url.includes('/api/v1/budgets') && method === 'POST') {
        const headers = new Headers(init?.headers);
        postBudgetCalls.push({
          body: init?.body ? JSON.parse(String(init.body)) : null,
          idempotencyKey: headers.get('Idempotency-Key'),
        });
        return jsonResponse({ budget: PLANNING_POPULATED.budgets[2] }, 201);
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    const view = renderWithProviders(<PlanningPage />);

    await screen.findByText('Salário Mensal');
    await user.click(screen.getByRole('tab', { name: 'Orçamentos' }));

    // Estado vazio exibe CTA unificado "Criar orçamento" e botão principal "+ Orçamento"
    expect(
      await screen.findByRole('heading', { name: 'Nenhum orçamento configurado' }),
    ).toBeInTheDocument();
    const emptyCta = screen.getByRole('button', { name: 'Criar orçamento' });
    const primaryAddBtn = screen.getByRole('button', { name: 'Orçamento' });
    expect(emptyCta).toBeInTheDocument();
    expect(primaryAddBtn).toBeInTheDocument();
    await expectNoA11yViolations(view.container);

    // Abre BudgetSheet pelo estado vazio
    await user.click(emptyCta);
    const dialog = await screen.findByRole('dialog');

    // Seletor de tipo no topo com Teto de despesa selecionado inicialmente
    const kindGroup = within(dialog).getByRole('radiogroup', { name: 'Tipo de orçamento' });
    expect(within(kindGroup).getByRole('radio', { name: 'Teto de despesa' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(kindGroup).getByRole('radio', { name: 'Meta de aporte' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(within(dialog).getByRole('heading', { name: 'Novo teto de despesa' })).toBeInTheDocument();
    expect(within(dialog).getByText('Categoria')).toBeInTheDocument();
    expect(within(dialog).queryByText('Caixinha alvo')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Limite mensal/i)).toBeInTheDocument();

    // Verifica padrão intocado de 10% ao alternar para modo percentual
    await user.click(within(dialog).getByRole('radio', { name: '% da receita' }));
    expect(within(dialog).getByLabelText(/Percentual da receita prevista/i)).toHaveValue('10');

    // Alterna para Meta de aporte: atualiza título, alvo, percentual padrão intocado (10 -> 15) e rótulo fixo
    await user.click(within(kindGroup).getByRole('radio', { name: 'Meta de aporte' }));
    expect(
      within(dialog).getByRole('heading', { name: 'Nova meta de dinheiro guardado' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Caixinha alvo')).toBeInTheDocument();
    expect(within(dialog).queryByText('Categoria')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Percentual da receita prevista/i)).toHaveValue('15');
    expect(within(dialog).getByText(/Equivale a R\$ 1\.500,00 neste mês/i)).toBeInTheDocument();

    // Verifica rótulo "Meta mensal" no modo valor fixo
    await user.click(within(dialog).getByRole('radio', { name: 'Valor fixo (R$)' }));
    expect(within(dialog).getByLabelText(/Meta mensal/i)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Limite mensal/i)).not.toBeInTheDocument();

    // Volta para % da receita (mantendo 15% intocado) e envia
    await user.click(within(dialog).getByRole('radio', { name: '% da receita' }));
    await expectNoA11yViolations(dialog);

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(postBudgetCalls).toHaveLength(1);
    });
    expect(postBudgetCalls[0]?.idempotencyKey).toBeTruthy();
    expect(postBudgetCalls[0]?.body).toEqual({
      budgetKind: 'savings_goal',
      scope: 'all',
      categoryId: null,
      targetAccountId: null,
      mode: 'percent_of_expected_income',
      targetValue: 1500,
      active: true,
    });
  });

  it('renderiza card com 0 tetos e ao menos 1 meta com divisor hairline e barra goal (CR-020)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: USER_FIXTURE });
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      if (url.includes('/api/v1/planning')) {
        return jsonResponse({
          ...PLANNING_POPULATED,
          budgets: [PLANNING_POPULATED.budgets[2]!],
        });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    const view = renderWithProviders(<PlanningPage />);

    await screen.findByText('Salário Mensal');
    await user.click(screen.getByRole('tab', { name: 'Orçamentos' }));

    expect(await screen.findByRole('heading', { name: 'Tetos de despesas' })).toBeInTheDocument();
    expect(
      screen.getByText('Nenhum teto de despesa configurado para este recorte.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Teto' })).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: 'Metas de dinheiro guardado' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Meta' })).toBeInTheDocument();
    expect(screen.getByText('Aportes mensais em caixinhas')).toBeInTheDocument();

    const goalBar = screen.getByRole('progressbar', {
      name: /Progresso da meta Aportes mensais em caixinhas/i,
    });
    expect(goalBar).toBeInTheDocument();
    expect(goalBar).toHaveAttribute('data-variant', 'goal');
    expect(goalBar).toHaveAttribute('aria-valuenow', '80');
    expect(goalBar).toHaveAttribute('aria-valuemax', '100');

    // CardDivider presente entre as seções
    const card = screen.getByLabelText('Tetos de despesas e metas de dinheiro guardado');
    expect(within(card).getAllByRole('separator').length).toBeGreaterThanOrEqual(3);

    await expectNoA11yViolations(view.container);
  });

  it('oculta seletor de tipo ao editar orçamento existente e preserva exclusão (CR-020)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: USER_FIXTURE });
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      if (url.includes('/api/v1/planning')) return jsonResponse(PLANNING_POPULATED);
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderWithProviders(<PlanningPage />);

    await screen.findByText('Salário Mensal');
    await user.click(screen.getByRole('tab', { name: 'Orçamentos' }));
    await screen.findByText('Aportes mensais em caixinhas');

    await user.click(screen.getByText('Aportes mensais em caixinhas'));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Editar meta de dinheiro guardado' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('radiogroup', { name: 'Tipo de orçamento' }),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Excluir meta' })).toBeInTheDocument();
    await expectNoA11yViolations(dialog);
  });
});
