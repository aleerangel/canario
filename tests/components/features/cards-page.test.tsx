import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CreditCardSummaryDto, InvoiceDetailResponseDto } from '@domain/contracts/cards';
import type { TodayPendingCardDto } from '@domain/contracts/dashboard';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { CardFormSheet } from '@web/features/cards/card-sheets';
import { CardWalletStack, type CardWalletStackItem } from '@web/features/cards/card-wallet-stack';
import { CardsPage } from '@web/features/cards/cards-page';
import { TodayPendingCard } from '@web/features/dashboard/today-pending-card';
import { TransactionSheet } from '@web/features/transactions/transaction-sheet';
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
const BILLS_POCKET_ID = '22222222-2222-4222-8222-222222222222';
const CAT_ALIM_ID = '33333333-3333-4333-8333-333333333333';
const CARD_UV_ID = '44444444-4444-4444-8444-444444444444';
const CARD_BLACK_ID = '55555555-5555-4555-8555-555555555555';
const INV_UV_NOV_ID = '66666666-6666-4666-8666-666666666666';
const INV_BLACK_NOV_ID = '77777777-7777-4777-8777-777777777777';
const ITEM_1_ID = '88888888-8888-4888-8888-888888888881';
const ITEM_2_ID = '88888888-8888-4888-8888-888888888882';
const ITEM_REFUND_ID = '88888888-8888-4888-8888-888888888883';
const PAYMENT_1_ID = '99999999-9999-4999-8999-999999999991';
const PAYMENT_TX_ID = '99999999-9999-4999-8999-999999999992';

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

