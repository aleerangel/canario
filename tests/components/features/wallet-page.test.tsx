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
    expect(screen.getByText('Caixinha de Contas')).toBeInTheDocument();
    expect(screen.getByText('Reserva de Emergência')).toBeInTheDocument();
    expect(screen.getByText('Viagem Japão')).toBeInTheDocument();
    expect(screen.getByText(/Cobertura: 5 meses/i)).toBeInTheDocument();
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

    await user.click(await screen.findByText('Viagem Japão'));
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
});
