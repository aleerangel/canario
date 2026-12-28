import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WrappedResponseDto } from '@domain/contracts/wrapped';
import { WrappedPage } from '@web/features/wrapped/wrapped-page';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { expectNoA11yViolations } from '../ui/a11y';

const WRAPPED_WITH_COMMERCIAL: WrappedResponseDto = {
  month: '2026-09',
  previousMonth: '2026-08',
  hasData: true,
  summary: {
    incomeCents: 1_610_000,
    expenseCents: 920_000,
    balanceCents: 690_000,
    savingsRateBps: 4286,
    previousIncomeCents: 1_500_000,
    previousExpenseCents: 900_000,
    previousBalanceCents: 600_000,
    incomeChangeBps: 733,
    expenseChangeBps: 222,
  },
  topExpenseCategories: [
    {
      categoryId: '11111111-1111-4111-8111-111111111111',
      name: 'Moradia',
      colorToken: null,
      amountCents: 377_000,
      shareBps: 4098,
    },
    {
      categoryId: '22222222-2222-4222-8222-222222222222',
      name: 'Alimentação',
      colorToken: null,
      amountCents: 184_000,
      shareBps: 2000,
    },
    {
      categoryId: '33333333-3333-4333-8333-333333333333',
      name: 'Transporte',
      colorToken: null,
      amountCents: 91_000,
      shareBps: 989,
    },
  ],
  largestExpense: {
    transactionId: '44444444-4444-4444-8444-444444444444',
    description: 'Aluguel Apartamento',
    amountCents: 185_000,
    paidDate: '2026-09-05',
    categoryName: 'Moradia',
    scope: 'personal',
  },
  pocketsSaved: {
    totalSavedCents: 225_000,
    transfersNetCents: 200_000,
    yieldCents: 25_000,
    byPocket: [
      {
        accountId: '55555555-5555-4555-8555-555555555555',
        name: 'Reserva de Emergência',
        role: 'emergency_reserve',
        savedCents: 150_000,
        transfersNetCents: 130_000,
        yieldCents: 20_000,
      },
    ],
  },
  commercial: {
    revenueCents: 412_000,
    expensesCents: 141_000,
    netProfitCents: 271_000,
    commercialShareBps: 2559,
    salesCount: 6,
    topClient: {
      clientId: '66666666-6666-4666-8666-666666666666',
      name: 'João Silva',
      receivedCents: 135_000,
      salesCount: 2,
    },
  },
  generatedAt: '2026-10-01T12:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWrapped(props: { initialMonth?: string; onNavigate?: (p: string) => void } = {}) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <WrappedPage initialMonth={props.initialMonth ?? '2026-09'} onNavigate={props.onNavigate} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Tela /retrospectiva — Deck Wrapped imersivo, navegação teclado/clique e estados (UX-SCR-006 / DS-COMP-006)', () => {
  it('exibe os 4 cards com modo comercial ativo, navega por botões e teclado e passa axe-core', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(WRAPPED_WITH_COMMERCIAL, 200),
    );

    const { container } = renderWrapped({ onNavigate });

    // Slide 1 — Resumo
    expect(await screen.findByText('42,9%')).toBeInTheDocument();
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();

    await expectNoA11yViolations(container);

    // Avança com botão Próximo para Slide 2 — Top Categorias
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('1. Moradia')).toBeInTheDocument();
    expect(screen.getByText('Aluguel Apartamento')).toBeInTheDocument();
    expect(screen.getByText('2 / 4')).toBeInTheDocument();

    // Avança com ArrowRight para Slide 3 — Patrimônio & Caixinhas
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByText('Reserva de Emergência')).toBeInTheDocument();
    expect(screen.getByText('3 / 4')).toBeInTheDocument();

    // Avança com ArrowRight para Slide 4 — Destaque Comercial
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByText('Destaque Comercial')).toBeInTheDocument();
    expect(screen.getByText('João Silva')).toBeInTheDocument();
    expect(screen.getByText('4 / 4')).toBeInTheDocument();

    // Volta com ArrowLeft para Slide 3
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(await screen.findByText('3 / 4')).toBeInTheDocument();

    // Avança novamente e clica em Concluir
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await user.click(await screen.findByRole('button', { name: 'Concluir' }));
    expect(onNavigate).toHaveBeenCalledWith('/painel');
  });

  it('oculta o 4º slide comercial quando commercial === null', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ ...WRAPPED_WITH_COMMERCIAL, commercial: null }, 200),
    );

    renderWrapped();

    expect(await screen.findByText('1 / 3')).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });

  it('exibe estado vazio quando hasData=false e estado de erro com Tentar novamente', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(
        {
          ...WRAPPED_WITH_COMMERCIAL,
          hasData: false,
        },
        200,
      ),
    );

    renderWrapped({ onNavigate });

    expect(
      await screen.findByRole('heading', { name: 'Sem movimentações neste mês' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar ao Painel' }));
    expect(onNavigate).toHaveBeenCalledWith('/painel');

    cleanup();

    let attempts = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) {
        return jsonResponse(
          {
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Erro temporário.',
              stateMutated: false,
            },
          },
          500,
        );
      }
      return jsonResponse(WRAPPED_WITH_COMMERCIAL, 200);
    });

    renderWrapped();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nenhum saldo foi alterado',
    );
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    await waitFor(() => {
      expect(screen.getByText('42,9%')).toBeInTheDocument();
    });
  });
});
