import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NotificationsListResponseDto } from '@domain/contracts/notifications';
import { NotificationsPage } from '@web/features/notifications/notifications-page';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { resetMemoryOfflineStores } from '@web/offline/idb-store';
import { clearOutboxStore, getOutboxSnapshot } from '@web/offline/outbox';
import { expectNoA11yViolations } from '../ui/a11y';

function createSampleResponse(
  overrides: Partial<NotificationsListResponseDto> = {},
): NotificationsListResponseDto {
  return {
    unreadCount: 2,
    items: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        alertType: 'upcoming_expense',
        dedupKey: '2026-10-01:upcoming_expense:1',
        title: 'Aluguel Apartamento vence amanhã',
        body: 'Valor R$ 1.850,00 · Conta Nubank',
        targetRoute: '/extrato',
        readAt: null,
        createdAt: '2026-10-01T11:00:00.000Z',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        alertType: 'invoice_due',
        dedupKey: '2026-10-01:invoice_due:2',
        title: 'Fatura Nubank Ultravioleta fechada',
        body: 'Vence 05/Nov · R$ 2.340,50',
        targetRoute: '/carteira/cartoes',
        readAt: null,
        createdAt: '2026-10-01T11:05:00.000Z',
      },
    ],
    preferences: {
      upcomingExpenseEnabled: true,
      upcomingExpenseDays: 3,
      invoiceAlertsEnabled: true,
      invoiceDaysBefore: 2,
      fiadoAlertsEnabled: true,
      fiadoDaysBefore: 1,
      overdueIncomeEnabled: true,
      pushEnabled: false,
      version: 1,
      updatedAt: '2026-10-01T10:00:00.000Z',
    },
    vapidPublicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
    pushSubscriptionsCount: 1,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderNotifications(onNavigate = vi.fn()) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  return {
    ...render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <NotificationsPage onNavigate={onNavigate} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
    onNavigate,
  };
}

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await clearOutboxStore();
  resetMemoryOfflineStores();
});

describe('Tela /notificacoes — Alertas, Preferências, Web Push e Offline (UX-SCR-007 / REQ-014)', () => {
  it('lista alertas, marca individual e todas como lidas, navega por deep-link e passa axe-core', async () => {
    const user = userEvent.setup();
    let state = createSampleResponse();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method?.toUpperCase() ?? 'GET';

      if (url.includes('/api/v1/notifications') && method === 'GET') {
        return jsonResponse(state, 200);
      }

      if (url.endsWith('/read') && method === 'PATCH') {
        const id = state.items[0]!.id;
        state = {
          ...state,
          unreadCount: 1,
          items: state.items.map((item) =>
            item.id === id ? { ...item, readAt: '2026-10-01T12:00:00.000Z' } : item,
          ),
        };
        return jsonResponse({ notification: state.items[0], unreadCount: 1 }, 200);
      }

      if (url.endsWith('/read-all') && method === 'POST') {
        state = {
          ...state,
          unreadCount: 0,
          items: state.items.map((item) => ({
            ...item,
            readAt: item.readAt ?? '2026-10-01T12:01:00.000Z',
          })),
        };
        return jsonResponse({ markedCount: 1, unreadCount: 0 }, 200);
      }

      return jsonResponse({}, 404);
    });

    const { container, onNavigate } = renderNotifications();

    expect(
      await screen.findByText('Aluguel Apartamento vence amanhã'),
    ).toBeInTheDocument();
    expect(screen.getByText('2 novas')).toBeInTheDocument();

    await expectNoA11yViolations(container);

    // Marca a primeira como lida
    const markReadButtons = screen.getAllByRole('button', { name: 'Marcar lida' });
    await user.click(markReadButtons[0]!);

    await waitFor(() => {
      expect(screen.getByText('1 nova')).toBeInTheDocument();
    });

    // Marca todas como lidas
    await user.click(screen.getByRole('button', { name: 'Marcar todas como lidas' }));
    await waitFor(() => {
      expect(screen.queryByText('1 nova')).not.toBeInTheDocument();
    });

    // Navega por deep-link
    await user.click(
      screen.getByRole('button', { name: 'Abrir Aluguel Apartamento vence amanhã' }),
    );
    expect(onNavigate).toHaveBeenCalledWith('/extrato');
  });

  it('atualiza preferências de alerta enviando expectedVersion e envia push de teste', async () => {
    const user = userEvent.setup();
    let state = createSampleResponse();
    let capturedBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method?.toUpperCase() ?? 'GET';

      if (url.includes('/api/v1/notifications') && method === 'GET') {
        return jsonResponse(state, 200);
      }

      if (url.endsWith('/api/v1/notifications/preferences') && method === 'PUT') {
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        state = {
          ...state,
          preferences: {
            ...state.preferences,
            ...capturedBody,
            version: state.preferences.version + 1,
          },
        };
        return jsonResponse({ preferences: state.preferences }, 200);
      }

      if (url.endsWith('/api/v1/push/test') && method === 'POST') {
        return jsonResponse({ sentCount: 1, removedCount: 0, failedCount: 0 }, 200);
      }

      return jsonResponse({}, 404);
    });

    const { container } = renderNotifications();
    await screen.findByText('Aluguel Apartamento vence amanhã');

    await user.click(screen.getByRole('radio', { name: 'Preferências & Push' }));

    const upcomingSwitch = await screen.findByRole('switch', {
      name: /Vencimentos próximos/i,
    });
    expect(upcomingSwitch).toHaveAttribute('aria-checked', 'true');

    // CR-005: seletores nativos aplicam text-base lg:text-sm (16px no mobile, sem text-sm isolado)
    const nativeSelects = [
      screen.getByLabelText('Antecedência (dias)'),
      screen.getByLabelText('Antecedência faturas (dias)'),
      screen.getByLabelText('Antecedência fiados (dias)'),
    ];
    for (const select of nativeSelects) {
      expect(select).toHaveClass('text-base', 'lg:text-sm');
      expect(select).not.toHaveClass('text-sm');
    }

    await expectNoA11yViolations(container);

    await user.click(upcomingSwitch);
    await waitFor(() => {
      expect(capturedBody).toEqual({
        upcomingExpenseEnabled: false,
        expectedVersion: 1,
      });
    });

    // Envia push de teste
    await user.click(screen.getByRole('button', { name: 'Enviar push de teste' }));
    expect(
      await screen.findByText('Push de teste enviado para 1 dispositivo.'),
    ).toBeInTheDocument();
  });

  it('enfileira atualização de preferências na Outbox quando offline', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(createSampleResponse(), 200),
    );

    renderNotifications();
    await screen.findByText('Aluguel Apartamento vence amanhã');
    await user.click(screen.getByRole('radio', { name: 'Preferências & Push' }));

    // Fica offline antes de alterar switch
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);

    const overdueSwitch = await screen.findByRole('switch', {
      name: /Receita prevista atrasada/i,
    });
    await user.click(overdueSwitch);

    await waitFor(() => {
      expect(getOutboxSnapshot().pendingCount).toBe(1);
    });
    expect(
      await screen.findByText('Preferência salva na fila segura offline'),
    ).toBeInTheDocument();
  });

  it('exibe estado vazio e estado de erro com Tentar novamente', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(createSampleResponse({ unreadCount: 0, items: [] }), 200),
    );

    renderNotifications();
    expect(
      await screen.findByRole('heading', { name: 'Tudo em dia por aqui' }),
    ).toBeInTheDocument();

    cleanup();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Falha de rede.',
            stateMutated: false,
          },
        },
        500,
      ),
    );

    renderNotifications();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nenhum saldo foi alterado',
    );
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });
});
