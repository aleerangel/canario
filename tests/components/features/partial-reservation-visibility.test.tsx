import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreditCardSummaryDto, InvoiceDetailResponseDto } from '@domain/contracts/cards';
import type { DashboardResponseDto } from '@domain/contracts/dashboard';
import type { UserProfile } from '@domain/contracts/me';
import type { TransactionDto } from '@domain/contracts/transactions';
import { CardWalletStack, type CardWalletStackItem } from '@web/features/cards/card-wallet-stack';
import { CardsPage } from '@web/features/cards/cards-page';
import { DashboardPage } from '@web/features/dashboard/dashboard-page';
import { ExtractPage } from '@web/features/extract/extract-page';
import { WalletPage } from '@web/features/wallet/wallet-page';
import { getPartialReservationMetrics } from '@web/lib/format';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { expectNoA11yViolations } from '../ui/a11y';

const AUTH_USER: UserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'alexandre@gmail.com',
  name: 'Alexandre Rangel',
  businessModeEnabled: false,
  businessDisplayName: null,
  emergencyCostOverrideCents: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
};

const ACC_OP_ID = '11111111-1111-4111-8111-111111111111';
const ACC_BILLS_ID = '22222222-2222-4222-8222-222222222222';
const CARD_UV_ID = '33333333-3333-4333-8333-333333333333';
const CARD_ITAU_ID = '44444444-4444-4444-8444-444444444444';
const INV_UV_ID = '55555555-5555-4555-8555-555555555555';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = createQueryClient();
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

describe('getPartialReservationMetrics (CR-009)', () => {
  it('mantém paridade exata reservedCents + uncoveredCents === totalCents com valores altos', () => {
    const metrics = getPartialReservationMetrics({
      totalCents: 1_234_567,
      reservedCents: 333_333,
      uncoveredCents: 901_234,
      coverageStatus: 'partially_reserved',
    });

    expect(metrics.reservedCents).toBe(333_333);
    expect(metrics.uncoveredCents).toBe(901_234);
    expect(metrics.reservedCents + metrics.uncoveredCents).toBe(1_234_567);
    expect(metrics.percent).toBe(27);
  });

  it('deriva uncoveredCents por fallback seguro quando omitido', () => {
    const metrics = getPartialReservationMetrics({
      totalCents: 1_234_567,
      reservedCents: 400_000,
      coverageStatus: 'partially_reserved',
    });

    expect(metrics.reservedCents).toBe(400_000);
    expect(metrics.uncoveredCents).toBe(834_567);
    expect(metrics.reservedCents + metrics.uncoveredCents).toBe(1_234_567);
    expect(metrics.percent).toBe(32);
  });

  it('limita o percentual entre 1% e 99% nos extremos de arredondamento em partially_reserved', () => {
    const lowEdge = getPartialReservationMetrics({
      totalCents: 1_234_567,
      reservedCents: 1,
      coverageStatus: 'partially_reserved',
    });
    expect(lowEdge.percent).toBe(1);
    expect(lowEdge.reservedCents + lowEdge.uncoveredCents).toBe(1_234_567);

    const highEdge = getPartialReservationMetrics({
      totalCents: 1_234_567,
      reservedCents: 1_234_566,
      coverageStatus: 'partially_reserved',
    });
    expect(highEdge.percent).toBe(99);
    expect(highEdge.reservedCents + highEdge.uncoveredCents).toBe(1_234_567);
  });

  it('retorna 100% para reserved e 0% para unreserved sem valores negativos', () => {
    expect(
      getPartialReservationMetrics({
        totalCents: 100_000,
        reservedCents: 100_000,
        uncoveredCents: 0,
        coverageStatus: 'reserved',
      }),
    ).toEqual({
      reservedCents: 100_000,
      uncoveredCents: 0,
      percent: 100,
    });

    expect(
      getPartialReservationMetrics({
        totalCents: 100_000,
        reservedCents: -500,
        coverageStatus: 'unreserved',
      }),
    ).toEqual({
      reservedCents: 0,
      uncoveredCents: 100_000,
      percent: 0,
    });
  });
});

