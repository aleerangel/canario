import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import {
  ReservationSheet,
  type ReservationSheetProps,
} from '@web/features/transactions/reservation-sheet';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { expectNoA11yViolations } from '../ui/a11y';

const BILLS_POCKET_ID = '22222222-2222-4222-8222-222222222222';
const TX_ID = '55555555-5555-4555-8555-555555555555';
const INVOICE_ID = '77777777-7777-4777-8777-777777777771';
const RESERVATION_ID = '66666666-6666-4666-8666-666666666661';

function makeBillsPocket(overrides: Partial<AccountSummaryDto> = {}): AccountSummaryDto {
  return {
    id: BILLS_POCKET_ID,
    name: 'Caixinha de Contas',
    role: 'bills_pocket',
    initialBalanceCents: 37_360,
    currentBalanceCents: 37_360,
    reservedTotalCents: 34_860,
    freeBalanceCents: 2_500,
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
    ...overrides,
  };
}

function renderReservationSheet(props: ReservationSheetProps) {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ReservationSheet {...props} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('ReservationSheet (CR-018)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('exibe Já reservado, Falta reservar e Livre na Caixinha sem SegmentedControl para item sem reserva e permite Usar livre', async () => {
    const user = userEvent.setup();
    const postCalls: Array<{ url: string; body: unknown }> = [];
    const onOpenChange = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes('/api/v1/reservations') && method === 'POST') {
        postCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(
          JSON.stringify({
            reservation: { id: RESERVATION_ID, reservedAmountCents: 2_500, version: 1 },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderReservationSheet({
      open: true,
      onOpenChange,
      target: {
        transactionId: TX_ID,
        description: 'Energia Enel',
        amountCents: 50_000,
        currentReservedCents: 0,
        reservationId: null,
        reservationVersion: null,
      },
      billsPocket: makeBillsPocket({ freeBalanceCents: 2_500, reservedTotalCents: 0 }),
    });

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Reservar na Caixinha de Contas' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Já reservado')).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 0,00')).toBeInTheDocument();
    expect(within(dialog).getByText('Falta reservar')).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 500,00')).toBeInTheDocument();
    expect(within(dialog).getByText('Livre na Caixinha')).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 25,00')).toBeInTheDocument();

    expect(
      within(dialog).queryByRole('radiogroup', { name: 'Modo de ajuste da reserva' }),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Usar livre (R$ 25,00)' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar reserva' }));

    await waitFor(() => {
      expect(postCalls).toHaveLength(1);
    });
    expect(postCalls[0]?.body).toEqual({
      billsPocketAccountId: BILLS_POCKET_ID,
      transactionId: TX_ID,
      reservedAmountCents: 2_500,
    });
  });

  it('abre item parcialmente reservado no modo Adicionar com pré-visualização, atalho + Livre e envia PATCH com soma exata', async () => {
    const user = userEvent.setup();
    const patchCalls: Array<{ url: string; body: unknown }> = [];
    const onOpenChange = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes(`/api/v1/reservations/${RESERVATION_ID}`) && method === 'PATCH') {
        patchCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(
          JSON.stringify({
            reservation: { id: RESERVATION_ID, reservedAmountCents: 37_360, version: 5 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const { container } = renderReservationSheet({
      open: true,
      onOpenChange,
      target: {
        invoiceId: INVOICE_ID,
        description: 'Fatura Nubank (2026-12)',
        amountCents: 50_000,
        currentReservedCents: 34_860,
        reservationId: RESERVATION_ID,
        reservationVersion: 4,
      },
      billsPocket: makeBillsPocket({ freeBalanceCents: 2_500 }),
    });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Ajustar reserva' })).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 348,60')).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 151,40')).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 25,00')).toBeInTheDocument();

    const addRadio = within(dialog).getByRole('radio', { name: 'Adicionar' });
    expect(addRadio).toHaveAttribute('aria-checked', 'true');

    const input = within(dialog).getByLabelText('Valor a adicionar à reserva') as HTMLInputElement;
    expect(input.value).toBe('0,00');

    await expectNoA11yViolations(container);

    await user.click(within(dialog).getByRole('button', { name: '+ Livre (R$ 25,00)' }));
    expect(input.value).toBe('25,00');

    expect(within(dialog).getByText(/Novo total reservado:/i)).toBeInTheDocument();
    expect(within(dialog).getByText('R$ 373,60')).toBeInTheDocument();
    expect(within(dialog).getByText('Faltará R$ 126,40')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Adicionar à reserva' }));

    await waitFor(() => {
      expect(patchCalls).toHaveLength(1);
    });
    expect(patchCalls[0]?.body).toEqual({
      reservedAmountCents: 37_360,
      expectedVersion: 4,
    });
  });

  it('exibe atalho Completar quando saldo livre cobre o restante e pré-visualiza 100% reservada', async () => {
    const user = userEvent.setup();

    renderReservationSheet({
      open: true,
      onOpenChange: vi.fn(),
      target: {
        invoiceId: INVOICE_ID,
        description: 'Fatura Itaú (2026-12)',
        amountCents: 50_000,
        currentReservedCents: 34_860,
        reservationId: RESERVATION_ID,
        reservationVersion: 2,
      },
      billsPocket: makeBillsPocket({ freeBalanceCents: 30_000 }),
    });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: /\+ Livre/i })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Completar (R$ 151,40)' }));
    expect(within(dialog).getByText('R$ 500,00')).toBeInTheDocument();
    expect(within(dialog).getByText('100% reservada')).toBeInTheDocument();
  });

  it('valida adição R$ 0,00, excesso sobre Falta reservar e excesso sobre Livre na Caixinha com atalho para Caixinha', async () => {
    const user = userEvent.setup();
    const onNavigateToBillsPocket = vi.fn();
    const onOpenChange = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    renderReservationSheet({
      open: true,
      onOpenChange,
      onNavigateToBillsPocket,
      target: {
        transactionId: TX_ID,
        description: 'Aluguel',
        amountCents: 50_000,
        currentReservedCents: 34_860,
        reservationId: RESERVATION_ID,
        reservationVersion: 4,
      },
      billsPocket: makeBillsPocket({ freeBalanceCents: 2_500 }),
    });

    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText('Valor a adicionar à reserva');

    // 1) Adição === 0,00
    await user.click(within(dialog).getByRole('button', { name: 'Adicionar à reserva' }));
    expect(
      within(dialog).getByText(
        'Informe um valor maior que R$ 0,00 para adicionar à reserva, ou alterne para Definir total.',
      ),
    ).toBeInTheDocument();

    // 2) Adição > Falta reservar (200,00 > 151,40) -> prioriza teto da conta/fatura
    await user.click(input);
    await user.keyboard('20000');
    await user.click(within(dialog).getByRole('button', { name: 'Adicionar à reserva' }));
    expect(
      within(dialog).getByText(
        'O valor a adicionar ultrapassa o que falta reservar (R$ 151,40).',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Gerenciar reservas na Caixinha de Contas' }),
    ).not.toBeInTheDocument();

    // 3) Adição > Livre na Caixinha (50,00 > 25,00, mas <= 151,40)
    await user.click(input);
    await user.keyboard('{Delete}5000');
    await user.click(within(dialog).getByRole('button', { name: 'Adicionar à reserva' }));
    expect(
      within(dialog).getByText(
        /Saldo livre insuficiente na Caixinha de Contas \(livre: R\$ 25,00\)/i,
      ),
    ).toBeInTheDocument();

    const manageButton = within(dialog).getByRole('button', {
      name: 'Gerenciar reservas na Caixinha de Contas',
    });
    await user.click(manageButton);
    expect(onNavigateToBillsPocket).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('alterna entre Adicionar e Definir total limpando erro e permite Desreservar em 2 passos', async () => {
    const user = userEvent.setup();
    const deleteCalls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes(`/api/v1/reservations/${RESERVATION_ID}`) && method === 'DELETE') {
        deleteCalls.push(url);
        return new Response(JSON.stringify({ deleted: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderReservationSheet({
      open: true,
      onOpenChange: vi.fn(),
      target: {
        transactionId: TX_ID,
        description: 'Internet Fibra',
        amountCents: 50_000,
        currentReservedCents: 34_860,
        reservationId: RESERVATION_ID,
        reservationVersion: 4,
      },
      billsPocket: makeBillsPocket({ freeBalanceCents: 2_500 }),
    });

    const dialog = await screen.findByRole('dialog');

    // Dispara erro de valor 0 no modo Adicionar
    await user.click(within(dialog).getByRole('button', { name: 'Adicionar à reserva' }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();

    // Alterna para Definir total -> limpa erro e restaura 348,60
    await user.click(within(dialog).getByRole('radio', { name: 'Definir total' }));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    const totalInput = within(dialog).getByLabelText(
      'Valor reservado para esta conta',
    ) as HTMLInputElement;
    expect(totalInput.value).toBe('348,60');

    // Volta para Adicionar e clica em Desreservar -> alterna para Definir total com 0,00
    await user.click(within(dialog).getByRole('radio', { name: 'Adicionar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Desreservar' }));
    expect(
      within(dialog).getByRole('radio', { name: 'Definir total' }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(within(dialog).getByText(/Reserva será removida/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Remover reserva' }));
    await waitFor(() => {
      expect(deleteCalls).toHaveLength(1);
    });
    expect(deleteCalls[0]).toContain('expectedVersion=4');
  });

  it('abre item 100% reservado diretamente em Definir total sem SegmentedControl e com Falta reservar R$ 0,00 positivo', async () => {
    renderReservationSheet({
      open: true,
      onOpenChange: vi.fn(),
      target: {
        transactionId: TX_ID,
        description: 'Aluguel',
        amountCents: 50_000,
        currentReservedCents: 50_000,
        reservationId: RESERVATION_ID,
        reservationVersion: 3,
      },
      billsPocket: makeBillsPocket({ freeBalanceCents: 10_000 }),
    });

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).queryByRole('radiogroup', { name: 'Modo de ajuste da reserva' }),
    ).not.toBeInTheDocument();

    const remainingValue = within(dialog).getByText('R$ 0,00');
    expect(remainingValue).toHaveClass('text-semantic-positive');
    expect(within(dialog).getByRole('button', { name: 'Desreservar' })).toBeInTheDocument();
  });

  it('resolve reservationId e reservationVersion sob demanda quando aberto via Painel/Extrato sem metadados de reserva', async () => {
    const user = userEvent.setup();
    const patchCalls: Array<{ url: string; body: unknown }> = [];
    const postCalls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v1/wallet') && method === 'GET') {
        return new Response(
          JSON.stringify({
            patrimony: {
              totalCents: 100_000,
              byRole: {
                operationalCents: 50_000,
                billsPocketCents: 50_000,
                goalPocketCents: 0,
                emergencyReserveCents: 0,
              },
              evolution: [],
            },
            cdi: { annualRateBps: 1415, referenceDate: '2026-12-27', isFallback: false },
            emergencyReserve: {
              totalBalanceCents: 0,
              averageMonthlyCostCents: null,
              costSource: 'none',
              coverageMonths: null,
            },
            accounts: [makeBillsPocket({ freeBalanceCents: 5_000 })],
            reservations: [
              {
                id: RESERVATION_ID,
                billsPocketAccountId: BILLS_POCKET_ID,
                targetType: 'transaction',
                transactionId: TX_ID,
                invoiceId: null,
                description: 'Plano de Saúde',
                dueDate: '2026-12-20',
                targetAmountCents: 50_000,
                reservedAmountCents: 30_000,
                totalReservedCents: 30_000,
                uncoveredCents: 20_000,
                coverageStatus: 'partially_reserved',
                version: 7,
              },
            ],
            yields: {
              referenceMonth: '2026-12',
              referenceYear: 2026,
              realized: { monthCents: 0, yearCents: 0, byAccount: [] },
              projected: {
                nextMonthCents: 0,
                next12MonthsCents: 0,
                eligibleAccountsCount: 0,
                eligibleBalanceCents: 0,
                byAccount: [],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes(`/api/v1/reservations/${RESERVATION_ID}`) && method === 'PATCH') {
        patchCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(
          JSON.stringify({
            reservation: { id: RESERVATION_ID, reservedAmountCents: 35_000, version: 8 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/api/v1/reservations') && method === 'POST') {
        postCalls.push(url);
      }

      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderReservationSheet({
      open: true,
      onOpenChange: vi.fn(),
      target: {
        transactionId: TX_ID,
        description: 'Plano de Saúde',
        amountCents: 50_000,
        currentReservedCents: 30_000,
        reservationId: null,
        reservationVersion: null,
      },
      billsPocket: makeBillsPocket({ freeBalanceCents: 5_000 }),
    });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Ajustar reserva' })).toBeInTheDocument();

    // Aguarda resolução sob demanda do reservationId/version
    const addButton = await within(dialog).findByRole('button', {
      name: '+ Livre (R$ 50,00)',
    });
    await waitFor(() => {
      expect(addButton).not.toBeDisabled();
    });
    expect(within(dialog).getByRole('button', { name: 'Desreservar' })).toBeInTheDocument();

    await user.click(addButton);
    await user.click(within(dialog).getByRole('button', { name: 'Adicionar à reserva' }));

    await waitFor(() => {
      expect(patchCalls).toHaveLength(1);
    });
    expect(postCalls).toHaveLength(0);
    expect(patchCalls[0]?.body).toEqual({
      reservedAmountCents: 35_000,
      expectedVersion: 7,
    });
  });

  it('exibe alerta e desabilita ações quando billsPocket é null', async () => {
    renderReservationSheet({
      open: true,
      onOpenChange: vi.fn(),
      target: {
        transactionId: TX_ID,
        description: 'Água',
        amountCents: 10_000,
        currentReservedCents: 0,
      },
      billsPocket: null,
    });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      /Nenhuma Caixinha de Contas ativa encontrada/i,
    );
    expect(within(dialog).getByRole('button', { name: 'Confirmar reserva' })).toBeDisabled();
  });
});
