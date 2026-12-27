import type { ReactNode } from 'react';
import { cn } from './cn';
import {
  BellIcon,
  CreditCardIcon,
  DashboardIcon,
  ExtractIcon,
  PlanningIcon,
  PlusIcon,
  SettingsIcon,
  StoreIcon,
  WalletIcon,
} from './icons';

export interface AppShellUser {
  name: string;
  initials: string;
}

export interface AppShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onQuickAction: () => void;
  commercialEnabled?: boolean;
  unreadNotifications?: number;
  user?: AppShellUser;
  banner?: ReactNode;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  children: ReactNode;
}

interface NavItem {
  path: string;
  label: string;
  icon: ReactNode;
  matchPrefix?: boolean;
}

function isRouteActive(currentPath: string, item: NavItem): boolean {
  if (item.path === '/carteira') {
    return currentPath === '/carteira';
  }
  if (item.matchPrefix) {
    return currentPath === item.path || currentPath.startsWith(`${item.path}/`);
  }
  return currentPath === item.path;
}

const DESKTOP_FINANCE_ITEMS: NavItem[] = [
  { path: '/painel', label: 'Painel', icon: <DashboardIcon size={18} /> },
  { path: '/extrato', label: 'Extrato', icon: <ExtractIcon size={18} /> },
  { path: '/carteira', label: 'Carteira', icon: <WalletIcon size={18} /> },
  {
    path: '/carteira/cartoes',
    label: 'Cartões',
    icon: <CreditCardIcon size={18} />,
    matchPrefix: true,
  },
  { path: '/planejar', label: 'Planejar', icon: <PlanningIcon size={18} /> },
];

const DESKTOP_COMMERCIAL_ITEMS: NavItem[] = [
  {
    path: '/comercial',
    label: 'Raio-X & Vendas',
    icon: <StoreIcon size={18} />,
    matchPrefix: true,
  },
];

const MOBILE_LEFT_TABS: NavItem[] = [
  { path: '/painel', label: 'Painel', icon: <DashboardIcon size={19} /> },
  { path: '/extrato', label: 'Extrato', icon: <ExtractIcon size={19} /> },
];

const MOBILE_RIGHT_TABS: NavItem[] = [
  {
    path: '/carteira',
    label: 'Carteira',
    icon: <WalletIcon size={19} />,
    matchPrefix: true,
  },
  { path: '/planejar', label: 'Planejar', icon: <PlanningIcon size={19} /> },
];