describe('CardWalletStack — visibilidade de reserva parcial (CR-009)', () => {
  it('exibe {pct}% reservada em frente ao nome, Reservado e Falta reservar com fallback seguro e sem ruído nos demais estados', async () => {
    const cards: CardWalletStackItem[] = [
      {
        cardId: CARD_ITAU_ID,
        name: 'Itaú Black',
        resolvedVisualTheme: 'orange',
        currentInvoiceCents: 200_000,
        closingDate: '2026-12-20',
        dueDate: '2026-12-28',
        usedLimitCents: 200_000,
        availableLimitCents: 800_000,
        limitCents: 1_000_000,
        invoiceStatus: 'open',
        reservedCents: 200_000,
        uncoveredCents: 0,
        coverageStatus: 'reserved',
      },
      {
        cardId: CARD_UV_ID,
        name: 'Nubank Ultravioleta',
        resolvedVisualTheme: 'purple',
        currentInvoiceCents: 1_234_567,
        closingDate: '2026-12-22',
        dueDate: '2026-12-30',
        usedLimitCents: 1_234_567,
        availableLimitCents: 765_433,
        limitCents: 2_000_000,
        invoiceStatus: 'closed',
        reservedCents: 333_333,
        // Omitido propositalmente para testar fallback seguro Math.max(0, total - reserved)
        coverageStatus: 'partially_reserved',
      },
    ];

    const { container, rerender } = render(
      <CardWalletStack cards={cards} activeCardId={CARD_UV_ID} />,
    );

    const activeBtn = container.querySelector<HTMLButtonElement>(
      `button[data-card-id="${CARD_UV_ID}"]`,
    );
    expect(activeBtn).not.toBeNull();
    expect(within(activeBtn!).getByText('27% reservada')).toBeInTheDocument();
    expect(within(activeBtn!).queryByText('Reserva parcial')).not.toBeInTheDocument();
    expect(within(activeBtn!).getByText('R$ 3.333,33')).toBeInTheDocument();
    expect(within(activeBtn!).getByText('R$ 9.012,34')).toBeInTheDocument();
    expect(within(activeBtn!).getByText(/Falta reservar/i)).toBeInTheDocument();

    await expectNoA11yViolations(container);

    // Ao ativar cartão 100% reservado, não deve exibir Falta reservar nem Falta R$ 0,00
    rerender(<CardWalletStack cards={cards} activeCardId={CARD_ITAU_ID} />);
    const reservedBtn = container.querySelector<HTMLButtonElement>(
      `button[data-card-id="${CARD_ITAU_ID}"]`,
    );
    expect(within(reservedBtn!).getByText('Reservada')).toBeInTheDocument();
    expect(within(reservedBtn!).queryByText(/Falta reservar/i)).not.toBeInTheDocument();
    expect(within(reservedBtn!).queryByText(/R\$ 0,00/)).not.toBeInTheDocument();
  });
});

