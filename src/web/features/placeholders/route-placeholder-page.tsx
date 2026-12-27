import type { ReactNode } from 'react';
import {
  Badge,
  BellIcon,
  Button,
  Card,
  CardContent,
  CreditCardIcon,
  DashboardIcon,
  ExtractIcon,
  PlanningIcon,
  StoreIcon,
  WalletIcon,
} from '@web/components/ui';
import {
  ScreenStateView,
  type ScreenLifecycleState,
} from '@web/features/shared/screen-state-view';
import { cn } from '@web/components/ui';

export interface SubTabLink {
  path: string;
  label: string;
}

export interface RoutePlaceholderPageProps {
  title: string;
  subtitle: string;
  currentPath: string;
  icon: 'dashboard' | 'extract' | 'wallet' | 'cards' | 'planning' | 'commercial' | 'wrapped' | 'notifications';
  emptyTitle: string;
  emptyDescription: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void | Promise<unknown>;
  subTabs?: SubTabLink[];
  onNavigate?: (path: string) => void;
  headerAction?: ReactNode;
  commercialDisabled?: boolean;
  stateOverride?: ScreenLifecycleState;
  offline?: boolean;
  lastSyncMinutesAgo?: number | null;
  queuedCount?: number;
  errorTitle?: string;
  errorDescription?: string;
  onRetry?: () => void | Promise<unknown>;
  successMessage?: string;
}

function renderPlaceholderIcon(icon: RoutePlaceholderPageProps['icon']) {
  switch (icon) {
    case 'dashboard':
      return <DashboardIcon size={24} />;
    case 'extract':
      return <ExtractIcon size={24} />;
    case 'wallet':
      return <WalletIcon size={24} />;
    case 'cards':
      return <CreditCardIcon size={24} />;
    case 'planning':
      return <PlanningIcon size={24} />;
    case 'commercial':
      return <StoreIcon size={24} />;
    case 'wrapped':
      return <DashboardIcon size={24} />;
    case 'notifications':
      return <BellIcon size={24} />;
  }
}

export function RoutePlaceholderPage({
  title,
  subtitle,
  currentPath,
  icon,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  subTabs,
  onNavigate,
  headerAction,
  commercialDisabled = false,
  stateOverride,
  offline = false,
  lastSyncMinutesAgo = null,
  queuedCount = 0,
  errorTitle,
  errorDescription,
  onRetry,
  successMessage,
}: RoutePlaceholderPageProps) {
  if (commercialDisabled) {
    return (
      <section className="space-y-4">
        <header className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold tracking-tight text-text-primary">
            {title}
          </h1>
        </header>
        <Card className="max-w-[440px] mx-auto my-8 text-center">
          <CardContent className="py-10 px-6 flex flex-col items-center">
            <div
              aria-hidden="true"
              className="h-13 w-13 rounded-fab bg-surface-subtle text-text-secondary grid place-items-center mb-3.5"
            >
              <StoreIcon size={24} />
            </div>
            <h2 className="text-base font-bold text-text-primary mb-1.5">
              Modo comercial desativado
            </h2>
            <p className="text-sm text-text-secondary mb-5 max-w-[340px]">
              Ative o modo comercial em Configurações para acessar Raio-X, Vendas, Clientes e Catálogo.
            </p>
            {onNavigate ? (
              <Button variant="primary" onClick={() => onNavigate('/configuracoes')}>
                Ir para Configurações
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </section>
    );
  }

  const resolvedState: ScreenLifecycleState = stateOverride ?? 'empty';

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-text-primary">
              {title}
            </h1>
            <Badge variant="info">Em preparação</Badge>
          </div>
          <p className="text-xs text-text-secondary mt-0.5">{subtitle}</p>
        </div>
        {headerAction}
      </header>

      {subTabs && subTabs.length > 0 && onNavigate ? (
        <nav
          aria-label={`Sub-navegação de ${title}`}
          className="inline-flex flex-wrap gap-1 bg-surface-card border border-border-hairline rounded-control p-1"
        >
          {subTabs.map((tab) => {
            const active = currentPath === tab.path;
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => onNavigate(tab.path)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'pressable min-h-9 px-3 rounded-btn-row text-xs font-semibold cursor-pointer',
                  active
                    ? 'bg-surface-elevated text-text-primary'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      ) : null}

      <ScreenStateView
        state={resolvedState}
        icon={renderPlaceholderIcon(icon)}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
        emptyActionLabel={emptyActionLabel}
        onEmptyAction={onEmptyAction}
        offline={offline}
        lastSyncMinutesAgo={lastSyncMinutesAgo}
        queuedCount={queuedCount}
        errorTitle={errorTitle}
        errorDescription={errorDescription}
        onRetry={onRetry}
        successMessage={successMessage}
      />
    </section>
  );
}