const CARDS_FIXTURE: CreditCardSummaryDto[] = [
  {
    id: CARD_UV_ID,
    name: 'Nubank Ultravioleta',
    limitCents: 1_200_000,
    usedLimitCents: 150_000,
    availableLimitCents: 1_050_000,
    closingDay: 28,
    dueDay: 5,
    defaultAccountId: OP_ACC_ID,
    visualTheme: null,
    resolvedVisualTheme: 'purple',
    archivedAt: null,
    openInvoicesCount: 1,
    currentInvoice: {
      id: INV_UV_NOV_ID,
      creditCardId: CARD_UV_ID,
      billingMonth: '2026-11',
      closingDate: '2026-10-28',
      dueDate: '2026-11-05',
      status: 'partially_paid',
      grossExpensesCents: 200_000,
      refundsCents: 20_000,
      netTotalCents: 180_000,
      paidTotalCents: 30_000,
      remainingCents: 150_000,
      reservedCents: 0,
      uncoveredCents: 150_000,
      coverageStatus: 'unreserved',
      version: 2,
    },
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: CARD_BLACK_ID,
    name: 'Itaú Black',
    limitCents: 1_800_000,
    usedLimitCents: 89_000,
    availableLimitCents: 1_711_000,
    closingDay: 5,
    dueDay: 12,
    defaultAccountId: OP_ACC_ID,
    visualTheme: null,
    resolvedVisualTheme: 'orange',
    archivedAt: null,
    openInvoicesCount: 1,
    currentInvoice: {
      id: INV_BLACK_NOV_ID,
      creditCardId: CARD_BLACK_ID,
      billingMonth: '2026-11',
      closingDate: '2026-11-05',
      dueDate: '2026-11-12',
      status: 'open',
      grossExpensesCents: 89_000,
      refundsCents: 0,
      netTotalCents: 89_000,
      paidTotalCents: 0,
      remainingCents: 89_000,
      reservedCents: 0,
      uncoveredCents: 89_000,
      coverageStatus: 'unreserved',
      version: 1,
    },
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
];

const INVOICE_DETAIL_FIXTURE: InvoiceDetailResponseDto = {
  invoice: {
    ...CARDS_FIXTURE[0]!.currentInvoice,
    id: INV_UV_NOV_ID,
    version: 2,
  },
  card: {
    id: CARD_UV_ID,
    name: 'Nubank Ultravioleta',
    limitCents: 1_200_000,
    usedLimitCents: 150_000,
    availableLimitCents: 1_050_000,
    closingDay: 28,
    dueDay: 5,
    defaultAccountId: OP_ACC_ID,
    visualTheme: null,
    resolvedVisualTheme: 'purple',
  },
  items: [
    {
      id: ITEM_1_ID,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 120_000,
      description: 'Passagem Aérea',
      notes: null,
      dueDate: '2026-10-19',
      paidDate: null,
      paidAt: null,
      effectiveDate: '2026-10-19',
      accountId: null,
      creditCardId: CARD_UV_ID,
      invoiceId: INV_UV_NOV_ID,
      invoicePaymentId: null,
      categoryId: CAT_ALIM_ID,
      transferGroupId: null,
      installmentGroupId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      installmentNumber: 1,
      installmentTotal: 3,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: '2026-10-19T12:00:00.000Z',
      updatedAt: '2026-10-19T12:00:00.000Z',
    },
    {
      id: ITEM_2_ID,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 80_000,
      description: 'Supermercado Central',
      notes: null,
      dueDate: '2026-10-22',
      paidDate: null,
      paidAt: null,
      effectiveDate: '2026-10-22',
      accountId: null,
      creditCardId: CARD_UV_ID,
      invoiceId: INV_UV_NOV_ID,
      invoicePaymentId: PAYMENT_1_ID,
      categoryId: CAT_ALIM_ID,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: '2026-10-22T12:00:00.000Z',
      updatedAt: '2026-10-22T12:00:00.000Z',
    },
    {
      id: ITEM_REFUND_ID,
      kind: 'refund',
      direction: 'in',
      scope: 'personal',
      status: 'pending',
      amountCents: 20_000,
      description: 'Estorno Farmácia',
      notes: null,
      dueDate: '2026-10-23',
      paidDate: null,
      paidAt: null,
      effectiveDate: '2026-10-23',
      accountId: null,
      creditCardId: CARD_UV_ID,
      invoiceId: INV_UV_NOV_ID,
      invoicePaymentId: null,
      categoryId: CAT_ALIM_ID,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: '2026-10-23T12:00:00.000Z',
      updatedAt: '2026-10-23T12:00:00.000Z',
    },
  ],
  payments: [
    {
      id: PAYMENT_1_ID,
      invoiceId: INV_UV_NOV_ID,
      accountId: OP_ACC_ID,
      accountName: 'Itaú Conta',
      transactionId: PAYMENT_TX_ID,
      paymentType: 'generic_partial',
      amountCents: 30_000,
      paidDate: '2026-10-29',
      paidAt: '2026-10-29T14:00:00.000Z',
    },
  ],
  reservations: [],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
}

function createStandardCardsFetchMock(overrides?: {
  cards?: CreditCardSummaryDto[];
  cardsError?: boolean;
  onPayInvoice?: (body: Record<string, unknown>, idempotencyKey: string | null) => Response | void;
  onReserve?: (body: Record<string, unknown>, idempotencyKey: string | null) => Response | void;
}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.pathname === '/api/v1/me') {
      return jsonResponse({
        user: {
          id: '00000000-0000-4000-8000-000000000001',
          email: 'user@canario.app',
          name: 'Alexandre',
          businessModeEnabled: true,
          businessName: null,
          emergencyCostOverrideCents: null,
        },
      });
    }

    if (url.pathname === '/api/v1/accounts') {
      return jsonResponse({ accounts: ACCOUNTS_FIXTURE });
    }

    if (url.pathname === '/api/v1/categories') {
      return jsonResponse({
        categories: [
          {
            id: CAT_ALIM_ID,
            name: 'Alimentação',
            scope: 'personal',
            type: 'expense',
            colorToken: null,
            archivedAt: null,
            version: 1,
          },
        ],
      });
    }

    if (url.pathname === '/api/v1/cards' && method === 'GET') {
      if (overrides?.cardsError) {
        return jsonResponse(
          {
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Erro ao carregar cartões.',
              stateMutated: false,
            },
          },
          500,
        );
      }
      return jsonResponse({ cards: overrides?.cards ?? CARDS_FIXTURE });
    }

    if (url.pathname === `/api/v1/cards/${CARD_UV_ID}/invoices` && method === 'GET') {
      return jsonResponse({ invoices: [CARDS_FIXTURE[0]!.currentInvoice] });
    }

    if (url.pathname === `/api/v1/cards/${CARD_BLACK_ID}/invoices` && method === 'GET') {
      return jsonResponse({ invoices: [CARDS_FIXTURE[1]!.currentInvoice] });
    }

    if (url.pathname === `/api/v1/invoices/${INV_UV_NOV_ID}` && method === 'GET') {
      return jsonResponse(INVOICE_DETAIL_FIXTURE);
    }

    if (url.pathname === `/api/v1/invoices/${INV_BLACK_NOV_ID}` && method === 'GET') {
      return jsonResponse({
        invoice: {
          ...CARDS_FIXTURE[1]!.currentInvoice,
          id: INV_BLACK_NOV_ID,
          version: 1,
        },
        card: {
          id: CARD_BLACK_ID,
          name: 'Itaú Black',
          limitCents: 1_800_000,
          usedLimitCents: 89_000,
          availableLimitCents: 1_711_000,
          closingDay: 5,
          dueDay: 12,
          defaultAccountId: OP_ACC_ID,
          visualTheme: null,
          resolvedVisualTheme: 'orange',
        },
        items: [],
        payments: [],
        reservations: [],
      });
    }

    if (url.pathname === `/api/v1/invoices/${INV_UV_NOV_ID}/payments` && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      const headers = new Headers(init?.headers);
      const custom = overrides?.onPayInvoice?.(body, headers.get('Idempotency-Key'));
      if (custom) return custom;
      return jsonResponse({ ok: true }, 201);
    }

    if (url.pathname === '/api/v1/reservations' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      const headers = new Headers(init?.headers);
      const custom = overrides?.onReserve?.(body, headers.get('Idempotency-Key'));
      if (custom) return custom;
      return jsonResponse(
        {
          reservation: {
            id: '12121212-1212-4121-8121-121212121212',
            billsPocketAccountId: BILLS_POCKET_ID,
            transactionId: null,
            invoiceId: INV_UV_NOV_ID,
            reservedAmountCents: body.reservedAmountCents ?? 150_000,
            version: 1,
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
          transactionCoverageStatus: 'reserved',
          transactionReservedTotalCents: body.reservedAmountCents ?? 150_000,
          pocketFreeBalanceCents: 50_000,
        },
        201,
      );
    }

    return jsonResponse({}, 200);
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CardWalletStack — Wallet Empilhada (DS-COMP-006, BR-013)', () => {
  const stackCards: CardWalletStackItem[] = [
    {
      cardId: CARD_UV_ID,
      name: 'Nubank Ultravioleta',
      resolvedVisualTheme: 'purple',
      currentInvoiceCents: 150_000,
      closingDate: '2026-10-28',
      dueDate: '2026-11-05',
      usedLimitCents: 150_000,
      availableLimitCents: 1_050_000,
      limitCents: 1_200_000,
      invoiceStatus: 'partially_paid',
      coverageStatus: 'unreserved',
    },
    {
      cardId: CARD_BLACK_ID,
      name: 'Itaú Black',
      resolvedVisualTheme: 'orange',
      currentInvoiceCents: 89_000,
      closingDate: '2026-11-05',
      dueDate: '2026-11-12',
      usedLimitCents: 89_000,
      availableLimitCents: 1_711_000,
      limitCents: 1_800_000,
      invoiceStatus: 'open',
      coverageStatus: 'reserved',
    },
  ];

  it('posiciona o cartão ativo expandido na posição mais inferior e traz cartão recolhido ao clicar, passando axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(<CardWalletStack cards={stackCards} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    // Recolhido acima, ativo na última posição (mais inferior)
    expect(buttons[0]).toHaveAttribute('data-card-id', CARD_BLACK_ID);
    expect(buttons[0]).toHaveAttribute('aria-expanded', 'false');
    expect(buttons[1]).toHaveAttribute('data-card-id', CARD_UV_ID);
    expect(buttons[1]).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Limite disponível')).toBeInTheDocument();

    // Clicar no cartão recolhido traz ele para baixo expandido
    await user.click(buttons[0]!);
    const reordered = screen.getAllByRole('button');
    expect(reordered[0]).toHaveAttribute('data-card-id', CARD_UV_ID);
    expect(reordered[0]).toHaveAttribute('aria-expanded', 'false');
    expect(reordered[1]).toHaveAttribute('data-card-id', CARD_BLACK_ID);
    expect(reordered[1]).toHaveAttribute('aria-expanded', 'true');
    expect(within(reordered[1]!).getByText('Reservada')).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });
});

