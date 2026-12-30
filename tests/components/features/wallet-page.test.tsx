import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalletPage } from '@web/features/wallet/wallet-page';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { expectNoA11yViolations } from '../ui/a11y';

const OP_ACC_ID = '11111111-1111-4111-8111-111111111111';
const BILLS_POCKET_ID = '22222222-2222-4222-8222-222222222222';
const EMERGENCY_ID = '33333333-3333-4333-8333-333333333333';
const GOAL_ID = '44444444-4444-4444-8444-444444444444';
const PENDING_TX_ID = '55555555-5555-4555-8555-555555555555';
const RESERVATION_TX_FULL_ID = '66666666-6666-4666-8666-666666666661';
const RESERVATION_TX_PARTIAL_ID = '66666666-6666-4666-8666-666666666662';
const RESERVATION_INV_FULL_ID = '66666666-6666-4666-8666-666666666663';
const RESERVATION_INV_PARTIAL_ID = '66666666-6666-4666-8666-666666666664';
const PARTIAL_TX_ID = '55555555-5555-4555-8555-555555555556';
const FULL_INVOICE_ID = '77777777-7777-4777-8777-777777777771';
const PARTIAL_INVOICE_ID = '77777777-7777-4777-8777-777777777772';
const ARCHIVED_GOAL_ID = '88888888-8888-4888-8888-888888888881';

