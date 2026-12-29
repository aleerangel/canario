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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  CatalogItemDto,
  ClientSummaryDto,
  CommercialOverviewResponse,
  SaleDto,
} from '@domain/contracts/commercial';
import type { UserProfile } from '@domain/contracts/me';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { CommercialPage } from '@web/features/commercial/commercial-page';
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
const CLIENT_1_ID = '22222222-2222-4222-8222-222222222221';
const CLIENT_2_ID = '22222222-2222-4222-8222-222222222222';
const CAT_ITEM_1_ID = '33333333-3333-4333-8333-333333333331';
const CAT_ITEM_2_ID = '33333333-3333-4333-8333-333333333332';
const SALE_1_ID = '44444444-4444-4444-8444-444444444441';
const SALE_2_ID = '44444444-4444-4444-8444-444444444442';
const AMORT_1_ID = '55555555-5555-4555-8555-555555555551';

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
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
];

const CLIENTS_FIXTURE: ClientSummaryDto[] = [
  {
    id: CLIENT_1_ID,
    name: 'João Silva',
    phone: '(11) 99812-3344',
    notes: 'Prefere atendimento pela manhã',
    archivedAt: null,
    openFiadoCents: 0,
    overdueFiadoCents: 0,
    openFiadoCount: 0,
    totalReceivedCents: 70_000,
    salesCount: 2,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
  {
    id: CLIENT_2_ID,
    name: 'Marina Costa',
    phone: '(11) 98421-0091',
    notes: null,
    archivedAt: null,
    openFiadoCents: 15_000,
    overdueFiadoCents: 15_000,
    openFiadoCount: 1,
    totalReceivedCents: 15_000,
    salesCount: 1,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
];

const CATALOG_FIXTURE: CatalogItemDto[] = [
  {
    id: CAT_ITEM_1_ID,
    name: 'Pacote Mensal (4x)',
    itemType: 'service',
    defaultPriceCents: 45_000,
    active: true,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
  {
    id: CAT_ITEM_2_ID,
    name: 'Kit Manutenção',
    itemType: 'product',
    defaultPriceCents: 12_000,
    active: true,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
];

const SALES_FIXTURE: SaleDto[] = [
  {
    id: SALE_1_ID,
    clientId: CLIENT_1_ID,
    clientName: 'João Silva',
    paymentMode: 'cash',
    status: 'paid',
    saleDate: '2026-10-25',
    dueDate: null,
    totalAmountCents: 45_000,
    paidAmountCents: 45_000,
    remainingAmountCents: 0,
    isOverdue: false,
    accountId: OP_ACC_ID,
    accountName: 'Itaú Conta',
    categoryId: null,
    notes: null,
    items: [
      {
        id: '66666666-6666-4666-8666-666666666661',
        catalogItemId: CAT_ITEM_1_ID,
        itemNameSnapshot: 'Pacote Mensal (4x)',
        itemTypeSnapshot: 'service',
        quantity: 1,
        unitPriceCents: 45_000,
        lineTotalCents: 45_000,
      },
    ],
    amortizations: [],
    version: 1,
    createdAt: '2026-10-25T10:00:00.000Z',
    updatedAt: '2026-10-25T10:00:00.000Z',
  },
  {
    id: SALE_2_ID,
    clientId: CLIENT_2_ID,
    clientName: 'Marina Costa',
    paymentMode: 'credit_fiado',
    status: 'partially_paid',
    saleDate: '2026-10-20',
    dueDate: '2026-10-24',
    totalAmountCents: 30_000,
    paidAmountCents: 15_000,
    remainingAmountCents: 15_000,
    isOverdue: true,
    accountId: null,
    accountName: null,
    categoryId: null,
    notes: 'Parcelado em 2x',
    items: [
      {
        id: '66666666-6666-4666-8666-666666666662',
        catalogItemId: CAT_ITEM_2_ID,
        itemNameSnapshot: 'Kit Manutenção',
        itemTypeSnapshot: 'product',
        quantity: 2,
        unitPriceCents: 15_000,
        lineTotalCents: 30_000,
      },
    ],
    amortizations: [
      {
        id: AMORT_1_ID,
        saleId: SALE_2_ID,
        accountId: OP_ACC_ID,
        accountName: 'Itaú Conta',
        amountCents: 15_000,
        paidDate: '2026-10-20',
        paidAt: '2026-10-20T12:00:00.000Z',
        notes: 'Sinal inicial',
        createdAt: '2026-10-20T12:00:00.000Z',
      },
    ],
    version: 2,
    createdAt: '2026-10-20T10:00:00.000Z',
    updatedAt: '2026-10-20T12:00:00.000Z',
  },
];

const OVERVIEW_FIXTURE: CommercialOverviewResponse = {
  month: '2026-10',
  previousMonth: '2026-09',
  summary: {
    revenueCents: 441_000,
    cashSalesRevenueCents: 320_000,
    amortizationsRevenueCents: 121_000,
    manualBusinessIncomeCents: 0,
    expensesCents: 151_000,
    netProfitCents: 290_000,
    commercialShareBps: 4_520,
    totalConsolidatedIncomeCents: 975_600,
    averageTicketCents: 88_200,
    salesCountWithReceipt: 5,
    comparisonVsPrevious: {
      revenueChangeBps: 1_480,
      netProfitChangeBps: 1_200,
      salesCountChangeBps: 2_500,
    },
  },
  fiadoSummary: {
    openTotalCents: 55_000,
    openCount: 2,
    overdueTotalCents: 15_000,
    overdueCount: 1,
    upcomingTotalCents: 40_000,
    upcomingCount: 1,
  },
  topClients: [
    {
      clientId: CLIENT_1_ID,
      clientName: 'João Silva',
      receivedCents: 70_000,
      salesCount: 2,
      shareBps: 5_000,
    },
    {
      clientId: CLIENT_2_ID,
      clientName: 'Marina Costa',
      receivedCents: 15_000,
      salesCount: 1,
      shareBps: 1_071,
    },
  ],
  topItems: [
    {
      catalogItemId: CAT_ITEM_1_ID,
      name: 'Pacote Mensal (4x)',
      itemType: 'service',
      receivedCents: 45_000,
      quantitySold: 1,
      salesCount: 1,
      shareBps: 7_500,
    },
    {
      catalogItemId: CAT_ITEM_2_ID,
      name: 'Kit Manutenção',
      itemType: 'product',
      receivedCents: 15_000,
      quantitySold: 2,
      salesCount: 1,
      shareBps: 2_500,
    },
  ],
  evolution: [
    {
      month: '2026-08',
      revenueCents: 350_000,
      expensesCents: 120_000,
      netProfitCents: 230_000,
      salesCount: 4,
    },
    {
      month: '2026-09',
      revenueCents: 384_000,
      expensesCents: 140_000,
      netProfitCents: 244_000,
      salesCount: 4,
    },
    {
      month: '2026-10',
      revenueCents: 441_000,
      expensesCents: 151_000,
      netProfitCents: 290_000,
      salesCount: 5,
    },
  ],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderCommercial(
  props: Partial<React.ComponentProps<typeof CommercialPage>> = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const onNavigate = props.onNavigate ?? vi.fn();

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <main>
          <CommercialPage
            view={props.view ?? 'overview'}
            onNavigate={onNavigate}
            initialSalesFilter={props.initialSalesFilter}
            initialClientId={props.initialClientId}
            initialOpenNewSale={props.initialOpenNewSale}
          />
        </main>
      </ToastProvider>
    </QueryClientProvider>,
  );

  return { ...view, onNavigate, queryClient };
}

function createCommercialFetchMock(options?: {
  user?: UserProfile;
  overview?: CommercialOverviewResponse;
  sales?: SaleDto[];
  clients?: ClientSummaryDto[];
  catalog?: CatalogItemDto[];
  onPatchSale?: (body: unknown) => Response | Promise<Response>;
  onPostSale?: (body: unknown) => Response | Promise<Response>;
  onPostAmortization?: (body: unknown) => Response | Promise<Response>;
  onDeleteAmortization?: () => Response | Promise<Response>;
  onPostClient?: (body: unknown) => Response | Promise<Response>;
  onPostCatalog?: (body: unknown) => Response | Promise<Response>;
}) {
  const user = options?.user ?? USER_FIXTURE;
  const overview = options?.overview ?? OVERVIEW_FIXTURE;
  const sales = options?.sales ?? SALES_FIXTURE;
  const clients = options?.clients ?? CLIENTS_FIXTURE;
  const catalog = options?.catalog ?? CATALOG_FIXTURE;

  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const url = new URL(rawUrl, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body =
      typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;

    if (url.pathname === '/api/v1/me' && method === 'GET') {
      return jsonResponse({ user });
    }
    if (url.pathname === '/api/v1/accounts' && method === 'GET') {
      return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
    }
    if (url.pathname === '/api/v1/commercial/overview' && method === 'GET') {
      return jsonResponse(overview);
    }
    if (url.pathname === '/api/v1/commercial/sales' && method === 'GET') {
      return jsonResponse({ sales });
    }
    if (url.pathname === '/api/v1/commercial/sales' && method === 'POST') {
      if (options?.onPostSale) {
        return options.onPostSale(body);
      }
      return jsonResponse({ sale: sales[0] }, 201);
    }
    if (
      url.pathname.startsWith('/api/v1/commercial/sales/') &&
      url.pathname.endsWith('/amortizations') &&
      method === 'POST'
    ) {
      if (options?.onPostAmortization) {
        return options.onPostAmortization(body);
      }
      const updated: SaleDto = {
        ...SALES_FIXTURE[1]!,
        paidAmountCents: 30_000,
        remainingAmountCents: 0,
        status: 'paid',
        isOverdue: false,
      };
      return jsonResponse(
        {
          sale: updated,
          amortization: {
            id: '55555555-5555-4555-8555-555555555552',
            saleId: SALE_2_ID,
            accountId: OP_ACC_ID,
            accountName: 'Itaú Conta',
            amountCents: 15_000,
            paidDate: '2026-10-26',
            paidAt: '2026-10-26T12:00:00.000Z',
            notes: null,
            createdAt: '2026-10-26T12:00:00.000Z',
          },
        },
        201,
      );
    }
    if (
      url.pathname.includes('/amortizations/') &&
      method === 'DELETE'
    ) {
      if (options?.onDeleteAmortization) {
        return options.onDeleteAmortization();
      }
      const updated: SaleDto = {
        ...SALES_FIXTURE[1]!,
        paidAmountCents: 0,
        remainingAmountCents: 30_000,
        status: 'pending',
        amortizations: [],
      };
      return jsonResponse({
        deletedAmortizationId: AMORT_1_ID,
        sale: updated,
      });
    }
    if (
      url.pathname.startsWith('/api/v1/commercial/sales/') &&
      method === 'PATCH'
    ) {
      if (options?.onPatchSale) {
        return options.onPatchSale(body);
      }
      return jsonResponse({ sale: sales[0] });
    }
    if (url.pathname === '/api/v1/commercial/clients' && method === 'GET') {
      return jsonResponse({ clients });
    }
    if (url.pathname === '/api/v1/commercial/clients' && method === 'POST') {
      if (options?.onPostClient) {
        return options.onPostClient(body);
      }
      return jsonResponse(
        {
          client: {
            ...CLIENTS_FIXTURE[0]!,
            id: '22222222-2222-4222-8222-222222222299',
            name: (body as { name: string }).name,
            openFiadoCents: 0,
            totalReceivedCents: 0,
            salesCount: 0,
          },
        },
        201,
      );
    }
    if (
      url.pathname.startsWith('/api/v1/commercial/clients/') &&
      method === 'GET'
    ) {
      const id = url.pathname.split('/').pop();
      const found = clients.find((c) => c.id === id) ?? clients[0]!;
      return jsonResponse({
        client: found,
        sales: sales.filter((s) => s.clientId === found.id),
      });
    }
    if (url.pathname === '/api/v1/commercial/catalog' && method === 'GET') {
      return jsonResponse({ items: catalog });
    }
    if (url.pathname === '/api/v1/commercial/catalog' && method === 'POST') {
      if (options?.onPostCatalog) {
        return options.onPostCatalog(body);
      }
      return jsonResponse(
        {
          item: {
            ...CATALOG_FIXTURE[0]!,
            id: '33333333-3333-4333-8333-333333333399',
            name: (body as { name: string }).name,
            itemType: (body as { itemType: 'service' | 'product' }).itemType,
            defaultPriceCents: (body as { defaultPriceCents: number })
              .defaultPriceCents,
          },
        },
        201,
      );
    }

    return jsonResponse({}, 404);
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Módulo Comercial Enxuto (SLICE-5-FE)', () => {
  it('renderiza Raio-X Comercial em regime de caixa com KPIs, fiados, top clientes, top itens, evolução 6m/12m e zero violações axe-core', async () => {
    const fetchSpy = createCommercialFetchMock();
    const user = userEvent.setup();
    const onNavigate = vi.fn();

    const { container } = renderCommercial({ view: 'overview', onNavigate });

    expect(
      await screen.findByRole('heading', { name: 'Comercial' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('R$ 4.410,00')).toBeInTheDocument();
    expect(screen.getByText('+14,8% vs. mês ant.')).toBeInTheDocument();
    expect(screen.getByText('R$ 1.510,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 2.900,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 882,00')).toBeInTheDocument();
    expect(screen.getByText('Fiados em aberto')).toBeInTheDocument();
    expect(screen.getByText('R$ 550,00')).toBeInTheDocument();
    expect(screen.getAllByText('R$ 150,00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('João Silva')).toBeInTheDocument();
    expect(screen.getByText('Pacote Mensal (4x)')).toBeInTheDocument();

    // Alternância 6m -> 12m dispara nova query com evolutionMonths=12
    await user.click(screen.getByRole('radio', { name: '12m' }));
    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(([url]) =>
          String(url).includes('evolutionMonths=12'),
        ),
      ).toBe(true);
    });

    // Clique no card de Fiados em aberto navega para /comercial/vendas?status=open
    await user.click(screen.getByRole('button', { name: /Fiados em aberto/i }));
    expect(onNavigate).toHaveBeenCalledWith('/comercial/vendas?status=open');

    await expectNoA11yViolations(container);
  });

  it('permite criar nova venda com cliente inline e itens do catálogo, e amortizar fiado sem violações axe-core', async () => {
    const postSaleSpy = vi.fn(() =>
      jsonResponse(
        {
          sale: {
            ...SALES_FIXTURE[0]!,
            id: '44444444-4444-4444-8444-444444444499',
            totalAmountCents: 45_000,
          },
        },
        201,
      ),
    );
    const postAmortSpy = vi.fn(() =>
      jsonResponse(
        {
          sale: {
            ...SALES_FIXTURE[1]!,
            paidAmountCents: 30_000,
            remainingAmountCents: 0,
            status: 'paid',
            isOverdue: false,
          },
          amortization: {
            id: '55555555-5555-4555-8555-555555555552',
            saleId: SALE_2_ID,
            accountId: OP_ACC_ID,
            accountName: 'Itaú Conta',
            amountCents: 15_000,
            paidDate: '2026-10-26',
            paidAt: '2026-10-26T12:00:00.000Z',
            notes: null,
            createdAt: '2026-10-26T12:00:00.000Z',
          },
        },
        201,
      ),
    );

    createCommercialFetchMock({
      onPostSale: postSaleSpy,
      onPostAmortization: postAmortSpy,
    });

    const user = userEvent.setup();
    const { container } = renderCommercial({ view: 'sales' });

    expect(
      await screen.findByRole('heading', { name: 'Vendas & Fiados' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Marina Costa')).toBeInTheDocument();
    expect(screen.getByText('Vencido · R$ 150,00')).toBeInTheDocument();
    const salesSearchInput = screen.getByLabelText(
      'Buscar vendas por cliente ou item',
    );
    expect(salesSearchInput).toHaveClass('text-base', 'lg:text-sm', 'min-w-0');
    expect(salesSearchInput).not.toHaveClass('text-sm');

    // 1. Criar nova venda com item do catálogo
    await user.click(screen.getByRole('button', { name: 'Venda' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Nova venda' }),
    ).toBeInTheDocument();

    // Incluir item do catálogo
    await waitFor(() => {
      expect(
        within(dialog).getByRole('button', { name: '+ Incluir' }),
      ).toBeEnabled();
    });
    await user.click(within(dialog).getByRole('button', { name: '+ Incluir' }));
    expect(
      within(dialog).getByText('Pacote Mensal (4x)'),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar venda' }),
    );

    await waitFor(() => {
      expect(postSaleSpy).toHaveBeenCalledTimes(1);
    });

    // 2. Abrir venda fiado e amortizar saldo restante
    await user.click(screen.getByRole('button', { name: /Marina Costa/i }));
    const editDialog = await screen.findByRole('dialog');
    expect(
      within(editDialog).getByText('Saldo em aberto (fiado)'),
    ).toBeInTheDocument();

    await user.click(
      within(editDialog).getByRole('button', { name: 'Amortizar fiado' }),
    );
    const amortDialog = await screen.findByRole('dialog');
    expect(
      within(amortDialog).getByRole('heading', {
        name: 'Registrar amortização',
      }),
    ).toBeInTheDocument();

    await user.click(
      within(amortDialog).getByRole('button', { name: 'Confirmar' }),
    );

    await waitFor(() => {
      expect(postAmortSpy).toHaveBeenCalledTimes(1);
    });

    await expectNoA11yViolations(container);
  });

  it('bloqueia redução de total abaixo do valor já amortizado (SALE_TOTAL_BELOW_PAID / BR-007) e permite estornar amortização', async () => {
    const deleteAmortSpy = vi.fn(() =>
      jsonResponse({
        deletedAmortizationId: AMORT_1_ID,
        sale: {
          ...SALES_FIXTURE[1]!,
          paidAmountCents: 0,
          remainingAmountCents: 30_000,
          status: 'pending',
          amortizations: [],
        },
      }),
    );

    createCommercialFetchMock({
      onDeleteAmortization: deleteAmortSpy,
    });

    const user = userEvent.setup();
    renderCommercial({ view: 'sales' });

    await user.click(
      await screen.findByRole('button', { name: /Marina Costa/i }),
    );
    const dialog = await screen.findByRole('dialog');

    // Reduzir quantidade de 2 para 1 (total vai para R$ 150,00 = pago R$ 150,00)
    // E reduzir preço unitário para R$ 100,00 -> total R$ 100,00 < pago R$ 150,00
    await user.click(
      within(dialog).getByRole('button', {
        name: /Diminuir quantidade de Kit Manutenção/i,
      }),
    );

    const unitPriceInput = within(dialog).getByLabelText('Preço unitário');
    await user.click(unitPriceInput);
    // Limpa os dígitos atuais e digita 100,00 (10000 centavos)
    for (let i = 0; i < 6; i += 1) {
      await user.keyboard('{Backspace}');
    }
    await user.keyboard('10000');

    // Alerta preventivo BR-007 deve aparecer imediatamente
    expect(
      await within(dialog).findByText(
        /menor que o valor já amortizado \(R\$ 150,00\)/i,
      ),
    ).toBeInTheDocument();

    // Estornar amortização diretamente no bloco de amortizações (exige hold-to-delete 1000 ms)
    await user.click(within(dialog).getByRole('button', { name: 'Estornar' }));
    const confirmReverseBtn = within(dialog).getByRole('button', {
      name: 'Confirmar estorno',
    });

    // Soltar antes de 100% cancela sem disparar DELETE
    fireEvent.pointerDown(confirmReverseBtn, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'mouse',
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    fireEvent.pointerUp(confirmReverseBtn, { pointerId: 1 });
    expect(deleteAmortSpy).not.toHaveBeenCalled();

    // Segurar até 100% dispara DELETE exatamente 1 vez
    fireEvent.pointerDown(confirmReverseBtn, {
      button: 0,
      isPrimary: true,
      pointerId: 2,
      pointerType: 'mouse',
    });
    await new Promise((resolve) => setTimeout(resolve, 1080));
    fireEvent.pointerUp(confirmReverseBtn, { pointerId: 2 });

    await waitFor(() => {
      expect(deleteAmortSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('exibe Clientes e Ficha do Cliente sem campos descartados (sem WhatsApp, sem Pix) e zero violações axe-core', async () => {
    createCommercialFetchMock();
    const user = userEvent.setup();

    const { container } = renderCommercial({ view: 'clients' });

    expect(
      await screen.findByRole('heading', { name: 'Clientes' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('João Silva')).toBeInTheDocument();
    const clientsSearchInput = screen.getByLabelText('Buscar clientes');
    expect(clientsSearchInput).toHaveClass('text-base', 'lg:text-sm', 'min-w-0');
    expect(clientsSearchInput).not.toHaveClass('text-sm');

    // Abrir ficha do cliente
    await user.click(screen.getByRole('button', { name: /João Silva/i }));
    const detailDialog = await screen.findByRole('dialog');
    expect(
      within(detailDialog).getByText('Recebido acumulado'),
    ).toBeInTheDocument();
    expect(within(detailDialog).getByText('R$ 700,00')).toBeInTheDocument();

    // Abrir formulário de novo cliente e confirmar ausência de WhatsApp/Pix
    await user.click(
      within(detailDialog).getByRole('button', { name: 'Editar cliente' }),
    );
    const formDialog = await screen.findByRole('dialog');
    expect(
      within(formDialog).queryByLabelText(/whatsapp/i),
    ).not.toBeInTheDocument();
    expect(within(formDialog).queryByLabelText(/pix/i)).not.toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('exibe Catálogo e permite criar item sem campo de estoque e com zero violações axe-core', async () => {
    const postCatalogSpy = vi.fn((body: unknown) =>
      jsonResponse(
        {
          item: {
            ...CATALOG_FIXTURE[0]!,
            id: '33333333-3333-4333-8333-333333333399',
            name: (body as { name: string }).name,
            itemType: (body as { itemType: 'service' | 'product' }).itemType,
            defaultPriceCents: (body as { defaultPriceCents: number })
              .defaultPriceCents,
          },
        },
        201,
      ),
    );
    createCommercialFetchMock({ onPostCatalog: postCatalogSpy });
    const user = userEvent.setup();

    const { container } = renderCommercial({ view: 'catalog' });

    expect(
      await screen.findByRole('heading', { name: 'Catálogo' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Pacote Mensal (4x)')).toBeInTheDocument();
    expect(screen.getByText('Kit Manutenção')).toBeInTheDocument();
    const catalogSearchInput = screen.getByLabelText(
      'Buscar itens do catálogo',
    );
    expect(catalogSearchInput).toHaveClass('text-base', 'lg:text-sm', 'min-w-0');
    expect(catalogSearchInput).not.toHaveClass('text-sm');

    await user.click(screen.getByRole('button', { name: 'Item' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).queryByLabelText(/estoque/i),
    ).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Nome'), 'Consultoria VIP');
    const priceInput = within(dialog).getByLabelText('Preço padrão');
    await user.click(priceInput);
    await user.keyboard('25000');

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(postCatalogSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Consultoria VIP',
          itemType: 'service',
          defaultPriceCents: 25_000,
        }),
      );
    });

    await expectNoA11yViolations(container);
  });

  it('exibe aviso de modo comercial desativado quando businessModeEnabled=false', async () => {
    createCommercialFetchMock({
      user: { ...USER_FIXTURE, businessModeEnabled: false },
    });
    const onNavigate = vi.fn();
    const user = userEvent.setup();

    renderCommercial({ view: 'overview', onNavigate });

    expect(
      await screen.findByRole('heading', {
        name: 'Modo comercial desativado',
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Ir para Configurações' }),
    );
    expect(onNavigate).toHaveBeenCalledWith('/configuracoes');
  });
});