describe('Tela /carteira/cartoes (CardsPage — SLICE-3-FE)', () => {
  it('renderiza estados vazio e erro conforme contrato transversal UX-SCR-000', async () => {
    vi.stubGlobal('fetch', createStandardCardsFetchMock({ cards: [] }));
    renderWithProviders(<CardsPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('Nenhum cartão cadastrado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar cartão' })).toBeInTheDocument();

    cleanup();

    vi.stubGlobal('fetch', createStandardCardsFetchMock({ cardsError: true }));
    renderWithProviders(<CardsPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('Erro ao carregar cartões')).toBeInTheDocument();
    expect(screen.getByText(/Nenhum saldo foi alterado/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });

  it('renderiza Wallet empilhada, resumo da fatura, itens (parcela, estorno, quitado), pagamentos e passa axe-core', async () => {
    vi.stubGlobal('fetch', createStandardCardsFetchMock());
    const { container } = renderWithProviders(<CardsPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('Passagem Aérea')).toBeInTheDocument();
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('Estorno Farmácia')).toBeInTheDocument();
    expect(screen.getByText('Estorno')).toBeInTheDocument();
    expect(screen.getByText('Quitado')).toBeInTheDocument();
    expect(screen.getByText('Pagamentos registrados')).toBeInTheDocument();
    expect(screen.getByText('Pagamento parcial')).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('executa pagamento de fatura nos modos integral, por item e parcial genérico com Idempotency-Key', async () => {
    const user = userEvent.setup();
    const paymentsSent: Array<{ body: Record<string, unknown>; key: string | null }> = [];
    vi.stubGlobal(
      'fetch',
      createStandardCardsFetchMock({
        onPayInvoice: (body, key) => {
          paymentsSent.push({ body, key });
        },
      }),
    );

    renderWithProviders(<CardsPage onNavigate={vi.fn()} />);
    expect(await screen.findByText('Passagem Aérea')).toBeInTheDocument();

    // 1) Pagamento integral
    await user.click(screen.getByRole('button', { name: 'Pagar fatura' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Pagar R\$/i }));

    await waitFor(() => {
      expect(paymentsSent).toHaveLength(1);
    });
    expect(paymentsSent[0]!.body.paymentType).toBe('full');
    expect(paymentsSent[0]!.key).toBeTruthy();

    // 2) Pagamento por item específico
    await user.click(screen.getByRole('button', { name: 'Parcial' }));
    const partialDialog = await screen.findByRole('dialog');
    await user.click(within(partialDialog).getByRole('radio', { name: 'Por item' }));
    await user.click(within(partialDialog).getByRole('checkbox', { name: /Passagem Aérea/i }));
    await user.click(within(partialDialog).getByRole('button', { name: /Pagar R\$/i }));

    await waitFor(() => {
      expect(paymentsSent).toHaveLength(2);
    });
    expect(paymentsSent[1]!.body.paymentType).toBe('specific_items');
    expect(paymentsSent[1]!.body.itemIds).toEqual([ITEM_1_ID]);

    // 3) Pagamento parcial genérico via MoneyInput
    await user.click(screen.getByRole('button', { name: 'Parcial' }));
    const genericDialog = await screen.findByRole('dialog');
    const moneyInput = within(genericDialog).getByLabelText(/Valor a pagar agora/i);
    fireEvent.keyDown(moneyInput, { key: '5' });
    fireEvent.keyDown(moneyInput, { key: '0' });
    fireEvent.keyDown(moneyInput, { key: '0' });
    fireEvent.keyDown(moneyInput, { key: '0' });
    await user.click(within(genericDialog).getByRole('button', { name: /Pagar R\$/i }));

    await waitFor(() => {
      expect(paymentsSent).toHaveLength(3);
    });
    expect(paymentsSent[2]!.body.paymentType).toBe('generic_partial');
    expect(paymentsSent[2]!.body.amountCents).toBe(5000);
  });

  it('reserva fatura na Caixinha de Contas e exibe erro inline acionável em 409 POCKET_INSUFFICIENT_FREE_BALANCE', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    let reserveAttempt = 0;

    vi.stubGlobal(
      'fetch',
      createStandardCardsFetchMock({
        onReserve: (body) => {
          reserveAttempt += 1;
          expect(body.invoiceId).toBe(INV_UV_NOV_ID);
          if (reserveAttempt === 1) {
            return jsonResponse(
              {
                error: {
                  code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
                  message:
                    'Saldo livre insuficiente na Caixinha de Contas. Nenhum saldo foi alterado.',
                  stateMutated: false,
                },
              },
              409,
            );
          }
          return undefined;
        },
      }),
    );

    renderWithProviders(<CardsPage onNavigate={onNavigate} />);
    expect(await screen.findByText('Passagem Aérea')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reservar' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar reserva' }));

    expect(
      await within(dialog).findByText(/Saldo livre insuficiente na Caixinha de Contas/i),
    ).toBeInTheDocument();

    const manageBtn = within(dialog).getByRole('button', {
      name: /Gerenciar reservas na Caixinha de Contas/i,
    });
    await user.click(manageBtn);
    expect(onNavigate).toHaveBeenCalledWith('/carteira');
  });
});

