import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@domain/contracts/me';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '@domain/date';
import { ExtractPage } from '@web/features/extract/extract-page';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { expectNoA11yViolations } from '../ui/a11y';

const { generateExtractPdfMock } = vi.hoisted(() => ({
  generateExtractPdfMock: vi.fn(),
}));

vi.mock('@web/features/extract/export-extract-pdf', () => ({
  generateExtractPdf: generateExtractPdfMock,
}));

const USER_PROFILE: UserProfile = {
  id: '99999999-9999-4999-8999-999999999999',
  email: 'alexandre@gmail.com',
  name: 'Alexandre Rangel',
  businessModeEnabled: true,
  businessDisplayName: 'Estúdio Rangel',
  emergencyCostOverrideCents: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const OP_ACC_ID = '11111111-1111-4111-8111-111111111111';
const BILLS_POCKET_ID = '22222222-2222-4222-8222-222222222222';
const CAT_FOOD_ID = '33333333-3333-4333-8333-333333333333';
const TX_PAID_ID = '44444444-4444-4444-8444-444444444444';
const TX_PENDING_1_ID = '55555555-5555-4555-8555-555555555555';
const TX_PENDING_2_ID = '66666666-6666-4666-8666-666666666666';
const TX_INSTALLMENT_ID = '77777777-7777-4777-8777-777777777777';

const ACCOUNTS_FIXTURE = [
  {
    id: OP_ACC_ID,
    name: 'Itaú Conta',
    role: 'operational',
    initialBalanceCents: 500_000,
    currentBalanceCents: 500_000,
    reservedTotalCents: 0,
    freeBalanceCents: 500_000,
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
    id: CAT_FOOD_ID,
    name: 'Alimentação',
    type: 'expense',
    scope: 'personal',
    colorToken: null,
    icon: null,
    archivedAt: null,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
];

const TODAY_ISO = getTodayInSaoPaulo();
const PAID_DATE_ISO = addDaysToIsoDate(TODAY_ISO, -1);
const OVERDUE_DATE_ISO = addDaysToIsoDate(TODAY_ISO, -5);
const RESERVED_DATE_ISO = addDaysToIsoDate(TODAY_ISO, 2);
const INSTALLMENT_DATE_ISO = addDaysToIsoDate(TODAY_ISO, 1);

const TRANSACTIONS_FIXTURE = [
  {
    id: TX_PAID_ID,
    kind: 'expense',
    direction: 'out',
    scope: 'personal',
    status: 'paid',
    amountCents: 34_280,
    description: 'Supermercado Pão de Açúcar',
    notes: null,
    dueDate: PAID_DATE_ISO,
    paidDate: PAID_DATE_ISO,
    paidAt: `${PAID_DATE_ISO}T15:00:00.000Z`,
    effectiveDate: PAID_DATE_ISO,
    accountId: OP_ACC_ID,
    categoryId: CAT_FOOD_ID,
    transferGroupId: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    reservedAmountCents: 0,
    coverageStatus: 'unreserved',
    version: 1,
    createdAt: `${PAID_DATE_ISO}T10:00:00.000Z`,
    updatedAt: `${PAID_DATE_ISO}T10:00:00.000Z`,
  },
  {
    id: TX_PENDING_1_ID,
    kind: 'expense',
    direction: 'out',
    scope: 'personal',
    status: 'pending',
    amountCents: 185_000,
    description: 'Aluguel Apartamento',
    notes: null,
    dueDate: OVERDUE_DATE_ISO,
    paidDate: null,
    paidAt: null,
    effectiveDate: OVERDUE_DATE_ISO,
    accountId: OP_ACC_ID,
    categoryId: null,
    transferGroupId: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    reservedAmountCents: 0,
    coverageStatus: 'unreserved',
    version: 1,
    createdAt: `${OVERDUE_DATE_ISO}T10:00:00.000Z`,
    updatedAt: `${OVERDUE_DATE_ISO}T10:00:00.000Z`,
  },
  {
    id: TX_PENDING_2_ID,
    kind: 'expense',
    direction: 'out',
    scope: 'personal',
    status: 'pending',
    amountCents: 24_890,
    description: 'Energia Elétrica Enel',
    notes: null,
    dueDate: RESERVED_DATE_ISO,
    paidDate: null,
    paidAt: null,
    effectiveDate: RESERVED_DATE_ISO,
    accountId: OP_ACC_ID,
    categoryId: null,
    transferGroupId: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    reservedAmountCents: 24_890,
    coverageStatus: 'reserved',
    version: 1,
    createdAt: `${OVERDUE_DATE_ISO}T10:00:00.000Z`,
    updatedAt: `${OVERDUE_DATE_ISO}T10:00:00.000Z`,
  },
  {
    id: TX_INSTALLMENT_ID,
    kind: 'expense',
    direction: 'out',
    scope: 'personal',
    status: 'pending',
    amountCents: 15_000,
    description: 'Tênis Corrida',
    notes: null,
    dueDate: INSTALLMENT_DATE_ISO,
    paidDate: null,
    paidAt: null,
    effectiveDate: INSTALLMENT_DATE_ISO,
    accountId: OP_ACC_ID,
    categoryId: null,
    transferGroupId: null,
    installmentGroupId: '88888888-8888-4888-8888-888888888888',
    installmentNumber: 2,
    installmentTotal: 6,
    reservedAmountCents: 0,
    coverageStatus: 'unreserved',
    version: 1,
    createdAt: `${OVERDUE_DATE_ISO}T10:00:00.000Z`,
    updatedAt: `${OVERDUE_DATE_ISO}T10:00:00.000Z`,
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderExtract() {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ExtractPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  generateExtractPdfMock.mockReset();
  vi.restoreAllMocks();
});

describe('Tela /extrato, Ações em Lote e Fluxo Único de Lançamento (TransactionSheet)', () => {
  it('renderiza extrato com badges de pendências, paginação por cursor e passa axe-core', async () => {
    const requestedUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        if (url.includes('cursor=')) {
          return jsonResponse(
            {
              transactions: [
                {
                  ...TRANSACTIONS_FIXTURE[0],
                  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                  description: 'Padaria Bairro',
                },
              ],
              nextCursor: null,
            },
            200,
          );
        }
        return jsonResponse(
          {
            transactions: TRANSACTIONS_FIXTURE,
            nextCursor: '2026-12-20|55555555-5555-4555-8555-555555555555',
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    const view = renderExtract();

    expect(await screen.findByText('Supermercado Pão de Açúcar')).toBeInTheDocument();
    expect(screen.getByText('Aluguel Apartamento')).toBeInTheDocument();
    expect(screen.getByText('Atrasada')).toBeInTheDocument();
    expect(screen.getByText('Reservada')).toBeInTheDocument();

    // Paginação por cursor
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Padaria Bairro')).toBeInTheDocument();
    expect(requestedUrls.some((u) => u.includes('cursor='))).toBe(true);

    await expectNoA11yViolations(view.container);
  });

  it('ativa modo Selecionar pendentes, fixa BatchActionBar e executa Quitar lote com Idempotency-Key', async () => {
    let batchPayload: Record<string, unknown> | null = null;
    let idempotencyKey: string | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/transactions/batch')) {
        batchPayload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        const headers = init?.headers as Record<string, string> | undefined;
        idempotencyKey = headers?.['Idempotency-Key'] ?? null;
        return jsonResponse({ updatedCount: 1 }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        const onlyPending = url.includes('status=pending');
        const list = onlyPending
          ? TRANSACTIONS_FIXTURE.filter((tx) => tx.status === 'pending')
          : TRANSACTIONS_FIXTURE;
        return jsonResponse({ transactions: list, nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderExtract();
    const user = userEvent.setup();

    expect(await screen.findByText('Supermercado Pão de Açúcar')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Selecionar pendentes' }));

    // Consolidado some automaticamente no modo Selecionar pendentes
    await waitFor(() => {
      expect(screen.queryByText('Supermercado Pão de Açúcar')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Selecionar Aluguel Apartamento/i }));

    expect(screen.getByRole('region', { name: 'Ações em lote' })).toBeInTheDocument();
    expect(screen.getByText('1 selecionada')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Quitar lote' }));

    await waitFor(() => {
      expect(batchPayload).not.toBeNull();
    });
    expect(batchPayload).toMatchObject({
      action: 'settle',
      transactionIds: [TX_PENDING_1_ID],
    });
    expect(idempotencyKey).toBeTruthy();
  });

  it('abre TransactionSheet para criação com MoneyInput em centavos fixos e + Observação recolhido', async () => {
    let createdPayload: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/transactions') && init?.method === 'POST') {
        createdPayload = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        return jsonResponse({ transaction: TRANSACTIONS_FIXTURE[0] }, 201);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: TRANSACTIONS_FIXTURE, nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderExtract();
    const user = userEvent.setup();

    expect(await screen.findByText('Supermercado Pão de Açúcar')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Novo lançamento' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    // Campo de observação começa recolhido
    expect(screen.queryByLabelText('Observação')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '+ Observação' }));
    expect(screen.getByLabelText('Observação')).toBeInTheDocument();

    const moneyInput = screen.getByLabelText('Valor');
    await user.click(moneyInput);
    await user.keyboard('12550');

    await user.type(screen.getByLabelText(/Descrição/i), 'Almoço Executivo');
    await user.type(screen.getByLabelText('Observação'), 'Reunião cliente');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(createdPayload).not.toBeNull();
    });
    expect(createdPayload).toMatchObject({
      kind: 'expense',
      amountCents: 12550,
      description: 'Almoço Executivo',
      notes: 'Reunião cliente',
      accountId: OP_ACC_ID,
    });
  });

  it('oferece 3 opções explícitas na exclusão de parcelado e Escape sempre cancela sem efeito colateral', async () => {
    const deleteSpy = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (init?.method === 'DELETE') {
        deleteSpy(url);
        return jsonResponse({ deleted: true }, 200);
      }
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: TRANSACTIONS_FIXTURE, nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderExtract();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /Editar Tênis Corrida/i }));
    expect(await screen.findByRole('heading', { name: 'Editar lançamento' })).toBeInTheDocument();
    // Ações contextuais de pendência disponíveis
    expect(screen.getByRole('button', { name: 'Pagar agora' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reservar' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Excluir lançamento' }));
    expect(await screen.findByRole('heading', { name: 'Confirmar exclusão' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir só esta parcela' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir todas as parcelas' })).toBeInTheDocument();

    // Pressionar Escape cancela sem chamar DELETE
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Confirmar exclusão' })).not.toBeInTheDocument();
    });
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('exige hold-to-delete (1000 ms) no diálogo de exclusão: soltar antes cancela e segurar até 100% dispara DELETE 1 vez', async () => {
    const deleteCalls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (init?.method === 'DELETE') {
        deleteCalls.push(url);
        return jsonResponse(
          { deletedIds: [TRANSACTIONS_FIXTURE[1]?.id ?? 'tx-2'] },
          200,
        );
      }
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: TRANSACTIONS_FIXTURE, nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderExtract();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /Editar Tênis Corrida/i }));
    await user.click(await screen.findByRole('button', { name: 'Excluir lançamento' }));

    const deleteSingleBtn = await screen.findByRole('button', {
      name: 'Excluir só esta parcela',
    });

    // Soltar antes de 100% não dispara DELETE e reseta estado
    fireEvent.pointerDown(deleteSingleBtn, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'mouse',
    });
    expect(deleteSingleBtn).toHaveAttribute('data-state', 'holding');
    await new Promise((resolve) => setTimeout(resolve, 150));
    fireEvent.pointerUp(deleteSingleBtn, { pointerId: 1 });
    expect(deleteSingleBtn).toHaveAttribute('data-state', 'idle');
    expect(deleteCalls).toHaveLength(0);

    // Segurar até 100% dispara DELETE exatamente 1 vez com scope=single
    fireEvent.pointerDown(deleteSingleBtn, {
      button: 0,
      isPrimary: true,
      pointerId: 2,
      pointerType: 'mouse',
    });
    await new Promise((resolve) => setTimeout(resolve, 1080));
    fireEvent.pointerUp(deleteSingleBtn, { pointerId: 2 });

    await waitFor(() => {
      expect(deleteCalls).toHaveLength(1);
    });
    expect(deleteCalls[0]).toContain('scope=single');
  });

  it('bloqueia duplo clique síncrono no mesmo frame em TransactionSheet e reutiliza Idempotency-Key em retentativa', async () => {
    let postCount = 0;
    const idempotencyKeys: string[] = [];
    let releaseFirstRequest: () => void = () => {};
    let shouldFailFirst = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/transactions') && init?.method === 'POST') {
        postCount += 1;
        const headers = init.headers as Record<string, string> | undefined;
        if (headers?.['Idempotency-Key']) {
          idempotencyKeys.push(headers['Idempotency-Key']);
        }
        if (shouldFailFirst) {
          shouldFailFirst = false;
          await new Promise<void>((resolve) => {
            releaseFirstRequest = resolve;
          });
          return jsonResponse(
            {
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Timeout temporário. Nenhum saldo foi alterado.',
                stateMutated: false,
              },
            },
            500,
          );
        }
        return jsonResponse({ transaction: TRANSACTIONS_FIXTURE[0] }, 201);
      }
      if (url.includes('/api/v1/transactions')) {
        return jsonResponse({ transactions: TRANSACTIONS_FIXTURE, nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderExtract();
    const user = userEvent.setup();

    expect(await screen.findByText('Supermercado Pão de Açúcar')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Novo lançamento' }));

    const moneyInput = await screen.findByLabelText('Valor');
    await user.click(moneyInput);
    await user.keyboard('5000');
    await user.type(screen.getByLabelText(/Descrição/i), 'Café Especial');

    const saveBtn = screen.getByRole('button', { name: 'Salvar' });
    // Dois cliques síncronos no mesmo frame (< 50 ms)
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(postCount).toBe(1);
    });

    // Libera a primeira requisição com erro 500
    releaseFirstRequest();
    expect(await screen.findByText(/Timeout temporário/i)).toBeInTheDocument();

    // Retentativa no mesmo formulário deve reutilizar exatamente a mesma Idempotency-Key
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(postCount).toBe(2);
    });
    expect(idempotencyKeys).toHaveLength(2);
    expect(idempotencyKeys[0]).toBe(idempotencyKeys[1]);
  });

  it('bloqueia duplo clique síncrono no mesmo frame em Quitar lote (BatchActionBar)', async () => {
    let batchCalls = 0;
    let releaseBatch: () => void = () => {};

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/transactions/batch')) {
        batchCalls += 1;
        await new Promise<void>((resolve) => {
          releaseBatch = resolve;
        });
        return jsonResponse({ updatedCount: 1 }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        const onlyPending = url.includes('status=pending');
        const list = onlyPending
          ? TRANSACTIONS_FIXTURE.filter((tx) => tx.status === 'pending')
          : TRANSACTIONS_FIXTURE;
        return jsonResponse({ transactions: list, nextCursor: null }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderExtract();
    const user = userEvent.setup();

    expect(await screen.findByText('Supermercado Pão de Açúcar')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Selecionar pendentes' }));
    await user.click(await screen.findByRole('button', { name: /Selecionar Aluguel Apartamento/i }));

    const payBatchBtn = screen.getByRole('button', { name: 'Quitar lote' });
    fireEvent.click(payBatchBtn);
    fireEvent.click(payBatchBtn);

    await waitFor(() => {
      expect(batchCalls).toBe(1);
    });
    releaseBatch();
  });

  it('exibe imediatamente o summary oficial e contador "Exibindo X de N lançamentos" em meses com > 50 lançamentos (CR-007)', async () => {
    const page1Transactions = Array.from({ length: 50 }, (_, idx) => ({
      ...TRANSACTIONS_FIXTURE[0],
      id: `10000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      description: `Lançamento Página 1 #${idx + 1}`,
      amountCents: 1_000,
    }));
    const page2Transactions = Array.from({ length: 15 }, (_, idx) => ({
      ...TRANSACTIONS_FIXTURE[0],
      id: `20000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      description: `Lançamento Página 2 #${idx + 1}`,
      amountCents: 2_000,
    }));

    const officialSummary = {
      consolidated: {
        incomeCents: 458_596,
        expenseCents: 217_406,
        balanceCents: 241_190,
      },
      planned: {
        incomeCents: 500_000,
        expenseCents: 250_000,
        balanceCents: 250_000,
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/cards')) {
        return jsonResponse({ cards: [] }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        if (url.includes('cursor=')) {
          return jsonResponse(
            {
              transactions: page2Transactions,
              nextCursor: null,
              totalCount: 65,
              summary: officialSummary,
            },
            200,
          );
        }
        return jsonResponse(
          {
            transactions: page1Transactions,
            nextCursor: '2026-12-27|10000000-0000-4000-8000-000000000050',
            totalCount: 65,
            summary: officialSummary,
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    renderExtract();

    expect(await screen.findByText('Lançamento Página 1 #1')).toBeInTheDocument();
    // Contador parcial antes de clicar em "Carregar mais"
    expect(screen.getByText('Exibindo 50 de 65 lançamentos')).toBeInTheDocument();

    // Card de resumo exibe imediatamente os totais completos vindos do servidor
    const summaryCard = screen.getByLabelText('Resumo do extrato filtrado');
    expect(summaryCard).toHaveTextContent('R$ 4.585,96');
    expect(summaryCard).toHaveTextContent('R$ 2.174,06');
    expect(summaryCard).toHaveTextContent('R$ 2.411,90');
    expect(summaryCard).toHaveTextContent('Prev. R$ 5.000,00');
    expect(summaryCard).toHaveTextContent('Prev. R$ 2.500,00');

    // Após carregar todas as páginas, contador exibe apenas o total completo
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Lançamento Página 2 #15')).toBeInTheDocument();
    expect(screen.getByText('65 lançamentos')).toBeInTheDocument();
  });

  it('pagina automaticamente todas as páginas ao exportar PDF e entrega 100% dos lançamentos + summary oficial (CR-007)', async () => {
    const page1Transactions = Array.from({ length: 50 }, (_, idx) => ({
      ...TRANSACTIONS_FIXTURE[0],
      id: `30000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      description: `PDF Pg1 #${idx + 1}`,
      amountCents: 1_000,
    }));
    const page2Transactions = Array.from({ length: 10 }, (_, idx) => ({
      ...TRANSACTIONS_FIXTURE[0],
      id: `40000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      description: `PDF Pg2 #${idx + 1}`,
      amountCents: 1_500,
    }));
    const page3Transactions = Array.from({ length: 5 }, (_, idx) => ({
      ...TRANSACTIONS_FIXTURE[0],
      id: `50000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      description: `PDF Pg3 #${idx + 1}`,
      amountCents: 2_000,
    }));

    const officialSummary = {
      consolidated: {
        incomeCents: 600_000,
        expenseCents: 215_000,
        balanceCents: 385_000,
      },
      planned: {
        incomeCents: 600_000,
        expenseCents: 215_000,
        balanceCents: 385_000,
      },
    };

    const cursor1 = '2026-12-27|30000000-0000-4000-8000-000000000050';
    const cursor2 = '2026-12-27|40000000-0000-4000-8000-000000000010';
    const requestedTxUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: USER_PROFILE }, 200);
      }
      if (url.includes('/api/v1/accounts')) {
        return jsonResponse({ accounts: ACCOUNTS_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ categories: CATEGORIES_FIXTURE }, 200);
      }
      if (url.includes('/api/v1/cards')) {
        return jsonResponse({ cards: [] }, 200);
      }
      if (url.includes('/api/v1/transactions')) {
        requestedTxUrls.push(url);
        const parsed = new URL(url, 'http://localhost');
        const cursor = parsed.searchParams.get('cursor');
        if (cursor === cursor1) {
          return jsonResponse(
            {
              transactions: page2Transactions,
              nextCursor: cursor2,
              totalCount: 65,
              summary: officialSummary,
            },
            200,
          );
        }
        if (cursor === cursor2) {
          return jsonResponse(
            {
              transactions: page3Transactions,
              nextCursor: null,
              totalCount: 65,
              summary: officialSummary,
            },
            200,
          );
        }
        return jsonResponse(
          {
            transactions: page1Transactions,
            nextCursor: cursor1,
            totalCount: 65,
            summary: officialSummary,
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    renderExtract();

    expect(await screen.findByText('PDF Pg1 #1')).toBeInTheDocument();
    expect(screen.getByText('Exibindo 50 de 65 lançamentos')).toBeInTheDocument();

    const pdfButton = screen.getByRole('button', { name: 'Exportar extrato em PDF' });
    // Dois cliques síncronos devem ser protegidos pela trava de exportação
    fireEvent.click(pdfButton);
    fireEvent.click(pdfButton);

    await waitFor(() => {
      expect(generateExtractPdfMock).toHaveBeenCalledTimes(1);
    });

    const callArg = generateExtractPdfMock.mock.calls[0]?.[0] as {
      transactions: Array<{ id: string }>;
      summary: { incomeCents: number; expenseCents: number; balanceCents: number };
    };
    expect(callArg.transactions).toHaveLength(65);
    expect(callArg.transactions[0]?.id).toBe('30000000-0000-4000-8000-000000000001');
    expect(callArg.transactions[64]?.id).toBe('50000000-0000-4000-8000-000000000005');
    expect(callArg.summary).toEqual(officialSummary.consolidated);

    // Garante que as páginas 2 e 3 foram buscadas via cursor
    const cursorsRequested = requestedTxUrls
      .map((u) => new URL(u, 'http://localhost').searchParams.get('cursor'))
      .filter((c): c is string => c !== null);
    expect(cursorsRequested).toEqual([cursor1, cursor2]);
  });
});