export function AppShell({
  currentPath,
  onNavigate,
  onQuickAction,
  commercialEnabled = true,
  unreadNotifications = 0,
  user = { name: 'Conta', initials: 'CN' },
  banner,
  headerLeft,
  headerRight,
  children,
}: AppShellProps) {
  const notificationsLabel =
    unreadNotifications > 0
      ? `Notificações (${unreadNotifications} não lidas)`
      : 'Notificações';

  return (
    <div className="min-h-dvh w-full bg-surface-canvas text-text-primary flex flex-col lg:flex-row overflow-x-hidden">
      {/* Sidebar Desktop fixa 232px compacta (<= 680px sem rolagem interna) */}
      <aside
        aria-label="Navegação principal"
        className="hidden lg:flex lg:flex-col lg:justify-between w-[232px] shrink-0 bg-surface-card border-r border-border-hairline px-3.5 py-5 sticky top-0 h-dvh"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 px-2.5 pb-4">
            <span
              aria-hidden="true"
              className="brand-mark-gradient h-7 w-7 rounded-btn-row grid place-items-center text-surface-canvas font-extrabold text-sm"
            >
              C
            </span>
            <span className="text-base font-extrabold tracking-tight text-text-primary">
              Canário
            </span>
          </div>

          <button
            type="button"
            onClick={onQuickAction}
            className="pressable w-full min-h-10 px-3 mb-4 rounded-control bg-accent-solid text-text-on-accent text-sm font-semibold flex items-center justify-center gap-2 hover:bg-accent-solid-hover active:bg-accent-solid-active cursor-pointer"
          >
            <PlusIcon size={16} strokeWidth={2.2} />
            <span>Ação rápida</span>
          </button>

          <nav aria-label="Menu de finanças">
            <p className="px-2.5 pt-2 pb-1.5 text-xs font-semibold text-text-muted">
              Finanças
            </p>
            <ul className="space-y-0.5">
              {DESKTOP_FINANCE_ITEMS.map((item) => {
                const active = isRouteActive(currentPath, item);
                return (
                  <li key={item.path}>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.path)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'pressable w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-sm text-left cursor-pointer',
                        active
                          ? 'bg-surface-subtle text-text-primary font-semibold'
                          : 'text-text-secondary font-medium hover:bg-surface-subtle/50 hover:text-text-primary',
                      )}
                    >
                      <span className={cn(active && 'text-accent-interactive')}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {commercialEnabled ? (
              <div className="mt-2">
                <p className="px-2.5 pt-2 pb-1.5 text-xs font-semibold text-text-muted">
                  Comercial
                </p>
                <ul className="space-y-0.5">
                  {DESKTOP_COMMERCIAL_ITEMS.map((item) => {
                    const active = isRouteActive(currentPath, item);
                    return (
                      <li key={item.path}>
                        <button
                          type="button"
                          onClick={() => onNavigate(item.path)}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'pressable w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-sm text-left cursor-pointer',
                            active
                              ? 'bg-surface-subtle text-text-primary font-semibold'
                              : 'text-text-secondary font-medium hover:bg-surface-subtle/50 hover:text-text-primary',
                          )}
                        >
                          <span className={cn(active && 'text-accent-interactive')}>
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </nav>
        </div>

        {/* Rodapé exclusivo da Sidebar Desktop para perfil/configurações */}
        <div className="border-t border-border-hairline pt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/configuracoes')}
            aria-current={currentPath === '/configuracoes' ? 'page' : undefined}
            className="pressable flex-1 min-w-0 flex items-center gap-2.5 rounded-control p-1 text-left hover:bg-surface-subtle/50 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="h-8 w-8 rounded-pill bg-surface-elevated grid place-items-center text-xs font-bold text-text-primary shrink-0"
            >
              {user.initials}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-text-primary truncate">
                {user.name}
              </span>
              <span className="block text-xs text-text-muted">Configurações</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/configuracoes')}
            aria-label="Abrir configurações"
            className="pressable h-9 w-9 rounded-pill bg-surface-subtle border border-border-hairline grid place-items-center text-text-secondary hover:text-text-primary hover:bg-surface-elevated cursor-pointer shrink-0"
          >
            <SettingsIcon size={16} />
          </button>
        </div>
      </aside>

      {/* Área Principal Responsiva */}
      <div className="flex-1 min-w-0 flex flex-col safe-area-top">
        <div className="w-full max-w-[1360px] mx-auto flex-1 min-w-0 flex flex-col">
          <header className="flex items-center justify-between gap-2.5 px-4 pt-3 pb-2 lg:px-8 lg:pt-6 lg:pb-3">
          <div className="min-w-0 flex items-center gap-2">{headerLeft}</div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight}

            {commercialEnabled ? (
              <button
                type="button"
                onClick={() => onNavigate('/comercial')}
                aria-label="Abrir módulo de Vendas e Fiados"
                aria-current={
                  currentPath.startsWith('/comercial') ? 'page' : undefined
                }
                className={cn(
                  'pressable lg:hidden inline-flex items-center gap-1.5 min-h-11 px-3 rounded-pill',
                  'bg-surface-card border border-border-hairline text-xs font-semibold cursor-pointer',
                  currentPath.startsWith('/comercial')
                    ? 'text-accent-interactive border-accent-interactive'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <StoreIcon size={15} />
                <span>Vendas</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => onNavigate('/notificacoes')}
              aria-label={notificationsLabel}
              aria-current={currentPath === '/notificacoes' ? 'page' : undefined}
              className="pressable relative h-11 w-11 rounded-pill bg-surface-card border border-border-hairline grid place-items-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer"
            >
              <BellIcon size={18} />
              {unreadNotifications > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 h-2 w-2 rounded-pill bg-semantic-danger ring-2 ring-surface-card"
                />
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/configuracoes')}
              aria-label="Configurações"
              aria-current={currentPath === '/configuracoes' ? 'page' : undefined}
              className="pressable lg:hidden h-11 w-11 rounded-pill bg-surface-card border border-border-hairline grid place-items-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer"
            >
              <SettingsIcon size={18} />
            </button>
          </div>
        </header>

          <main className="flex-1 min-w-0 px-4 pt-1 pb-28 lg:px-8 lg:pt-2 lg:pb-12 overflow-x-hidden">
            {banner}
            {children}
          </main>
        </div>
      </div>

      {/* Barra Inferior Mobile fixa com 4 abas + FAB central "+" e Safe Area iOS */}
      <nav
        aria-label="Navegação inferior"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-surface-chrome backdrop-blur-[20px] border-t border-border-hairline px-2 pt-2 safe-area-bottom-nav grid grid-cols-[1fr_1fr_auto_1fr_1fr] items-center"
      >
        {MOBILE_LEFT_TABS.map((item) => {
          const active = isRouteActive(currentPath, item);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'pressable min-h-11 flex flex-col items-center justify-center gap-0.5 text-xs font-semibold cursor-pointer',
                active ? 'text-accent-interactive' : 'text-text-muted',
              )}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onQuickAction}
          aria-label="Nova ação rápida"
          className="pressable mx-2 h-12 w-12 rounded-fab bg-accent-solid hover:bg-accent-solid-hover active:bg-accent-solid-active text-text-on-accent shadow-fab grid place-items-center cursor-pointer"
        >
          <PlusIcon size={22} strokeWidth={2.2} />
        </button>

        {MOBILE_RIGHT_TABS.map((item) => {
          const active = isRouteActive(currentPath, item);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'pressable min-h-11 flex flex-col items-center justify-center gap-0.5 text-xs font-semibold cursor-pointer',
                active ? 'text-accent-interactive' : 'text-text-muted',
              )}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