const WALLET_FIXTURE = {
  patrimony: {
    totalCents: 4_850_000,
    byRole: {
      operationalCents: 550_000,
      billsPocketCents: 500_000,
      goalPocketCents: 1_800_000,
      emergencyReserveCents: 2_000_000,
    },
    evolution: [
      { month: '2026-07', totalCents: 4_200_000, operationalCents: 500_000, billsPocketCents: 400_000, goalPocketCents: 1_500_000, emergencyReserveCents: 1_800_000 },
      { month: '2026-08', totalCents: 4_350_000, operationalCents: 500_000, billsPocketCents: 450_000, goalPocketCents: 1_600_000, emergencyReserveCents: 1_800_000 },
      { month: '2026-09', totalCents: 4_500_000, operationalCents: 500_000, billsPocketCents: 450_000, goalPocketCents: 1_650_000, emergencyReserveCents: 1_900_000 },
      { month: '2026-10', totalCents: 4_650_000, operationalCents: 520_000, billsPocketCents: 480_000, goalPocketCents: 1_750_000, emergencyReserveCents: 1_900_000 },
      { month: '2026-11', totalCents: 4_750_000, operationalCents: 550_000, billsPocketCents: 450_000, goalPocketCents: 1_800_000, emergencyReserveCents: 1_950_000 },
      { month: '2026-12', totalCents: 4_850_000, operationalCents: 550_000, billsPocketCents: 500_000, goalPocketCents: 1_800_000, emergencyReserveCents: 2_000_000 },
    ],
  },
  cdi: {
    annualRateBps: 1415,
    referenceDate: '2026-12-27',
    isFallback: false,
  },
  emergencyReserve: {
    totalBalanceCents: 2_000_000,
    averageMonthlyCostCents: 400_000,
    costSource: 'consolidated_average',
    coverageMonths: 5,
  },
  accounts: [
    {
      id: OP_ACC_ID,
      name: 'Itaú Conta',
      role: 'operational',
      initialBalanceCents: 550_000,
      currentBalanceCents: 550_000,
      reservedTotalCents: 0,
      freeBalanceCents: 550_000,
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
      initialBalanceCents: 500_000,
      currentBalanceCents: 500_000,
      reservedTotalCents: 350_000,
      freeBalanceCents: 150_000,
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
      id: EMERGENCY_ID,
      name: 'Reserva de Emergência',
      role: 'emergency_reserve',
      initialBalanceCents: 1_900_000,
      currentBalanceCents: 2_000_000,
      reservedTotalCents: 0,
      freeBalanceCents: 2_000_000,
      cdiPercentBps: 10000,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: 6,
      totalYieldCents: 100_000,
      averageMonthlyContributionCents: 100_000,
      cdiProjection: {
        annualCdiBps: 1415,
        cdiPercentBps: 10000,
        irRateBps: 1500,
        netAnnualRateBps: 1203,
        projectedNextMonthYieldCents: 19_000,
        projected12MonthsYieldCents: 240_600,
        progressBps: null,
        requiredMonthlyContributionCents: null,
      },
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: GOAL_ID,
      name: 'Viagem Japão',
      role: 'goal_pocket',
      initialBalanceCents: 1_750_000,
      currentBalanceCents: 1_800_000,
      reservedTotalCents: 0,
      freeBalanceCents: 1_800_000,
      cdiPercentBps: 10500,
      targetAmountCents: 3_600_000,
      targetDate: '2027-12-27',
      targetMonths: null,
      totalYieldCents: 50_000,
      averageMonthlyContributionCents: 80_000,
      cdiProjection: {
        annualCdiBps: 1415,
        cdiPercentBps: 10500,
        irRateBps: 1750,
        netAnnualRateBps: 1226,
        projectedNextMonthYieldCents: 17_500,
        projected12MonthsYieldCents: 220_680,
        progressBps: 5000,
        requiredMonthlyContributionCents: 130_000,
      },
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ],
  reservations: [
    {
      id: RESERVATION_TX_FULL_ID,
      billsPocketAccountId: BILLS_POCKET_ID,
      targetType: 'transaction' as const,
      transactionId: PENDING_TX_ID,
      invoiceId: null,
      description: 'Aluguel Apartamento',
      dueDate: '2026-12-30',
      targetAmountCents: 350_000,
      reservedAmountCents: 350_000,
      totalReservedCents: 350_000,
      uncoveredCents: 0,
      coverageStatus: 'reserved' as const,
      version: 2,
    },
  ],
  yields: {
    referenceMonth: '2026-12',
    referenceYear: 2026,
    realized: {
      monthCents: 38_500,
      yearCents: 150_000,
      byAccount: [
        {
          accountId: EMERGENCY_ID,
          accountName: 'Reserva de Emergência',
          accountRole: 'emergency_reserve' as const,
          isArchived: false,
          monthCents: 25_000,
          yearCents: 100_000,
        },
        {
          accountId: GOAL_ID,
          accountName: 'Viagem Japão',
          accountRole: 'goal_pocket' as const,
          isArchived: false,
          monthCents: 13_500,
          yearCents: 50_000,
        },
      ],
    },
    projected: {
      nextMonthCents: 36_500,
      next12MonthsCents: 461_280,
      eligibleAccountsCount: 2,
      eligibleBalanceCents: 3_800_000,
      byAccount: [
        {
          accountId: EMERGENCY_ID,
          accountName: 'Reserva de Emergência',
          accountRole: 'emergency_reserve' as const,
          currentBalanceCents: 2_000_000,
          cdiPercentBps: 10000,
          irRateBps: 1500,
          netAnnualRateBps: 1203,
          projectedNextMonthYieldCents: 19_000,
          projected12MonthsYieldCents: 240_600,
        },
        {
          accountId: GOAL_ID,
          accountName: 'Viagem Japão',
          accountRole: 'goal_pocket' as const,
          currentBalanceCents: 1_800_000,
          cdiPercentBps: 10500,
          irRateBps: 1750,
          netAnnualRateBps: 1226,
          projectedNextMonthYieldCents: 17_500,
          projected12MonthsYieldCents: 220_680,
        },
      ],
    },
  },
};

const RESERVED_BILL_TX = {
  id: PENDING_TX_ID,
  kind: 'expense',
  direction: 'out',
  scope: 'personal',
  status: 'pending',
  amountCents: 350_000,
  description: 'Aluguel Apartamento',
  notes: null,
  dueDate: '2026-12-30',
  paidDate: null,
  paidAt: null,
  effectiveDate: '2026-12-30',
  accountId: OP_ACC_ID,
  categoryId: null,
  transferGroupId: null,
  installmentGroupId: null,
  installmentNumber: null,
  installmentTotal: null,
  reservedAmountCents: 350_000,
  coverageStatus: 'reserved',
  version: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWallet(onNavigate = vi.fn()) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    queries: { retry: false },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <WalletPage onNavigate={onNavigate} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Tela /carteira — Patrimônio, Contas, Caixinhas, Bater Saldo e Bloqueios Inline', () => {
  it('renderiza patrimônio, contas operacionais, Caixinha de Contas, Reserva & Metas (CDI) e passa axe-core', async () => {
    const onNavigate = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(WALLET_FIXTURE, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [RESERVED_BILL_TX], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet(onNavigate);

    expect(await screen.findByText('R$ 48.500,00')).toBeInTheDocument();
    expect(screen.getByText('CDI 14,15% a.a.')).toBeInTheDocument();
    expect(screen.getByText('Itaú Conta')).toBeInTheDocument();
    const billsCard = screen.getByLabelText('Caixinha de Contas');
    expect(within(billsCard).getByRole('heading', { name: 'Caixinha de Contas' })).toBeInTheDocument();
    const pocketsCard = screen.getByLabelText('Reserva de emergência e caixinhas de meta');
    expect(within(pocketsCard).getByText('Reserva de Emergência')).toBeInTheDocument();
    expect(within(pocketsCard).getByText('Viagem Japão')).toBeInTheDocument();
    expect(within(pocketsCard).getByText(/Cobertura: 5 meses/i)).toBeInTheDocument();
    expect(await screen.findByText('Aluguel Apartamento')).toBeInTheDocument();

    // Sub-navegação real para /carteira/cartoes
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Cartões & Faturas' }));
    expect(onNavigate).toHaveBeenCalledWith('/carteira/cartoes');

    await expectNoA11yViolations(view.container);
  });

  it('executa fluxo Bater Saldo exibindo pendências abertas e enviando Idempotency-Key', async () => {
    let confirmedBody: Record<string, unknown> | null = null;
    let idempotencyKeySent: string | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(WALLET_FIXTURE, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [RESERVED_BILL_TX], nextCursor: null }, 200);
      }
      if (url.includes(`/api/v1/accounts/${OP_ACC_ID}/reconcile`)) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        if (parsed.confirm === true) {
          confirmedBody = parsed;
          const headers = init?.headers as Record<string, string> | undefined;
          idempotencyKeySent = headers?.['Idempotency-Key'] ?? null;
        }
        return jsonResponse(
          {
            accountId: OP_ACC_ID,
            confirmed: Boolean(parsed.confirm),
            previousBalanceCents: 550_000,
            bankBalanceCents: Number(parsed.bankBalanceCents ?? 550_000),
            differenceCents: Number(parsed.bankBalanceCents ?? 550_000) - 550_000,
            newBalanceCents: Number(parsed.bankBalanceCents ?? 550_000),
            adjustmentTransaction: null,
            pendingTransactions: [RESERVED_BILL_TX],
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    renderWallet();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /Abrir ações de Itaú Conta/i }));
    await user.click(await screen.findByRole('button', { name: 'Bater saldo' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Bater saldo' })).toBeInTheDocument();
    expect(await within(dialog).findByText('Aluguel Apartamento')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirmar ajuste' }));

    await waitFor(() => {
      expect(confirmedBody).not.toBeNull();
    });
    expect(idempotencyKeySent).toBeTruthy();
  });

  it('bloqueia inline saque acima do Livre para sacar na Caixinha de Contas (BR-004) com atalho para desreservar', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(WALLET_FIXTURE, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [RESERVED_BILL_TX], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderWallet();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Sacar / Transferir' }));
    const amountInput = await screen.findByLabelText('Valor');

    // Livre é R$ 1.500,00 -> digitar R$ 2.000,00 (200000 centavos)
    await user.click(amountInput);
    await user.keyboard('200000');

    expect(
      await screen.findByText(/Saldo livre insuficiente na Caixinha de Contas/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reduzir / desreservar pendências' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transferir' })).toBeDisabled();
  });

  it('bloqueia inline rendimento com Saldo no banco menor que o saldo atual (BR-009)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(WALLET_FIXTURE, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderWallet();
    const user = userEvent.setup();

    const pocketsCard = await screen.findByLabelText('Reserva de emergência e caixinhas de meta');
    await user.click(within(pocketsCard).getByText('Viagem Japão'));
    await user.click(await screen.findByRole('button', { name: 'Lançar rendimento' }));
    await user.click(await screen.findByRole('radio', { name: 'Saldo no banco' }));

    const input = screen.getByLabelText('Saldo atual no banco');
    await user.click(input);
    // Apaga último dígito -> saldo fica 10x menor que o atual (180.000 vs 1.800.000)
    await user.keyboard('{Backspace}');

    expect(
      await screen.findByText(/menor que o saldo atual da caixinha/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar' })).toBeDisabled();
  });

  it('exibe estado de erro com garantia de saldo intacto e botão Tentar novamente', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Falha temporária.',
            stateMutated: false,
          },
        },
        500,
      ),
    );

    const view = renderWallet();

    expect(await screen.findByRole('alert')).toHaveTextContent('Nenhum saldo foi alterado');
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
    await expectNoA11yViolations(view.container);
  });

  it('garante ausência de controles interativos aninhados no SVG de evolução patrimonial e bloqueia duplo clique em Transferir', async () => {
    let transferCalls = 0;
    let releaseTransfer: () => void = () => {};

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(WALLET_FIXTURE, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [RESERVED_BILL_TX], nextCursor: null }, 200);
      }
      if (url.includes('/api/v1/transfers') && init?.method === 'POST') {
        transferCalls += 1;
        await new Promise<void>((resolve) => {
          releaseTransfer = resolve;
        });
        return jsonResponse({ transferGroupId: '99999999-9999-4999-8999-999999999999' }, 201);
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet();
    const user = userEvent.setup();

    const chartSvg = await screen.findByRole('img', { name: 'Gráfico de evolução patrimonial' });
    expect(chartSvg.querySelector('[role="button"]')).toBeNull();
    expect(chartSvg.querySelector('[tabindex]')).toBeNull();

    // Controles de mês fora do SVG continuam focáveis e interativos
    const novBtn = screen.getByRole('button', { name: /Nov 2026/i });
    await user.click(novBtn);
    expect(novBtn).toHaveAttribute('aria-pressed', 'true');

    await expectNoA11yViolations(view.container);

    // Duplo clique síncrono no mesmo frame em Transferir dispara apenas 1 POST
    await user.click(screen.getByRole('button', { name: 'Transferir' }));
    const dialog = await screen.findByRole('dialog');
    const amountInput = within(dialog).getByLabelText('Valor');
    await user.click(amountInput);
    await user.keyboard('10000');

    const confirmTransferBtn = within(dialog).getByRole('button', { name: 'Transferir' });
    fireEvent.click(confirmTransferBtn);
    fireEvent.click(confirmTransferBtn);

    await waitFor(() => {
      expect(transferCalls).toBe(1);
    });
    releaseTransfer();
  });

  it('lista todas as reservas da Caixinha de Contas (despesas e faturas, parciais e totais) com soma igual ao Reservado (CR-015)', async () => {
    const reservations = [
      {
        id: RESERVATION_TX_FULL_ID,
        billsPocketAccountId: BILLS_POCKET_ID,
        targetType: 'transaction' as const,
        transactionId: PENDING_TX_ID,
        invoiceId: null,
        description: 'Gol',
        dueDate: '2026-12-28',
        targetAmountCents: 100_000,
        reservedAmountCents: 100_000,
        totalReservedCents: 100_000,
        uncoveredCents: 0,
        coverageStatus: 'reserved' as const,
        version: 1,
      },
      {
        id: RESERVATION_TX_PARTIAL_ID,
        billsPocketAccountId: BILLS_POCKET_ID,
        targetType: 'transaction' as const,
        transactionId: PARTIAL_TX_ID,
        invoiceId: null,
        description: 'Condomínio',
        dueDate: '2026-12-29',
        targetAmountCents: 80_000,
        reservedAmountCents: 20_000,
        totalReservedCents: 20_000,
        uncoveredCents: 60_000,
        coverageStatus: 'partially_reserved' as const,
        version: 2,
      },
      {
        id: RESERVATION_INV_FULL_ID,
        billsPocketAccountId: BILLS_POCKET_ID,
        targetType: 'invoice' as const,
        transactionId: null,
        invoiceId: FULL_INVOICE_ID,
        description: 'Fatura Itaú Black (2026-12)',
        dueDate: '2026-12-30',
        targetAmountCents: 3_000,
        reservedAmountCents: 3_000,
        totalReservedCents: 3_000,
        uncoveredCents: 0,
        coverageStatus: 'reserved' as const,
        version: 3,
      },
      {
        id: RESERVATION_INV_PARTIAL_ID,
        billsPocketAccountId: BILLS_POCKET_ID,
        targetType: 'invoice' as const,
        transactionId: null,
        invoiceId: PARTIAL_INVOICE_ID,
        description: 'Fatura Nubank (2026-12)',
        dueDate: '2026-12-31',
        targetAmountCents: 50_000,
        reservedAmountCents: 14_860,
        totalReservedCents: 14_860,
        uncoveredCents: 35_140,
        coverageStatus: 'partially_reserved' as const,
        version: 4,
      },
    ];
    const totalReservedCents = reservations.reduce((sum, item) => sum + item.reservedAmountCents, 0);
    expect(totalReservedCents).toBe(137_860);

    const fixtureWithAllReservations = {
      ...WALLET_FIXTURE,
      accounts: WALLET_FIXTURE.accounts.map((acc) =>
        acc.id === BILLS_POCKET_ID
          ? {
              ...acc,
              currentBalanceCents: 200_000,
              reservedTotalCents: totalReservedCents,
              freeBalanceCents: 200_000 - totalReservedCents,
            }
          : acc,
      ),
      reservations,
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureWithAllReservations, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        // Mesmo sem retornar transações pendentes, a lista vem de wallet.reservations
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet();
    const billsCard = await screen.findByLabelText('Caixinha de Contas');

    // Cabeçalho exibe exatamente Σ(reservedAmountCents) = R$ 1.378,60
    expect(within(billsCard).getByText('R$ 1.378,60')).toBeInTheDocument();

    // Despesa 100% reservada
    const golBtn = within(billsCard).getByRole('button', { name: /Ajustar reserva de Gol/i });
    expect(within(golBtn).getByText('Reservada')).toHaveClass('text-semantic-info');
    expect(within(golBtn).getByText('R$ 1.000,00 de R$ 1.000,00')).toBeInTheDocument();
    expect(within(golBtn).queryByText(/Falta/i)).not.toBeInTheDocument();

    // Despesa parcialmente reservada (25%)
    const condoBtn = within(billsCard).getByRole('button', { name: /Ajustar reserva de Condomínio/i });
    expect(within(condoBtn).getByText('25% reservada')).toHaveClass('text-semantic-warning');
    expect(within(condoBtn).getByText('R$ 200,00 de R$ 800,00')).toBeInTheDocument();
    expect(within(condoBtn).getByText('Falta R$ 600,00')).toHaveClass('text-semantic-warning');

    // Fatura 100% reservada com ícone CreditCardIcon discreto
    const invFullBtn = within(billsCard).getByRole('button', {
      name: /Ajustar reserva de Fatura Itaú Black \(2026-12\)/i,
    });
    expect(within(invFullBtn).getByText('Reservada')).toHaveClass('text-semantic-info');
    expect(within(invFullBtn).getByText('R$ 30,00 de R$ 30,00')).toBeInTheDocument();
    expect(within(invFullBtn).queryByText(/Falta/i)).not.toBeInTheDocument();
    expect(invFullBtn.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    // Fatura parcialmente reservada (30%) com ícone CreditCardIcon discreto
    const invPartialBtn = within(billsCard).getByRole('button', {
      name: /Ajustar reserva de Fatura Nubank \(2026-12\)/i,
    });
    expect(within(invPartialBtn).getByText('30% reservada')).toHaveClass('text-semantic-warning');
    expect(within(invPartialBtn).getByText('R$ 148,60 de R$ 500,00')).toBeInTheDocument();
    expect(within(invPartialBtn).getByText('Falta R$ 351,40')).toHaveClass('text-semantic-warning');
    expect(invPartialBtn.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    await expectNoA11yViolations(view.container);
  });

  it('exibe estado vazio quando wallet.reservations é [] sem cair no fallback de transações pendentes (CR-015)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse({ ...WALLET_FIXTURE, reservations: [] }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [RESERVED_BILL_TX], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderWallet();
    const billsCard = await screen.findByLabelText('Caixinha de Contas');
    expect(within(billsCard).getByText('Nenhuma pendência reservada no momento.')).toBeInTheDocument();
    expect(within(billsCard).queryByText('Aluguel Apartamento')).not.toBeInTheDocument();
  });

  it('abre ReservationSheet em modo Ajustar reserva e dispara PATCH ao reduzir e DELETE ao desreservar despesa e fatura (CR-015)', async () => {
    const patchCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const deleteCalls: string[] = [];

    const fixtureWithTxAndInvoice = {
      ...WALLET_FIXTURE,
      reservations: [
        {
          id: RESERVATION_TX_FULL_ID,
          billsPocketAccountId: BILLS_POCKET_ID,
          targetType: 'transaction' as const,
          transactionId: PENDING_TX_ID,
          invoiceId: null,
          description: 'Aluguel Apartamento',
          dueDate: '2026-12-30',
          targetAmountCents: 200_000,
          reservedAmountCents: 200_000,
          totalReservedCents: 200_000,
          uncoveredCents: 0,
          coverageStatus: 'reserved' as const,
          version: 3,
        },
        {
          id: RESERVATION_INV_PARTIAL_ID,
          billsPocketAccountId: BILLS_POCKET_ID,
          targetType: 'invoice' as const,
          transactionId: null,
          invoiceId: PARTIAL_INVOICE_ID,
          description: 'Fatura Nubank (2026-12)',
          dueDate: '2026-12-31',
          targetAmountCents: 100_000,
          reservedAmountCents: 60_000,
          totalReservedCents: 60_000,
          uncoveredCents: 40_000,
          coverageStatus: 'partially_reserved' as const,
          version: 5,
        },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureWithTxAndInvoice, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      if (url.includes('/api/v1/reservations/') && init?.method === 'PATCH') {
        const parsed = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        patchCalls.push({ url, body: parsed });
        return jsonResponse(
          {
            reservation: {
              id: RESERVATION_TX_FULL_ID,
              billsPocketAccountId: BILLS_POCKET_ID,
              transactionId: PENDING_TX_ID,
              invoiceId: null,
              reservedAmountCents: Number(parsed.reservedAmountCents ?? 100_000),
              version: Number(parsed.expectedVersion ?? 1) + 1,
              createdAt: '2026-12-01T10:00:00.000Z',
              updatedAt: '2026-12-29T10:00:00.000Z',
            },
            transactionCoverageStatus: 'partially_reserved',
            transactionReservedTotalCents: Number(parsed.reservedAmountCents ?? 100_000),
            pocketFreeBalanceCents: 250_000,
          },
          200,
        );
      }
      if (url.includes('/api/v1/reservations/') && init?.method === 'DELETE') {
        deleteCalls.push(url);
        return jsonResponse(
          {
            deleted: true,
            transactionCoverageStatus: 'unreserved',
            transactionReservedTotalCents: 0,
            pocketFreeBalanceCents: 350_000,
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    renderWallet();
    const user = userEvent.setup();
    const billsCard = await screen.findByLabelText('Caixinha de Contas');

    // 1) Despesa: reduzir para 50% -> PATCH /api/v1/reservations/:id
    await user.click(
      within(billsCard).getByRole('button', { name: /Ajustar reserva de Aluguel Apartamento/i }),
    );
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Ajustar reserva' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Desreservar' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '50%' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar reserva' }));

    await waitFor(() => {
      expect(patchCalls).toHaveLength(1);
    });
    expect(patchCalls[0]?.url).toContain(`/api/v1/reservations/${RESERVATION_TX_FULL_ID}`);
    expect(patchCalls[0]?.body).toEqual({
      reservedAmountCents: 100_000,
      expectedVersion: 3,
    });

    // 2) Despesa: desreservar -> DELETE /api/v1/reservations/:id?expectedVersion=3
    await user.click(
      within(billsCard).getByRole('button', { name: /Ajustar reserva de Aluguel Apartamento/i }),
    );
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Desreservar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Remover reserva' }));

    await waitFor(() => {
      expect(deleteCalls).toHaveLength(1);
    });
    expect(deleteCalls[0]).toContain(`/api/v1/reservations/${RESERVATION_TX_FULL_ID}`);
    expect(deleteCalls[0]).toContain('expectedVersion=3');

    // 3) Fatura: reduzir para 50% -> PATCH /api/v1/reservations/:id
    await user.click(
      within(billsCard).getByRole('button', { name: /Ajustar reserva de Fatura Nubank \(2026-12\)/i }),
    );
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Ajustar reserva' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Desreservar' })).toBeInTheDocument();

    // CR-018: itens parcialmente reservados abrem em "Adicionar"; alternar para "Definir total" para usar "50%"
    await user.click(within(dialog).getByRole('radio', { name: 'Definir total' }));
    await user.click(within(dialog).getByRole('button', { name: '50%' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar reserva' }));

    await waitFor(() => {
      expect(patchCalls).toHaveLength(2);
    });
    expect(patchCalls[1]?.url).toContain(`/api/v1/reservations/${RESERVATION_INV_PARTIAL_ID}`);
    expect(patchCalls[1]?.body).toEqual({
      reservedAmountCents: 50_000,
      expectedVersion: 5,
    });

    // 4) Fatura: desreservar -> DELETE /api/v1/reservations/:id?expectedVersion=5
    await user.click(
      within(billsCard).getByRole('button', { name: /Ajustar reserva de Fatura Nubank \(2026-12\)/i }),
    );
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Desreservar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Remover reserva' }));

    await waitFor(() => {
      expect(deleteCalls).toHaveLength(2);
    });
    expect(deleteCalls[1]).toContain(`/api/v1/reservations/${RESERVATION_INV_PARTIAL_ID}`);
    expect(deleteCalls[1]).toContain('expectedVersion=5');
  });

  it('exibe card Rendimentos da carteira com alternância Mês | Ano, projeções líquidas, referência CDI e decomposição por caixinha ativa e arquivada (CR-016)', async () => {
    const fixtureWithArchivedYield = {
      ...WALLET_FIXTURE,
      yields: {
        ...WALLET_FIXTURE.yields,
        realized: {
          monthCents: 43_500,
          yearCents: 192_000,
          byAccount: [
            ...WALLET_FIXTURE.yields.realized.byAccount,
            {
              accountId: ARCHIVED_GOAL_ID,
              accountName: 'Meta Carro Antiga',
              accountRole: 'goal_pocket' as const,
              isArchived: true,
              monthCents: 5_000,
              yearCents: 42_000,
            },
          ],
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureWithArchivedYield, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet();
    const user = userEvent.setup();

    const yieldsCard = await screen.findByLabelText('Rendimentos da carteira');
    expect(within(yieldsCard).getByRole('heading', { name: 'Rendimentos da carteira' })).toBeInTheDocument();
    expect(within(yieldsCard).getByText('Realizado em Dez/2026')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 435,00')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('CDI 14,15% a.a. · líquido de IR')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('Projeção mensal')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 365,00/mês')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('Projeção 12 meses')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 4.612,80')).toBeInTheDocument();

    // Decomposição: caixinha ativa clicável + metadados CDI/IR
    const emergencyRowBtn = within(yieldsCard).getByRole('button', {
      name: /Abrir ações de Reserva de Emergência/i,
    });
    expect(within(emergencyRowBtn).getByText('100% CDI')).toBeInTheDocument();
    expect(within(emergencyRowBtn).getByText('Proj. +R$ 190,00/mês')).toBeInTheDocument();
    expect(within(emergencyRowBtn).getByText('+R$ 2.406,00/12m')).toBeInTheDocument();
    expect(within(emergencyRowBtn).getByText('IR 15,0%')).toBeInTheDocument();
    expect(within(emergencyRowBtn).getByText('+R$ 250,00')).toBeInTheDocument();

    // Caixinha arquivada: informativa, com badge Arquivada e não clicável
    expect(within(yieldsCard).getByText('Meta Carro Antiga')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('Arquivada')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 50,00')).toBeInTheDocument();
    expect(
      within(yieldsCard).queryByRole('button', { name: /Meta Carro Antiga/i }),
    ).not.toBeInTheDocument();

    // Alternância Mês -> Ano
    const periodGroup = within(yieldsCard).getByRole('radiogroup', {
      name: 'Período de rendimentos realizados',
    });
    await user.click(within(periodGroup).getByRole('radio', { name: 'Ano' }));

    expect(within(yieldsCard).getByText('Realizado em 2026')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 1.920,00')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 1.000,00')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 500,00')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 420,00')).toBeInTheDocument();

    await expectNoA11yViolations(view.container);

    // Clicar em caixinha ativa na decomposição abre AccountActionsSheet
    await user.click(emergencyRowBtn);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Reserva de Emergência')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Lançar rendimento' })).toBeInTheDocument();
  });

  it('exibe estado vazio parcial quando não há rendimento realizado no período mas há projeções CDI e sinaliza CDI em cache (CR-016)', async () => {
    const fixtureNoRealized = {
      ...WALLET_FIXTURE,
      cdi: {
        ...WALLET_FIXTURE.cdi,
        isFallback: true,
      },
      yields: {
        ...WALLET_FIXTURE.yields,
        realized: {
          monthCents: 0,
          yearCents: 0,
          byAccount: [],
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureNoRealized, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet();
    const yieldsCard = await screen.findByLabelText('Rendimentos da carteira');

    expect(within(yieldsCard).getByText('Realizado em Dez/2026')).toBeInTheDocument();
    expect(
      within(yieldsCard).getByText('CDI 14,15% a.a. · líquido de IR · CDI em cache'),
    ).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 365,00/mês')).toBeInTheDocument();
    expect(within(yieldsCard).getByText('+R$ 4.612,80')).toBeInTheDocument();
    expect(
      within(yieldsCard).getByText('Nenhum rendimento registrado em Dez/2026.'),
    ).toBeInTheDocument();
    expect(
      within(yieldsCard).getByRole('button', { name: /Abrir ações de Reserva de Emergência/i }),
    ).toBeInTheDocument();

    await expectNoA11yViolations(view.container);
  });

  it('exibe estado vazio total com CTA Criar caixinha (sem caixinhas) ou Configurar rendimento (caixinhas sem CDI) (CR-016)', async () => {
    const emptyYields = {
      referenceMonth: '2026-12',
      referenceYear: 2026,
      realized: {
        monthCents: 0,
        yearCents: 0,
        byAccount: [],
      },
      projected: {
        nextMonthCents: 0,
        next12MonthsCents: 0,
        eligibleAccountsCount: 0,
        eligibleBalanceCents: 0,
        byAccount: [],
      },
    };

    // Caso 1: apenas conta operacional (nenhuma caixinha) -> CTA Criar caixinha
    const onlyOperationalFixture = {
      ...WALLET_FIXTURE,
      accounts: [WALLET_FIXTURE.accounts[0]],
      reservations: [],
      yields: emptyYields,
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(onlyOperationalFixture, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view1 = renderWallet();
    const user = userEvent.setup();
    const yieldsCard1 = await screen.findByLabelText('Rendimentos da carteira');
    const createBtn = within(yieldsCard1).getByRole('button', { name: 'Criar caixinha' });
    expect(createBtn).toBeInTheDocument();
    await expectNoA11yViolations(view1.container);

    await user.click(createBtn);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    cleanup();
    vi.restoreAllMocks();

    // Caso 2: possui Caixinha de Contas sem CDI e sem rendimentos -> CTA Configurar rendimento
    const pocketWithoutCdiFixture = {
      ...WALLET_FIXTURE,
      accounts: [WALLET_FIXTURE.accounts[0], WALLET_FIXTURE.accounts[1]],
      reservations: [],
      yields: emptyYields,
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(pocketWithoutCdiFixture, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view2 = renderWallet();
    const yieldsCard2 = await screen.findByLabelText('Rendimentos da carteira');
    const configureBtn = within(yieldsCard2).getByRole('button', { name: 'Configurar rendimento' });
    expect(configureBtn).toBeInTheDocument();
    await expectNoA11yViolations(view2.container);

    await user.click(configureBtn);
    const actionsDialog = await screen.findByRole('dialog');
    expect(within(actionsDialog).getByRole('button', { name: 'Lançar rendimento' })).toBeInTheDocument();
  });

  it('padroniza rótulo Caixinha de Contas na decomposição patrimonial e normaliza nome genérico "Contas" da bills_pocket preservando nomes customizados (CR-016 / CR-019)', async () => {
    const fixtureGenericBillsName = {
      ...WALLET_FIXTURE,
      accounts: WALLET_FIXTURE.accounts.map((acc) =>
        acc.id === BILLS_POCKET_ID
          ? {
              ...acc,
              name: '  Contas  ',
              cdiPercentBps: 10000,
              totalYieldCents: 4_350,
              cdiProjection: null,
            }
          : acc,
      ),
      yields: {
        ...WALLET_FIXTURE.yields,
        realized: {
          ...WALLET_FIXTURE.yields.realized,
          monthCents: WALLET_FIXTURE.yields.realized.monthCents + 4_350,
          yearCents: WALLET_FIXTURE.yields.realized.yearCents + 4_350,
          byAccount: [
            ...WALLET_FIXTURE.yields.realized.byAccount,
            {
              accountId: BILLS_POCKET_ID,
              accountName: '  Contas  ',
              accountRole: 'bills_pocket' as const,
              isArchived: false,
              monthCents: 4_350,
              yearCents: 4_350,
            },
          ],
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureGenericBillsName, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderWallet();

    const patrimonyCard = await screen.findByLabelText('Patrimônio consolidado');
    expect(within(patrimonyCard).getByText('Caixinha de Contas')).toBeInTheDocument();
    expect(within(patrimonyCard).queryByText('Caixinha Contas')).not.toBeInTheDocument();

    const billsCard = screen.getByLabelText('Caixinha de Contas');
    expect(within(billsCard).getByRole('heading', { name: 'Caixinha de Contas' })).toBeInTheDocument();

    const yieldsCard = screen.getByLabelText('Rendimentos da carteira');
    const billsRowBtn = within(yieldsCard).getByRole('button', {
      name: /Abrir ações de Caixinha de Contas/i,
    });
    expect(billsRowBtn).toBeInTheDocument();
    expect(within(billsRowBtn).getByText('100% CDI')).toBeInTheDocument();
    expect(within(billsRowBtn).getByText('Saldo volátil · sem projeção')).toBeInTheDocument();

    cleanup();
    vi.restoreAllMocks();

    // Preserva nome customizado específico da bills_pocket
    const fixtureCustomBillsName = {
      ...fixtureGenericBillsName,
      accounts: fixtureGenericBillsName.accounts.map((acc) =>
        acc.id === BILLS_POCKET_ID ? { ...acc, name: 'Contas da Casa' } : acc,
      ),
      yields: {
        ...fixtureGenericBillsName.yields,
        realized: {
          ...fixtureGenericBillsName.yields.realized,
          byAccount: fixtureGenericBillsName.yields.realized.byAccount.map((acc) =>
            acc.accountId === BILLS_POCKET_ID ? { ...acc, accountName: 'Contas da Casa' } : acc,
          ),
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureCustomBillsName, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderWallet();

    const billsCardCustom = await screen.findByLabelText('Caixinha de Contas');
    expect(within(billsCardCustom).getByRole('heading', { name: 'Contas da Casa' })).toBeInTheDocument();

    const yieldsCardCustom = screen.getByLabelText('Rendimentos da carteira');
    expect(
      within(yieldsCardCustom).getByRole('button', { name: /Abrir ações de Contas da Casa/i }),
    ).toBeInTheDocument();
  });

  it('posiciona Rendimentos da carteira imediatamente após Patrimônio consolidado e renderiza cada caixinha de Reserva & Metas em Card individual sem cards aninhados (CR-017)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(WALLET_FIXTURE, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet();

    const patrimonyCard = await screen.findByLabelText('Patrimônio consolidado');
    const yieldsCard = screen.getByLabelText('Rendimentos da carteira');
    const operationalCard = screen.getByLabelText('Contas operacionais');

    // Ordem estrita na coluna esquerda: Patrimônio consolidado -> Rendimentos da carteira -> Contas operacionais
    expect(patrimonyCard.parentElement).toBe(yieldsCard.parentElement);
    expect(yieldsCard.parentElement).toBe(operationalCard.parentElement);
    expect(patrimonyCard.nextElementSibling).toBe(yieldsCard);
    expect(yieldsCard.nextElementSibling).toBe(operationalCard);
    expect(
      patrimonyCard.compareDocumentPosition(yieldsCard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      yieldsCard.compareDocumentPosition(operationalCard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Reserva & Metas como <section> com 1 <Card> individual por caixinha (zero cards aninhados)
    const pocketsSection = screen.getByRole('region', {
      name: 'Reserva de emergência e caixinhas de meta',
    });
    expect(pocketsSection.tagName).toBe('SECTION');
    expect(pocketsSection.className).not.toContain('rounded-card');
    expect(within(pocketsSection).getByRole('heading', { name: 'Reserva & Metas' })).toBeInTheDocument();
    expect(within(pocketsSection).getByText('CDI 14,15% a.a.')).toBeInTheDocument();

    const pocketCards = pocketsSection.querySelectorAll('.rounded-card');
    expect(pocketCards).toHaveLength(2);
    expect(pocketsSection.querySelector('.rounded-card .rounded-card')).toBeNull();
    expect(pocketsSection.querySelector('.divide-y')).toBeNull();

    // Cada caixinha agrupa os 4 KPIs em bg-surface-subtle rounded-control e preserva money-value whitespace-nowrap
    pocketCards.forEach((card) => {
      const kpiGrid = card.querySelector('.bg-surface-subtle.rounded-control');
      expect(kpiGrid).not.toBeNull();
      expect(kpiGrid?.className).toContain('grid-cols-2');
      expect(kpiGrid?.className).not.toContain('border-t');

      const moneyValues = card.querySelectorAll('.money-value');
      expect(moneyValues.length).toBeGreaterThanOrEqual(5);
      moneyValues.forEach((el) => {
        expect(el.className).toContain('whitespace-nowrap');
        expect(el.className).not.toContain('truncate');
        expect(el.className).not.toContain('text-ellipsis');
      });
    });

    await expectNoA11yViolations(view.container);

    // Estado vazio em Reserva & Metas: 1 único <Card> dentro da <section>
    cleanup();
    vi.restoreAllMocks();

    const fixtureWithoutPockets = {
      ...WALLET_FIXTURE,
      accounts: [WALLET_FIXTURE.accounts[0], WALLET_FIXTURE.accounts[1]],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureWithoutPockets, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const emptyView = renderWallet();
    const emptySection = await screen.findByRole('region', {
      name: 'Reserva de emergência e caixinhas de meta',
    });
    expect(emptySection.tagName).toBe('SECTION');
    expect(emptySection.querySelectorAll('.rounded-card')).toHaveLength(1);
    expect(within(emptySection).getByRole('button', { name: 'Criar caixinha' })).toBeInTheDocument();
    await expectNoA11yViolations(emptyView.container);
  });

  it('exibe bills_pocket fora de projected com badge % CDI, subtítulo Saldo volátil · sem projeção (e Ano: +R$ X · Saldo volátil na aba Mês), card individual sem Projeção líquida (12m) e estado vazio acionável (CR-019)', async () => {
    const fixtureBillsWithMonthAndYearRealized = {
      ...WALLET_FIXTURE,
      accounts: WALLET_FIXTURE.accounts.map((acc) =>
        acc.id === BILLS_POCKET_ID
          ? {
              ...acc,
              cdiPercentBps: 10000,
              totalYieldCents: 12_500,
              cdiProjection: null,
            }
          : acc,
      ),
      yields: {
        ...WALLET_FIXTURE.yields,
        realized: {
          monthCents: WALLET_FIXTURE.yields.realized.monthCents + 4_250,
          yearCents: WALLET_FIXTURE.yields.realized.yearCents + 12_500,
          byAccount: [
            ...WALLET_FIXTURE.yields.realized.byAccount,
            {
              accountId: BILLS_POCKET_ID,
              accountName: 'Caixinha de Contas',
              accountRole: 'bills_pocket' as const,
              isArchived: false,
              monthCents: 4_250,
              yearCents: 12_500,
            },
          ],
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureBillsWithMonthAndYearRealized, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view1 = renderWallet();
    const user = userEvent.setup();

    // 1) Card Rendimentos da carteira: bills_pocket presente no realizado com badge 100% CDI e subtítulo neutro
    const yieldsCard1 = await screen.findByLabelText('Rendimentos da carteira');
    const billsRow1 = within(yieldsCard1).getByRole('button', {
      name: /Abrir ações de Caixinha de Contas/i,
    });
    expect(within(billsRow1).getByText('100% CDI')).toBeInTheDocument();
    expect(within(billsRow1).getByText('Saldo volátil · sem projeção')).toBeInTheDocument();
    expect(within(billsRow1).queryByText(/Sem % CDI configurado/i)).not.toBeInTheDocument();
    expect(within(billsRow1).queryByText(/Proj\./i)).not.toBeInTheDocument();

    const realizedValueEl = within(billsRow1).getByText('+R$ 42,50');
    expect(realizedValueEl).toHaveClass('money-value');
    expect(realizedValueEl.className).not.toContain('truncate');
    expect(realizedValueEl.className).not.toContain('text-ellipsis');

    // Card individual da Caixinha de Contas mantém Rendimento acumulado e não exibe Projeção líquida (12m)
    const billsCard1 = screen.getByLabelText('Caixinha de Contas');
    expect(within(billsCard1).getByText('100% CDI')).toBeInTheDocument();
    expect(within(billsCard1).getByText('Rendimento acumulado')).toBeInTheDocument();
    expect(within(billsCard1).getByText('+R$ 125,00')).toBeInTheDocument();
    expect(within(billsCard1).queryByText(/Projeção líquida/i)).not.toBeInTheDocument();

    await expectNoA11yViolations(view1.container);

    // Linha da bills_pocket permanece clicável abrindo ações da conta
    await user.click(billsRow1);
    const actionsDialog = await screen.findByRole('dialog');
    expect(within(actionsDialog).getByRole('button', { name: 'Lançar rendimento' })).toBeInTheDocument();

    cleanup();
    vi.restoreAllMocks();

    // 2) Aba Mês com realizado 0 no mês e > 0 no ano -> exibe "Ano: +R$ X · Saldo volátil"
    const fixtureBillsOnlyYearRealized = {
      ...fixtureBillsWithMonthAndYearRealized,
      yields: {
        ...WALLET_FIXTURE.yields,
        realized: {
          monthCents: WALLET_FIXTURE.yields.realized.monthCents,
          yearCents: WALLET_FIXTURE.yields.realized.yearCents + 12_500,
          byAccount: [
            ...WALLET_FIXTURE.yields.realized.byAccount,
            {
              accountId: BILLS_POCKET_ID,
              accountName: 'Caixinha de Contas',
              accountRole: 'bills_pocket' as const,
              isArchived: false,
              monthCents: 0,
              yearCents: 12_500,
            },
          ],
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureBillsOnlyYearRealized, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view2 = renderWallet();
    const yieldsCard2 = await screen.findByLabelText('Rendimentos da carteira');
    const billsRow2 = within(yieldsCard2).getByRole('button', {
      name: /Abrir ações de Caixinha de Contas/i,
    });
    expect(within(billsRow2).getByText('100% CDI')).toBeInTheDocument();
    const yearMetaEl = within(billsRow2).getByText('Ano: +R$ 125,00');
    expect(yearMetaEl).toHaveClass('money-value', 'whitespace-nowrap');
    expect(within(billsRow2).getByText('Saldo volátil')).toHaveClass('whitespace-nowrap');
    expect(within(billsRow2).getByText('R$ 0,00')).toBeInTheDocument();

    // Ao alternar para a aba Ano, volta a exibir "Saldo volátil · sem projeção" com +R$ 125,00 à direita
    const periodGroup2 = within(yieldsCard2).getByRole('radiogroup', {
      name: 'Período de rendimentos realizados',
    });
    await user.click(within(periodGroup2).getByRole('radio', { name: 'Ano' }));
    const billsRow2Year = within(yieldsCard2).getByRole('button', {
      name: /Abrir ações de Caixinha de Contas/i,
    });
    expect(within(billsRow2Year).getByText('Saldo volátil · sem projeção')).toBeInTheDocument();
    expect(within(billsRow2Year).getByText('+R$ 125,00')).toBeInTheDocument();

    await expectNoA11yViolations(view2.container);

    cleanup();
    vi.restoreAllMocks();

    // 3) Estado vazio acionável quando há apenas bills_pocket com % CDI configurado e sem rendimento realizado
    const fixtureOnlyBillsWithCdiNoYield = {
      ...WALLET_FIXTURE,
      accounts: [
        WALLET_FIXTURE.accounts[0],
        {
          ...WALLET_FIXTURE.accounts[1],
          cdiPercentBps: 10000,
          totalYieldCents: 0,
          cdiProjection: null,
        },
      ],
      reservations: [],
      yields: {
        referenceMonth: '2026-12',
        referenceYear: 2026,
        realized: {
          monthCents: 0,
          yearCents: 0,
          byAccount: [],
        },
        projected: {
          nextMonthCents: 0,
          next12MonthsCents: 0,
          eligibleAccountsCount: 0,
          eligibleBalanceCents: 0,
          byAccount: [],
        },
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(fixtureOnlyBillsWithCdiNoYield, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view3 = renderWallet();
    const yieldsCard3 = await screen.findByLabelText('Rendimentos da carteira');
    const configureBtn3 = within(yieldsCard3).getByRole('button', {
      name: 'Configurar rendimento',
    });
    expect(configureBtn3).toBeInTheDocument();
    await expectNoA11yViolations(view3.container);

    await user.click(configureBtn3);
    const dialog3 = await screen.findByRole('dialog');
    expect(within(dialog3).getByRole('button', { name: 'Lançar rendimento' })).toBeInTheDocument();
  });
});
