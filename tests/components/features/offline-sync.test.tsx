import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@domain/contracts/me';
import { App } from '@web/App';
import { createQueryClient } from '@web/lib/query-client';
import { resetMemoryOfflineStores } from '@web/offline/idb-store';
import {
  clearOutboxStore,
  drainOutboxQueue,
  enqueueOutboxMutation,
  getOutboxSnapshot,
} from '@web/offline/outbox';
import {
  attachQueryCachePersistence,
  hydrateQueryCacheFromIdb,
} from '@web/offline/query-persistence';
import { createAppRouter } from '@web/routes/router';
import { expectNoA11yViolations } from '../ui/a11y';

const AUTH_USER: UserProfile = {
  id: '33333333-3333-4333-8333-333333333333',
  email: 'alexandre@gmail.com',
  name: 'Alexandre Rangel',
  businessModeEnabled: true,
  businessDisplayName: 'Estúdio Rangel',
  emergencyCostOverrideCents: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await clearOutboxStore();
  resetMemoryOfflineStores();
});

describe('Motor Offline PWA — Outbox FIFO, Foreground Sync, Cache IndexedDB e Resolução 409 (MOD-009 / ADR-005)', () => {
  it('enfileira mutações em ordem FIFO com Idempotency-Key e drena ao reconectar', async () => {
    const sentRequests: Array<{
      url: string;
      method: string;
      idempotencyKey: string | null;
      body: unknown;
    }> = [];

    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      sentRequests.push({
        url,
        method: init?.method ?? 'GET',
        idempotencyKey: headers.get('Idempotency-Key'),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return jsonResponse({ ok: true }, 200);
    });

    await enqueueOutboxMutation({
      method: 'POST',
      url: '/api/v1/transactions',
      body: { description: 'Mercado', amountCents: 15000 },
      entityLabel: 'Mercado',
      operationLabel: 'Criar lançamento',
    });

    await enqueueOutboxMutation({
      method: 'PATCH',
      url: '/api/v1/notifications/11111111-1111-4111-8111-111111111111/read',
      entityLabel: 'Fatura fechada',
      operationLabel: 'Marcar notificação como lida',
    });

    expect(getOutboxSnapshot().pendingCount).toBe(2);

    const result = await drainOutboxQueue({ fetchImpl: mockFetch });
    expect(result.syncedCount).toBe(2);
    expect(result.conflictCount).toBe(0);
    expect(result.remainingCount).toBe(0);

    expect(sentRequests).toHaveLength(2);
    expect(sentRequests[0]?.url).toBe('/api/v1/transactions');
    expect(sentRequests[0]?.method).toBe('POST');
    expect(sentRequests[0]?.idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(sentRequests[1]?.url).toBe(
      '/api/v1/notifications/11111111-1111-4111-8111-111111111111/read',
    );
    expect(sentRequests[1]?.method).toBe('PATCH');
  });

  it('interrompe a fila ao receber 409 VERSION_CONFLICT e permite resolução explícita via diálogo', async () => {
    const user = userEvent.setup();
    let patchCalls = 0;
    const receivedVersions: Array<number | undefined> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method?.toUpperCase() ?? 'GET';

      if (url.endsWith('/api/v1/me') && method === 'GET') {
        return jsonResponse({ user: AUTH_USER }, 200);
      }
      if (url.endsWith('/api/v1/notifications/unread-count') && method === 'GET') {
        return jsonResponse({ unreadCount: 0 }, 200);
      }
      if (url.endsWith('/api/v1/transactions/44444444-4444-4444-8444-444444444444') && method === 'PATCH') {
        patchCalls += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { expectedVersion?: number };
        receivedVersions.push(body.expectedVersion);

        if (patchCalls === 1) {
          return jsonResponse(
            {
              error: {
                code: 'VERSION_CONFLICT',
                message: 'Este lançamento foi alterado em outro dispositivo.',
                stateMutated: false,
                details: {
                  expectedVersion: 1,
                  currentVersion: 2,
                  serverSnapshot: {
                    description: 'Aluguel atualizado no desktop',
                    amountCents: 195000,
                    version: 2,
                  },
                },
              },
            },
            409,
          );
        }

        return jsonResponse(
          {
            transaction: {
              id: '44444444-4444-4444-8444-444444444444',
              description: 'Aluguel ajustado offline',
              amountCents: 190000,
              version: 3,
            },
          },
          200,
        );
      }

      return jsonResponse({}, 404);
    });

    await enqueueOutboxMutation({
      method: 'PATCH',
      url: '/api/v1/transactions/44444444-4444-4444-8444-444444444444',
      body: {
        description: 'Aluguel ajustado offline',
        amountCents: 190000,
        expectedVersion: 1,
      },
      entityLabel: 'Aluguel Apartamento',
      operationLabel: 'Editar lançamento',
    });

    const queryClient = createQueryClient();
    const history = createMemoryHistory({ initialEntries: ['/configuracoes'] });
    const router = createAppRouter({ history, onLoginRedirect: vi.fn() });

    const { container } = render(<App queryClient={queryClient} router={router} />);

    expect(
      await screen.findByRole('heading', { name: 'Configurações' }),
    ).toBeInTheDocument();

    // Dispara Foreground Sync via evento online
    fireEvent(window, new Event('online'));

    // Conflito 409 detectado e pausado sem sobrescrever silenciosamente
    expect(
      await screen.findByText('1 alteração offline precisa de resolução de conflito.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Resolver conflito' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Conflito de sincronização');
    expect(dialog).toHaveTextContent('Aluguel ajustado offline');
    expect(dialog).toHaveTextContent('Aluguel atualizado no desktop');
    expect(dialog).toHaveTextContent('v2');

    await expectNoA11yViolations(container);

    // Reaplica alteração local com currentVersion (2) atualizado
    await user.click(screen.getByRole('button', { name: 'Reaplicar minha alteração' }));

    await waitFor(() => {
      expect(getOutboxSnapshot().conflictCount).toBe(0);
      expect(getOutboxSnapshot().pendingCount).toBe(0);
    });
    expect(receivedVersions).toEqual([1, 2]);
  });

  it('permite descartar alteração em conflito mantendo a versão do servidor', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method?.toUpperCase() ?? 'GET';

      if (url.endsWith('/api/v1/me') && method === 'GET') {
        return jsonResponse({ user: AUTH_USER }, 200);
      }
      if (url.endsWith('/api/v1/notifications/unread-count') && method === 'GET') {
        return jsonResponse({ unreadCount: 0 }, 200);
      }
      if (url.endsWith('/api/v1/notifications/preferences') && method === 'PUT') {
        return jsonResponse(
          {
            error: {
              code: 'VERSION_CONFLICT',
              message: 'Preferências alteradas em outro dispositivo.',
              stateMutated: false,
              details: {
                expectedVersion: 1,
                currentVersion: 4,
                serverSnapshot: {
                  upcomingExpenseEnabled: false,
                  version: 4,
                },
              },
            },
          },
          409,
        );
      }
      return jsonResponse({}, 404);
    });

    await enqueueOutboxMutation({
      method: 'PUT',
      url: '/api/v1/notifications/preferences',
      body: { upcomingExpenseEnabled: true, expectedVersion: 1 },
      entityLabel: 'Preferências de alertas',
      operationLabel: 'Atualizar preferências de notificação',
    });

    await drainOutboxQueue();
    expect(getOutboxSnapshot().conflictCount).toBe(1);

    const queryClient = createQueryClient();
    const history = createMemoryHistory({ initialEntries: ['/configuracoes'] });
    const router = createAppRouter({ history, onLoginRedirect: vi.fn() });

    render(<App queryClient={queryClient} router={router} />);
    await screen.findByRole('heading', { name: 'Configurações' });

    await user.click(await screen.findByRole('button', { name: 'Resolver conflito' }));
    await user.click(await screen.findByRole('button', { name: 'Manter versão do servidor' }));

    await waitFor(() => {
      expect(getOutboxSnapshot().conflictCount).toBe(0);
      expect(getOutboxSnapshot().pendingCount).toBe(0);
    });
  });

  it('configura mutations.networkMode = always no QueryClient para permitir enfileiramento offline', () => {
    const queryClient = createQueryClient();
    expect(queryClient.getDefaultOptions().mutations?.networkMode).toBe('always');
  });

  it('persiste e hidrata snapshots de leitura do TanStack Query apenas quando offline, sem mascarar erros online', async () => {
    const firstClient = createQueryClient();
    const unsubscribe = attachQueryCachePersistence(firstClient);

    firstClient.setQueryData(['me'], { user: AUTH_USER });
    firstClient.setQueryData(['wrapped', '2026-09'], { month: '2026-09', hasData: true });

    // Aguarda gravação assíncrona no store
    await new Promise((resolve) => setTimeout(resolve, 10));
    unsubscribe();

    // Online: NÃO deve hidratar cache antigo nem sobrescrever estado de erro
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    const onlineClient = createQueryClient();
    onlineClient.setDefaultOptions({ queries: { retry: false } });
    await onlineClient
      .fetchQuery({
        queryKey: ['wrapped', '2026-09'],
        queryFn: async () => {
          throw new Error('HTTP 500');
        },
      })
      .catch(() => undefined);

    const restoredOnline = await hydrateQueryCacheFromIdb(onlineClient);
    expect(restoredOnline).toBe(0);
    expect(
      onlineClient.getQueryCache().find({ queryKey: ['wrapped', '2026-09'], exact: true })
        ?.state.status,
    ).toBe('error');

    // Offline: hidrata snapshots salvos (exceto queries já em erro)
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const offlineClient = createQueryClient();
    const restoredOffline = await hydrateQueryCacheFromIdb(offlineClient);

    expect(restoredOffline).toBeGreaterThanOrEqual(2);
    expect(offlineClient.getQueryData(['me'])).toEqual({ user: AUTH_USER });
    expect(offlineClient.getQueryData(['wrapped', '2026-09'])).toEqual({
      month: '2026-09',
      hasData: true,
    });
  });
});
