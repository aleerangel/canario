import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type {
  CatalogItemDto,
  ClientSummaryDto,
  SaleDto,
} from '@domain/contracts/commercial';
import {
  Badge,
  Card,
  CardContent,
  CardDivider,
  CardHeader,
  ChevronRightIcon,
  SearchIcon,
  SegmentedControl,
  Skeleton,
  StoreIcon,
  Switch,
  cn,
  formatCentsToBRL,
  type SegmentedControlOption,
} from '@web/components/ui';
import { useMeQuery } from '@web/features/auth/use-session';
import { AmortizeSaleSheet } from '@web/features/commercial/amortize-sale-sheet';
import { CatalogItemSheet } from '@web/features/commercial/catalog-item-sheet';
import {
  ClientDetailSheet,
  ClientFormSheet,
} from '@web/features/commercial/client-sheets';
import {
  COMMERCIAL_TABS,
  CommercialDisabledView,
  CommercialHeader,
  type CommercialView,
} from '@web/features/commercial/commercial-layout';
import { SaleSheet } from '@web/features/commercial/sale-sheet';
import {
  useCatalogItemsQuery,
  useClientsQuery,
  useCommercialOverviewQuery,
  useSalesQuery,
} from '@web/features/commercial/use-commercial';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import { useAccountsQuery } from '@web/features/wallet/use-wallet';
import {
  formatBpsPercent,
  formatIsoDateShort,
  formatSignedBpsPercent,
  getCurrentYearMonth,
} from '@web/lib/format';

const CommercialEvolutionChart = lazy(
  () => import('@web/features/commercial/commercial-evolution-chart'),
);

export type SalesFilterKind = 'all' | 'cash' | 'open' | 'overdue' | 'paid';
type CatalogTypeFilter = 'all' | 'service' | 'product';

export interface CommercialPageProps {
  view: CommercialView;
  onNavigate: (path: string) => void;
  initialSalesFilter?: SalesFilterKind;
  initialClientId?: string;
  initialOpenNewSale?: boolean;
}

const EVOLUTION_OPTIONS: readonly SegmentedControlOption<'6' | '12'>[] = [
  { value: '6', label: '6m' },
  { value: '12', label: '12m' },
];

const SALES_FILTER_PILLS: ReadonlyArray<{
  value: SalesFilterKind;
  label: string;
}> = [
  { value: 'all', label: 'Todas' },
  { value: 'cash', label: 'À vista' },
  { value: 'open', label: 'Fiados' },
  { value: 'overdue', label: 'Vencidos' },
  { value: 'paid', label: 'Quitadas' },
];

const CATALOG_TYPE_OPTIONS: readonly SegmentedControlOption<CatalogTypeFilter>[] =
  [
    { value: 'all', label: 'Todos' },
    { value: 'service', label: 'Serviços' },
    { value: 'product', label: 'Produtos' },
  ];

function CommercialLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Carregando módulo comercial"
      className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4 lg:gap-6"
    >
      <div className="space-y-4">
        <Skeleton rounded="card" className="h-44 w-full" />
        <Skeleton rounded="card" className="h-32 w-full" />
      </div>
      <div className="space-y-4">
        <Skeleton rounded="card" className="h-48 w-full" />
        <Skeleton rounded="card" className="h-44 w-full" />
      </div>
    </div>
  );
}