describe('Fluxo Único de Lançamento (+) no Cartão — Parcelamento BR-008 e Estorno', () => {
  it('exibe prévia da 1ª parcela com diferença de centavos (R$ 100 em 3x) e envia creditCardId', async () => {
    const user = userEvent.setup();
    const submittedPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        if (url.pathname === '/api/v1/transactions' && init?.method === 'POST') {
          submittedPayloads.push(JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
          return jsonResponse({ transactions: [] }, 201);
        }
        return jsonResponse({}, 200);
      }),
    );

    renderWithProviders(
      <TransactionSheet
        open
        onOpenChange={vi.fn()}
        initialKind="expense"
        initialPaymentMethod="card"
        initialCardId={CARD_UV_ID}
        accounts={ACCOUNTS_FIXTURE}
        cards={CARDS_FIXTURE}
        categories={[]}
        commercialEnabled={false}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const moneyInput = within(dialog).getByLabelText(/Valor/i);
    // Digita R$ 100,00 (10000 centavos)
    for (const digit of ['1', '0', '0', '0', '0']) {
      fireEvent.keyDown(moneyInput, { key: digit });
    }

    await user.type(within(dialog).getByLabelText(/Descrição/i), 'Tênis Corrida');

    // Abre o Select de Parcelas, valida opções em 2 colunas (CR-013) e escolhe 3x
    const installmentsTrigger = within(dialog).getByRole('combobox', { name: /Parcelas/i });
    expect(installmentsTrigger).toHaveClass('tabular-nums');
    expect(installmentsTrigger).toHaveTextContent(/À vista \(1x\)/);
    expect(installmentsTrigger).toHaveTextContent(/R\$\s*100,00/);

    // No fluxo de cartão, a grade do seletor de Parcelas ocupa largura total (grid-cols-1)
    const installmentsGrid = installmentsTrigger.closest('.grid');
    expect(installmentsGrid).toHaveClass('grid-cols-1');
    expect(installmentsGrid).not.toHaveClass('sm:grid-cols-2');

    await user.click(installmentsTrigger);
    expect(
      await screen.findByRole('option', { name: /^À vista \(1x\)\s+R\$\s*100,00$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^2x\s+R\$\s*50,00$/ })).toBeInTheDocument();
    const option3x = screen.getByRole('option', { name: /^3x\s+R\$\s*33,33$/ });
    expect(screen.getByRole('option', { name: /^4x\s+R\$\s*25,00$/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^5x\s+R\$\s*20,00$/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^10x\s+R\$\s*10,00$/ })).toBeInTheDocument();

    await user.click(option3x);

    // Trigger fechado exibe 3x e secondaryLabel R$ 33,33
    expect(installmentsTrigger).toHaveTextContent(/3x/);
    expect(installmentsTrigger).toHaveTextContent(/R\$\s*33,33/);

    // Verifica prévia de diferença de centavos na 1ª parcela (BR-008) preservada no banner
    const previewBanner = within(dialog).getByRole('status');
    expect(within(previewBanner).getByText(/1ª parcela:/i)).toBeInTheDocument();
    expect(within(previewBanner).getByText(/R\$\s*33,34/)).toBeInTheDocument();
    expect(within(previewBanner).getByText(/demais 2x de/i)).toBeInTheDocument();
    expect(within(previewBanner).getByText(/R\$\s*33,33/)).toBeInTheDocument();

    // + Observação começa recolhido
    expect(within(dialog).getByRole('button', { name: '+ Observação' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(submittedPayloads).toHaveLength(1);
    });
    expect(submittedPayloads[0]).toMatchObject({
      kind: 'expense',
      status: 'pending',
      amountCents: 10_000,
      creditCardId: CARD_UV_ID,
      installmentTotal: 3,
    });
    expect(submittedPayloads[0]?.accountId).toBeUndefined();
  });

  it('permite lançar estorno no cartão via TransactionSheet sem parcelamento', async () => {
    const user = userEvent.setup();
    const submittedPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        if (url.pathname === '/api/v1/transactions' && init?.method === 'POST') {
          submittedPayloads.push(JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
          return jsonResponse({ transactions: [] }, 201);
        }
        return jsonResponse({}, 200);
      }),
    );

    renderWithProviders(
      <TransactionSheet
        open
        onOpenChange={vi.fn()}
        initialKind="refund"
        initialPaymentMethod="card"
        initialCardId={CARD_UV_ID}
        accounts={ACCOUNTS_FIXTURE}
        cards={CARDS_FIXTURE}
        categories={[]}
        commercialEnabled={false}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const moneyInput = within(dialog).getByLabelText(/Valor/i);
    for (const digit of ['5', '0', '0', '0']) {
      fireEvent.keyDown(moneyInput, { key: digit });
    }

    await user.type(within(dialog).getByLabelText(/Descrição/i), 'Estorno Loja');
    expect(within(dialog).queryByRole('combobox', { name: /Parcelas/i })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(submittedPayloads).toHaveLength(1);
    });
    expect(submittedPayloads[0]).toMatchObject({
      kind: 'refund',
      status: 'pending',
      amountCents: 5000,
      creditCardId: CARD_UV_ID,
      installmentTotal: 1,
    });
  });

  it('mantém rótulos neutros sem R$ 0,00 no seletor de Parcelas quando o valor está zerado', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <TransactionSheet
        open
        onOpenChange={vi.fn()}
        initialKind="expense"
        initialPaymentMethod="card"
        initialCardId={CARD_UV_ID}
        accounts={ACCOUNTS_FIXTURE}
        cards={CARDS_FIXTURE}
        categories={[]}
        commercialEnabled={false}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const installmentsTrigger = within(dialog).getByRole('combobox', { name: /Parcelas/i });
    expect(installmentsTrigger).toHaveTextContent('À vista (1x)');
    expect(installmentsTrigger).not.toHaveTextContent(/R\$/);

    await user.click(installmentsTrigger);

    expect(await screen.findByRole('option', { name: 'À vista (1x)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '2x' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '3x' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '12x' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '24x' })).toBeInTheDocument();

    const options = screen.getAllByRole('option');
    for (const option of options) {
      expect(option).not.toHaveTextContent(/R\$/);
    }
  });

  it('lida sem erro com o caso de borda R$ 0,05 exibindo valores apenas de 1x a 5x', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <TransactionSheet
        open
        onOpenChange={vi.fn()}
        initialKind="expense"
        initialPaymentMethod="card"
        initialCardId={CARD_UV_ID}
        accounts={ACCOUNTS_FIXTURE}
        cards={CARDS_FIXTURE}
        categories={[]}
        commercialEnabled={false}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const moneyInput = within(dialog).getByLabelText(/Valor/i);
    // Digita R$ 0,05 (5 centavos)
    fireEvent.keyDown(moneyInput, { key: '5' });

    const installmentsTrigger = within(dialog).getByRole('combobox', { name: /Parcelas/i });
    expect(installmentsTrigger).toHaveTextContent(/À vista \(1x\)/);
    expect(installmentsTrigger).toHaveTextContent(/R\$\s*0,05/);

    await user.click(installmentsTrigger);

    // 1x a 5x exibem secondaryLabel (amountCents >= count)
    expect(
      await screen.findByRole('option', { name: /^À vista \(1x\)\s+R\$\s*0,05$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^2x\s+R\$\s*0,02$/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^3x\s+R\$\s*0,01$/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^4x\s+R\$\s*0,01$/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^5x\s+R\$\s*0,01$/ })).toBeInTheDocument();

    // 6x a 24x omitem secondaryLabel (amountCents < count)
    for (const label of ['6x', '8x', '10x', '12x', '18x', '24x']) {
      const option = screen.getByRole('option', { name: label });
      expect(option).toBeInTheDocument();
      expect(option).not.toHaveTextContent(/R\$/);
    }
  });
});

