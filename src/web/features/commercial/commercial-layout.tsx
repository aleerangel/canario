import type { ReactNode } from 'react';
import { addMonthsToYearMonth } from '@domain/date';
import {
  AppShellHeaderLeft,
  Button,
  Card,
  CardContent,
  MonthPicker,
  PlusIcon,
  StoreIcon,
  cn,
} from '@web/components/ui';
import { formatYearMonthShort } from '@web/lib/format';

export type CommercialView = 'overview' | 'sales' | 'clients' | 'catalog';

export const COMMERCIAL_TABS: ReadonlyArray<{
  view: CommercialView;
  path: string;
  label: string;
  heading: string;
}> = [
  {
    view: 'overview',
    path: '/comercial',
    label: 'Raio-X',
    heading: 'Comercial',
  },
  {
    view: 'sales',
    path: '/comercial/vendas',
    label: 'Vendas',
    heading: 'Vendas & Fiados',
  },
  {
    view: 'clients',
    path: '/comercial/clientes',
    label: 'Clientes',
    heading: 'Clientes',
  },
  {
    view: 'catalog',
    path: '/comercial/catalogo',
    label: 'Catálogo',
    heading: 'Catálogo',
  },
];

export interface CommercialDisabledViewProps {
  heading: string;
  onNavigate: (path: string) => void;
}

export function CommercialDisabledView({
  heading,
  onNavigate,
}: CommercialDisabledViewProps) {
  return (
    <section className="space-y-4">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          {heading}
        </h1>
      </AppShellHeaderLeft>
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
            Ative o modo comercial em Configurações para acessar Raio-X, Vendas,
            Clientes e Catálogo.
          </p>
          <Button
            variant="primary"
            onClick={() => onNavigate('/configuracoes')}
          >
            Ir para Configurações
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}

export interface CommercialHeaderProps {
  view: CommercialView;
  month: string;
  onMonthChange: (nextMonth: string) => void;
  showMonthPicker?: boolean;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
  onNavigate: (path: string) => void;
  children?: ReactNode;
}

export function CommercialHeader({
  view,
  month,
  onMonthChange,
  showMonthPicker = true,
  primaryActionLabel,
  onPrimaryAction,
  onNavigate,
}: CommercialHeaderProps) {
  const activeTab =
    COMMERCIAL_TABS.find((tab) => tab.view === view) ?? COMMERCIAL_TABS[0]!;

  return (
    <div className="space-y-3.5">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          {activeTab.heading}
        </h1>
      </AppShellHeaderLeft>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <nav
          aria-label="Sub-navegação do Comercial"
          className="grid grid-cols-4 gap-1 bg-surface-card border border-border-hairline rounded-control p-1 w-full lg:w-auto lg:min-w-[400px] max-w-[540px]"
        >
          {COMMERCIAL_TABS.map((tab) => {
            const isActive = tab.view === view;
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => onNavigate(tab.path)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'pressable min-h-11 lg:min-h-9 px-2 rounded-btn-row text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  isActive
                    ? 'bg-surface-elevated text-text-primary shadow-specular'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 w-full lg:w-auto">
          {showMonthPicker ? (
            <MonthPicker
              label={formatYearMonthShort(month)}
              onPrevious={() => onMonthChange(addMonthsToYearMonth(month, -1))}
              onNext={() => onMonthChange(addMonthsToYearMonth(month, 1))}
            />
          ) : null}

          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<PlusIcon size={15} />}
            onClick={onPrimaryAction}
            className="min-h-11 lg:min-h-9"
          >
            {primaryActionLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
