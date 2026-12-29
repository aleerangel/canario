import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WalletPage } from '@web/features/wallet/wallet-page';
import { createQueryClient } from '@web/lib/query-client';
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
const GOAL_ID = '44444444-4444-4444-8444-444444444444';
const UNCOVERED_TX_ID = '55555555-5555-4555-8555-555555555555';
const FULLY_RESERVED_TX_ID = '66666666-6666-4666-8666-666666666666';
const CARD_ID = '77777777-7777-4777-8777-777777777777';
const CARD_NO_INVOICE_ID = '77777777-7777-4777-8777-777777777778';
const INVOICE_ID = '88888888-8888-4888-8888-888888888888';

function makeWalletFixture(overrides?: {
  billsCdiPercentBps?: number | null;
  billsTotalYieldCents?: number;
  billsProjection12mCents?: number | null;
}) {
  const cdiPercentBps =
    overrides && 'billsCdiPercentBps' in overrides ? overrides.billsCdiPercentBps : null;
  const totalYieldCents = overrides?.billsTotalYieldCents ?? 0;
  const proj12m =
    overrides && 'billsProjection12mCents' in overrides
      ? overrides.billsProjection12mCents
      : cdiPercentBps !== null
        ? 54_800
        : null;

  return {
    patrimony: {
      totalCents: 2_850_000,
      byRole: {
        operationalCents: 550_000,
        billsPocketCents: 500_000,
        goalPocketCents: 1_800_000,
        emergencyReserveCents: 0,
      },
      evolution: [
        {
          month: '2026-11',
          totalCents: 2_750_000,
          operationalCents: 500_000,
          billsPocketCents: 450_000,
          goalPocketCents: 1_800_000,
          emergencyReserveCents: 0,
        },
        {
          month: '2026-12',
          totalCents: 2_850_000,
          operationalCents: 550_000,
          billsPocketCents: 500_000,
          goalPocketCents: 1_800_000,
          emergencyReserveCents: 0,
        },
      ],
    },
    cdi: {
      annualRateBps: 1415,
      referenceDate: '2026-12-29',
      isFallback: false,
    },
    emergencyReserve: {
      totalBalanceCents: 0,
      averageMonthlyCostCents: null,
      costSource: 'none',
      coverageMonths: null,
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
        cdiPercentBps,
        targetAmountCents: null,
        targetDate: null,
        targetMonths: null,
        totalYieldCents,
        averageMonthlyContributionCents: 0,
        cdiProjection:
          cdiPercentBps !== null && proj12m !== null
            ? {
                annualCdiBps: 1415,
                cdiPercentBps,
                irRateBps: 2250,
                netAnnualRateBps: 1097,
                projectedNextMonthYieldCents: 4_560,
                projected12MonthsYieldCents: proj12m,
                progressBps: null,
                requiredMonthlyContributionCents: null,
              }
            : null,
        archivedAt: null,
        version: 2,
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
    reservations: [],
  };
}

const UNCOVERED_BILL_TX = {
  id: UNCOVERED_TX_ID,
  kind: 'expense',
  direction: 'out',
  scope: 'personal',
  status: 'pending',
  amountCents: 10_000,
  description: 'Conta de Luz',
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
  reservedAmountCents: 7_000,
  coverageStatus: 'partially_reserved',
  version: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const FULLY_RESERVED_BILL_TX = {
  ...UNCOVERED_BILL_TX,
  id: FULLY_RESERVED_TX_ID,
  description: 'Aluguel Coberto',
  amountCents: 350_000,
  reservedAmountCents: 350_000,
  coverageStatus: 'reserved',
};

const CARDS_FIXTURE = {
  cards: [
    {
      id: CARD_ID,
      name: 'Nubank Ultravioleta',
      limitCents: 1_500_000,
      usedLimitCents: 200_000,
      availableLimitCents: 1_300_000,
      closingDay: 5,
      dueDay: 12,
      defaultAccountId: OP_ACC_ID,
      archivedAt: null,
      openInvoicesCount: 1,
      currentInvoice: {
        id: INVOICE_ID,
        creditCardId: CARD_ID,
        billingMonth: '2026-12',
        closingDate: '2026-12-05',
        dueDate: '2026-12-31',
        status: 'open',
        grossExpensesCents: 200_000,
        refundsCents: 0,
        netTotalCents: 200_000,
        paidTotalCents: 0,
        remainingCents: 200_000,
        reservedCents: 150_000,
        uncoveredCents: 50_000,
        coverageStatus: 'partially_reserved',
        version: 1,
      },
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: CARD_NO_INVOICE_ID,
      name: 'Cartão Sem Fatura',
      limitCents: 500_000,
      usedLimitCents: 0,
      availableLimitCents: 500_000,
      closingDay: 10,
      dueDay: 17,
      defaultAccountId: OP_ACC_ID,
      archivedAt: null,
      openInvoicesCount: 0,
      currentInvoice: {
        id: null,
        creditCardId: CARD_NO_INVOICE_ID,
        billingMonth: '2026-12',
        closingDate: '2026-12-10',
        dueDate: '2026-12-17',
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
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWallet() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    queries: { retry: false },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <WalletPage onNavigate={vi.fn()} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CR-010 — Rendimento opcional (% CDI) e destino atômico na Caixinha de Contas', () => {
  it('oculta ruído de CDI/rendimento quando bills_pocket não possui CDI nem rendimentos e exibe métricas quando configurados', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(makeWalletFixture({ billsCdiPercentBps: null, billsTotalYieldCents: 0 }), 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view1 = renderWallet();
    const billsCard = await screen.findByLabelText('Caixinha de Contas');

    expect(within(billsCard).queryByText(/Dinheiro separado para contas futuras/i)).not.toBeInTheDocument();
    expect(within(billsCard).queryByText(/% CDI/i)).not.toBeInTheDocument();
    expect(within(billsCard).queryByText(/Rendimento acumulado/i)).not.toBeInTheDocument();
    expect(within(billsCard).queryByText(/Projeção líquida/i)).not.toBeInTheDocument();
    expect(within(billsCard).getByRole('button', { name: 'Lançar rendimento' })).toBeInTheDocument();
    await expectNoA11yViolations(view1.container);

    cleanup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(
          makeWalletFixture({
            billsCdiPercentBps: 10000,
            billsTotalYieldCents: 4_250,
            billsProjection12mCents: 54_800,
          }),
          200,
        );
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view2 = renderWallet();
    const billsCardWithCdi = await screen.findByLabelText('Caixinha de Contas');
    expect(within(billsCardWithCdi).getByText('100% CDI')).toBeInTheDocument();
    expect(within(billsCardWithCdi).getByText('Rendimento acumulado')).toBeInTheDocument();
    expect(within(billsCardWithCdi).getByText('+R$ 42,50')).toBeInTheDocument();
    expect(within(billsCardWithCdi).getByText('Projeção líquida (12m)')).toBeInTheDocument();
    expect(within(billsCardWithCdi).getByText('+R$ 548,00')).toBeInTheDocument();
    await expectNoA11yViolations(view2.container);
  });

  it('AccountFormSheet expõe % do CDI (opcional) vazio por padrão em bills_pocket sem campos de meta e preserva default 100% em goal_pocket', async () => {
    const createdPayloads: Array<Record<string, unknown>> = [];
    const updatedPayloads: Array<Record<string, unknown>> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(
          makeWalletFixture({ billsCdiPercentBps: 10000, billsTotalYieldCents: 0 }),
          200,
        );
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [], nextCursor: null }, 200);
      }
      if (url.endsWith('/api/v1/accounts') && init?.method === 'POST') {
        createdPayloads.push(JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
        return jsonResponse({ id: '99999999-9999-4999-8999-999999999999' }, 201);
      }
      if (url.includes(`/api/v1/accounts/${BILLS_POCKET_ID}`) && init?.method === 'PATCH') {
        updatedPayloads.push(JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
        return jsonResponse({ id: BILLS_POCKET_ID }, 200);
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet();
    const user = userEvent.setup();

    // 1. Criar bills_pocket sem preencher % do CDI -> envia cdiPercentBps: null
    await user.click(await screen.findByRole('button', { name: 'Nova' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/Nome/i), 'Caixinha Contas 2');
    await user.click(within(dialog).getByRole('combobox', { name: 'Tipo' }));
    await user.click(await screen.findByRole('option', { name: 'Caixinha de Contas' }));

    const cdiInput = within(dialog).getByLabelText('% do CDI (opcional)');
    expect(cdiInput).toHaveValue('');
    expect(within(dialog).queryByLabelText(/Valor da meta/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Data alvo/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Meta de cobertura/i)).not.toBeInTheDocument();

    // Verifica que trocar para Caixinha de Meta restaura default '100' e volta para '' em bills_pocket
    await user.click(within(dialog).getByRole('combobox', { name: 'Tipo' }));
    await user.click(await screen.findByRole('option', { name: 'Caixinha de Meta' }));
    expect(within(dialog).getByLabelText('% do CDI')).toHaveValue('100');
    expect(within(dialog).getByLabelText(/Valor da meta/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('combobox', { name: 'Tipo' }));
    await user.click(await screen.findByRole('option', { name: 'Caixinha de Contas' }));
    expect(within(dialog).getByLabelText('% do CDI (opcional)')).toHaveValue('');

    await expectNoA11yViolations(view.container);

    await user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0]).toMatchObject({
      name: 'Caixinha Contas 2',
      role: 'bills_pocket',
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
    });

    // 2. Editar bills_pocket existente (100% CDI) limpando o campo -> envia cdiPercentBps: null
    const billsCard = await screen.findByLabelText('Caixinha de Contas');
    await user.click(within(billsCard).getByRole('button', { name: 'Gerenciar' }));
    const actionsDialog = await screen.findByRole('dialog');
    expect(within(actionsDialog).getByRole('button', { name: 'Lançar rendimento' })).toBeInTheDocument();
    await user.click(within(actionsDialog).getByRole('button', { name: 'Editar detalhes' }));

    const editDialog = await screen.findByRole('dialog');
    const editCdiInput = within(editDialog).getByLabelText('% do CDI (opcional)');
    expect(editCdiInput).toHaveValue('100');
    await user.clear(editCdiInput);
    await user.click(within(editDialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(updatedPayloads).toHaveLength(1);
    });
    expect(updatedPayloads[0]).toMatchObject({
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
    });
  });

  it('YieldSheet em bills_pocket executa os 3 destinos (keep_in_pocket, transfer com Saldo no banco e apply_reservation com excedente e fatura)', async () => {
    const yieldPayloads: Array<{ body: Record<string, unknown>; idempotencyKey: string | null }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(makeWalletFixture({ billsCdiPercentBps: 10000 }), 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse(
          { transactions: [UNCOVERED_BILL_TX, FULLY_RESERVED_BILL_TX], nextCursor: null },
          200,
        );
      }
      if (url.includes('/api/v1/cards')) {
        return jsonResponse(CARDS_FIXTURE, 200);
      }
      if (url.includes(`/api/v1/accounts/${BILLS_POCKET_ID}/yield`) && init?.method === 'POST') {
        const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        const headers = init.headers as Record<string, string> | undefined;
        yieldPayloads.push({
          body,
          idempotencyKey: headers?.['Idempotency-Key'] ?? null,
        });
        const dest = body.destination as Record<string, unknown> | undefined;
        const yieldCents =
          body.mode === 'bank_balance'
            ? Number(body.valueCents) - 500_000
            : Number(body.valueCents);
        return jsonResponse(
          {
            accountId: BILLS_POCKET_ID,
            previousBalanceCents: 500_000,
            yieldCents,
            newBalanceCents:
              dest?.type === 'transfer' ? 500_000 : 500_000 + yieldCents,
            transaction: { id: 'tx-yield-1' },
            destinationType: dest?.type ?? 'keep_in_pocket',
            pocketFreeBalanceCents: 150_000 + yieldCents,
            transfer:
              dest?.type === 'transfer'
                ? {
                    transferGroupId: 'tg-1',
                    destinationAccountId: dest.destinationAccountId,
                    outTransaction: { id: 'tx-out' },
                    inTransaction: { id: 'tx-in' },
                  }
                : null,
            reservation:
              dest?.type === 'apply_reservation'
                ? {
                    reservation: { id: 'res-1' },
                    appliedCents: Math.min(yieldCents, dest.invoiceId ? 50_000 : 3_000),
                    unallocatedRemainderCents: Math.max(
                      0,
                      yieldCents - (dest.invoiceId ? 50_000 : 3_000),
                    ),
                    targetCoverageStatus: 'reserved',
                    targetReservedTotalCents: 10_000,
                  }
                : null,
          },
          201,
        );
      }
      return jsonResponse({}, 404);
    });

    const view = renderWallet();
    const user = userEvent.setup();
    const billsCard = await screen.findByLabelText('Caixinha de Contas');

    // Fluxo A: keep_in_pocket (padrão)
    await user.click(within(billsCard).getByRole('button', { name: 'Lançar rendimento' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('combobox', { name: 'Destino do rendimento' })).toHaveTextContent(
      'Manter na caixinha',
    );
    await user.click(within(dialog).getByLabelText('Valor líquido rendido'));
    await user.keyboard('2500');
    await expectNoA11yViolations(view.container);
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));

    await waitFor(() => {
      expect(yieldPayloads).toHaveLength(1);
    });
    expect(yieldPayloads[0]?.idempotencyKey).toBeTruthy();
    expect(yieldPayloads[0]?.body).toMatchObject({
      mode: 'yield_amount',
      valueCents: 2_500,
      destination: { type: 'keep_in_pocket' },
    });

    // Fluxo B: transfer + Saldo no banco (com resumo explícito)
    await user.click(within(billsCard).getByRole('button', { name: 'Lançar rendimento' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Saldo no banco' }));

    // Saldo atual = 500_000 -> apagar 1 dígito (50_000 < 500_000) dispara trava inline
    const bankInput = within(dialog).getByLabelText('Saldo atual no banco');
    await user.click(bankInput);
    await user.keyboard('{Backspace}');
    expect(within(dialog).getByText(/menor que o saldo atual da caixinha/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Registrar' })).toBeDisabled();

    // Agora de 50_000 apaga 3 dígitos (50) e digita 5000 -> 505_000 (R$ 5.050,00 => rendimento +R$ 50,00)
    await user.keyboard('{Backspace}{Backspace}{Backspace}5000');

    await user.click(within(dialog).getByRole('combobox', { name: 'Destino do rendimento' }));
    await user.click(await screen.findByRole('option', { name: 'Enviar para outra conta' }));

    expect(within(dialog).getByRole('combobox', { name: 'Conta de destino' })).toHaveTextContent(
      'Itaú Conta',
    );
    expect(
      within(dialog).getByText(/registrado na Caixinha e transferido para/i),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => {
      expect(yieldPayloads).toHaveLength(2);
    });
    expect(yieldPayloads[1]?.body).toMatchObject({
      mode: 'bank_balance',
      valueCents: 505_000,
      destination: {
        type: 'transfer',
        destinationAccountId: OP_ACC_ID,
      },
    });

    // Fluxo C: apply_reservation em despesa com excedente (R$ 50,00 sobre falta de R$ 30,00)
    await user.click(within(billsCard).getByRole('button', { name: 'Lançar rendimento' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByLabelText('Valor líquido rendido'));
    await user.keyboard('5000');

    await user.click(within(dialog).getByRole('combobox', { name: 'Destino do rendimento' }));
    await user.click(await screen.findByRole('option', { name: 'Aplicar em reserva' }));

    const targetSelect = await within(dialog).findByRole('combobox', { name: 'Despesa ou fatura' });
    expect(targetSelect).toHaveTextContent(/Conta de Luz/i);
    expect(targetSelect.textContent).toContain('Falta\u00A0R$\u00A030,00');
    expect(targetSelect.textContent).not.toContain('R$ 30,00');

    // Exibe divisão Reservado: R$ 30,00 e Excedente livre na caixinha: R$ 20,00
    expect(within(dialog).getByText('Reservado')).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 30,00')).toBeInTheDocument();
    expect(within(dialog).getByText('Excedente livre na caixinha')).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 20,00')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => {
      expect(yieldPayloads).toHaveLength(3);
    });
    expect(yieldPayloads[2]?.body).toMatchObject({
      mode: 'yield_amount',
      valueCents: 5_000,
      destination: {
        type: 'apply_reservation',
        transactionId: UNCOVERED_TX_ID,
      },
    });

    // Fluxo D: apply_reservation em fatura descoberta (filtrando cartão sem fatura)
    await user.click(within(billsCard).getByRole('button', { name: 'Lançar rendimento' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByLabelText('Valor líquido rendido'));
    await user.keyboard('1500');

    await user.click(within(dialog).getByRole('combobox', { name: 'Destino do rendimento' }));
    await user.click(await screen.findByRole('option', { name: 'Aplicar em reserva' }));

    await user.click(within(dialog).getByRole('combobox', { name: 'Despesa ou fatura' }));
    expect(screen.queryByRole('option', { name: /Cartão Sem Fatura/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Aluguel Coberto/i })).not.toBeInTheDocument();
    const invoiceOption = await screen.findByRole('option', {
      name: /Fatura Nubank Ultravioleta/i,
    });
    expect(invoiceOption.textContent).toContain('Falta\u00A0R$\u00A0500,00');
    expect(invoiceOption.textContent).not.toContain('R$ 500,00');
    await user.click(invoiceOption);

    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => {
      expect(yieldPayloads).toHaveLength(4);
    });
    expect(yieldPayloads[3]?.body).toMatchObject({
      mode: 'yield_amount',
      valueCents: 1_500,
      destination: {
        type: 'apply_reservation',
        invoiceId: INVOICE_ID,
      },
    });
  });

  it('exibe estado vazio claro e desabilita Registrar quando apply_reservation não encontra pendências/faturas descobertas', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(makeWalletFixture(), 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [FULLY_RESERVED_BILL_TX], nextCursor: null }, 200);
      }
      if (url.includes('/api/v1/cards')) {
        return jsonResponse({ cards: [] }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderWallet();
    const user = userEvent.setup();
    const billsCard = await screen.findByLabelText('Caixinha de Contas');

    await user.click(within(billsCard).getByRole('button', { name: 'Lançar rendimento' }));
    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('combobox', { name: 'Destino do rendimento' }));
    await user.click(await screen.findByRole('option', { name: 'Aplicar em reserva' }));

    expect(
      await within(dialog).findByText(
        'Nenhuma despesa pendente ou fatura descoberta disponível para reservar.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Registrar' })).toBeDisabled();
  });

  it('preserva YieldSheet em goal_pocket sem seletor de destino e sem enviar destination', async () => {
    let sentBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/wallet')) {
        return jsonResponse(makeWalletFixture(), 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: [UNCOVERED_BILL_TX], nextCursor: null }, 200);
      }
      if (url.includes(`/api/v1/accounts/${GOAL_ID}/yield`) && init?.method === 'POST') {
        sentBody = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        return jsonResponse(
          {
            accountId: GOAL_ID,
            previousBalanceCents: 1_800_000,
            yieldCents: 3_000,
            newBalanceCents: 1_803_000,
            transaction: { id: 'tx-goal-yield' },
            destinationType: 'keep_in_pocket',
            pocketFreeBalanceCents: null,
            transfer: null,
            reservation: null,
          },
          201,
        );
      }
      return jsonResponse({}, 404);
    });

    renderWallet();
    const user = userEvent.setup();

    await user.click(await screen.findByText('Viagem Japão'));
    await user.click(await screen.findByRole('button', { name: 'Lançar rendimento' }));
    const dialog = await screen.findByRole('dialog');

    expect(
      within(dialog).queryByRole('combobox', { name: 'Destino do rendimento' }),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByLabelText('Valor líquido rendido'));
    await user.keyboard('3000');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));

    await waitFor(() => {
      expect(sentBody).not.toBeNull();
    });
    expect(sentBody).not.toHaveProperty('destination');
  });
});