describe('TodayPendingCard — Integração de Fatura no Card do Dia (/painel)', () => {
  it('quita fatura pendente via POST /api/v1/invoices/:id/payments ao clicar em Pagar', async () => {
    const user = userEvent.setup();
    const payCalls: Array<{ path: string; body: Record<string, unknown> }> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        if (init?.method === 'POST') {
          payCalls.push({
            path: url.pathname,
            body: JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>,
          });
          return jsonResponse({ ok: true }, 201);
        }
        return jsonResponse({}, 200);
      }),
    );

    const pendingCard: TodayPendingCardDto = {
      count: 1,
      overdueCount: 0,
      items: [
        {
          id: INV_UV_NOV_ID,
          itemType: 'invoice',
          invoiceId: INV_UV_NOV_ID,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          description: 'Fatura Nubank Ultravioleta',
          amountCents: 150_000,
          dueDate: '2026-11-05',
          isOverdue: false,
          accountId: OP_ACC_ID,
          accountName: 'Itaú Conta',
          categoryId: null,
          categoryName: null,
          reservedCents: 0,
          uncoveredCents: 150_000,
          coverageStatus: 'unreserved',
          version: 2,
        },
      ],
    };

    renderWithProviders(
      <TodayPendingCard card={pendingCard} referenceDate="2026-11-05" />,
    );

    const payBtn = screen.getByRole('button', {
      name: /Pagar Fatura Nubank Ultravioleta/i,
    });
    expect(payBtn.className).not.toContain('bg-semantic-positive');
    await user.click(payBtn);

    await waitFor(() => {
      expect(payCalls).toHaveLength(1);
    });
    expect(payCalls[0]!.path).toBe(`/api/v1/invoices/${INV_UV_NOV_ID}/payments`);
    expect(payCalls[0]!.body).toMatchObject({
      paymentType: 'full',
      accountId: OP_ACC_ID,
      paidDate: '2026-11-05',
      expectedVersion: 2,
    });
  });
});

