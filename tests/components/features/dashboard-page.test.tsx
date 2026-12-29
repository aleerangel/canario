import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DashboardResponseDto } from '@domain/contracts/dashboard';
import type { UserProfile } from '@domain/contracts/me';
import { AppShell } from '@web/components/ui';
import { DashboardPage } from '@web/features/dashboard/dashboard-page';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { expectNoA11yViolations } from '../ui/a11y';

const OP_ACC_ID = '11111111-1111-4111-8111-111111111111';
const BILLS_POCKET_ID = '22222222-2222-4222-8222-222222222222';
const CAT_HOUSING_ID = '33333333-3333-4333-8333-333333333333';
const CAT_FOOD_ID = '44444444-4444-4444-8444-444444444444';
const CAT_SALARY_ID = '55555555-5555-4555-8555-555555555555';
const PENDING_OVERDUE_ID = '66666666-6666-4666-8666-666666666666';
const PENDING_INCOME_ID = '77777777-7777-4777-8777-777777777777';
const RADAR_1_ID = '88888888-8888-4888-8888-888888888888';
const RADAR_2_ID = '99999999-9999-4999-8999-999999999999';
const RADAR_3_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RADAR_INVOICE_1_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const RADAR_INVOICE_2_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const AUTH_USER: UserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'alexandre@gmail.com',
  name: 'Alexandre Rangel',
  businessModeEnabled: true,
  businessDisplayName: 'Estúdio Rangel',
  emergencyCostOverrideCents: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
};