describe('DashboardPage — Radar, TodayPendingCard e Wallet com reserva parcial (CR-009)', () => {
  it('exibe valores reservados e faltantes sem truncamento e sem ruído em unreserved/reserved', async () => {
    const dashboardFixture: DashboardResponseDto = {
      month: '2026-12',
      scope: 'all',
      evolutionMonths: 6,
      referenceDate: '2026-12-27',
      todayPendingCard: {
        count: 2,
        overdueCount: 1,
        items: [
          {
            id: '77777777-7777-4777-8777-777777777771',
            itemType: 'transaction',
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            description: 'Condomínio Dezembro',
            amountCents: 1_234_567,
            dueDate: '2026-12-25',
            isOverdue: true,
            accountId: ACC_OP_ID,
            accountName: 'Itaú Conta',
            categoryId: null,
            categoryName: null,
            reservedCents: 400_000,
            uncoveredCents: 834_567,
            coverageStatus: 'partially_reserved',
            version: 1,
          },
          {
            id: '77777777-7777-4777-8777-777777777772',
            itemType: 'transaction',
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            description: 'Internet Fibra',
            amountCents: 15_000,
            dueDate: '2026-12-27',
            isOverdue: false,
            accountId: ACC_OP_ID,
            accountName: 'Itaú Conta',
            categoryId: null,
            categoryName: null,
            reservedCents: 15_000,
            uncoveredCents: 0,
            coverageStatus: 'reserved',
            version: 1,
          },
        ],
      },
      freeToSpend: {
        freeCents: 150_000,
        deficitCents: 0,
        operationalTotalCents: 500_000,
        upcomingUncoveredCents: 350_000,
        curve60d: [{ date: '2026-12-27', balanceCents: 150_000 }],
      },
      walletCards: [
        {
          cardId: CARD_UV_ID,
          name: 'Nubank Ultravioleta',
          visualTheme: null,
          resolvedVisualTheme: 'purple',
          invoiceId: INV_UV_ID,
          billingMonth: '2026-12',
          currentInvoiceCents: 1_234_567,
          closingDate: '2026-12-20',
          dueDate: '2026-12-29',
          usedLimitCents: 1_234_567,
          availableLimitCents: 765_433,
          limitCents: 2_000_000,
          invoiceStatus: 'closed',
          reservedCents: 333_333,
          uncoveredCents: 901_234,
          coverageStatus: 'partially_reserved',
        },
      ],
      monthlySummary: {
        consolidated: {
          incomeCents: 800_000,
          expenseCents: 200_000,
          balanceCents: 600_000,
          savingsRateBps: 7500,
        },
        planned: {
          incomeCents: 800_000,
          expenseCents: 400_000,
          balanceCents: 400_000,
        },
      },
      categoriesBreakdown: { expenses: [], incomes: [] },
      evolution: [{ month: '2026-12', incomeCents: 800_000, expenseCents: 200_000, balanceCents: 600_000 }],
      radar: [
        {
          id: '88888888-8888-4888-8888-888888888881',
          itemType: 'invoice',
          invoiceId: INV_UV_ID,
          kind: 'expense',
          scope: 'personal',
          description: 'Fatura Nubank Ultravioleta',
          amountCents: 1_234_567,
          dueDate: '2026-12-29',
          isOverdue: false,
          accountId: null,
          accountName: 'Nubank Ultravioleta',
          categoryId: null,
          categoryName: null,
          coverageStatus: 'partially_reserved',
          reservedCents: 333_333,
          uncoveredCents: 901_234,
          version: 1,
        },
        {
          id: '88888888-8888-4888-8888-888888888882',
          itemType: 'transaction',
          kind: 'expense',
          scope: 'personal',
          description: 'Seguro Residencial',
          amountCents: 40_000,
          dueDate: '2026-12-30',
          isOverdue: false,
          accountId: ACC_OP_ID,
          accountName: 'Itaú Conta',
          categoryId: null,
          categoryName: null,
          coverageStatus: 'unreserved',
          reservedCents: 0,
          uncoveredCents: 40_000,
          version: 1,
        },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/dashboard')) return jsonResponse(dashboardFixture);
      return jsonResponse({}, 404);
    });

    const { container } = renderWithProviders(<DashboardPage onNavigate={vi.fn()} />);

    // 1. Card Retrátil de Pendências
    const pendingCard = await screen.findByLabelText('Pendências de hoje e atrasadas');
    expect(within(pendingCard).getByText('32% reservada')).toBeInTheDocument();
    expect(within(pendingCard).getByText('R$ 4.000,00')).toBeInTheDocument();
    expect(within(pendingCard).getByText('R$ 8.345,67')).toBeInTheDocument();
    expect(within(pendingCard).queryByText(/Falta R\$ 0,00/)).not.toBeInTheDocument();

    // 2. Wallet de Cartões
    const walletRegion = screen.getByRole('region', {
      name: 'Cartões ordenados por próximo vencimento',
    });
    expect(within(walletRegion).getByText('27% reservada')).toBeInTheDocument();
    expect(within(walletRegion).getByText('R$ 3.333,33')).toBeInTheDocument();
    expect(within(walletRegion).getByText('R$ 9.012,34')).toBeInTheDocument();

    // 3. Radar de Vencimentos
    const radarCard = screen.getByLabelText('Radar de próximos vencimentos');
    expect(within(radarCard).getByText('Fatura Nubank Ultravioleta')).toBeInTheDocument();
    expect(within(radarCard).getByText('27% reservada')).toBeInTheDocument();
    expect(within(radarCard).getByText('R$ 12.345,67')).toBeInTheDocument();
    expect(within(radarCard).getByText('R$ 3.333,33')).toBeInTheDocument();
    expect(within(radarCard).getByText('R$ 9.012,34')).toBeInTheDocument();
    // Sem squircle de 36px (w-9 h-9) exclusivo de fatura no Radar
    expect(radarCard.querySelector('.w-9.h-9')).toBeNull();
    // Item unreserved não exibe Falta R$ 0,00
    expect(within(radarCard).queryByText(/Falta R\$ 0,00/)).not.toBeInTheDocument();

    await expectNoA11yViolations(container);
  });
});

