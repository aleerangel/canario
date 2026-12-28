import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@domain/contracts/me';
import { App } from '@web/App';
import { RoutePlaceholderPage } from '@web/features/placeholders/route-placeholder-page';
import { createQueryClient } from '@web/lib/query-client';
import { createAppRouter } from '@web/routes/router';
import { expectNoA11yViolations } from '../ui/a11y';

const AUTH_USER: UserProfile = {
  id: '22222222-2222-4222-8222-222222222222',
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

function mockAuthenticatedMe(user: UserProfile = AUTH_USER) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/api/v1/me')) {
      return jsonResponse({ user }, 200);
    }
    return jsonResponse({}, 404);
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Guarda de autenticação, rotas canônicas (UX-IA-001) e 6 estados transversais (UX-SCR-000)', () => {
  it('redireciona 401 UNAUTHORIZED para /entrar preservando a rota de retorno', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Autenticação necessária.',
            stateMutated: false,
          },
        },
        401,
      ),
    );

    const queryClient = createQueryClient();
    const history = createMemoryHistory({ initialEntries: ['/carteira/cartoes'] });
    const onLoginRedirect = vi.fn();
    const router = createAppRouter({ history, onLoginRedirect });

    render(<App queryClient={queryClient} router={router} />);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });

    expect(router.state.location.search).toEqual({
      returnTo: '/carteira/cartoes',
    });

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Continuar com Google' }),
    );
    expect(onLoginRedirect).toHaveBeenCalledWith(
      '/api/v1/auth/google?returnTo=%2Fcarteira%2Fcartoes',
    );
  });

  it('navega por todas as rotas canônicas de UX-IA-001 e sub-abas por URL real', async () => {
    mockAuthenticatedMe();
    const user = userEvent.setup();

    const canonicalRoutes: Array<{ path: string; heading: string }> = [
      { path: '/painel', heading: 'Painel' },
      { path: '/extrato', heading: 'Extrato' },
      { path: '/carteira', heading: 'Carteira' },
      { path: '/carteira/cartoes', heading: 'Cartões' },
      { path: '/planejar', heading: 'Planejar' },
      { path: '/comercial', heading: 'Comercial' },
      { path: '/comercial/vendas', heading: 'Vendas & Fiados' },
      { path: '/comercial/clientes', heading: 'Clientes' },
      { path: '/comercial/catalogo', heading: 'Catálogo' },
      { path: '/retrospectiva', heading: 'Retrospectiva' },
      { path: '/notificacoes', heading: 'Notificações' },
      { path: '/configuracoes', heading: 'Configurações' },
    ];

    const queryClient = createQueryClient();
    const history = createMemoryHistory({ initialEntries: ['/'] });
    const router = createAppRouter({ history, onLoginRedirect: vi.fn() });

    const { container } = render(<App queryClient={queryClient} router={router} />);

    // Raiz "/" redireciona para "/painel"
    expect(await screen.findByRole('heading', { name: 'Painel' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/painel');

    for (const route of canonicalRoutes) {
      await router.navigate({ to: route.path });
      const heading = await screen.findByRole('heading', {
        level: 1,
        name: route.heading,
      });
      expect(heading).toBeInTheDocument();
      expect(router.state.location.pathname).toBe(route.path);

      // Valida projeção do <h1> no slot esquerdo do cabeçalho global sem duplicação
      const headerLeft = container.querySelector('[data-slot="app-shell-header-left"]');
      expect(headerLeft).not.toBeNull();
      expect(headerLeft).toContainElement(heading);
      expect(container.querySelectorAll('h1')).toHaveLength(1);
    }

    // Testa folha de Ações Rápidas (+) com 4 ações quando modo comercial ativo
    await user.click(screen.getByRole('button', { name: 'Ação rápida' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Despesa/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Entrada/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Transferência \/ Caixinha/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nova Venda/i })).toBeInTheDocument();
  });

  it('oculta Nova Venda na folha de Ações Rápidas quando businessModeEnabled=false', async () => {
    mockAuthenticatedMe({ ...AUTH_USER, businessModeEnabled: false });
    const user = userEvent.setup();

    const queryClient = createQueryClient();
    const history = createMemoryHistory({ initialEntries: ['/painel'] });
    const router = createAppRouter({ history, onLoginRedirect: vi.fn() });

    render(<App queryClient={queryClient} router={router} />);

    expect(await screen.findByRole('heading', { name: 'Painel' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ação rápida' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Despesa/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nova Venda/i })).not.toBeInTheDocument();
  });

  it('cobre os 6 estados transversais de UX-SCR-000 (loading, empty, error, offline, submitting, success) sem violações axe-core', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    // 1. Loading
    const loadingView = render(
      <RoutePlaceholderPage
        title="Extrato"
        subtitle="Subtítulo"
        currentPath="/extrato"
        icon="extract"
        emptyTitle="Vazio"
        emptyDescription="Descrição"
        stateOverride="loading"
      />,
    );
    expect(screen.getByLabelText('Carregando conteúdo')).toHaveAttribute('aria-busy', 'true');
    await expectNoA11yViolations(loadingView.container);
    cleanup();

    // 2. Empty
    const emptyView = render(
      <RoutePlaceholderPage
        title="Extrato"
        subtitle="Subtítulo"
        currentPath="/extrato"
        icon="extract"
        emptyTitle="Nenhum lançamento encontrado"
        emptyDescription="Comece registrando sua primeira movimentação."
        emptyActionLabel="Criar lançamento"
        onEmptyAction={vi.fn()}
        stateOverride="empty"
      />,
    );
    expect(screen.getByRole('heading', { name: 'Nenhum lançamento encontrado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar lançamento' })).toBeEnabled();
    await expectNoA11yViolations(emptyView.container);
    cleanup();

    // 3. Error
    const errorView = render(
      <RoutePlaceholderPage
        title="Extrato"
        subtitle="Subtítulo"
        currentPath="/extrato"
        icon="extract"
        emptyTitle="Vazio"
        emptyDescription="Descrição"
        stateOverride="error"
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Nenhum saldo foi alterado');
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await expectNoA11yViolations(errorView.container);
    cleanup();

    // 4. Offline
    const offlineView = render(
      <RoutePlaceholderPage
        title="Extrato"
        subtitle="Subtítulo"
        currentPath="/extrato"
        icon="extract"
        emptyTitle="Vazio"
        emptyDescription="Descrição"
        stateOverride="offline"
        offline
        lastSyncMinutesAgo={3}
        queuedCount={2}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Offline · Última sinc. há 3 min');
    expect(screen.getByText('2 na fila segura')).toBeInTheDocument();
    await expectNoA11yViolations(offlineView.container);
    cleanup();

    // 5. Submitting
    const submittingView = render(
      <RoutePlaceholderPage
        title="Extrato"
        subtitle="Subtítulo"
        currentPath="/extrato"
        icon="extract"
        emptyTitle="Confirmando"
        emptyDescription="Aguarde."
        emptyActionLabel="Confirmar"
        onEmptyAction={vi.fn()}
        stateOverride="submitting"
      />,
    );
    const busyButton = screen.getByRole('button', { name: 'Salvando…' });
    expect(busyButton).toBeDisabled();
    expect(busyButton).toHaveAttribute('aria-busy', 'true');
    await expectNoA11yViolations(submittingView.container);
    cleanup();

    // 6. Success
    const successView = render(
      <RoutePlaceholderPage
        title="Extrato"
        subtitle="Subtítulo"
        currentPath="/extrato"
        icon="extract"
        emptyTitle="Vazio"
        emptyDescription="Descrição"
        stateOverride="success"
        successMessage="Preferências atualizadas com sucesso."
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Preferências atualizadas com sucesso.',
    );
    await expectNoA11yViolations(successView.container);
  });

  it('exibe fallback dark-first em português ao capturar erro inesperado de renderização e preserva notFoundComponent', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();

    const appRouter = createAppRouter({
      history: createMemoryHistory({ initialEntries: ['/painel'] }),
      onLoginRedirect: vi.fn(),
    });
    expect(appRouter.options.defaultErrorComponent).toBeDefined();

    let shouldCrash = true;

    const testRootRoute = createRootRoute({
      component: () => <Outlet />,
      errorComponent: appRouter.routeTree.options.errorComponent,
      notFoundComponent: appRouter.routeTree.options.notFoundComponent,
    });

    const crashingRoute = createRoute({
      getParentRoute: () => testRootRoute,
      path: '/configuracoes',
      component: function CrashingRouteComponent() {
        if (shouldCrash) {
          throw new TypeError('Falha inesperada simulada em renderização');
        }
        return (
          <main>
            <h1>Configurações recuperadas</h1>
          </main>
        );
      },
    });

    const panelRoute = createRoute({
      getParentRoute: () => testRootRoute,
      path: '/painel',
      component: () => (
        <main>
          <h1>Painel recuperado</h1>
        </main>
      ),
    });

    const testRouter = createRouter({
      routeTree: testRootRoute.addChildren([crashingRoute, panelRoute]),
      history: createMemoryHistory({ initialEntries: ['/configuracoes'] }),
      defaultErrorComponent: appRouter.options.defaultErrorComponent,
    });

    const { container } = render(<RouterProvider router={testRouter} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Nenhum saldo ou configuração foi alterado/i);
    expect(screen.queryByText(/Something went wrong/i)).not.toBeInTheDocument();
    expect(container.querySelector('.bg-surface-canvas.text-text-primary')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Voltar ao Painel' })).toBeInTheDocument();

    await expectNoA11yViolations(container);

    // Clicar em "Tentar novamente" chama reset() e recupera a tela
    shouldCrash = false;
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(
      await screen.findByRole('heading', { name: 'Configurações recuperadas' }),
    ).toBeInTheDocument();

    // Rota inexistente continua exibindo notFoundComponent sem ser mascarada
    await testRouter.navigate({ to: '/rota-inexistente' as never });
    expect(
      await screen.findByRole('heading', { name: 'Página não encontrada' }),
    ).toBeInTheDocument();

    consoleErrorSpy.mockRestore();
  });
});