const ACCOUNTS_FIXTURE = [
  {
    id: OP_ACC_ID,
    name: 'Itaú Conta',
    role: 'operational',
    initialBalanceCents: 542_000,
    currentBalanceCents: 542_000,
    reservedTotalCents: 0,
    freeBalanceCents: 542_000,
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
    id: BILLS_POCKET_ID,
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
];

const CATEGORIES_FIXTURE = [
  {
    id: CAT_HOUSING_ID,
    name: 'Moradia',
    scope: 'personal',
    type: 'expense',
    colorToken: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  },
  {
    id: CAT_FOOD_ID,
    name: 'Alimentação',
    scope: 'personal',
    type: 'expense',
    colorToken: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  },
  {
    id: CAT_SALARY_ID,
    name: 'Salário',
    scope: 'personal',
    type: 'income',
    colorToken: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  },
];

function createHealthyDashboardFixture(
  overrides: Partial<DashboardResponseDto> = {},
): DashboardResponseDto {
  return {
    month: '2026-12',
    scope: 'all',
    evolutionMonths: 6,
    referenceDate: '2026-12-27',
    todayPendingCard: {
      count: 2,
      overdueCount: 1,
      items: [
        {
          id: PENDING_OVERDUE_ID,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          description: 'Aluguel Apartamento',
          amountCents: 185_000,
          dueDate: '2026-12-26',
          isOverdue: true,
          accountId: OP_ACC_ID,
          accountName: 'Itaú Conta',
          categoryId: CAT_HOUSING_ID,
          categoryName: 'Moradia',
          reservedCents: 0,
          uncoveredCents: 185_000,
          coverageStatus: 'unreserved',
          version: 2,
        },
        {
          id: PENDING_INCOME_ID,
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
          reservedCents: 0,
          uncoveredCents: 0,
          coverageStatus: 'unreserved',
          version: 1,
        },
      ],
    },
    freeToSpend: {
      freeCents: 214_080,
      deficitCents: 0,
      bottleneckDate: '2027-01-05',
      bottleneckLabel: '05/Jan',
      operationalTotalCents: 542_000,
      upcomingUncoveredCents: 327_920,
      curve60d: [
        { date: '2026-12-27', balanceCents: 542_000 },
        { date: '2027-01-05', balanceCents: 214_080 },
        { date: '2027-01-20', balanceCents: 410_000 },
        { date: '2027-02-25', balanceCents: 490_000 },
      ],
    },
    walletCards: [],
    monthlySummary: {
      consolidated: {
        incomeCents: 945_000,
        expenseCents: 582_040,
        balanceCents: 362_960,
        savingsRateBps: 3841,
      },
      planned: {
        incomeCents: 1_625_000,
        expenseCents: 891_930,
        balanceCents: 733_070,
      },
      savingsGoalProgress: {
        targetCents: 250_000,
        achievedCents: 180_000,
        percentBps: 7200,
      },
    },
    categoriesBreakdown: {
      expenses: [
        {
          categoryId: CAT_HOUSING_ID,
          name: 'Moradia',
          colorToken: null,
          consolidatedCents: 200_000,
          plannedTotalCents: 385_000,
          shareBps: 6200,
          budgetAlert: { status: 'warning', percentBps: 8800 },
        },
        {
          categoryId: CAT_FOOD_ID,
          name: 'Alimentação',
          colorToken: null,
          consolidatedCents: 140_000,
          plannedTotalCents: 140_000,
          shareBps: 3800,
          budgetAlert: { status: 'exceeded', percentBps: 11200 },
        },
      ],
      incomes: [
        {
          categoryId: CAT_SALARY_ID,
          name: 'Salário',
          colorToken: null,
          consolidatedCents: 945_000,
          plannedTotalCents: 1_625_000,
          shareBps: 10000,
        },
      ],
    },
    evolution: [
      { month: '2026-07', incomeCents: 800_000, expenseCents: 500_000, balanceCents: 300_000 },
      { month: '2026-08', incomeCents: 850_000, expenseCents: 540_000, balanceCents: 310_000 },
      { month: '2026-09', incomeCents: 900_000, expenseCents: 600_000, balanceCents: 300_000 },
      { month: '2026-10', incomeCents: 920_000, expenseCents: 610_000, balanceCents: 310_000 },
      { month: '2026-11', incomeCents: 910_000, expenseCents: 950_000, balanceCents: -40_000 },
      { month: '2026-12', incomeCents: 945_000, expenseCents: 582_040, balanceCents: 362_960 },
    ],
    radar: [
      {
        id: RADAR_1_ID,
        kind: 'expense',
        scope: 'personal',
        description: 'Energia Elétrica',
        amountCents: 28_500,
        dueDate: '2026-12-29',
        isOverdue: false,
        accountId: OP_ACC_ID,
        accountName: 'Itaú Conta',
        categoryId: CAT_HOUSING_ID,
        categoryName: 'Moradia',
        coverageStatus: 'reserved',
        reservedCents: 28_500,
        uncoveredCents: 0,
        version: 1,
      },
      {
        id: RADAR_2_ID,
        kind: 'expense',
        scope: 'personal',
        description: 'Seguro Auto',
        amountCents: 40_000,
        dueDate: '2027-01-03',
        isOverdue: false,
        accountId: OP_ACC_ID,
        accountName: 'Itaú Conta',
        categoryId: CAT_HOUSING_ID,
        categoryName: 'Moradia',
        coverageStatus: 'partially_reserved',
        reservedCents: 20_000,
        uncoveredCents: 20_000,
        version: 1,
      },
      {
        id: RADAR_3_ID,
        kind: 'expense',
        scope: 'business',
        description: 'Internet Escritório',
        amountCents: 15_000,
        dueDate: '2027-01-08',
        isOverdue: false,
        accountId: OP_ACC_ID,
        accountName: 'Itaú Conta',
        categoryId: CAT_HOUSING_ID,
        categoryName: 'Moradia',
        coverageStatus: 'unreserved',
        reservedCents: 0,
        uncoveredCents: 15_000,
        version: 1,
      },
    ],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderDashboard(onNavigate?: (path: string) => void) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    queries: {
      retry: false,
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <DashboardPage onNavigate={onNavigate} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Painel Principal (/painel — SLICE-2-FE)', () => {
  it('renderiza cenário saudável completo, estado vazio da Wallet e passa no axe-core sem violações', async () => {
    const onNavigate = vi.fn();
    const fixture = createHealthyDashboardFixture();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) {
        return jsonResponse({ user: AUTH_USER });
      }
      if (url.includes('/api/v1/dashboard')) {
        return jsonResponse(fixture);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE });
      }
      return jsonResponse({}, 404);
    });

    const { container } = renderDashboard(onNavigate);

    // Aguarda carregamento completo do Livre para gastar
    expect(await screen.findByText('R$ 2.140,80')).toBeInTheDocument();
    expect(screen.getByText('Próx. 60 dias')).toBeInTheDocument();
    expect(screen.getByText('R$ 5.420,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 3.279,20')).toBeInTheDocument();

    // Card de Pendências visível
    expect(screen.getByText('2 pendências')).toBeInTheDocument();
    expect(screen.getByText('1 atrasada')).toBeInTheDocument();

    // Resumo Mensal e Meta de Aporte
    expect(screen.getByText('Prev. R$ 16.250,00')).toBeInTheDocument();
    expect(screen.getByText('38,4%')).toBeInTheDocument();
    expect(screen.getByText('Meta de aporte')).toBeInTheDocument();
    expect(screen.getByText('72%')).toBeInTheDocument();

    // Wallet vazia discreta com link Ver faturas
    expect(screen.getByText('Nenhum cartão cadastrado')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Ver faturas' }));
    expect(onNavigate).toHaveBeenCalledWith('/carteira/cartoes');

    // Nenhum código interno REQ-*, BR-* ou AUD-* na UI
    expect(container.textContent).not.toMatch(/\b(REQ|BR|AUD)-\d+/);

    await expectNoA11yViolations(container);
  });

  it('renderiza cenário de déficit BR-005 e abre folha de projeção de 60 dias sem violações axe-core', async () => {
    const deficitFixture = createHealthyDashboardFixture({
      todayPendingCard: { count: 0, overdueCount: 0, items: [] },
      monthlySummary: {
        consolidated: {
          incomeCents: 200_000,
          expenseCents: 250_000,
          balanceCents: -50_000,
          savingsRateBps: -2500,
        },
        planned: {
          incomeCents: 200_000,
          expenseCents: 250_000,
          balanceCents: -50_000,
        },
      },
      freeToSpend: {
        freeCents: 0,
        deficitCents: 34_000,
        bottleneckDate: '2026-11-01',
        bottleneckLabel: '01/Nov',
        operationalTotalCents: 218_000,
        upcomingUncoveredCents: 252_000,
        curve60d: [
          { date: '2026-10-25', balanceCents: 218_000 },
          { date: '2026-11-01', balanceCents: -34_000 },
          { date: '2026-11-10', balanceCents: 120_000 },
        ],
      },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) return jsonResponse(deficitFixture);
      return jsonResponse({}, 404);
    });

    const { container } = renderDashboard();

    expect(await screen.findByText('Déficit -R$ 340,00 · 01/Nov')).toBeInTheDocument();
    expect(screen.getByText('R$ 0,00')).toBeInTheDocument();
    // Card de pendências oculto quando count === 0
    expect(screen.queryByText(/pendência/i)).not.toBeInTheDocument();
    // Meta de aporte oculta quando savingsGoalProgress ausente
    expect(screen.queryByText('Meta de aporte')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', {
        name: /Livre para gastar/i,
      }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Projeção sequencial · 60 dias' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Gargalo')).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('alterna escopo (Todos | Pessoal | Comercial), categorias (Despesas | Entradas), evolução (6m | 12m) e exibe Retrospectiva em mês anterior fechado', async () => {
    const onNavigate = vi.fn();
    const requestedUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) {
        const parsed = new URL(url, 'http://localhost');
        const scope = (parsed.searchParams.get('scope') ?? 'all') as 'all' | 'personal' | 'business';
        const evo = parsed.searchParams.get('evolutionMonths') === '12' ? 12 : 6;
        return jsonResponse(
          createHealthyDashboardFixture({
            scope,
            evolutionMonths: evo,
          }),
        );
      }
      return jsonResponse({}, 404);
    });

    renderDashboard(onNavigate);
    expect(await screen.findByText('R$ 2.140,80')).toBeInTheDocument();

    const user = userEvent.setup();

    // Retrospectiva não aparece no mês atual
    expect(screen.queryByRole('button', { name: /Retrospectiva/i })).not.toBeInTheDocument();

    // Navegar para mês anterior fechado faz aparecer Retrospectiva (desktop + mobile)
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));
    const retroBtns = await screen.findAllByRole('button', { name: /Retrospectiva/i });
    expect(retroBtns).toHaveLength(2);
    await user.click(retroBtns[0]!);
    expect(onNavigate).toHaveBeenCalledWith('/retrospectiva');

    // Troca de escopo para Comercial
    await user.click(screen.getByRole('radio', { name: 'Comercial' }));
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('scope=business'))).toBe(true);
    });

    // Alternância Despesas | Entradas em Por categoria
    expect(screen.getByText('88% do teto')).toBeInTheDocument();
    expect(screen.getByText('112% do teto')).toBeInTheDocument();
    expect(screen.getByText('Prev. R$ 3.850,00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Ver tetos/i }));
    expect(onNavigate).toHaveBeenCalledWith('/planejar');

    await user.click(screen.getByRole('radio', { name: 'Entradas' }));
    const categorySection = screen.getByLabelText('Por categoria');
    expect(within(categorySection).getByText('Salário')).toBeInTheDocument();
    expect(within(categorySection).getByText('Prev. R$ 16.250,00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ver tetos/i })).not.toBeInTheDocument();

    // Alternância 6m | 12m em Evolução mensal
    await user.click(screen.getByRole('radio', { name: '12m' }));
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('evolutionMonths=12'))).toBe(true);
    });
  });

  it('retrai/expande o Card de Pendências e confirma pagamento com trava contra duplo clique e Idempotency-Key estável', async () => {
    let settleCalls = 0;
    const seenKeys: string[] = [];
    const deferred: { resolve: (() => void) | null } = { resolve: null };
    const settledIds = new Set<string>();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) {
        const base = createHealthyDashboardFixture();
        const remaining = base.todayPendingCard.items.filter((i) => !settledIds.has(i.id));
        return jsonResponse({
          ...base,
          todayPendingCard: {
            count: remaining.length,
            overdueCount: remaining.filter((i) => i.isOverdue).length,
            items: remaining,
          },
        });
      }
      if (url.includes(`/api/v1/transactions/${PENDING_OVERDUE_ID}/settle`)) {
        settleCalls += 1;
        const headers = new Headers(init?.headers);
        seenKeys.push(headers.get('Idempotency-Key') ?? '');
        await new Promise<void>((resolve) => {
          deferred.resolve = resolve;
        });
        settledIds.add(PENDING_OVERDUE_ID);
        return jsonResponse({ settled: true }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderDashboard();
    expect(await screen.findByText('Aluguel Apartamento')).toBeInTheDocument();

    const user = userEvent.setup();

    // Retrai e expande o card
    const toggleBtn = screen.getByRole('button', { name: /2 pendências/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Aluguel Apartamento')).not.toBeInTheDocument();

    await user.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // Dispara duplo clique síncrono no botão Pagar
    const payBtn = screen.getByRole('button', { name: 'Pagar Aluguel Apartamento' });
    fireEvent.click(payBtn);
    fireEvent.click(payBtn);

    await waitFor(() => {
      expect(settleCalls).toBe(1);
    });
    expect(seenKeys[0]).toMatch(/^[0-9a-f-]{36}$/i);

    deferred.resolve?.();

    await waitFor(() => {
      expect(screen.getByText('1 pendência')).toBeInTheDocument();
    });
    expect(screen.queryByText('1 atrasada')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Aluguel Apartamento pago em Itaú Conta · R\$ 1\.850,00/i),
    ).toBeInTheDocument();
  });

  it('permite seleção múltipla e ações em lote (Reservar e Quitar lote) no Radar de Vencimentos', async () => {
    const batchPayloads: Array<{ body: unknown; idempotencyKey: string | null }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) return jsonResponse(createHealthyDashboardFixture());
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/categories')) return jsonResponse({ categories: CATEGORIES_FIXTURE });
      if (url.includes('/api/v1/transactions/batch')) {
        const headers = new Headers(init?.headers);
        batchPayloads.push({
          body: init?.body ? JSON.parse(String(init.body)) : null,
          idempotencyKey: headers.get('Idempotency-Key'),
        });
        return jsonResponse({ processedCount: 2 }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderDashboard();
    expect(await screen.findByText('Energia Elétrica')).toBeInTheDocument();

    // Badges explícitos de cobertura
    expect(screen.getByText('Reservada')).toBeInTheDocument();
    expect(screen.getByText('50% reservada')).toBeInTheDocument();
    expect(screen.getByText('Descoberta')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Selecionar' }));

    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Seguro Auto' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Internet Escritório' }));

    const batchRegion = screen.getByRole('region', { name: 'Ações em lote' });
    expect(within(batchRegion).getByText('2 selecionadas')).toBeInTheDocument();
    expect(within(batchRegion).getByText('R$ 550,00')).toBeInTheDocument();

    await user.click(within(batchRegion).getByRole('button', { name: 'Quitar lote' }));

    await waitFor(() => {
      expect(batchPayloads).toHaveLength(1);
    });

    expect(batchPayloads[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
    expect(batchPayloads[0]?.body).toEqual({
      action: 'settle',
      transactionIds: [RADAR_2_ID, RADAR_3_ID],
      invoiceIds: [],
      paidDate: '2026-12-27',
    });
  });

  it('permite selecionar faturas de cartão no Radar (isoladas e combinadas), oculta rótulo duplicado com sr-only e alterna seleção ao clicar na linha (CR-014)', async () => {
    const onNavigate = vi.fn();
    const batchPayloads: Array<{ body: unknown; idempotencyKey: string | null }> = [];

    const radarWithInvoicesFixture = createHealthyDashboardFixture({
      radar: [
        {
          id: RADAR_2_ID,
          itemType: 'transaction',
          kind: 'expense',
          scope: 'personal',
          description: 'Seguro Auto',
          amountCents: 40_000,
          dueDate: '2027-01-03',
          isOverdue: false,
          accountId: OP_ACC_ID,
          accountName: 'Itaú Conta',
          categoryId: CAT_HOUSING_ID,
          categoryName: 'Moradia',
          coverageStatus: 'partially_reserved',
          reservedCents: 20_000,
          uncoveredCents: 20_000,
          version: 1,
        },
        {
          id: RADAR_INVOICE_1_ID,
          itemType: 'invoice',
          invoiceId: RADAR_INVOICE_1_ID,
          kind: 'expense',
          scope: 'personal',
          description: 'Fatura Nubank (2027-01)',
          amountCents: 125_000,
          dueDate: '2027-01-05',
          isOverdue: false,
          accountId: null,
          accountName: 'Nubank',
          categoryId: null,
          categoryName: null,
          coverageStatus: 'unreserved',
          reservedCents: 0,
          uncoveredCents: 125_000,
          version: 2,
        },
        {
          id: RADAR_INVOICE_2_ID,
          itemType: 'invoice',
          invoiceId: RADAR_INVOICE_2_ID,
          kind: 'expense',
          scope: 'personal',
          description: 'Fatura Nubank (2027-02)',
          amountCents: 60_000,
          dueDate: '2027-02-05',
          isOverdue: false,
          accountId: null,
          accountName: 'Nubank',
          categoryId: null,
          categoryName: null,
          coverageStatus: 'partially_reserved',
          reservedCents: 15_000,
          uncoveredCents: 45_000,
          version: 1,
        },
      ],
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) return jsonResponse(radarWithInvoicesFixture);
      if (url.includes('/api/v1/accounts')) return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
      if (url.includes('/api/v1/categories')) return jsonResponse({ categories: CATEGORIES_FIXTURE });
      if (url.includes('/api/v1/transactions/batch')) {
        const headers = new Headers(init?.headers);
        const body = init?.body ? (JSON.parse(String(init.body)) as {
          action: 'reserve' | 'settle';
          transactionIds?: string[];
          invoiceIds?: string[];
        }) : null;
        batchPayloads.push({
          body,
          idempotencyKey: headers.get('Idempotency-Key'),
        });
        const processedCount =
          (body?.transactionIds?.length ?? 0) + (body?.invoiceIds?.length ?? 0);
        return jsonResponse(
          {
            action: body?.action ?? 'settle',
            processedCount,
            transactions: [],
            invoices: [],
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    const { container } = renderDashboard(onNavigate);
    expect(await screen.findByText('Fatura Nubank (2027-01)')).toBeInTheDocument();

    const user = userEvent.setup();

    // Fora do modo seleção, clicar na fatura continua navegando para /carteira/cartoes
    await user.click(
      screen.getByRole('button', { name: /Abrir fatura em Cartões: Fatura Nubank \(2027-01\)/i }),
    );
    expect(onNavigate).toHaveBeenCalledWith('/carteira/cartoes');
    onNavigate.mockClear();

    // Ativa modo Selecionar no Radar
    await user.click(screen.getByRole('button', { name: 'Selecionar' }));

    // Tanto despesa quanto faturas exibem checkbox acessível com label sr-only (sem duplicação visual)
    const expenseCheckbox = screen.getByRole('checkbox', { name: 'Selecionar Seguro Auto' });
    const invoice1Checkbox = screen.getByRole('checkbox', {
      name: 'Selecionar Fatura Nubank (2027-01)',
    });
    const invoice2Checkbox = screen.getByRole('checkbox', {
      name: 'Selecionar Fatura Nubank (2027-02)',
    });

    for (const checkbox of [expenseCheckbox, invoice1Checkbox, invoice2Checkbox]) {
      const wrapper = checkbox.parentElement;
      expect(wrapper).not.toBeNull();
      expect(wrapper).toHaveClass('[&>label]:sr-only');
      const label = wrapper?.querySelector('label');
      expect(label).not.toBeNull();
      expect(label).toHaveAttribute('for', checkbox.id);
    }

    // No modo seleção, clicar na linha da fatura alterna seleção em vez de navegar
    const invoice1RowButton = screen.getByRole('button', {
      name: /Alternar seleção: Fatura Nubank \(2027-01\)/i,
    });
    await user.click(invoice1RowButton);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(invoice1Checkbox).toHaveAttribute('aria-checked', 'true');

    const batchRegion = screen.getByRole('region', { name: 'Ações em lote' });
    expect(within(batchRegion).getByText('1 selecionada')).toBeInTheDocument();
    expect(within(batchRegion).getByText('R$ 1.250,00')).toBeInTheDocument();

    await expectNoA11yViolations(container);

    // Reservar apenas fatura envia transactionIds: [] e invoiceIds: [RADAR_INVOICE_1_ID]
    await user.click(within(batchRegion).getByRole('button', { name: 'Reservar' }));

    await waitFor(() => {
      expect(batchPayloads).toHaveLength(1);
    });
    expect(batchPayloads[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
    expect(batchPayloads[0]?.body).toEqual({
      action: 'reserve',
      transactionIds: [],
      invoiceIds: [RADAR_INVOICE_1_ID],
      billsPocketAccountId: BILLS_POCKET_ID,
    });
    expect(
      await screen.findByText(/1 vencimento reservado na Caixinha de Contas · R\$ 1\.250,00/i),
    ).toBeInTheDocument();

    // Seleção é resetada ao concluir; reativa para testar lote misto (despesa + fatura) em Quitar lote
    await user.click(screen.getByRole('button', { name: 'Selecionar' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Seguro Auto' }));
    await user.click(
      screen.getByRole('checkbox', { name: 'Selecionar Fatura Nubank (2027-02)' }),
    );

    const mixedBatchRegion = screen.getByRole('region', { name: 'Ações em lote' });
    expect(within(mixedBatchRegion).getByText('2 selecionadas')).toBeInTheDocument();
    expect(within(mixedBatchRegion).getByText('R$ 1.000,00')).toBeInTheDocument();

    await user.click(within(mixedBatchRegion).getByRole('button', { name: 'Quitar lote' }));

    await waitFor(() => {
      expect(batchPayloads).toHaveLength(2);
    });
    expect(batchPayloads[1]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
    expect(batchPayloads[1]?.body).toEqual({
      action: 'settle',
      transactionIds: [RADAR_2_ID],
      invoiceIds: [RADAR_INVOICE_2_ID],
      paidDate: '2026-12-27',
    });
    expect(
      await screen.findByText(/2 vencimentos quitados em lote · R\$ 1\.000,00/i),
    ).toBeInTheDocument();
  });

  it('cobre estados transversais de erro (nenhum saldo alterado + Tentar novamente) e vazio sem violações axe-core', async () => {
    let shouldFail = true;

    const emptyFixture = createHealthyDashboardFixture({
      todayPendingCard: { count: 0, overdueCount: 0, items: [] },
      freeToSpend: {
        freeCents: 0,
        deficitCents: 0,
        operationalTotalCents: 0,
        upcomingUncoveredCents: 0,
        curve60d: [],
      },
      walletCards: [],
      monthlySummary: {
        consolidated: {
          incomeCents: 0,
          expenseCents: 0,
          balanceCents: 0,
          savingsRateBps: null,
        },
        planned: {
          incomeCents: 0,
          expenseCents: 0,
          balanceCents: 0,
        },
      },
      categoriesBreakdown: { expenses: [], incomes: [] },
      evolution: [
        { month: '2026-12', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
      ],
      radar: [],
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) {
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
        return jsonResponse(emptyFixture);
      }
      return jsonResponse({}, 404);
    });

    const { container } = renderDashboard();

    // Estado de erro
    expect(
      await screen.findByText('Não foi possível carregar o painel'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Nenhum saldo foi alterado/i)).toBeInTheDocument();
    await expectNoA11yViolations(container);

    // Retry recupera para estado vazio
    shouldFail = false;
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText('Seu painel começa aqui')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Criar primeiro lançamento' }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('projeta MonthPicker em app-shell-header-left e Retrospectiva desktop em app-shell-header-right quando montado no AppShell', async () => {
    const onNavigate = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) {
        return jsonResponse(createHealthyDashboardFixture());
      }
      return jsonResponse({}, 404);
    });

    const queryClient = createQueryClient();
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AppShell
            currentPath="/painel"
            onNavigate={onNavigate}
            onQuickAction={vi.fn()}
            commercialEnabled
          >
            <DashboardPage onNavigate={onNavigate} />
          </AppShell>
        </ToastProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('R$ 2.140,80')).toBeInTheDocument();

    const headerLeft = container.querySelector('[data-slot="app-shell-header-left"]');
    const headerRight = container.querySelector('[data-slot="app-shell-header-right"]');
    const main = container.querySelector('main');
    expect(headerLeft).not.toBeNull();
    expect(headerRight).not.toBeNull();
    expect(main).not.toBeNull();

    // MonthPicker e h1 sr-only ficam projetados no header global (sem segundo header em <main>)
    expect(within(headerLeft as HTMLElement).getByRole('heading', { level: 1, name: 'Painel' })).toBeInTheDocument();
    expect(within(headerLeft as HTMLElement).getByRole('button', { name: 'Mês anterior' })).toBeInTheDocument();
    expect(main?.querySelector('header')).toBeNull();
    expect(container.querySelectorAll('h1')).toHaveLength(1);

    // Ao navegar para mês anterior fechado, Retrospectiva desktop vai para headerRight (hidden lg:inline-flex)
    // e a faixa mobile compacta fica no topo de <main> (lg:hidden)
    const user = userEvent.setup();
    await user.click(within(headerLeft as HTMLElement).getByRole('button', { name: 'Mês anterior' }));

    await waitFor(() => {
      const desktopRetro = within(headerRight as HTMLElement).getByRole('button', { name: /Retrospectiva/i });
      expect(desktopRetro).toHaveClass('hidden', 'lg:inline-flex');
      const mobileRetro = within(main as HTMLElement).getByRole('button', { name: /Retrospectiva/i });
      expect(mobileRetro.parentElement).toHaveClass('lg:hidden');
    });

    await expectNoA11yViolations(container);
  });
});