describe('CardsPage — Resumo da Fatura e Wallet com reserva parcial (CR-009)', () => {
  it('exibe badge {pct}% reservada em frente ao nome e grade Reservado na caixinha / Falta reservar sem truncamento', async () => {
    const partialCard: CreditCardSummaryDto = {
      id: CARD_UV_ID,
      name: 'Nubank Ultravioleta',
      limitCents: 2_000_000,
      usedLimitCents: 1_234_567,
      availableLimitCents: 765_433,
      closingDay: 20,
      dueDay: 29,
      defaultAccountId: ACC_OP_ID,
      visualTheme: null,
      resolvedVisualTheme: 'purple',
      archivedAt: null,
      openInvoicesCount: 1,
      currentInvoice: {
        id: INV_UV_ID,
        creditCardId: CARD_UV_ID,
        billingMonth: '2026-12',
        closingDate: '2026-12-20',
        dueDate: '2026-12-29',
        status: 'closed',
        grossExpensesCents: 1_534_567,
        refundsCents: 0,
        netTotalCents: 1_534_567,
        paidTotalCents: 300_000,
        remainingCents: 1_234_567,
        reservedCents: 333_333,
        uncoveredCents: 901_234,
        coverageStatus: 'partially_reserved',
        version: 2,
      },
      version: 1,
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    };

    const invoiceDetail: InvoiceDetailResponseDto = {
      invoice: {
        ...partialCard.currentInvoice,
        id: INV_UV_ID,
        version: 2,
      },
      card: {
        id: partialCard.id,
        name: partialCard.name,
        limitCents: partialCard.limitCents,
        usedLimitCents: partialCard.usedLimitCents,
        availableLimitCents: partialCard.availableLimitCents,
        closingDay: partialCard.closingDay,
        dueDay: partialCard.dueDay,
        defaultAccountId: partialCard.defaultAccountId,
        visualTheme: partialCard.visualTheme,
        resolvedVisualTheme: partialCard.resolvedVisualTheme,
      },
      items: [],
      payments: [],
      reservations: [],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/cards/') && url.includes('/invoices')) {
        return jsonResponse({ invoices: [partialCard.currentInvoice] });
      }
      if (url.includes('/api/v1/cards')) {
        return jsonResponse({ cards: [partialCard] });
      }
      if (url.includes(`/api/v1/invoices/${INV_UV_ID}`)) {
        return jsonResponse(invoiceDetail);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: [] });
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: [] });
      }
      return jsonResponse({}, 404);
    });

    const { container } = renderWithProviders(<CardsPage onNavigate={vi.fn()} />);

    const summaryCard = await screen.findByLabelText('Resumo da fatura');
    const heading = within(summaryCard).getByRole('heading', { level: 2 });
    expect(within(heading).getByText('Nubank Ultravioleta')).toBeInTheDocument();
    expect(within(heading).getByText('27% reservada')).toBeInTheDocument();

    expect(within(summaryCard).getByText('Restante a pagar')).toBeInTheDocument();
    expect(within(summaryCard).getByText('R$ 12.345,67')).toBeInTheDocument();
    expect(within(summaryCard).getByText('Total da fatura')).toBeInTheDocument();
    expect(within(summaryCard).getByText('R$ 15.345,67')).toBeInTheDocument();
    expect(within(summaryCard).getByText('Já pago')).toBeInTheDocument();
    expect(within(summaryCard).getByText('R$ 3.000,00')).toBeInTheDocument();

    expect(within(summaryCard).getByText('Reservado na caixinha')).toBeInTheDocument();
    expect(within(summaryCard).getByText('R$ 3.333,33')).toBeInTheDocument();
    expect(within(summaryCard).getByText('Falta reservar')).toBeInTheDocument();
    expect(within(summaryCard).getByText('R$ 9.012,34')).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });
});

