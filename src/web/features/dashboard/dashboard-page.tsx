import { Suspense, lazy, useMemo, useState } from 'react';
import type {
  CategoryBreakdownItemDto,
  DashboardScope,
  RadarItemDto,
} from '@domain/contracts/dashboard';
import type { TransactionDto } from '@domain/contracts/transactions';
import { addMonthsToYearMonth } from '@domain/date';
import {
  AppShellHeaderLeft,
  AppShellHeaderRight,
  Badge,
  BatchActionBar,
  Button,
  Card,
  CardContent,
  CardDivider,
  CardHeader,
  Checkbox,
  ChevronRightIcon,
  CreditCardIcon,
  DashboardIcon,
  ListRow,
  MonthPicker,
  ProgressBar,
  SegmentedControl,
  Skeleton,
  cn,
  formatCentsToBRL,
  type SegmentedControlOption,
} from '@web/components/ui';
import { useMeQuery } from '@web/features/auth/use-session';
import {
  CardWalletStack,
  type CardWalletStackItem,
} from '@web/features/cards/card-wallet-stack';
import { useCardsQuery } from '@web/features/cards/use-cards';
import { LiquidityCurveChart } from '@web/features/dashboard/liquidity-curve-chart';
import { LiquidityDetailSheet } from '@web/features/dashboard/liquidity-detail-sheet';
import { TodayPendingCard } from '@web/features/dashboard/today-pending-card';
import { useDashboardQuery } from '@web/features/dashboard/use-dashboard';
import { useBatchTransactionsMutation } from '@web/features/extract/use-transactions';
import {
  AllocationSuggestionSheet,
  type AllocationSuggestionSheetContext,
} from '@web/features/planning/allocation-suggestion-sheet';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import {
  ReservationSheet,
  type ReservationTarget,
} from '@web/features/transactions/reservation-sheet';
import { TransactionSheet } from '@web/features/transactions/transaction-sheet';
import {
  useAccountsQuery,
  useCategoriesQuery,
} from '@web/features/wallet/use-wallet';
import { isApiClientError } from '@web/lib/api-client';
import {
  formatBpsPercent,
  formatIsoDateShort,
  formatRelativeDateGroup,
  formatYearMonthShort,
  getCurrentYearMonth,
  getPartialReservationMetrics,
} from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

const DashboardEvolutionChart = lazy(
  () => import('@web/features/dashboard/dashboard-evolution-chart'),
);

export interface DashboardPageProps {
  onNavigate?: (path: string) => void;
}

type CategoryTab = 'expenses' | 'incomes';
type EvolutionWindow = '6' | '12';

const SCOPE_OPTIONS: readonly SegmentedControlOption<DashboardScope>[] = [
  { value: 'all', label: 'Todos' },
  { value: 'personal', label: 'Pessoal' },
  { value: 'business', label: 'Comercial' },
];

const CATEGORY_TAB_OPTIONS: readonly SegmentedControlOption<CategoryTab>[] = [
  { value: 'expenses', label: 'Despesas' },
  { value: 'incomes', label: 'Entradas' },
];

const EVOLUTION_OPTIONS: readonly SegmentedControlOption<EvolutionWindow>[] = [
  { value: '6', label: '6m' },
  { value: '12', label: '12m' },
];

function radarItemToTransactionDto(item: RadarItemDto): TransactionDto {
  return {
    id: item.id,
    kind: 'expense',
    direction: 'out',
    scope: item.scope,
    status: 'pending',
    amountCents: item.amountCents,
    description: item.description,
    notes: null,
    dueDate: item.dueDate,
    paidDate: null,
    paidAt: null,
    effectiveDate: item.dueDate,
    accountId: item.accountId,
    categoryId: item.categoryId,
    transferGroupId: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    reservedAmountCents: item.reservedCents,
    coverageStatus: item.coverageStatus,
    version: item.version,
    createdAt: `${item.dueDate}T00:00:00.000Z`,
    updatedAt: `${item.dueDate}T00:00:00.000Z`,
  };
}

function getRadarCoverageBadge(item: RadarItemDto) {
  if (item.coverageStatus === 'reserved') {
    return <Badge variant="info">Reservada</Badge>;
  }
  if (item.coverageStatus === 'partially_reserved') {
    const { percent } = getPartialReservationMetrics({
      totalCents: item.amountCents,
      reservedCents: item.reservedCents,
      uncoveredCents: item.uncoveredCents,
      coverageStatus: item.coverageStatus,
    });
    return <Badge variant="warning">{percent}% reservada</Badge>;
  }
  return <Badge variant="neutral">Descoberta</Badge>;
}

function DashboardLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Carregando painel"
      className="space-y-4"
    >
      <Skeleton rounded="card" className="h-16 w-full" />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[1.32fr_1fr] lg:gap-6 lg:items-start">
        <div className="space-y-4 min-w-0">
          <Skeleton rounded="card" className="h-56 w-full" />
          <Skeleton rounded="control" className="h-11 w-full" />
          <Skeleton rounded="card" className="h-36 w-full" />
          <Skeleton rounded="card" className="h-52 w-full" />
          <Skeleton rounded="card" className="h-56 w-full" />
        </div>
        <div className="space-y-4 min-w-0">
          <Skeleton rounded="card" className="h-44 w-full" />
          <Skeleton rounded="card" className="h-60 w-full" />
        </div>
      </div>
    </div>
  );
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { showToast } = useToast();
  const meQuery = useMeQuery();
  const commercialEnabled = meQuery.data?.user.businessModeEnabled ?? false;

  const currentMonth = useMemo(() => getCurrentYearMonth(), []);
  const [month, setMonth] = useState<string>(currentMonth);
  const [scope, setScope] = useState<DashboardScope>('all');
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('expenses');
  const [evolutionWindow, setEvolutionWindow] = useState<EvolutionWindow>('6');

  const [liquiditySheetOpen, setLiquiditySheetOpen] = useState(false);

  // Seleção múltipla em lote no Radar
  const [radarSelecting, setRadarSelecting] = useState(false);
  const [selectedRadarIds, setSelectedRadarIds] = useState<Set<string>>(() => new Set());
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchActionInFlight, setBatchActionInFlight] = useState<
    'reserve' | 'settle' | null
  >(null);

  // Folhas reutilizadas da Fatia 1
  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);
  const [reserveSheetOpen, setReserveSheetOpen] = useState(false);
  const [reserveTarget, setReserveTarget] = useState<ReservationTarget | null>(null);
  const [allocationContext, setAllocationContext] =
    useState<AllocationSuggestionSheetContext | null>(null);

  const effectiveScope: DashboardScope = commercialEnabled ? scope : 'all';
  const evolutionMonths: 6 | 12 = evolutionWindow === '12' ? 12 : 6;

  const dashboardQuery = useDashboardQuery({
    month,
    scope: effectiveScope,
    evolutionMonths,
  });

  const needsSupportData = txSheetOpen || reserveSheetOpen || radarSelecting;
  const accountsQuery = useAccountsQuery({ enabled: needsSupportData });
  const cardsQuery = useCardsQuery({ enabled: txSheetOpen });
  const categoriesQuery = useCategoriesQuery({ enabled: txSheetOpen });
  const batchMutation = useBatchTransactionsMutation();
  const batchGuard = useSubmissionGuard();

  const accounts = useMemo(
    () => accountsQuery.data?.accounts ?? [],
    [accountsQuery.data],
  );
  const cards = useMemo(
    () => cardsQuery.data?.cards ?? [],
    [cardsQuery.data],
  );
  const categories = useMemo(
    () => categoriesQuery.data?.categories ?? [],
    [categoriesQuery.data],
  );
  const billsPocket = useMemo(
    () =>
      accounts.find((acc) => acc.role === 'bills_pocket' && acc.archivedAt === null) ??
      null,
    [accounts],
  );

  const isClosedPastMonth = month < currentMonth;
  const data = dashboardQuery.data;

  const isCompletelyEmpty = useMemo(() => {
    if (!data || effectiveScope !== 'all') {
      return false;
    }
    const hasEvolutionActivity = data.evolution.some(
      (point) => point.incomeCents !== 0 || point.expenseCents !== 0,
    );
    return (
      data.todayPendingCard.count === 0 &&
      data.freeToSpend.operationalTotalCents === 0 &&
      data.freeToSpend.upcomingUncoveredCents === 0 &&
      data.monthlySummary.consolidated.incomeCents === 0 &&
      data.monthlySummary.consolidated.expenseCents === 0 &&
      data.monthlySummary.planned.incomeCents === 0 &&
      data.monthlySummary.planned.expenseCents === 0 &&
      data.categoriesBreakdown.expenses.length === 0 &&
      data.categoriesBreakdown.incomes.length === 0 &&
      data.radar.length === 0 &&
      data.walletCards.length === 0 &&
      !hasEvolutionActivity
    );
  }, [data, effectiveScope]);

  const walletStackItems: CardWalletStackItem[] = useMemo(
    () =>
      (data?.walletCards ?? []).map((card) => ({
        cardId: card.cardId,
        name: card.name,
        resolvedVisualTheme: card.resolvedVisualTheme,
        currentInvoiceCents: card.currentInvoiceCents,
        closingDate: card.closingDate,
        dueDate: card.dueDate,
        usedLimitCents:
          card.usedLimitCents ?? Math.max(0, card.limitCents - card.availableLimitCents),
        availableLimitCents: card.availableLimitCents,
        limitCents: card.limitCents,
        invoiceStatus: card.invoiceStatus,
        reservedCents: card.reservedCents,
        uncoveredCents: card.uncoveredCents,
        coverageStatus: card.coverageStatus,
      })),
    [data],
  );

  const radarItems = useMemo(() => data?.radar ?? [], [data]);
  const selectedRadarItems = useMemo(
    () => radarItems.filter((item) => selectedRadarIds.has(item.id)),
    [radarItems, selectedRadarIds],
  );
  const selectedRadarTotalCents = useMemo(
    () => selectedRadarItems.reduce((sum, item) => sum + item.amountCents, 0),
    [selectedRadarItems],
  );

  const activeCategoryItems: readonly CategoryBreakdownItemDto[] = useMemo(() => {
    if (!data) return [];
    const list =
      categoryTab === 'expenses'
        ? data.categoriesBreakdown.expenses
        : data.categoriesBreakdown.incomes;
    return [...list].sort(
      (a, b) =>
        Math.max(b.plannedTotalCents, b.consolidatedCents) -
        Math.max(a.plannedTotalCents, a.consolidatedCents),
    );
  }, [data, categoryTab]);

  const categoryTotals = useMemo(() => {
    const totalPlanned = activeCategoryItems.reduce(
      (sum, item) => sum + Math.max(0, item.plannedTotalCents),
      0,
    );
    const hasPending = activeCategoryItems.some(
      (item) => item.plannedTotalCents > item.consolidatedCents,
    );
    return {
      totalPlanned,
      hasPending,
    };
  }, [activeCategoryItems]);

  function resetRadarSelection() {
    setRadarSelecting(false);
    setSelectedRadarIds(new Set());
    setBatchError(null);
    batchGuard.resetIdempotencyKey();
  }

  function handleChangeMonth(delta: number) {
    resetRadarSelection();
    setMonth((prev) => addMonthsToYearMonth(prev, delta));
  }

  function handleScopeChange(nextScope: DashboardScope) {
    resetRadarSelection();
    setScope(nextScope);
  }

  function handleToggleRadarSelecting() {
    setBatchError(null);
    batchGuard.resetIdempotencyKey();
    setRadarSelecting((prev) => {
      if (prev) {
        setSelectedRadarIds(new Set());
      }
      return !prev;
    });
  }

  function handleToggleRadarItem(id: string) {
    setBatchError(null);
    batchGuard.resetIdempotencyKey();
    setSelectedRadarIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleOpenRadarTransaction(item: RadarItemDto) {
    setEditingTx(radarItemToTransactionDto(item));
    setTxSheetOpen(true);
  }

  function handleRequestReserve(tx: TransactionDto) {
    setReserveTarget({
      transactionId: tx.id,
      description: tx.description,
      amountCents: tx.amountCents,
      currentReservedCents: tx.reservedAmountCents,
      reservationId: null,
      reservationVersion: null,
    });
    setTxSheetOpen(false);
    setReserveSheetOpen(true);
  }

  async function handleRadarBatch(action: 'reserve' | 'settle') {
    if (
      selectedRadarItems.length === 0 ||
      batchMutation.isPending ||
      batchGuard.submittingRef.current
    ) {
      return;
    }

    if (action === 'reserve' && !billsPocket) {
      setBatchError(
        'Cadastre uma Caixinha de Contas na Carteira para reservar pendências em lote.',
      );
      return;
    }

    setBatchError(null);
    setBatchActionInFlight(action);

    try {
      await batchGuard.runExclusive(async (idempotencyKey) => {
        const transactionIds = selectedRadarItems
          .filter((item) => item.itemType !== 'invoice')
          .map((item) => item.id);
        const invoiceIds = selectedRadarItems
          .filter((item) => item.itemType === 'invoice')
          .map((item) => item.id);

        await batchMutation.mutateAsync({
          input:
            action === 'reserve'
              ? {
                  action: 'reserve',
                  transactionIds,
                  invoiceIds,
                  billsPocketAccountId: billsPocket?.id,
                }
              : {
                  action: 'settle',
                  transactionIds,
                  invoiceIds,
                  paidDate: data?.referenceDate,
                },
          idempotencyKey,
        });

        const count = transactionIds.length + invoiceIds.length;
        const label =
          action === 'reserve'
            ? count === 1
              ? '1 vencimento reservado na Caixinha de Contas'
              : `${count} vencimentos reservados na Caixinha de Contas`
            : count === 1
              ? '1 vencimento quitado em lote'
              : `${count} vencimentos quitados em lote`;

        showToast({
          message: `${label} · ${formatCentsToBRL(selectedRadarTotalCents)}`,
          variant: 'positive',
        });

        resetRadarSelection();
      });
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível concluir a operação em lote. Nenhum saldo foi alterado.';
      setBatchError(message);
      showToast({ message, variant: 'danger' });
    } finally {
      setBatchActionInFlight(null);
    }
  }

  const isDeficit = Boolean(data && data.freeToSpend.deficitCents > 0);
  const deficitBadgeLabel = useMemo(() => {
    if (!data || data.freeToSpend.deficitCents <= 0) {
      return 'Próx. 60 dias';
    }
    const formattedDeficit = formatCentsToBRL(data.freeToSpend.deficitCents);
    const datePart =
      data.freeToSpend.bottleneckLabel ??
      (data.freeToSpend.bottleneckDate
        ? formatIsoDateShort(data.freeToSpend.bottleneckDate)
        : '');
    return datePart
      ? `Déficit -${formattedDeficit} · ${datePart}`
      : `Déficit -${formattedDeficit}`;
  }, [data]);

  const savingsRateBadge = useMemo(() => {
    const rateBps = data?.monthlySummary.consolidated.savingsRateBps ?? null;
    if (rateBps === null) {
      return { label: '—', variant: 'neutral' as const };
    }
    const variant =
      rateBps >= 2000
        ? ('positive' as const)
        : rateBps >= 0
          ? ('warning' as const)
          : ('danger' as const);
    return {
      label: formatBpsPercent(rateBps, 1),
      variant,
    };
  }, [data]);

  return (
    <div className="space-y-4">
      {/* Cabeçalho global unificado em linha única: MonthPicker à esquerda + Retrospectiva (desktop) à direita */}
      <AppShellHeaderLeft>
        <h1 className="sr-only">Painel</h1>
        <MonthPicker
          label={formatYearMonthShort(month)}
          onPrevious={() => handleChangeMonth(-1)}
          onNext={() => handleChangeMonth(1)}
        />
      </AppShellHeaderLeft>

      {isClosedPastMonth ? (
        <>
          <AppShellHeaderRight>
            <button
              type="button"
              onClick={() => onNavigate?.('/retrospectiva')}
              className="pressable hidden lg:inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-pill bg-semantic-positive-soft border border-border-hairline text-xs font-semibold text-semantic-positive hover:bg-semantic-positive-soft/80 cursor-pointer"
            >
              <svg
                width={14}
                height={14}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z" />
              </svg>
              <span>Retrospectiva</span>
            </button>
          </AppShellHeaderRight>

          {/* Faixa compacta mobile para não estourar 390px no cabeçalho global */}
          <div className="lg:hidden flex items-center justify-between gap-2 px-3 py-2 rounded-control bg-semantic-positive-soft border border-border-hairline">
            <span className="text-xs font-medium text-text-secondary truncate">
              Resumo de {formatYearMonthShort(month)} disponível
            </span>
            <button
              type="button"
              onClick={() => onNavigate?.('/retrospectiva')}
              className="pressable inline-flex items-center gap-1.5 min-h-9 px-3 rounded-pill bg-surface-card border border-border-hairline text-xs font-semibold text-semantic-positive hover:bg-surface-subtle cursor-pointer shrink-0"
            >
              <svg
                width={14}
                height={14}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z" />
              </svg>
              <span>Retrospectiva</span>
            </button>
          </div>
        </>
      ) : null}

      {/* Estados transversais (UX-SCR-000): loading, error, empty e normal */}
      {dashboardQuery.isPending ? (
        <DashboardLoadingSkeleton />
      ) : dashboardQuery.isError || !data ? (
        <ScreenStateView
          state="error"
          icon={<DashboardIcon size={24} />}
          emptyTitle="Seu painel começa aqui"
          emptyDescription=""
          errorTitle="Não foi possível carregar o painel"
          errorDescription="Nenhum saldo foi alterado. Verifique sua conexão e tente novamente."
          onRetry={() => dashboardQuery.refetch()}
        />
      ) : isCompletelyEmpty ? (
        <ScreenStateView
          state="empty"
          icon={<DashboardIcon size={24} />}
          emptyTitle="Seu painel começa aqui"
          emptyDescription="Adicione sua primeira conta ou lançamento para acompanhar o Livre para gastar em tempo real."
          emptyActionLabel="Criar primeiro lançamento"
          onEmptyAction={() => {
            setEditingTx(null);
            setTxSheetOpen(true);
          }}
        />
      ) : (
        <>
          {/* Topo prioritário: Card Retrátil de Pendências (Global) */}
          <TodayPendingCard
            card={data.todayPendingCard}
            referenceDate={data.referenceDate}
          />

          {/* Layout responsivo único: 1 coluna em 390px / 1.32fr : 1fr em Desktop (>= 1024px) */}
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[1.32fr_1fr] lg:gap-6 lg:items-start">
            {/* COLUNA PRINCIPAL */}
            <div className="contents lg:flex lg:flex-col lg:gap-4 lg:min-w-0">
              {/* 1. Card Livre para gastar (Global da Carteira) */}
              <Card
                variant="hero-liquidity"
                className={cn(
                  'order-1 lg:order-none transition-colors hover:border-border-strong',
                  isDeficit && 'border-semantic-danger-border',
                )}
              >
                <button
                  type="button"
                  onClick={() => setLiquiditySheetOpen(true)}
                  className="w-full p-5 text-left block bg-transparent border-0 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-text-secondary">
                      <span>Livre para gastar</span>
                      {' '}
                      <span className="sr-only">— abrir projeção de 60 dias</span>
                      <ChevronRightIcon size={14} />
                    </span>
                    <Badge variant={isDeficit ? 'danger' : 'positive'}>
                      {deficitBadgeLabel}
                    </Badge>
                  </div>

                  <div
                    className={cn(
                      'money-value text-hero-mobile lg:text-hero-desktop font-extrabold tracking-tight leading-tight mt-2.5 mb-3.5',
                      isDeficit ? 'text-semantic-danger' : 'text-text-primary',
                    )}
                  >
                    {formatCentsToBRL(data.freeToSpend.freeCents)}
                  </div>

                  <div className="mb-3.5">
                    <LiquidityCurveChart freeToSpend={data.freeToSpend} />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-3.5 border-t border-border-hairline">
                    <div className="min-w-0">
                      <span className="block text-xs text-text-secondary">
                        Operacional
                      </span>
                      <strong className="money-value block text-[15px] font-bold text-text-primary mt-0.5">
                        {formatCentsToBRL(data.freeToSpend.operationalTotalCents)}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-xs text-text-secondary">
                        A vencer
                      </span>
                      <strong className="money-value block text-[15px] font-bold text-text-primary mt-0.5">
                        {formatCentsToBRL(data.freeToSpend.upcomingUncoveredCents)}
                      </strong>
                    </div>
                  </div>
                </button>
              </Card>

              {/* 2. Seletor de Escopo (ancora a zona filtrável quando modo comercial ativo) */}
              {commercialEnabled ? (
                <div className="order-2 lg:order-none">
                  <SegmentedControl
                    fullWidth
                    label="Filtro de escopo do painel"
                    options={SCOPE_OPTIONS}
                    value={effectiveScope}
                    onValueChange={handleScopeChange}
                  />
                </div>
              ) : null}

              {/* 3. Resumo Mensal & Meta de Aporte (grade hairline sem sub-caixas) */}
              <Card
                aria-label="Resumo mensal"
                className="order-3 lg:order-none"
              >
                <div className="grid grid-cols-2 lg:grid-cols-3">
                  <div className="px-4 py-4 border-r border-b lg:border-b-0 border-border-hairline min-w-0">
                    <span className="block text-xs font-semibold text-text-secondary">
                      Entradas
                    </span>
                    <div className="money-value text-lg font-bold tracking-tight text-semantic-positive mt-1">
                      {formatCentsToBRL(data.monthlySummary.consolidated.incomeCents)}
                    </div>
                    <div className="money-value text-xs text-text-muted mt-0.5">
                      Prev. {formatCentsToBRL(data.monthlySummary.planned.incomeCents)}
                    </div>
                  </div>

                  <div className="px-4 py-4 border-b lg:border-b-0 lg:border-r border-border-hairline min-w-0">
                    <span className="block text-xs font-semibold text-text-secondary">
                      Despesas
                    </span>
                    <div className="money-value text-lg font-bold tracking-tight text-text-primary mt-1">
                      {formatCentsToBRL(data.monthlySummary.consolidated.expenseCents)}
                    </div>
                    <div className="money-value text-xs text-text-muted mt-0.5">
                      Prev. {formatCentsToBRL(data.monthlySummary.planned.expenseCents)}
                    </div>
                  </div>

                  <div className="col-span-2 lg:col-span-1 px-4 py-4 flex items-center justify-between lg:flex-col lg:items-start lg:justify-start gap-2 min-w-0">
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-text-secondary">
                        Balanço realizado
                      </span>
                      <div
                        className={cn(
                          'money-value text-lg font-bold tracking-tight mt-1',
                          data.monthlySummary.consolidated.balanceCents < 0
                            ? 'text-semantic-danger'
                            : 'text-text-primary',
                        )}
                      >
                        {formatCentsToBRL(data.monthlySummary.consolidated.balanceCents)}
                      </div>
                    </div>

                    <div className="text-right lg:text-left lg:flex lg:items-center lg:gap-1.5 shrink-0">
                      <span className="block text-xs font-semibold text-text-secondary">
                        Economia
                      </span>
                      <Badge variant={savingsRateBadge.variant} className="mt-1 lg:mt-0">
                        {savingsRateBadge.label}
                      </Badge>
                    </div>
                  </div>
                </div>

                {data.monthlySummary.savingsGoalProgress ? (
                  <>
                    <CardDivider />
                    <div className="px-4 py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-text-primary">
                            Meta de aporte
                          </span>
                          <Badge variant="positive">
                            {Math.round(
                              data.monthlySummary.savingsGoalProgress.percentBps / 100,
                            )}
                            %
                          </Badge>
                        </div>
                        <span className="money-value text-xs text-text-secondary">
                          {formatCentsToBRL(
                            data.monthlySummary.savingsGoalProgress.achievedCents,
                          )}{' '}
                          /{' '}
                          {formatCentsToBRL(
                            data.monthlySummary.savingsGoalProgress.targetCents,
                          )}
                        </span>
                      </div>
                      <ProgressBar
                        variant="goal"
                        value={data.monthlySummary.savingsGoalProgress.achievedCents}
                        max={data.monthlySummary.savingsGoalProgress.targetCents}
                        label="Progresso da meta de aporte"
                      />
                    </div>
                  </>
                ) : null}
              </Card>

              {/* 4. Por Categoria (Despesas | Entradas) */}
              <Card
                aria-label="Por categoria"
                className="order-5 lg:order-none"
              >
                <CardHeader className="pb-2">
                  <h2 className="text-section font-bold tracking-tight text-text-primary">
                    Por categoria
                  </h2>
                  <SegmentedControl
                    size="sm"
                    label="Tipo de categoria"
                    options={CATEGORY_TAB_OPTIONS}
                    value={categoryTab}
                    onValueChange={setCategoryTab}
                  />
                </CardHeader>

                <CardContent className="pt-2">
                  {activeCategoryItems.length === 0 ? (
                    <p className="py-5 text-center text-xs text-text-muted">
                      {categoryTab === 'expenses'
                        ? 'Nenhuma despesa registrada neste escopo.'
                        : 'Nenhuma entrada registrada neste escopo.'}
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      {activeCategoryItems.map((item) => {
                        const isIncome = categoryTab === 'incomes';
                        const hasPending = item.plannedTotalCents > item.consolidatedCents;
                        const sharePct = Math.min(
                          100,
                          Math.max(0, Math.round(item.shareBps / 100)),
                        );
                        const solidPct =
                          categoryTotals.totalPlanned > 0
                            ? Math.min(
                                100,
                                Math.max(
                                  item.consolidatedCents > 0 ? 3 : 0,
                                  Math.round(
                                    (Math.max(0, item.consolidatedCents) /
                                      categoryTotals.totalPlanned) *
                                      100,
                                  ),
                                ),
                              )
                            : 0;
                        const plannedPct = Math.max(hasPending ? 3 : 0, sharePct);

                        const isExceeded =
                          !isIncome && item.budgetAlert?.status === 'exceeded';
                        const isWarning =
                          !isIncome && item.budgetAlert?.status === 'warning';

                        const solidFillClass = isIncome
                          ? 'bg-semantic-positive'
                          : isExceeded
                            ? 'bg-semantic-danger'
                            : 'bg-semantic-neutral-bar';

                        const plannedFillClass = isIncome
                          ? 'bg-semantic-positive/30'
                          : isExceeded
                            ? 'bg-semantic-danger/30'
                            : 'bg-semantic-neutral-bar/30';

                        return (
                          <div
                            key={item.categoryId ?? `uncategorized-${item.name}`}
                            className="space-y-1.5"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                <span className="text-body-compact font-semibold text-text-primary break-words">
                                  {item.name}
                                </span>
                                {isExceeded && item.budgetAlert ? (
                                  <Badge variant="danger">
                                    {Math.round(item.budgetAlert.percentBps / 100)}% do teto
                                  </Badge>
                                ) : isWarning && item.budgetAlert ? (
                                  <Badge variant="warning">
                                    {Math.round(item.budgetAlert.percentBps / 100)}% do teto
                                  </Badge>
                                ) : null}
                              </div>

                              <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                                <span
                                  className={cn(
                                    'money-value text-xs font-semibold',
                                    isIncome
                                      ? 'text-semantic-positive'
                                      : 'text-text-primary',
                                  )}
                                >
                                  {formatCentsToBRL(item.consolidatedCents)}
                                </span>
                                <span
                                  className={cn(
                                    'text-xs font-bold',
                                    isIncome
                                      ? 'text-semantic-positive'
                                      : 'text-text-secondary',
                                  )}
                                >
                                  {sharePct}%
                                </span>
                              </div>
                            </div>

                            <div
                              role="progressbar"
                              aria-label={`${item.name}: ${sharePct}% do total`}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={sharePct}
                              className="relative h-2 w-full rounded-pill bg-surface-elevated overflow-hidden"
                            >
                              {hasPending ? (
                                <div
                                  style={{ width: `${plannedPct}%` }}
                                  className={cn(
                                    'absolute inset-y-0 left-0 rounded-pill transition-[width] duration-200',
                                    plannedFillClass,
                                  )}
                                />
                              ) : null}
                              <div
                                style={{ width: `${solidPct}%` }}
                                className={cn(
                                  'relative z-10 h-full rounded-pill transition-[width] duration-200',
                                  solidFillClass,
                                )}
                              />
                            </div>

                            {hasPending ? (
                              <div className="text-right text-xs text-text-muted money-value">
                                Prev. {formatCentsToBRL(item.plannedTotalCents)}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-4 pt-3 border-t border-border-hairline flex items-center justify-between gap-2 text-xs text-text-muted">
                    <span className="money-value">
                      {activeCategoryItems.length === 0
                        ? 'Sem movimentações'
                        : categoryTotals.hasPending
                          ? `Total prev. ${formatCentsToBRL(categoryTotals.totalPlanned)}`
                          : 'Tudo consolidado'}
                    </span>

                    {categoryTab === 'expenses' ? (
                      <button
                        type="button"
                        onClick={() => onNavigate?.('/planejar')}
                        className="inline-flex items-center min-h-11 lg:min-h-9 px-2 -mr-2 text-xs font-semibold text-accent-interactive hover:underline cursor-pointer"
                      >
                        Ver tetos →
                      </button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>

              {/* 5. Evolução Mensal (6m | 12m) */}
              <Card
                aria-label="Evolução mensal"
                className="order-6 lg:order-none"
              >
                <CardHeader className="pb-2">
                  <h2 className="text-section font-bold tracking-tight text-text-primary">
                    Evolução mensal
                  </h2>
                  <SegmentedControl
                    size="sm"
                    label="Janela de evolução"
                    options={EVOLUTION_OPTIONS}
                    value={evolutionWindow}
                    onValueChange={setEvolutionWindow}
                  />
                </CardHeader>

                <CardContent className="pt-2">
                  <Suspense
                    fallback={<Skeleton rounded="control" className="h-[164px] w-full" />}
                  >
                    <DashboardEvolutionChart points={data.evolution} />
                  </Suspense>
                </CardContent>
              </Card>
            </div>

            {/* COLUNA SECUNDÁRIA */}
            <div className="contents lg:flex lg:flex-col lg:gap-4 lg:min-w-0">
              {/* Bloco Wallet de Cartões (Global — abaixo do Resumo Mensal em 390px) */}
              <section
                aria-label="Wallet de cartões de crédito"
                className="order-4 lg:order-none space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h2 className="text-section font-bold tracking-tight text-text-primary">
                    Cartões · Próx. vencimento
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('/carteira/cartoes')}
                    className="inline-flex items-center min-h-11 lg:min-h-9 px-2 -mr-2 text-xs font-semibold text-accent-interactive hover:underline cursor-pointer"
                  >
                    Ver faturas
                  </button>
                </div>

                {walletStackItems.length === 0 ? (
                  <Card>
                    <CardContent className="py-5 flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="h-9 w-9 rounded-control bg-surface-subtle text-text-secondary grid place-items-center shrink-0"
                      >
                        <CreditCardIcon size={18} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-text-primary">
                          Nenhum cartão cadastrado
                        </p>
                        <p className="text-xs text-text-muted mt-0.5">
                          Suas faturas e limites aparecerão aqui.
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <CardWalletStack
                    cards={walletStackItems}
                    ariaLabel="Cartões ordenados por próximo vencimento"
                  />
                )}
              </section>

              {/* Radar de Próximos Vencimentos (Filtrado por Escopo + Ações em Lote) */}
              <Card
                aria-label="Radar de próximos vencimentos"
                className="order-7 lg:order-none"
              >
                <CardHeader className="py-3.5">
                  <h2 className="text-section font-bold tracking-tight text-text-primary">
                    Radar de vencimentos
                  </h2>
                  {radarItems.length > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleToggleRadarSelecting}
                      className="text-accent-interactive min-h-11 lg:min-h-9 px-2.5"
                    >
                      {radarSelecting ? 'Cancelar' : 'Selecionar'}
                    </Button>
                  ) : null}
                </CardHeader>

                <CardDivider />

                {batchError ? (
                  <div
                    role="alert"
                    className="mx-4 my-3 rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2 text-xs text-semantic-danger"
                  >
                    {batchError}
                  </div>
                ) : null}

                {radarItems.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-text-muted">
                    Nenhum vencimento pendente neste escopo.
                  </p>
                ) : (
                  <div>
                    {radarItems.map((item) => {
                      const isInvoiceItem = item.itemType === 'invoice';
                      const isChecked = selectedRadarIds.has(item.id);
                      const status = item.isOverdue
                        ? 'overdue'
                        : item.coverageStatus === 'reserved'
                          ? 'reserved'
                          : 'pending';
                      const partialMetrics =
                        item.coverageStatus === 'partially_reserved'
                          ? getPartialReservationMetrics({
                              totalCents: item.amountCents,
                              reservedCents: item.reservedCents,
                              uncoveredCents: item.uncoveredCents,
                              coverageStatus: item.coverageStatus,
                            })
                          : null;

                      return (
                        <ListRow
                          key={item.id}
                          status={status}
                          leadingSlot={
                            radarSelecting ? (
                              <Checkbox
                                checked={isChecked}
                                onCheckedChange={() => handleToggleRadarItem(item.id)}
                                label={`Selecionar ${item.description}`}
                                className="[&>label]:sr-only"
                              />
                            ) : undefined
                          }
                          title={
                            <span className="inline-flex items-center flex-wrap gap-1.5">
                              <span>{item.description}</span>
                              {getRadarCoverageBadge(item)}
                            </span>
                          }
                          metadata={
                            <div className="w-full">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                                  <span>
                                    {formatRelativeDateGroup(item.dueDate, data.referenceDate)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    {isInvoiceItem ? (
                                      <CreditCardIcon
                                        size={13}
                                        aria-hidden="true"
                                        className="shrink-0"
                                      />
                                    ) : null}
                                    <span>
                                      {item.accountName ?? (isInvoiceItem ? 'Fatura' : 'Sem conta')}
                                    </span>
                                  </span>
                                </div>
                                <span className="money-value text-sm font-bold text-text-primary shrink-0">
                                  {formatCentsToBRL(item.amountCents)}
                                </span>
                              </div>
                              {partialMetrics ? (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-xs text-text-secondary tabular-nums">
                                  <span>
                                    Reservado{' '}
                                    <span className="money-value font-semibold text-text-primary">
                                      {formatCentsToBRL(partialMetrics.reservedCents)}
                                    </span>
                                  </span>
                                  <span>
                                    Falta{' '}
                                    <span className="money-value font-semibold text-semantic-warning">
                                      {formatCentsToBRL(partialMetrics.uncoveredCents)}
                                    </span>
                                  </span>
                                </div>
                              ) : null}
                            </div>
                          }
                          onClick={() => {
                            if (radarSelecting) {
                              handleToggleRadarItem(item.id);
                              return;
                            }
                            if (isInvoiceItem) {
                              onNavigate?.('/carteira/cartoes');
                              return;
                            }
                            handleOpenRadarTransaction(item);
                          }}
                          actionLabel={
                            radarSelecting
                              ? 'Alternar seleção'
                              : isInvoiceItem
                                ? 'Abrir fatura em Cartões'
                                : 'Abrir lançamento'
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </>
      )}

      {/* Barra Fixa de Ações em Lote do Radar */}
      {radarSelecting ? (
        <BatchActionBar
          selectedCount={selectedRadarItems.length}
          totalCents={selectedRadarTotalCents}
          onReserve={() => {
            void handleRadarBatch('reserve');
          }}
          onPay={() => {
            void handleRadarBatch('settle');
          }}
          reserveSubmitting={batchActionInFlight === 'reserve'}
          paySubmitting={batchActionInFlight === 'settle'}
          reserveDisabled={batchActionInFlight === 'settle'}
          payDisabled={batchActionInFlight === 'reserve'}
        />
      ) : null}

      {/* Folha de Detalhamento 60 Dias do Livre para Gastar */}
      {data ? (
        <LiquidityDetailSheet
          open={liquiditySheetOpen}
          onOpenChange={setLiquiditySheetOpen}
          freeToSpend={data.freeToSpend}
        />
      ) : null}

      {/* Folha Única de Lançamento (reutilizada da Fatia 1) */}
      <TransactionSheet
        open={txSheetOpen}
        onOpenChange={(open) => {
          setTxSheetOpen(open);
          if (!open) {
            setEditingTx(null);
          }
        }}
        transaction={editingTx}
        accounts={accounts}
        cards={cards}
        categories={categories}
        commercialEnabled={commercialEnabled}
        onRequestReserve={handleRequestReserve}
        onSettledWithAllocations={(payload) => {
          setAllocationContext({
            recurrenceId: payload.recurrenceId,
            recurrenceLabel: payload.recurrenceLabel,
            receivedAmountCents: payload.receivedAmountCents,
            sourceAccountId: payload.sourceAccountId,
            initialSuggestions: payload.suggestions,
          });
        }}
      />

      {/* Folha de Sugestão de Distribuição (UX-FLOW-001) */}
      <AllocationSuggestionSheet
        open={Boolean(allocationContext)}
        onOpenChange={(open) => {
          if (!open) {
            setAllocationContext(null);
          }
        }}
        context={allocationContext}
        accounts={accounts}
      />

      {/* Folha de Reserva em Caixinha de Contas (reutilizada da Fatia 1) */}
      <ReservationSheet
        open={reserveSheetOpen}
        onOpenChange={setReserveSheetOpen}
        target={reserveTarget}
        billsPocket={billsPocket}
        onNavigateToBillsPocket={onNavigate ? () => onNavigate('/carteira') : undefined}
      />
    </div>
  );
}
