import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { BrandMark } from './brand-mark';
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
  type IconProps,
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

interface MobileNavItem {
  path: string;
  label: string;
  icon: ComponentType<IconProps>;
  matchPrefix?: boolean;
}

function isRouteActive(
  currentPath: string,
  item: Pick<NavItem, 'path' | 'matchPrefix'>,
): boolean {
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

const MOBILE_LEFT_TABS: MobileNavItem[] = [
  { path: '/painel', label: 'Painel', icon: DashboardIcon },
  { path: '/extrato', label: 'Extrato', icon: ExtractIcon },
];

const MOBILE_RIGHT_TABS: MobileNavItem[] = [
  {
    path: '/carteira',
    label: 'Carteira',
    icon: WalletIcon,
    matchPrefix: true,
  },
  { path: '/planejar', label: 'Planejar', icon: PlanningIcon },
];

export interface AppShellHeaderSlotProps {
  children: ReactNode;
}

interface AppShellHeaderSlotsContextValue {
  leftContainer: HTMLDivElement | null;
  rightContainer: HTMLDivElement | null;
}

const AppShellHeaderSlotsContext =
  createContext<AppShellHeaderSlotsContextValue | null>(null);

/**
 * Projeta o conteúdo principal esquerdo da rota (ex.: MonthPicker ou <h1>)
 * diretamente no <header> global do AppShell sem duplicar estado no router.
 * Quando renderizado fora de um AppShell (ex.: testes isolados), renderiza inline.
 */
export function AppShellHeaderLeft({ children }: AppShellHeaderSlotProps) {
  const slots = useContext(AppShellHeaderSlotsContext);
  if (!slots) {
    return <>{children}</>;
  }
  if (!slots.leftContainer) {
    return null;
  }
  return createPortal(children, slots.leftContainer);
}

/**
 * Projeta ações complementares da rota à esquerda dos controles globais
 * no <header> do AppShell. Renderiza inline se usado fora de um AppShell.
 */
export function AppShellHeaderRight({ children }: AppShellHeaderSlotProps) {
  const slots = useContext(AppShellHeaderSlotsContext);
  if (!slots) {
    return <>{children}</>;
  }
  if (!slots.rightContainer) {
    return null;
  }
  return createPortal(children, slots.rightContainer);
}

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
  const [leftContainer, setLeftContainer] = useState<HTMLDivElement | null>(
    null,
  );
  const [rightContainer, setRightContainer] = useState<HTMLDivElement | null>(
    null,
  );

  const headerSlots = useMemo(
    () => ({ leftContainer, rightContainer }),
    [leftContainer, rightContainer],
  );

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
            <BrandMark
              aria-hidden="true"
              className="h-8 w-8 rounded-lg overflow-hidden border border-border-hairline"
            />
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
          <header className="flex items-center justify-between gap-2 px-4 pt-2 pb-1.5 lg:gap-2.5 lg:px-8 lg:pt-6 lg:pb-3">
            <div
              ref={setLeftContainer}
              data-slot="app-shell-header-left"
              className="min-w-0 flex-1 flex items-center gap-2"
            >
              {headerLeft}
            </div>

            <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
              <div
                ref={setRightContainer}
                data-slot="app-shell-header-right"
                className="flex items-center gap-1.5 lg:gap-2 empty:hidden"
              >
                {headerRight}
              </div>

              {commercialEnabled ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/comercial')}
                  aria-label="Abrir módulo de Vendas e Fiados"
                  aria-current={
                    currentPath.startsWith('/comercial') ? 'page' : undefined
                  }
                  className={cn(
                    'pressable lg:hidden inline-flex items-center gap-1 h-9 px-2.5 rounded-pill',
                    'bg-surface-card border border-border-hairline text-xs font-semibold cursor-pointer',
                    currentPath.startsWith('/comercial')
                      ? 'text-accent-interactive border-accent-interactive'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  <StoreIcon size={14} />
                  <span>Vendas</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => onNavigate('/notificacoes')}
                aria-label={notificationsLabel}
                aria-current={
                  currentPath === '/notificacoes' ? 'page' : undefined
                }
                className="pressable relative h-9 w-9 lg:h-11 lg:w-11 rounded-pill bg-surface-card border border-border-hairline grid place-items-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer"
              >
                <BellIcon size={17} />
                {unreadNotifications > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2 lg:top-2.5 lg:right-2.5 h-2 w-2 rounded-pill bg-semantic-danger ring-2 ring-surface-card"
                  />
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/configuracoes')}
                aria-label="Configurações"
                aria-current={
                  currentPath === '/configuracoes' ? 'page' : undefined
                }
                className="pressable lg:hidden h-9 w-9 rounded-pill bg-surface-card border border-border-hairline grid place-items-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer"
              >
                <SettingsIcon size={17} />
              </button>
            </div>
          </header>

          <AppShellHeaderSlotsContext.Provider value={headerSlots}>
            <main className="flex-1 min-w-0 px-4 pt-1 pb-24 lg:px-8 lg:pt-2 lg:pb-12 overflow-x-hidden">
              {banner}
              {children}
            </main>
          </AppShellHeaderSlotsContext.Provider>
        </div>
      </div>

      {/* Barra Inferior Mobile fixa com 4 abas + FAB central BrandMark B1 e Safe Area iOS */}
      <nav
        aria-label="Navegação inferior"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-surface-chrome backdrop-blur-[20px] border-t border-border-hairline px-2 pt-1.5 safe-area-bottom-nav grid grid-cols-[1fr_1fr_auto_1fr_1fr] items-center"
      >
        {MOBILE_LEFT_TABS.map((item) => {
          const active = isRouteActive(currentPath, item);
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'pressable min-h-11 flex flex-col items-center justify-center gap-0.5 text-xs cursor-pointer',
                active
                  ? 'font-extrabold text-accent-interactive'
                  : 'font-bold text-text-secondary',
              )}
            >
              <Icon size={20} strokeWidth={active ? 2.5 : 2.3} />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onQuickAction}
          aria-label="Nova ação rápida"
          className="pressable relative mx-2 -mt-3.5 h-[52px] w-[52px] rounded-[16px] p-[1.5px] fab-brand-ring cursor-pointer"
        >
          <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[14.5px] bg-surface-canvas">
            <BrandMark crop="fab" aria-hidden="true" className="h-full w-full" />
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 -bottom-2 grid h-[18px] w-[18px] place-items-center rounded-pill bg-accent-solid text-text-on-accent ring-2 ring-surface-chrome"
          >
            <PlusIcon size={11} strokeWidth={3} aria-hidden="true" />
          </span>
        </button>

        {MOBILE_RIGHT_TABS.map((item) => {
          const active = isRouteActive(currentPath, item);
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'pressable min-h-11 flex flex-col items-center justify-center gap-0.5 text-xs cursor-pointer',
                active
                  ? 'font-extrabold text-accent-interactive'
                  : 'font-bold text-text-secondary',
              )}
            >
              <Icon size={20} strokeWidth={active ? 2.5 : 2.3} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
