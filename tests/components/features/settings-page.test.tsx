import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@domain/contracts/me';
import type { PushSubscriptionsListResponseDto } from '@domain/contracts/notifications';
import { App } from '@web/App';
import { createQueryClient } from '@web/lib/query-client';
import { createAppRouter } from '@web/routes/router';
import { expectNoA11yViolations } from '../ui/a11y';

const BASE_USER: UserProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'alexandre@gmail.com',
  name: 'Alexandre Rangel',
  businessModeEnabled: true,
  businessDisplayName: 'Estúdio Rangel',
  emergencyCostOverrideCents: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
};

const PUSH_SUBSCRIPTIONS_RESPONSE: PushSubscriptionsListResponseDto = {
  vapidPublicKey:
    'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
  items: [
    {
      id: '33333333-3333-4333-8333-333333333331',
      endpoint: 'https://push.example.com/sub/iphone',
      userAgent: 'Safari iOS',
      createdAt: '2026-10-01T10:00:00.000Z',
      lastUsedAt: '2026-10-02T10:00:00.000Z',
    },
    {
      id: '33333333-3333-4333-8333-333333333332',
      endpoint: 'https://push.example.com/sub/desktop',
      userAgent: 'Chrome Desktop',
      createdAt: '2026-10-01T12:00:00.000Z',
      lastUsedAt: null,
    },
  ],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderAppAt(initialPath: string) {
  const queryClient = createQueryClient();
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createAppRouter({ history, onLoginRedirect: vi.fn() });
  return {
    ...render(<App queryClient={queryClient} router={router} />),
    router,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Tela /configuracoes — GET/PATCH /api/v1/me e toggle comercial (UX-SCR-007)', () => {
  it('carrega /api/v1/me, alterna modo comercial ocultando grupo Comercial sem mover as 4 abas mobile e passa axe-core', async () => {
    const user = userEvent.setup();
    let currentUser: UserProfile = { ...BASE_USER };
    const capturedHeaders: Array<string | null> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method?.toUpperCase() ?? 'GET';

      if (url.endsWith('/api/v1/me') && method === 'GET') {
        return jsonResponse({ user: currentUser }, 200);
      }

      if (url.endsWith('/api/v1/push/subscriptions') && method === 'GET') {
        return jsonResponse(PUSH_SUBSCRIPTIONS_RESPONSE, 200);
      }

      if (url.endsWith('/api/v1/me/preferences') && method === 'PATCH') {
        const headers = new Headers(init?.headers);
        capturedHeaders.push(headers.get('Idempotency-Key'));
        const payload = JSON.parse(String(init?.body ?? '{}')) as Partial<UserProfile>;
        currentUser = {
          ...currentUser,
          ...payload,
          updatedAt: '2026-10-02T10:00:00.000Z',
        };
        return jsonResponse({ user: currentUser }, 200);
      }

      return jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Rota não mockada', stateMutated: false } }, 500);
    });

    const { container } = renderAppAt('/configuracoes');

    expect(
      await screen.findByRole('heading', { name: 'Configurações' }),
    ).toBeInTheDocument();
    expect(screen.getByText('alexandre@gmail.com · Google OAuth')).toBeInTheDocument();

    // Grupo Comercial visível inicialmente na Sidebar e atalho Vendas no cabeçalho mobile
    expect(screen.getByRole('button', { name: 'Raio-X & Vendas' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Abrir módulo de Vendas e Fiados' }),
    ).toBeInTheDocument();
    const displayNameInput = screen.getByLabelText('Nome de exibição');
    const businessNameInput = screen.getByLabelText('Nome de exibição comercial (opcional)');
    expect(businessNameInput).toHaveValue('Estúdio Rangel');
    for (const input of [displayNameInput, businessNameInput]) {
      expect(input).toHaveClass('text-base', 'lg:text-sm', 'min-w-0');
      expect(input).not.toHaveClass('text-sm');
    }

    // Card Web Push renderiza com a contagem real vinda de { vapidPublicKey, items } sem crash
    expect(
      await screen.findByRole('heading', { name: 'Web Push neste dispositivo' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Inscrito · 2 dispositivos conectados')).toBeInTheDocument();

    await expectNoA11yViolations(container);

    // Desativa o modo comercial via Switch
    const commercialSwitch = screen.getByRole('switch', { name: /Modo comercial/i });
    expect(commercialSwitch).toHaveAttribute('aria-checked', 'true');
    await user.click(commercialSwitch);

    await waitFor(() => {
      expect(commercialSwitch).toHaveAttribute('aria-checked', 'false');
    });

    // Verifica Idempotency-Key enviada na mutação PATCH
    expect(capturedHeaders).toHaveLength(1);
    expect(capturedHeaders[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    // Grupo Comercial e atalho Vendas desapareceram dinamicamente
    expect(
      screen.queryByRole('button', { name: 'Raio-X & Vendas' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Abrir módulo de Vendas e Fiados' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('Nome de exibição comercial (opcional)'),
    ).not.toBeInTheDocument();

    // As 4 abas mobile + FAB permanecem intactas na mesma ordem
    const mobileNav = screen.getByRole('navigation', { name: 'Navegação inferior' });
    const mobileButtons = within(mobileNav).getAllByRole('button');
    expect(mobileButtons).toHaveLength(5);
    expect(mobileButtons[0]).toHaveTextContent('Painel');
    expect(mobileButtons[1]).toHaveTextContent('Extrato');
    expect(mobileButtons[2]).toHaveAccessibleName('Nova ação rápida');
    expect(mobileButtons[3]).toHaveTextContent('Carteira');
    expect(mobileButtons[4]).toHaveTextContent('Planejar');
  });

  it('salva nome de exibição e exibe erros inline quando API retorna 422 VALIDATION_ERROR', async () => {
    const user = userEvent.setup();
    let patchCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method?.toUpperCase() ?? 'GET';

      if (url.endsWith('/api/v1/me') && method === 'GET') {
        return jsonResponse({ user: BASE_USER }, 200);
      }

      if (url.endsWith('/api/v1/me/preferences') && method === 'PATCH') {
        patchCount += 1;
        if (patchCount === 1) {
          return jsonResponse(
            {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Dados inválidos. Nenhum dado foi alterado.',
                stateMutated: false,
                details: {
                  fieldErrors: {
                    name: ['Nome deve ter no maximo 120 caracteres.'],
                  },
                },
              },
            },
            422,
          );
        }
        return jsonResponse(
          {
            user: {
              ...BASE_USER,
              name: 'Alexandre Canário',
            },
          },
          200,
        );
      }

      return jsonResponse({}, 404);
    });

    renderAppAt('/configuracoes');

    const nameInput = await screen.findByLabelText('Nome de exibição');
    await user.clear(nameInput);
    await user.type(nameInput, 'Alexandre Canário');

    const saveButton = screen.getByRole('button', { name: 'Salvar preferências' });
    await user.click(saveButton);

    expect(
      await screen.findByText('Nome deve ter no maximo 120 caracteres.'),
    ).toBeInTheDocument();

    // Segunda tentativa retorna sucesso
    await user.click(saveButton);
    expect(
      await screen.findByText('Preferências salvas com sucesso'),
    ).toBeInTheDocument();
  });

  it('encerra sessão via POST /api/v1/auth/logout e redireciona para /entrar', async () => {
    const user = userEvent.setup();
    let loggedOut = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method?.toUpperCase() ?? 'GET';

      if (url.endsWith('/api/v1/me') && method === 'GET') {
        if (loggedOut) {
          return jsonResponse(
            {
              error: {
                code: 'UNAUTHORIZED',
                message: 'Sessão encerrada.',
                stateMutated: false,
              },
            },
            401,
          );
        }
        return jsonResponse({ user: BASE_USER }, 200);
      }

      if (url.endsWith('/api/v1/auth/logout') && method === 'POST') {
        loggedOut = true;
        return jsonResponse({ ok: true }, 200);
      }

      return jsonResponse({}, 404);
    });

    const { router } = renderAppAt('/configuracoes');

    const logoutButton = await screen.findByRole('button', { name: 'Sair da conta' });
    await user.click(logoutButton);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
    expect(
      await screen.findByRole('button', { name: 'Continuar com Google' }),
    ).toBeInTheDocument();
  });

  it('exibe apenas o banner offline único do AppShell e aviso contextual quando sem conexão', async () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/me')) {
        return jsonResponse({ user: BASE_USER }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderAppAt('/configuracoes');

    expect(
      await screen.findByRole('heading', { name: 'Configurações' }),
    ).toBeInTheDocument();

    const offlineBanners = screen.getAllByRole('status').filter((node) =>
      node.textContent?.includes('Offline'),
    );
    expect(offlineBanners).toHaveLength(1);
    expect(
      screen.getByText(
        'Alterações de preferências e encerramento de sessão exigem conexão com a internet.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar preferências' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sair da conta' })).toBeDisabled();
  });
});