export function CommercialPage({
  view,
  onNavigate,
  initialSalesFilter = 'all',
  initialClientId,
  initialOpenNewSale = false,
}: CommercialPageProps) {
  const meQuery = useMeQuery();
  const commercialEnabled = meQuery.data?.user.businessModeEnabled ?? true;

  const [month, setMonth] = useState<string>(() => getCurrentYearMonth());
  const [evolutionMonths, setEvolutionMonths] = useState<6 | 12>(6);

  // Filtros de Vendas
  const [salesFilter, setSalesFilter] =
    useState<SalesFilterKind>(initialSalesFilter);
  const [salesSearch, setSalesSearch] = useState('');

  // Filtros de Clientes
  const [clientSearch, setClientSearch] = useState('');
  const [includeArchivedClients, setIncludeArchivedClients] = useState(false);

  // Filtros de Catálogo
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogTypeFilter, setCatalogTypeFilter] =
    useState<CatalogTypeFilter>('all');
  const [includeInactiveCatalog, setIncludeInactiveCatalog] = useState(false);

  // Folhas / Modais
  const [saleSheetOpen, setSaleSheetOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<SaleDto | null>(null);
  const [presetSaleClientId, setPresetSaleClientId] = useState<string | null>(
    null,
  );
  const [amortizingSale, setAmortizingSale] = useState<SaleDto | null>(null);

  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [selectedClientFallback, setSelectedClientFallback] =
    useState<ClientSummaryDto | null>(null);
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientSummaryDto | null>(
    null,
  );

  const [catalogSheetOpen, setCatalogSheetOpen] = useState(false);
  const [editingCatalogItem, setEditingCatalogItem] =
    useState<CatalogItemDto | null>(null);

  // Reage a parâmetros iniciais de URL (/comercial/vendas?clientId=...&action=new&status=open)
  useEffect(() => {
    setSalesFilter(initialSalesFilter);
  }, [initialSalesFilter]);

  useEffect(() => {
    if (view === 'sales' && initialOpenNewSale) {
      setEditingSale(null);
      setPresetSaleClientId(initialClientId ?? null);
      setSaleSheetOpen(true);
    }
  }, [view, initialOpenNewSale, initialClientId]);

  const overviewQuery = useCommercialOverviewQuery(
    { month, evolutionMonths },
    { enabled: commercialEnabled && view === 'overview' },
  );

  const salesQuery = useSalesQuery(
    {
      month:
        salesFilter === 'open' || salesFilter === 'overdue' ? undefined : month,
      status:
        salesFilter === 'open' || salesFilter === 'overdue'
          ? 'open'
          : salesFilter === 'paid'
            ? 'paid'
            : 'all',
      paymentMode: salesFilter === 'cash' ? 'cash' : 'all',
    },
    { enabled: commercialEnabled && view === 'sales' },
  );

  const clientsQuery = useClientsQuery(
    { includeArchived: includeArchivedClients },
    { enabled: commercialEnabled && view === 'clients' },
  );

  const catalogQuery = useCatalogItemsQuery(
    {
      includeInactive: includeInactiveCatalog,
      itemType: catalogTypeFilter,
    },
    { enabled: commercialEnabled && view === 'catalog' },
  );

  const accountsQuery = useAccountsQuery({
    enabled: commercialEnabled && Boolean(amortizingSale),
  });

  const filteredSales = useMemo(() => {
    const raw = salesQuery.data?.sales ?? [];
    const term = salesSearch.trim().toLowerCase();
    return raw.filter((sale) => {
      if (salesFilter === 'overdue' && !sale.isOverdue) {
        return false;
      }
      if (!term) return true;
      const itemsText = sale.items
        .map((item) => item.itemNameSnapshot)
        .join(' ');
      return `${sale.clientName} ${itemsText} ${sale.notes ?? ''}`
        .toLowerCase()
        .includes(term);
    });
  }, [salesQuery.data, salesFilter, salesSearch]);

  const filteredClients = useMemo(() => {
    const raw = clientsQuery.data?.clients ?? [];
    const term = clientSearch.trim().toLowerCase();
    if (!term) return raw;
    return raw.filter((client) =>
      `${client.name} ${client.phone ?? ''} ${client.notes ?? ''}`
        .toLowerCase()
        .includes(term),
    );
  }, [clientsQuery.data, clientSearch]);

  const filteredCatalog = useMemo(() => {
    const raw = catalogQuery.data?.items ?? [];
    const term = catalogSearch.trim().toLowerCase();
    if (!term) return raw;
    return raw.filter((item) => item.name.toLowerCase().includes(term));
  }, [catalogQuery.data, catalogSearch]);

  const activeTabMeta =
    COMMERCIAL_TABS.find((tab) => tab.view === view) ?? COMMERCIAL_TABS[0]!;

  if (!commercialEnabled) {
    return (
      <CommercialDisabledView
        heading={activeTabMeta.heading}
        onNavigate={onNavigate}
      />
    );
  }

  function openNewSale(clientId?: string) {
    setEditingSale(null);
    setPresetSaleClientId(clientId ?? null);
    setSaleSheetOpen(true);
  }

  function openEditSale(sale: SaleDto) {
    setEditingSale(sale);
    setPresetSaleClientId(null);
    setSaleSheetOpen(true);
  }

  function handlePrimaryAction() {
    if (view === 'catalog') {
      setEditingCatalogItem(null);
      setCatalogSheetOpen(true);
      return;
    }
    if (view === 'clients') {
      setEditingClient(null);
      setClientFormOpen(true);
      return;
    }
    openNewSale();
  }

  const primaryActionLabel =
    view === 'catalog'
      ? 'Item'
      : view === 'clients'
        ? 'Cliente'
        : 'Venda';

  // ==================== RENDERIZAÇÃO POR VISÃO ====================

  function renderOverview() {
    if (overviewQuery.isPending) {
      return <CommercialLoadingSkeleton />;
    }

    if (overviewQuery.isError || !overviewQuery.data) {
      return (
        <ScreenStateView
          state="error"
          icon={<StoreIcon size={24} />}
          emptyTitle="Comercial"
          emptyDescription=""
          errorTitle="Erro ao carregar o Raio-X comercial"
          errorDescription="Nenhum dado foi alterado. Tente novamente."
          onRetry={() => overviewQuery.refetch()}
        />
      );
    }

    const overview = overviewQuery.data;
    const { summary, fiadoSummary, topClients, topItems, evolution } = overview;

    const hasAnyActivity =
      summary.revenueCents > 0 ||
      summary.expensesCents > 0 ||
      summary.salesCountWithReceipt > 0 ||
      fiadoSummary.openTotalCents > 0 ||
      topClients.length > 0 ||
      topItems.length > 0;

    if (!hasAnyActivity) {
      return (
        <ScreenStateView
          state="empty"
          icon={<StoreIcon size={24} />}
          emptyTitle="Nenhuma movimentação comercial no período"
          emptyDescription="Registre sua primeira venda à vista ou fiado para acompanhar seu faturamento em regime de caixa."
          emptyActionLabel="Registrar venda"
          onEmptyAction={() => openNewSale()}
        />
      );
    }

    const expenseRatioBps =
      summary.revenueCents > 0
        ? Math.round((summary.expensesCents / summary.revenueCents) * 10_000)
        : null;

    const revChangeBps = summary.comparisonVsPrevious.revenueChangeBps;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4 lg:gap-6 items-start">
        {/* Coluna Esquerda */}
        <div className="space-y-4">
          {/* Grade 2x2 de Indicadores */}
          <Card aria-label="Indicadores comerciais">
            <div className="grid grid-cols-2">
              <div className="p-4 border-r border-b border-border-hairline min-w-0">
                <div className="text-xs font-semibold text-text-secondary">
                  Faturamento
                </div>
                <div className="mt-1 text-lg font-extrabold text-semantic-positive tabular-nums whitespace-nowrap">
                  {formatCentsToBRL(summary.revenueCents)}
                </div>
                <div
                  className={cn(
                    'mt-0.5 text-xs tabular-nums',
                    revChangeBps === null
                      ? 'text-text-muted'
                      : revChangeBps >= 0
                        ? 'text-semantic-positive'
                        : 'text-semantic-danger',
                  )}
                >
                  {revChangeBps === null
                    ? 'Sem base anterior'
                    : `${formatSignedBpsPercent(revChangeBps)} vs. mês ant.`}
                </div>
              </div>

              <div className="p-4 border-b border-border-hairline min-w-0">
                <div className="text-xs font-semibold text-text-secondary">
                  Despesas
                </div>
                <div className="mt-1 text-lg font-extrabold text-text-primary tabular-nums whitespace-nowrap">
                  {formatCentsToBRL(summary.expensesCents)}
                </div>
                <div className="mt-0.5 text-xs text-text-muted tabular-nums">
                  {expenseRatioBps !== null
                    ? `${formatBpsPercent(expenseRatioBps, 1)} das entradas`
                    : 'Sem entradas no mês'}
                </div>
              </div>

              <div className="p-4 border-r border-border-hairline min-w-0">
                <div className="text-xs font-semibold text-text-secondary">
                  Lucro líquido
                </div>
                <div
                  className={cn(
                    'mt-1 text-lg font-extrabold tabular-nums whitespace-nowrap',
                    summary.netProfitCents < 0
                      ? 'text-semantic-danger'
                      : 'text-semantic-positive',
                  )}
                >
                  {formatCentsToBRL(summary.netProfitCents)}
                </div>
                <div className="mt-0.5 text-xs text-text-muted tabular-nums">
                  {summary.commercialShareBps !== null
                    ? `Regime de caixa · ${formatBpsPercent(summary.commercialShareBps, 1)} da renda`
                    : 'Regime de caixa'}
                </div>
              </div>

              <div className="p-4 min-w-0">
                <div className="text-xs font-semibold text-text-secondary">
                  Ticket médio
                </div>
                <div className="mt-1 text-lg font-extrabold text-text-primary tabular-nums whitespace-nowrap">
                  {formatCentsToBRL(summary.averageTicketCents)}
                </div>
                <div className="mt-0.5 text-xs text-text-muted tabular-nums">
                  {summary.salesCountWithReceipt}{' '}
                  {summary.salesCountWithReceipt === 1 ? 'venda' : 'vendas'}
                </div>
              </div>
            </div>
          </Card>

          {/* Resumo de Fiados em Aberto (botão único, sem nested-interactive) */}
          <Card>
            <button
              type="button"
              onClick={() => onNavigate('/comercial/vendas?status=open')}
              className="pressable w-full text-left p-4.5 hover:bg-row-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-base font-bold text-text-primary">
                  Fiados em aberto
                </h2>
                <ChevronRightIcon size={16} className="text-text-muted" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-control bg-surface-subtle p-3">
                  <div className="text-xs font-semibold text-text-secondary">
                    A receber ({fiadoSummary.openCount})
                  </div>
                  <div className="mt-1 text-base font-extrabold text-semantic-warning tabular-nums whitespace-nowrap">
                    {formatCentsToBRL(fiadoSummary.openTotalCents)}
                  </div>
                </div>
                <div className="rounded-control bg-surface-subtle p-3">
                  <div className="text-xs font-semibold text-text-secondary">
                    Vencido ({fiadoSummary.overdueCount})
                  </div>
                  <div className="mt-1 text-base font-extrabold text-semantic-danger tabular-nums whitespace-nowrap">
                    {formatCentsToBRL(fiadoSummary.overdueTotalCents)}
                  </div>
                </div>
              </div>
            </button>
          </Card>

          {/* Evolução Comercial 6m | 12m */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-bold text-text-primary">
                Evolução comercial
              </h2>
              <SegmentedControl
                label="Período da evolução comercial"
                size="sm"
                options={EVOLUTION_OPTIONS}
                value={String(evolutionMonths) as '6' | '12'}
                onValueChange={(next) =>
                  setEvolutionMonths(next === '12' ? 12 : 6)
                }
              />
            </CardHeader>
            <CardContent className="pt-0">
              <Suspense
                fallback={
                  <Skeleton rounded="control" className="h-36 w-full" />
                }
              >
                <CommercialEvolutionChart points={evolution} />
              </Suspense>
            </CardContent>
          </Card>
        </div>

        {/* Coluna Direita */}
        <div className="space-y-4">
          {/* Top Clientes */}
          <Card aria-label="Top clientes">
            <CardHeader>
              <h2 className="text-base font-bold text-text-primary">
                Top clientes (recebido)
              </h2>
            </CardHeader>
            <CardDivider />
            {topClients.length === 0 ? (
              <p className="p-5 text-center text-xs text-text-muted">
                Nenhum recebimento de clientes neste mês.
              </p>
            ) : (
              <ul className="divide-y divide-border-hairline">
                {topClients.map((client) => (
                  <li key={client.clientId}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClientId(client.clientId);
                        setSelectedClientFallback(null);
                      }}
                      className="pressable w-full min-h-11 px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-row-hover transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-text-primary truncate">
                          {client.clientName}
                        </div>
                        <div className="text-xs text-text-secondary mt-0.5 tabular-nums">
                          {client.salesCount}{' '}
                          {client.salesCount === 1 ? 'venda' : 'vendas'} ·{' '}
                          {formatBpsPercent(client.shareBps, 1)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-bold text-semantic-positive tabular-nums whitespace-nowrap">
                          {formatCentsToBRL(client.receivedCents)}
                        </span>
                        <ChevronRightIcon
                          size={15}
                          className="text-text-muted"
                        />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Mais Vendidos */}
          <Card aria-label="Mais vendidos">
            <CardHeader>
              <h2 className="text-base font-bold text-text-primary">
                Mais vendidos
              </h2>
            </CardHeader>
            <CardDivider />
            {topItems.length === 0 ? (
              <p className="p-5 text-center text-xs text-text-muted">
                Nenhum produto ou serviço recebido neste mês.
              </p>
            ) : (
              <ul className="divide-y divide-border-hairline">
                {topItems.map((item, idx) => (
                  <li
                    key={item.catalogItemId ?? `${item.name}-${idx}`}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-text-primary truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-text-secondary mt-0.5 tabular-nums">
                        {item.itemType === 'service' ? 'Serviço' : 'Produto'} ·{' '}
                        {item.quantitySold} un. ·{' '}
                        {formatBpsPercent(item.shareBps, 1)}
                      </div>
                    </div>
                    <span className="text-sm font-bold text-text-primary tabular-nums whitespace-nowrap shrink-0">
                      {formatCentsToBRL(item.receivedCents)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    );
  }

  function renderSales() {
    if (salesQuery.isPending) {
      return (
        <div role="status" aria-busy="true" className="space-y-3">
          <Skeleton rounded="control" className="h-11 w-full" />
          <Skeleton rounded="card" className="h-64 w-full" />
        </div>
      );
    }

    if (salesQuery.isError) {
      return (
        <ScreenStateView
          state="error"
          icon={<StoreIcon size={24} />}
          emptyTitle="Vendas & Fiados"
          emptyDescription=""
          errorTitle="Erro ao carregar vendas"
          errorDescription="Nenhum dado foi alterado. Tente novamente."
          onRetry={() => salesQuery.refetch()}
        />
      );
    }

    return (
      <div className="space-y-3.5">
        {/* Busca */}
        <div className="flex items-center gap-2 min-h-11 px-3 rounded-control bg-surface-card border border-border-strong">
          <SearchIcon size={16} className="text-text-muted shrink-0" />
          <label htmlFor="commercial-sales-search" className="sr-only">
            Buscar vendas por cliente ou item
          </label>
          <input
            id="commercial-sales-search"
            type="search"
            value={salesSearch}
            onChange={(event) => setSalesSearch(event.target.value)}
            placeholder="Buscar cliente ou serviço..."
            className="flex-1 min-w-0 bg-transparent text-base lg:text-sm text-text-primary placeholder:text-text-muted outline-none"
          />
        </div>

        {/* Pílulas de filtro */}
        <div
          role="group"
          aria-label="Filtrar vendas"
          className="flex flex-wrap items-center gap-2"
        >
          {SALES_FILTER_PILLS.map((pill) => {
            const active = salesFilter === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                aria-pressed={active}
                onClick={() => setSalesFilter(pill.value)}
                className={cn(
                  'pressable min-h-11 lg:min-h-9 px-3.5 rounded-pill border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-accent-interactive-soft border-accent-interactive text-accent-interactive'
                    : 'bg-surface-card border-border-hairline text-text-secondary hover:text-text-primary',
                )}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {filteredSales.length === 0 ? (
          <ScreenStateView
            state="empty"
            icon={<StoreIcon size={24} />}
            emptyTitle="Nenhuma venda encontrada"
            emptyDescription={
              salesSearch || salesFilter !== 'all'
                ? 'Tente ajustar a busca ou trocar o filtro de vendas.'
                : 'Registre sua primeira venda à vista ou fiado para acompanhar seu faturamento.'
            }
            emptyActionLabel="Registrar venda"
            onEmptyAction={() => openNewSale()}
          />
        ) : (
          <Card>
            <ul className="divide-y divide-border-hairline">
              {filteredSales.map((sale) => {
                const rem = sale.remainingAmountCents;
                const itemsSummary = sale.items
                  .map((item) =>
                    item.quantity > 1
                      ? `${item.quantity}× ${item.itemNameSnapshot}`
                      : item.itemNameSnapshot,
                  )
                  .join(', ');
                const statusBorderClass =
                  rem > 0
                    ? sale.isOverdue
                      ? 'border-l-[3px] border-l-semantic-danger bg-semantic-danger-soft/20'
                      : 'border-l-[3px] border-l-semantic-warning bg-semantic-warning-soft/20'
                    : 'border-l-[3px] border-l-transparent';

                return (
                  <li key={sale.id}>
                    <button
                      type="button"
                      onClick={() => openEditSale(sale)}
                      className={cn(
                        'pressable w-full min-h-11 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-row-hover transition-colors cursor-pointer',
                        statusBorderClass,
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-text-primary truncate">
                          {sale.clientName}
                        </div>
                        <div className="text-xs text-text-secondary mt-0.5 truncate tabular-nums">
                          {formatIsoDateShort(sale.saleDate)} ·{' '}
                          {itemsSummary || 'Venda'}
                          {rem > 0 && sale.dueDate
                            ? ` · Vence ${formatIsoDateShort(sale.dueDate)}`
                            : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-sm font-bold text-text-primary tabular-nums whitespace-nowrap">
                            {formatCentsToBRL(sale.totalAmountCents)}
                          </span>
                          {rem > 0 ? (
                            <Badge
                              variant={sale.isOverdue ? 'danger' : 'warning'}
                            >
                              {sale.isOverdue
                                ? `Vencido · ${formatCentsToBRL(rem)}`
                                : `Falta ${formatCentsToBRL(rem)}`}
                            </Badge>
                          ) : (
                            <Badge variant="positive">Quitada</Badge>
                          )}
                        </div>
                        <ChevronRightIcon
                          size={15}
                          className="text-text-muted shrink-0"
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </div>
    );
  }

  function renderClients() {
    if (clientsQuery.isPending) {
      return (
        <div role="status" aria-busy="true" className="space-y-3">
          <Skeleton rounded="control" className="h-11 w-full" />
          <Skeleton rounded="card" className="h-64 w-full" />
        </div>
      );
    }

    if (clientsQuery.isError) {
      return (
        <ScreenStateView
          state="error"
          icon={<StoreIcon size={24} />}
          emptyTitle="Clientes"
          emptyDescription=""
          errorTitle="Erro ao carregar clientes"
          errorDescription="Nenhum dado foi alterado. Tente novamente."
          onRetry={() => clientsQuery.refetch()}
        />
      );
    }

    return (
      <div className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 flex items-center gap-2 min-h-11 px-3 rounded-control bg-surface-card border border-border-strong">
            <SearchIcon size={16} className="text-text-muted shrink-0" />
            <label htmlFor="commercial-clients-search" className="sr-only">
              Buscar clientes
            </label>
            <input
              id="commercial-clients-search"
              type="search"
              value={clientSearch}
              onChange={(event) => setClientSearch(event.target.value)}
              placeholder="Buscar cliente..."
              className="flex-1 min-w-0 bg-transparent text-base lg:text-sm text-text-primary placeholder:text-text-muted outline-none"
            />
          </div>

          <Switch
            id="clients-show-archived"
            label="Mostrar arquivados"
            checked={includeArchivedClients}
            onCheckedChange={setIncludeArchivedClients}
          />
        </div>

        {filteredClients.length === 0 ? (
          <ScreenStateView
            state="empty"
            icon={<StoreIcon size={24} />}
            emptyTitle="Nenhum cliente encontrado"
            emptyDescription="Cadastre clientes para acompanhar histórico de vendas e fiados em aberto."
            emptyActionLabel="Novo cliente"
            onEmptyAction={() => {
              setEditingClient(null);
              setClientFormOpen(true);
            }}
          />
        ) : (
          <Card>
            <ul className="divide-y divide-border-hairline">
              {filteredClients.map((client) => (
                <li key={client.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClientId(client.id);
                      setSelectedClientFallback(client);
                    }}
                    className="pressable w-full min-h-11 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-row-hover transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-text-primary truncate">
                        {client.name}
                      </div>
                      <div className="text-xs text-text-secondary mt-0.5 tabular-nums">
                        {client.salesCount}{' '}
                        {client.salesCount === 1 ? 'venda' : 'vendas'} ·
                        Recebido{' '}
                        <span className="whitespace-nowrap">
                          {formatCentsToBRL(client.totalReceivedCents)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {client.archivedAt ? (
                        <Badge variant="neutral">Arquivado</Badge>
                      ) : client.overdueFiadoCents > 0 ? (
                        <Badge variant="danger">
                          Vencido {formatCentsToBRL(client.overdueFiadoCents)}
                        </Badge>
                      ) : client.openFiadoCents > 0 ? (
                        <Badge variant="warning">
                          Fiado {formatCentsToBRL(client.openFiadoCents)}
                        </Badge>
                      ) : (
                        <Badge variant="positive">Em dia</Badge>
                      )}
                      <ChevronRightIcon
                        size={15}
                        className="text-text-muted shrink-0"
                      />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    );
  }

  function renderCatalog() {
    if (catalogQuery.isPending) {
      return (
        <div role="status" aria-busy="true" className="space-y-3">
          <Skeleton rounded="control" className="h-11 w-full" />
          <Skeleton rounded="card" className="h-64 w-full" />
        </div>
      );
    }

    if (catalogQuery.isError) {
      return (
        <ScreenStateView
          state="error"
          icon={<StoreIcon size={24} />}
          emptyTitle="Catálogo"
          emptyDescription=""
          errorTitle="Erro ao carregar catálogo"
          errorDescription="Nenhum dado foi alterado. Tente novamente."
          onRetry={() => catalogQuery.refetch()}
        />
      );
    }

    return (
      <div className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 flex items-center gap-2 min-h-11 px-3 rounded-control bg-surface-card border border-border-strong">
            <SearchIcon size={16} className="text-text-muted shrink-0" />
            <label htmlFor="commercial-catalog-search" className="sr-only">
              Buscar itens do catálogo
            </label>
            <input
              id="commercial-catalog-search"
              type="search"
              value={catalogSearch}
              onChange={(event) => setCatalogSearch(event.target.value)}
              placeholder="Buscar produto ou serviço..."
              className="flex-1 min-w-0 bg-transparent text-base lg:text-sm text-text-primary placeholder:text-text-muted outline-none"
            />
          </div>

          <SegmentedControl
            label="Filtrar tipo de item do catálogo"
            size="sm"
            options={CATALOG_TYPE_OPTIONS}
            value={catalogTypeFilter}
            onValueChange={setCatalogTypeFilter}
          />
        </div>

        <div className="flex justify-end">
          <Switch
            id="catalog-show-inactive"
            label="Mostrar inativos"
            checked={includeInactiveCatalog}
            onCheckedChange={setIncludeInactiveCatalog}
          />
        </div>

        {filteredCatalog.length === 0 ? (
          <ScreenStateView
            state="empty"
            icon={<StoreIcon size={24} />}
            emptyTitle="Nenhum item no catálogo"
            emptyDescription="Adicione produtos e serviços recorrentes com preço padrão para agilizar o lançamento de vendas."
            emptyActionLabel="Novo item"
            onEmptyAction={() => {
              setEditingCatalogItem(null);
              setCatalogSheetOpen(true);
            }}
          />
        ) : (
          <Card>
            <ul className="divide-y divide-border-hairline">
              {filteredCatalog.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCatalogItem(item);
                      setCatalogSheetOpen(true);
                    }}
                    className="pressable w-full min-h-11 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-row-hover transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-text-primary truncate">
                          {item.name}
                        </span>
                        {!item.active ? (
                          <Badge variant="neutral">Inativo</Badge>
                        ) : null}
                      </div>
                      <div className="text-xs text-text-secondary mt-0.5">
                        {item.itemType === 'service' ? 'Serviço' : 'Produto'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold text-text-primary tabular-nums whitespace-nowrap">
                        {formatCentsToBRL(item.defaultPriceCents)}
                      </span>
                      <ChevronRightIcon
                        size={15}
                        className="text-text-muted shrink-0"
                      />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <CommercialHeader
        view={view}
        month={month}
        onMonthChange={setMonth}
        showMonthPicker={view === 'overview' || view === 'sales'}
        primaryActionLabel={primaryActionLabel}
        onPrimaryAction={handlePrimaryAction}
        onNavigate={onNavigate}
      />

      {view === 'overview' && renderOverview()}
      {view === 'sales' && renderSales()}
      {view === 'clients' && renderClients()}
      {view === 'catalog' && renderCatalog()}

      {/* Formulário Único de Venda */}
      <SaleSheet
        open={saleSheetOpen}
        onOpenChange={(next) => {
          setSaleSheetOpen(next);
          if (!next) {
            setEditingSale(null);
            setPresetSaleClientId(null);
          }
        }}
        sale={editingSale}
        presetClientId={presetSaleClientId}
        onRequestAmortize={(saleToAmortize) => {
          setAmortizingSale(saleToAmortize);
        }}
      />

      {/* Folha de Amortização de Fiado */}
      <AmortizeSaleSheet
        open={Boolean(amortizingSale)}
        onOpenChange={(next) => {
          if (!next) setAmortizingSale(null);
        }}
        sale={amortizingSale}
        accounts={accountsQuery.data?.accounts ?? []}
      />

      {/* Ficha do Cliente */}
      <ClientDetailSheet
        open={Boolean(selectedClientId)}
        onOpenChange={(next) => {
          if (!next) {
            setSelectedClientId(null);
            setSelectedClientFallback(null);
          }
        }}
        clientId={selectedClientId}
        fallbackClient={selectedClientFallback}
        onEditClient={(clientToEdit) => {
          setEditingClient(clientToEdit);
          setClientFormOpen(true);
        }}
        onNewSaleForClient={(clientId) => {
          if (view === 'sales') {
            openNewSale(clientId);
          } else {
            onNavigate(`/comercial/vendas?clientId=${clientId}&action=new`);
          }
        }}
        onSelectSale={(sale) => {
          openEditSale(sale);
        }}
      />

      {/* Formulário de Cliente */}
      <ClientFormSheet
        open={clientFormOpen}
        onOpenChange={(next) => {
          setClientFormOpen(next);
          if (!next) setEditingClient(null);
        }}
        client={editingClient}
      />

      {/* Formulário de Item do Catálogo */}
      <CatalogItemSheet
        open={catalogSheetOpen}
        onOpenChange={(next) => {
          setCatalogSheetOpen(next);
          if (!next) setEditingCatalogItem(null);
        }}
        item={editingCatalogItem}
      />
    </section>
  );
}