describe('CardFormSheet — Validação de fechamento e vencimento 1..31 (CR-006)', () => {
  it('aceita closingDay = 29 e dueDay = 31, rejeita 32 e 0, e passa axe-core', async () => {
    const user = userEvent.setup();
    const createdPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        if (url.pathname === '/api/v1/cards' && init?.method === 'POST') {
          createdPayloads.push(JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
          return jsonResponse({ card: CARDS_FIXTURE[0] }, 201);
        }
        return jsonResponse({}, 200);
      }),
    );

    const onOpenChange = vi.fn();
    renderWithProviders(
      <CardFormSheet
        open
        onOpenChange={onOpenChange}
        accounts={ACCOUNTS_FIXTURE}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    await expectNoA11yViolations(dialog);

    const nameInput = within(dialog).getByLabelText(/Nome do cartão/i);
    const closingInput = within(dialog).getByLabelText(/Dia de fechamento/i);
    const dueInput = within(dialog).getByLabelText(/Dia de vencimento/i);
    const saveBtn = within(dialog).getByRole('button', { name: 'Salvar' });

    await user.type(nameInput, 'Cartão Secundário');

    // Rejeita 32 e 0
    await user.clear(closingInput);
    await user.type(closingInput, '32');
    await user.clear(dueInput);
    await user.type(dueInput, '0');
    await user.click(saveBtn);

    const errors = await within(dialog).findAllByText('Informe um dia entre 1 e 31.');
    expect(errors).toHaveLength(2);
    expect(createdPayloads).toHaveLength(0);

    // Aceita 29 e 31
    await user.clear(closingInput);
    await user.type(closingInput, '29');
    await user.clear(dueInput);
    await user.type(dueInput, '31');
    await user.click(saveBtn);

    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0]).toMatchObject({
      name: 'Cartão Secundário',
      closingDay: 29,
      dueDay: 31,
      defaultAccountId: OP_ACC_ID,
      visualTheme: null,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('CR-012 — Temas Visuais da Wallet e Seletor de Aparência no CardFormSheet', () => {
  it('aplica data-card-theme, .card-theme-badge e .card-theme-alert-pill na Wallet sem gradiente inline', async () => {
    vi.stubGlobal('fetch', createStandardCardsFetchMock());
    const { container } = renderWithProviders(<CardsPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('Passagem Aérea')).toBeInTheDocument();

    const uvButton = container.querySelector<HTMLButtonElement>(
      `button[data-card-id="${CARD_UV_ID}"]`,
    );
    const itauButton = container.querySelector<HTMLButtonElement>(
      `button[data-card-id="${CARD_BLACK_ID}"]`,
    );
    expect(uvButton).toHaveAttribute('data-card-theme', 'purple');
    expect(itauButton).toHaveAttribute('data-card-theme', 'orange');
    expect(uvButton?.getAttribute('style')).toBeNull();
    expect(itauButton?.getAttribute('style')).toBeNull();
    expect(uvButton?.querySelector('.card-theme-badge')).not.toBeNull();

    // Limite negativo e Falta reservar usam .card-theme-alert-pill
    cleanup();
    const { container: stackContainer } = render(
      <CardWalletStack
        cards={[
          {
            cardId: CARD_UV_ID,
            name: 'Mercado Pago',
            resolvedVisualTheme: 'blue',
            currentInvoiceCents: 100_000,
            closingDate: '2026-11-20',
            dueDate: '2026-11-28',
            usedLimitCents: 120_000,
            availableLimitCents: -20_000,
            limitCents: 100_000,
            invoiceStatus: 'closed',
            reservedCents: 40_000,
            uncoveredCents: 60_000,
            coverageStatus: 'partially_reserved',
          },
        ]}
      />,
    );

    const mpButton = stackContainer.querySelector<HTMLButtonElement>(
      `button[data-card-id="${CARD_UV_ID}"]`,
    );
    expect(mpButton).toHaveAttribute('data-card-theme', 'blue');
    expect(mpButton?.querySelectorAll('.card-theme-alert-pill')).toHaveLength(2);
    await expectNoA11yViolations(stackContainer);
  });

  it('atualiza a pré-visualização ao vivo em modo Automático, preserva override manual ao renomear e omite prosa didática', async () => {
    const user = userEvent.setup();
    const createdPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        if (url.pathname === '/api/v1/cards' && init?.method === 'POST') {
          createdPayloads.push(JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
          return jsonResponse({ card: CARDS_FIXTURE[0] }, 201);
        }
        return jsonResponse({}, 200);
      }),
    );

    renderWithProviders(
      <CardFormSheet open onOpenChange={vi.fn()} accounts={ACCOUNTS_FIXTURE} />,
    );

    const dialog = await screen.findByRole('dialog');
    const radioGroup = within(dialog).getByRole('radiogroup', { name: 'Aparência' });
    const autoRadio = within(radioGroup).getByRole('radio', { name: 'Automático' });
    const preview = within(dialog).getByTestId('card-theme-preview');

    expect(autoRadio).toHaveAttribute('aria-checked', 'true');
    expect(preview).toHaveAttribute('data-card-theme', 'obsidian');

    // Ausência de prosa didática (DS-PRIN-001 / CR-012 Seção 5.4)
    expect(dialog.textContent).not.toMatch(/Detecção automática pelo nome/i);
    expect(dialog.textContent).not.toMatch(/\(detectado pelo nome\)/i);
    expect(dialog.textContent).not.toMatch(/\(escolha manual\)/i);

    const nameInput = within(dialog).getByLabelText(/Nome do cartão/i);

    // Pré-visualização reage ao nome em modo Automático
    await user.type(nameInput, 'Mercado Pago');
    expect(preview).toHaveAttribute('data-card-theme', 'blue');

    await user.clear(nameInput);
    await user.type(nameInput, 'Nubank');
    expect(preview).toHaveAttribute('data-card-theme', 'purple');

    await user.clear(nameInput);
    await user.type(nameInput, 'Itaú Personnalité');
    expect(preview).toHaveAttribute('data-card-theme', 'navy');

    // Escolha manual preservada ao renomear o cartão
    const greenRadio = within(radioGroup).getByRole('radio', { name: 'Verde' });
    await user.click(greenRadio);
    expect(greenRadio).toHaveAttribute('aria-checked', 'true');
    expect(autoRadio).toHaveAttribute('aria-checked', 'false');
    expect(preview).toHaveAttribute('data-card-theme', 'green');

    await user.clear(nameInput);
    await user.type(nameInput, 'Nubank Principal');
    expect(preview).toHaveAttribute('data-card-theme', 'green');

    await expectNoA11yViolations(dialog);

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0]).toMatchObject({
      name: 'Nubank Principal',
      visualTheme: 'green',
    });
  });

  it('permite voltar ao modo Automático (visualTheme: null) na edição e suporta navegação por setas no radiogroup', async () => {
    const user = userEvent.setup();
    const patchPayloads: Array<Record<string, unknown>> = [];

    const manualThemeCard: CreditCardSummaryDto = {
      ...CARDS_FIXTURE[0]!,
      name: 'Nubank Ultravioleta',
      visualTheme: 'gold',
      resolvedVisualTheme: 'gold',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        if (url.pathname === `/api/v1/cards/${CARD_UV_ID}` && init?.method === 'PATCH') {
          patchPayloads.push(JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
          return jsonResponse(
            { card: { ...manualThemeCard, visualTheme: null, resolvedVisualTheme: 'purple' } },
            200,
          );
        }
        return jsonResponse({}, 200);
      }),
    );

    renderWithProviders(
      <CardFormSheet
        open
        onOpenChange={vi.fn()}
        card={manualThemeCard}
        accounts={ACCOUNTS_FIXTURE}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const radioGroup = within(dialog).getByRole('radiogroup', { name: 'Aparência' });
    const goldRadio = within(radioGroup).getByRole('radio', { name: 'Dourado' });
    const autoRadio = within(radioGroup).getByRole('radio', { name: 'Automático' });
    const preview = within(dialog).getByTestId('card-theme-preview');

    expect(goldRadio).toHaveAttribute('aria-checked', 'true');
    expect(preview).toHaveAttribute('data-card-theme', 'gold');

    // Navegação por teclado (Home seleciona Automático)
    goldRadio.focus();
    fireEvent.keyDown(goldRadio, { key: 'Home' });
    expect(autoRadio).toHaveAttribute('aria-checked', 'true');
    expect(preview).toHaveAttribute('data-card-theme', 'purple');

    // Seta direita avança para o primeiro tema (Obsidiana) e esquerda volta para Automático
    fireEvent.keyDown(autoRadio, { key: 'ArrowRight' });
    const obsidianRadio = within(radioGroup).getByRole('radio', { name: 'Obsidiana' });
    expect(obsidianRadio).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(obsidianRadio, { key: 'ArrowLeft' });
    expect(autoRadio).toHaveAttribute('aria-checked', 'true');
    expect(preview).toHaveAttribute('data-card-theme', 'purple');

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(patchPayloads).toHaveLength(1);
    });
    expect(patchPayloads[0]).toMatchObject({
      visualTheme: null,
      expectedVersion: manualThemeCard.version,
    });
  });
});
