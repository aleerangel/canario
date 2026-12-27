import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  useLocation,
  useNavigate,
  type RouterHistory,
} from '@tanstack/react-router';
import { sanitizeReturnToPath } from '@domain/auth';
import {
  AppShell,
  Button,
  OfflineStatusBanner,
  Skeleton,
} from '@web/components/ui';
import { LoginPage } from '@web/features/auth/login-page';
import { getUserInitials, useMeQuery } from '@web/features/auth/use-session';
import { SaleSheet } from '@web/features/commercial/sale-sheet';
import type { SalesFilterKind } from '@web/features/commercial/commercial-page';
import { RoutePlaceholderPage } from '@web/features/placeholders/route-placeholder-page';
import { SettingsPage } from '@web/features/settings/settings-page';
import {
  QuickActionSheet,
  type QuickActionKind,
} from '@web/features/shared/quick-action-sheet';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import {
  TransactionSheet,
  type TransactionFormKind,
} from '@web/features/transactions/transaction-sheet';
import { useCardsQuery } from '@web/features/cards/use-cards';
import {
  useAccountsQuery,
  useCategoriesQuery,
} from '@web/features/wallet/use-wallet';
import { isApiClientError } from '@web/lib/api-client';
import { useNetworkStatus } from '@web/offline/network-status';

const DashboardPage = lazy(() =>
  import('@web/features/dashboard/dashboard-page').then((m) => ({
    default: m.DashboardPage,
  })),
);

const ExtractPage = lazy(() =>
  import('@web/features/extract/extract-page').then((m) => ({
    default: m.ExtractPage,
  })),
);

const WalletPage = lazy(() =>
  import('@web/features/wallet/wallet-page').then((m) => ({
    default: m.WalletPage,
  })),
);

const CardsPage = lazy(() =>
  import('@web/features/cards/cards-page').then((m) => ({
    default: m.CardsPage,
  })),
);

const PlanningPage = lazy(() =>
  import('@web/features/planning/planning-page').then((m) => ({
    default: m.PlanningPage,
  })),
);

const CommercialPage = lazy(() =>
  import('@web/features/commercial/commercial-page').then((m) => ({
    default: m.CommercialPage,
  })),
);

export interface LoginSearchParams {
  error?: string;
  returnTo?: string;
}

export interface CommercialSalesSearchParams {
  clientId?: string;
  action?: 'new';
  status?: SalesFilterKind;
}

function parseCommercialSalesSearch(
  search: Record<string, unknown>,
): CommercialSalesSearchParams {
  const result: CommercialSalesSearchParams = {};
  if (typeof search.clientId === 'string' && search.clientId.trim().length > 0) {
    result.clientId = search.clientId.trim();
  }
  if (search.action === 'new') {
    result.action = 'new';
  }
  if (
    search.status === 'all' ||
    search.status === 'cash' ||
    search.status === 'open' ||
    search.status === 'overdue' ||
    search.status === 'paid'
  ) {
    result.status = search.status;
  }
  return result;
}

export interface CreateAppRouterOptions {
  history?: RouterHistory;
  onLoginRedirect?: (url: string) => void;
}

function parseLoginSearch(search: Record<string, unknown>): LoginSearchParams {
  const result: LoginSearchParams = {};
  if (typeof search.error === 'string' && search.error.trim().length > 0) {
    result.error = search.error.trim();
  }
  if (typeof search.returnTo === 'string' && search.returnTo.trim().length > 0) {
    result.returnTo = search.returnTo.trim();
  }
  return result;
}

function buildReturnTo(pathname: string, searchStr: string): string {
  const fullPath = searchStr ? `${pathname}${searchStr}` : pathname;
  return sanitizeReturnToPath(fullPath, '/painel');
}