describe('ExtractPage e WalletPage — reserva parcial (CR-009)', () => {
  it('exibe badge warning {pct}% reservada em frente ao nome e Reservado/Falta no Extrato Unificado', async () => {
    const partialTx: TransactionDto = {
      id: '99999999-9999-4999-8999-999999999991',
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 1_234_567,
      description: 'Reforma Escritório',
      notes: null,
      dueDate: '2026-12-30',
      paidDate: null,
      paidAt: null,
      effectiveDate: '2026-12-30',
      accountId: ACC_OP_ID,
      categoryId: null,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 400_000,
      coverageStatus: 'partially_reserved',
      version: 1,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    const reservedTx: TransactionDto = {
      ...partialTx,
      id: '99999999-9999-4999-8999-999999999992',
      description: 'Energia Elétrica',
      amountCents: 25_000,
      reservedAmountCents: 25_000,
      coverageStatus: 'reserved',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/me')) return jsonResponse({ user: AUTH_USER });
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({
          accounts: [
            {
              id: ACC_OP_ID,
              name: 'Itaú Conta',
              type: 'checking',
              role: 'operational',
              balanceCents: 500_000,
              reservedTotalCents: 0,
              freeBalanceCents: 500_000,
              cdiPercentBps: null,
              goalTargetCents: null,
              goalProgressBps: null,
              archivedAt: null,
              version: 1,
              createdAt: '2026-10-01T10:00:00.000Z',
              updatedAt: '2026-10-01T10:00:00.000Z',
            },
          ],
        });
      }
      if (url.includes('/api/v1/categories')) return jsonResponse({ categories: [] });
      if (url.includes('/api/v1/cards')) return jsonResponse({ cards: [] });
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({
          transactions: [partialTx, reservedTx],
          nextCursor: null,
          totalCount: 2,
          summary: {
            consolidated: { incomeCents: 0, expenseCents: 0, balanceCents: 0 },
            planned: { incomeCents: 0, expenseCents: 1_259_567, balanceCents: -1_259_567 },
          },
        });
      }
      return jsonResponse({}, 404);
    });

    const { container } = renderWithProviders(<ExtractPage />);

    expect(await screen.findByText('Reforma Escritório')).toBeInTheDocument();
    const partialBadge = screen.getByText('32% reservada');
    expect(partialBadge).toHaveClass('text-semantic-warning');
    expect(screen.getByText('-R$ 12.345,67')).toBeInTheDocument();
    expect(screen.getByText('R$ 4.000,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 8.345,67')).toBeInTheDocument();
    expect(screen.getByText('Reservada')).toBeInTheDocument();
    expect(screen.queryByText(/Falta R\$ 0,00/)).not.toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('padroniza {pct}% reservada e exibe Falta R$ Y nas Pendências Reservadas da Caixinha de Contas', async () => {
    const walletFixture = {
      patrimony: {
        totalCents: 1_000_000,
        byRole: {
          operationalCents: 500_000,
          billsPocketCents: 500_000,
          goalPocketCents: 0,
          emergencyReserveCents: 0,
        },
        evolution: [
          {
            month: '2026-12',
            totalCents: 1_000_000,
            operationalCents: 500_000,
            billsPocketCents: 500_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
        ],
      },
      cdi: {
        annualRateBps: 1415,
        referenceDate: '2026-12-27',
        isFallback: false,
      },
      emergencyReserve: {
        totalBalanceCents: 0,
        averageMonthlyCostCents: 200_000,
        costSource: 'consolidated_average',
        coverageMonths: 0,
      },
      accounts: [
        {
          id: ACC_BILLS_ID,
          name: 'Caixinha de Contas',
          role: 'bills_pocket',
          initialBalanceCents: 500_000,
          currentBalanceCents: 500_000,
          reservedTotalCents: 425_000,
          freeBalanceCents: 75_000,
          cdiPercentBps: 10_000,
          targetAmountCents: null,
          targetDate: null,
          targetMonths: null,
          totalYieldCents: 0,
          averageMonthlyContributionCents: 0,
          cdiProjection: null,
          archivedAt: null,
          version: 1,
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
      reservations: [
        {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
          billsPocketAccountId: ACC_BILLS_ID,
          targetType: 'transaction' as const,
          transactionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          invoiceId: null,
          description: 'IPTU Anual',
          dueDate: '2026-12-30',
          targetAmountCents: 1_234_567,
          reservedAmountCents: 400_000,
          totalReservedCents: 400_000,
          uncoveredCents: 834_567,
          coverageStatus: 'partially_reserved' as const,
          version: 1,
        },
        {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
          billsPocketAccountId: ACC_BILLS_ID,
          targetType: 'transaction' as const,
          transactionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
          invoiceId: null,
          description: 'Água',
          dueDate: '2026-12-29',
          targetAmountCents: 25_000,
          reservedAmountCents: 25_000,
          totalReservedCents: 25_000,
          uncoveredCents: 0,
          coverageStatus: 'reserved' as const,
          version: 1,
        },
      ],
    };

    const bills: TransactionDto[] = [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        kind: 'expense',
        direction: 'out',
        scope: 'personal',
        status: 'pending',
        amountCents: 1_234_567,
        description: 'IPTU Anual',
        notes: null,
        dueDate: '2026-12-30',
        paidDate: null,
        paidAt: null,
        effectiveDate: '2026-12-30',
        accountId: ACC_OP_ID,
        categoryId: null,
        transferGroupId: null,
        installmentGroupId: null,
        installmentNumber: null,
        installmentTotal: null,
        reservedAmountCents: 400_000,
        coverageStatus: 'partially_reserved',
        version: 1,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
        kind: 'expense',
        direction: 'out',
        scope: 'personal',
        status: 'pending',
        amountCents: 25_000,
        description: 'Água',
        notes: null,
        dueDate: '2026-12-29',
        paidDate: null,
        paidAt: null,
        effectiveDate: '2026-12-29',
        accountId: ACC_OP_ID,
        categoryId: null,
        transferGroupId: null,
        installmentGroupId: null,
        installmentNumber: null,
        installmentTotal: null,
        reservedAmountCents: 25_000,
        coverageStatus: 'reserved',
        version: 1,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) return jsonResponse(walletFixture);
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: bills, nextCursor: null });
      }
      return jsonResponse({}, 404);
    });

    const { container } = renderWithProviders(<WalletPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('IPTU Anual')).toBeInTheDocument();
    expect(screen.getByText('32% reservada')).toBeInTheDocument();
    expect(screen.getByText('Falta R$ 8.345,67')).toBeInTheDocument();
    expect(screen.getByText('Reservada')).toBeInTheDocument();
    expect(screen.queryByText('Falta R$ 0,00')).not.toBeInTheDocument();

    await expectNoA11yViolations(container);
  });
});