export function createAppRouter(options: CreateAppRouterOptions = {}) {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    notFoundComponent: function NotFoundRoute() {
      const navigate = useNavigate();
      return (
        <main className="min-h-dvh bg-surface-canvas text-text-primary flex items-center justify-center px-4">
          <ScreenStateView
            state="empty"
            icon={<span className="text-lg font-extrabold">C</span>}
            emptyTitle="Página não encontrada"
            emptyDescription="O endereço acessado não existe no Canário."
            emptyActionLabel="Voltar ao Painel"
            onEmptyAction={() => navigate({ to: '/painel' })}
          />
        </main>
      );
    },
  });

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    beforeLoad: () => {
      throw redirect({ to: '/painel' });
    },
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/entrar',
    validateSearch: parseLoginSearch,
    component: function LoginRouteComponent() {
      const search = loginRoute.useSearch();
      const navigate = useNavigate();
      const meQuery = useMeQuery({ enabled: !search.error });

      useEffect(() => {
        if (!search.error && meQuery.data?.user) {
          const target = sanitizeReturnToPath(search.returnTo, '/painel');
          void navigate({ to: target, replace: true });
        }
      }, [meQuery.data, navigate, search.error, search.returnTo]);

      return (
        <LoginPage
          errorCode={search.error}
          returnTo={search.returnTo}
          onRedirect={options.onLoginRedirect}
        />
      );
    },
  });

  const authenticatedLayoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_authenticated',
    component: function AuthenticatedLayoutComponent() {
      const navigate = useNavigate();
      const location = useLocation();
      const { isOnline, lastSyncMinutesAgo, queuedCount } = useNetworkStatus();
      const [quickActionOpen, setQuickActionOpen] = useState(false);
      const [globalTxOpen, setGlobalTxOpen] = useState(false);
      const [globalTxKind, setGlobalTxKind] = useState<TransactionFormKind>('expense');
      const [globalSaleOpen, setGlobalSaleOpen] = useState(false);

      const meQuery = useMeQuery();
      const accountsQuery = useAccountsQuery({ enabled: globalTxOpen });
      const cardsQuery = useCardsQuery({ enabled: globalTxOpen });
      const categoriesQuery = useCategoriesQuery({ enabled: globalTxOpen });
      const redirectedRef = useRef(false);

      const isUnauthorized =
        meQuery.isError &&
        isApiClientError(meQuery.error) &&
        meQuery.error.httpStatus === 401;

      useEffect(() => {
        if (!isUnauthorized) {
          redirectedRef.current = false;
          return;
        }
        if (redirectedRef.current || location.pathname === '/entrar') {
          return;
        }
        redirectedRef.current = true;
        const returnTo = buildReturnTo(location.pathname, location.searchStr);
        void navigate({
          to: '/entrar',
          search: { returnTo },
          replace: true,
        });
      }, [isUnauthorized, location.pathname, location.searchStr, navigate]);

      if (meQuery.isPending || isUnauthorized) {
        return (
          <main
            aria-busy="true"
            aria-label="Verificando sessão"
            className="min-h-dvh w-full bg-surface-canvas text-text-primary p-4 lg:p-8 safe-area-top"
          >
            <div className="max-w-[680px] mx-auto space-y-4">
              <Skeleton rounded="control" className="h-8 w-40" />
              <Skeleton rounded="card" className="h-36 w-full" />
              <Skeleton rounded="card" className="h-28 w-full" />
            </div>
          </main>
        );
      }

      if (meQuery.isError || !meQuery.data) {
        return (
          <main className="min-h-dvh w-full bg-surface-canvas text-text-primary flex items-center justify-center p-4 safe-area-top">
            <ScreenStateView
              state="error"
              icon={<span className="text-lg font-extrabold">C</span>}
              emptyTitle="Canário"
              emptyDescription=""
              errorTitle="Não foi possível conectar"
              errorDescription="Nenhum saldo foi alterado. Verifique sua conexão e tente novamente."
              onRetry={() => meQuery.refetch()}
            />
          </main>
        );
      }

      const user = meQuery.data.user;

      function handleQuickActionSelect(action: QuickActionKind) {
        if (action === 'sale') {
          setGlobalSaleOpen(true);
          return;
        }
        setGlobalTxKind(action);
        setGlobalTxOpen(true);
      }

      return (
        <>
          <AppShell
            currentPath={location.pathname}
            onNavigate={(path) => {
              void navigate({ to: path });
            }}
            onQuickAction={() => setQuickActionOpen(true)}
            commercialEnabled={user.businessModeEnabled}
            unreadNotifications={0}
            user={{
              name: user.name,
              initials: getUserInitials(user.name),
            }}
            banner={
              !isOnline || queuedCount > 0 ? (
                <OfflineStatusBanner
                  offline={!isOnline}
                  lastSyncMinutesAgo={lastSyncMinutesAgo}
                  queuedCount={queuedCount}
                />
              ) : undefined
            }
          >
            <Outlet />
          </AppShell>

          <QuickActionSheet
            open={quickActionOpen}
            onOpenChange={setQuickActionOpen}
            commercialEnabled={user.businessModeEnabled}
            onSelectAction={handleQuickActionSelect}
          />

          <TransactionSheet
            open={globalTxOpen}
            onOpenChange={setGlobalTxOpen}
            initialKind={globalTxKind}
            accounts={accountsQuery.data?.accounts ?? []}
            cards={cardsQuery.data?.cards ?? []}
            categories={categoriesQuery.data?.categories ?? []}
            commercialEnabled={user.businessModeEnabled}
          />

          {user.businessModeEnabled ? (
            <SaleSheet
              open={globalSaleOpen}
              onOpenChange={setGlobalSaleOpen}
            />
          ) : null}
        </>
      );
    },
  });

  function useNavigatePath() {
    const navigate = useNavigate();
    return (path: string) => {
      const queryIndex = path.indexOf('?');
      if (queryIndex !== -1) {
        const pathname = path.slice(0, queryIndex);
        const searchParams = new URLSearchParams(path.slice(queryIndex + 1));
        const searchObj: Record<string, string> = {};
        searchParams.forEach((value, key) => {
          searchObj[key] = value;
        });
        void navigate({ to: pathname, search: searchObj as never });
        return;
      }
      void navigate({ to: path });
    };
  }

  const painelRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/painel',
    component: function PainelRouteComponent() {
      const go = useNavigatePath();
      return (
        <Suspense
          fallback={
            <div aria-busy="true" className="space-y-4">
              <Skeleton rounded="pill" className="h-11 w-40" />
              <Skeleton rounded="card" className="h-56 w-full" />
              <Skeleton rounded="card" className="h-36 w-full" />
            </div>
          }
        >
          <DashboardPage onNavigate={go} />
        </Suspense>
      );
    },
  });

  const extratoRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/extrato',
    component: function ExtratoRouteComponent() {
      return (
        <Suspense
          fallback={
            <div aria-busy="true" className="space-y-4">
              <Skeleton rounded="control" className="h-9 w-40" />
              <Skeleton rounded="card" className="h-28 w-full" />
              <Skeleton rounded="card" className="h-64 w-full" />
            </div>
          }
        >
          <ExtractPage />
        </Suspense>
      );
    },
  });

  const carteiraRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/carteira',
    component: function CarteiraRouteComponent() {
      const go = useNavigatePath();
      return (
        <Suspense
          fallback={
            <div aria-busy="true" className="space-y-4">
              <Skeleton rounded="control" className="h-9 w-40" />
              <Skeleton rounded="card" className="h-64 w-full" />
              <Skeleton rounded="card" className="h-44 w-full" />
            </div>
          }
        >
          <WalletPage onNavigate={go} />
        </Suspense>
      );
    },
  });

  const carteiraCartoesRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/carteira/cartoes',
    component: function CarteiraCartoesRouteComponent() {
      const go = useNavigatePath();
      return (
        <Suspense
          fallback={
            <div aria-busy="true" className="space-y-4">
              <Skeleton rounded="control" className="h-9 w-40" />
              <Skeleton rounded="card" className="h-56 w-full" />
              <Skeleton rounded="card" className="h-64 w-full" />
            </div>
          }
        >
          <CardsPage onNavigate={go} />
        </Suspense>
      );
    },
  });

  const planejarRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/planejar',
    component: function PlanejarRouteComponent() {
      return (
        <Suspense
          fallback={
            <div aria-busy="true" className="space-y-4">
              <Skeleton rounded="control" className="h-9 w-40" />
              <Skeleton rounded="control" className="h-11 w-full max-w-[480px]" />
              <Skeleton rounded="card" className="h-56 w-full" />
            </div>
          }
        >
          <PlanningPage />
        </Suspense>
      );
    },
  });

  const commercialSuspenseFallback = (
    <div aria-busy="true" className="space-y-4">
      <Skeleton rounded="control" className="h-9 w-40" />
      <Skeleton rounded="control" className="h-11 w-full max-w-[540px]" />
      <Skeleton rounded="card" className="h-56 w-full" />
    </div>
  );

  const comercialRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/comercial',
    component: function ComercialRouteComponent() {
      const go = useNavigatePath();
      return (
        <Suspense fallback={commercialSuspenseFallback}>
          <CommercialPage view="overview" onNavigate={go} />
        </Suspense>
      );
    },
  });

  const comercialVendasRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/comercial/vendas',
    validateSearch: parseCommercialSalesSearch,
    component: function ComercialVendasRouteComponent() {
      const go = useNavigatePath();
      const search = comercialVendasRoute.useSearch();
      return (
        <Suspense fallback={commercialSuspenseFallback}>
          <CommercialPage
            view="sales"
            onNavigate={go}
            initialSalesFilter={search.status ?? 'all'}
            initialClientId={search.clientId}
            initialOpenNewSale={search.action === 'new'}
          />
        </Suspense>
      );
    },
  });

  const comercialClientesRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/comercial/clientes',
    component: function ComercialClientesRouteComponent() {
      const go = useNavigatePath();
      return (
        <Suspense fallback={commercialSuspenseFallback}>
          <CommercialPage view="clients" onNavigate={go} />
        </Suspense>
      );
    },
  });

  const comercialCatalogoRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/comercial/catalogo',
    component: function ComercialCatalogoRouteComponent() {
      const go = useNavigatePath();
      return (
        <Suspense fallback={commercialSuspenseFallback}>
          <CommercialPage view="catalog" onNavigate={go} />
        </Suspense>
      );
    },
  });

  const retrospectivaRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/retrospectiva',
    component: function RetrospectivaRouteComponent() {
      const go = useNavigatePath();
      return (
        <RoutePlaceholderPage
          title="Retrospectiva"
          subtitle="Resumo mensal consolidado de meses anteriores fechados."
          currentPath="/retrospectiva"
          icon="wrapped"
          headerAction={
            <Button variant="secondary" size="sm" onClick={() => go('/painel')}>
              Fechar
            </Button>
          }
          emptyTitle="Nenhuma retrospectiva disponível"
          emptyDescription="Ao concluir um mês fechado com movimentações, seus indicadores aparecerão aqui."
          emptyActionLabel="Voltar ao Painel"
          onEmptyAction={() => go('/painel')}
        />
      );
    },
  });

  const notificacoesRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/notificacoes',
    component: function NotificacoesRouteComponent() {
      const go = useNavigatePath();
      return (
        <RoutePlaceholderPage
          title="Notificações"
          subtitle="Alertas de vencimentos, faturas, fiados e preferências de Web Push."
          currentPath="/notificacoes"
          icon="notifications"
          emptyTitle="Tudo em dia por aqui"
          emptyDescription="Nenhum alerta pendente no momento."
          emptyActionLabel="Voltar ao Painel"
          onEmptyAction={() => go('/painel')}
        />
      );
    },
  });

  const configuracoesRoute = createRoute({
    getParentRoute: () => authenticatedLayoutRoute,
    path: '/configuracoes',
    component: function ConfiguracoesRouteComponent() {
      const navigate = useNavigate();
      return (
        <SettingsPage
          onLoggedOut={() => {
            void navigate({ to: '/entrar', replace: true });
          }}
        />
      );
    },
  });

  const routeTree = rootRoute.addChildren([
    indexRoute,
    loginRoute,
    authenticatedLayoutRoute.addChildren([
      painelRoute,
      extratoRoute,
      carteiraRoute,
      carteiraCartoesRoute,
      planejarRoute,
      comercialRoute,
      comercialVendasRoute,
      comercialClientesRoute,
      comercialCatalogoRoute,
      retrospectivaRoute,
      notificacoesRoute,
      configuracoesRoute,
    ]),
  ]);

  return createRouter({
    routeTree,
    history: options.history,
    defaultPreload: 'intent',
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
