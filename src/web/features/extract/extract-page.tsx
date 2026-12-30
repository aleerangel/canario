import { useMemo, useRef, useState } from 'react';
import type { TransactionDto, TransactionsSummaryDto } from '@domain/contracts/transactions';
import { addMonthsToYearMonth, getTodayInSaoPaulo, isOverdue } from '@domain/date';
import { calculateMonthlySummary } from '@domain/ledger';
import {
  AppShellHeaderLeft,
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  Badge,
  BatchActionBar,
  Button,
  Card,
  Checkbox,
  CloseIcon,
  CreditCardIcon,
  ExtractIcon,
  FilePdfIcon,
  FilterIcon,
  ListRow,
  MonthPicker,
  PlusIcon,
  RefundIcon,
  SearchIcon,
  Select,
  Sheet,
  SheetContent,
  Skeleton,
  TextInput,
  TransferIcon,
  TrendingUpIcon,
  cn,
  formatCentsToBRL,
  type ListRowIconTone,
  type ListRowStatus,
  type ListRowValueTone,
} from '@web/components/ui';
import { useMeQuery } from '@web/features/auth/use-session';
import { useCardsQuery } from '@web/features/cards/use-cards';
import {
  useBatchTransactionsMutation,
  useTransactionsInfiniteQuery,
} from '@web/features/extract/use-transactions';
import {
  AllocationSuggestionSheet,
  type AllocationSuggestionSheetContext,
} from '@web/features/planning/allocation-suggestion-sheet';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import {
  ReservationSheet,
  type ReservationTarget,
} from '@web/features/transactions/reservation-sheet';
import {
  TransactionSheet,
  type TransactionFormKind,
} from '@web/features/transactions/transaction-sheet';
import {
  useAccountsQuery,
  useCategoriesQuery,
} from '@web/features/wallet/use-wallet';
import { fetchTransactions, isApiClientError } from '@web/lib/api-client';
import {
  formatRelativeDateGroup,
  formatYearMonthShort,
  getCurrentYearMonth,
  getPartialReservationMetrics,
  type PartialReservationMetrics,
} from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';
import { useNetworkStatus } from '@web/offline/network-status';

type ScopeFilter = 'all' | 'personal' | 'business';
type StatusFilter = 'all' | 'paid' | 'pending';

interface ExtractFiltersState {
  scope: ScopeFilter;
  status: StatusFilter;
  accountId: string;
  categoryId: string;
}

const ALL_VALUE = 'all';

function getTransactionIcon(tx: TransactionDto): {
  icon: React.ReactNode;
  tone: ListRowIconTone;
} {
  if (tx.kind === 'income' || tx.kind === 'yield') {
    return {
      icon: tx.kind === 'yield' ? <TrendingUpIcon size={17} /> : <ArrowDownLeftIcon size={17} />,
      tone: 'positive',
    };
  }
  if (tx.kind === 'refund') {
    return {
      icon: <RefundIcon size={17} />,
      tone: 'info',
    };
  }
  if (tx.kind === 'transfer' || tx.kind === 'balance_adjustment') {
    return {
      icon: <TransferIcon size={17} />,
      tone: 'neutral',
    };
  }
  if (tx.creditCardId) {
    return {
      icon: <CreditCardIcon size={17} />,
      tone: 'neutral',
    };
  }
  return {
    icon: <ArrowUpRightIcon size={17} />,
    tone: 'neutral',
  };
}

const EXTRACT_VALUE_TONE_CLASSES: Record<ListRowValueTone, string> = {
  default: 'text-text-primary',
  positive: 'text-semantic-positive',
  info: 'text-semantic-info',
  danger: 'text-semantic-danger',
  muted: 'text-text-secondary',
};

function getRowVisualState(
  tx: TransactionDto,
  todayIso: string,
): {
  status: ListRowStatus;
  badge: React.ReactNode;
  partialBadge: React.ReactNode;
  partialMetrics: PartialReservationMetrics | null;
  valueTone: ListRowValueTone;
} {
  const valueTone: ListRowValueTone =
    tx.kind === 'income' || tx.kind === 'yield'
      ? 'positive'
      : tx.kind === 'refund'
        ? 'info'
        : tx.kind === 'transfer' || tx.kind === 'balance_adjustment'
          ? 'muted'
          : 'default';

  if (tx.status === 'paid') {
    return {
      status: 'default',
      badge: null,
      partialBadge: null,
      partialMetrics: null,
      valueTone,
    };
  }

  const partialMetrics =
    tx.coverageStatus === 'partially_reserved'
      ? getPartialReservationMetrics({
          totalCents: tx.amountCents,
          reservedCents: tx.reservedAmountCents,
          coverageStatus: tx.coverageStatus,
        })
      : null;

  if (isOverdue(tx.dueDate, tx.status, todayIso)) {
    return {
      status: 'overdue',
      badge: <Badge variant="danger">Atrasada</Badge>,
      partialBadge: partialMetrics ? (
        <Badge variant="warning">{partialMetrics.percent}% reservada</Badge>
      ) : null,
      partialMetrics,
      valueTone,
    };
  }

  if (tx.coverageStatus === 'reserved') {
    return {
      status: 'reserved',
      badge: <Badge variant="info">Reservada</Badge>,
      partialBadge: null,
      partialMetrics: null,
      valueTone,
    };
  }

  if (partialMetrics) {
    return {
      status: 'pending',
      badge: <Badge variant="warning">{partialMetrics.percent}% reservada</Badge>,
      partialBadge: null,
      partialMetrics,
      valueTone,
    };
  }

  return {
    status: 'pending',
    badge: <Badge variant="warning">Pendente</Badge>,
    partialBadge: null,
    partialMetrics: null,
    valueTone,
  };
}

export interface ExtractPageProps {
  onNavigate?: (path: string) => void;
}

export function ExtractPage({ onNavigate }: ExtractPageProps = {}) {
  const { showToast } = useToast();
  const { isOnline } = useNetworkStatus();
  const meQuery = useMeQuery();
  const commercialEnabled = meQuery.data?.user.businessModeEnabled ?? false;

  const [month, setMonth] = useState<string>(() => getCurrentYearMonth());
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<ExtractFiltersState>({
    scope: 'all',
    status: 'all',
    accountId: ALL_VALUE,
    categoryId: ALL_VALUE,
  });

  const [filtersSheetOpen, setFiltersSheetOpen] = useState(false);
  const [selectPendingMode, setSelectPendingMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchError, setBatchError] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const exportingPdfRef = useRef(false);

  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [txSheetKind, setTxSheetKind] = useState<TransactionFormKind>('expense');
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);

  const [reserveSheetOpen, setReserveSheetOpen] = useState(false);
  const [reserveTarget, setReserveTarget] = useState<ReservationTarget | null>(null);
  const [allocationContext, setAllocationContext] =
    useState<AllocationSuggestionSheetContext | null>(null);

  const effectiveStatusFilter: StatusFilter = selectPendingMode
    ? 'pending'
    : filters.status;

  const activeQueryFilters = useMemo(
    () => ({
      month,
      scope: filters.scope,
      status: effectiveStatusFilter,
      accountId: filters.accountId !== ALL_VALUE ? filters.accountId : undefined,
      categoryId: filters.categoryId !== ALL_VALUE ? filters.categoryId : undefined,
      q: searchQuery.trim() || undefined,
      limit: 50,
    }),
    [
      month,
      filters.scope,
      effectiveStatusFilter,
      filters.accountId,
      filters.categoryId,
      searchQuery,
    ],
  );

  const transactionsQuery = useTransactionsInfiniteQuery(activeQueryFilters);

  const accountsQuery = useAccountsQuery();
  const cardsQuery = useCardsQuery();
  const categoriesQuery = useCategoriesQuery();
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
      accounts.find((a) => a.role === 'bills_pocket' && a.archivedAt === null) ?? null,
    [accounts],
  );

  const accountNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      map.set(acc.id, acc.name);
    }
    return map;
  }, [accounts]);

  const cardNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of cards) {
      map.set(card.id, card.name);
    }
    return map;
  }, [cards]);

  const categoryNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.id, cat.name);
    }
    return map;
  }, [categories]);

  const allTransactions = useMemo(() => {
    const pages = transactionsQuery.data?.pages ?? [];
    return pages.flatMap((page) => page.transactions);
  }, [transactionsQuery.data]);

  const serverSummary = transactionsQuery.data?.pages[0]?.summary;
  const totalCount =
    transactionsQuery.data?.pages[0]?.totalCount ?? allTransactions.length;

  const isItemizedFilter = Boolean(
    activeQueryFilters.categoryId || activeQueryFilters.q,
  );

  const summary = useMemo<TransactionsSummaryDto>(() => {
    if (serverSummary) {
      return serverSummary;
    }
    const fallback = calculateMonthlySummary(allTransactions, month, {
      excludeCreditCardItems: !isItemizedFilter,
    });
    return {
      consolidated: {
        incomeCents: fallback.consolidated.incomeCents,
        expenseCents: fallback.consolidated.expenseCents,
        balanceCents: fallback.consolidated.balanceCents,
      },
      planned: {
        incomeCents: fallback.planned.incomeCents,
        expenseCents: fallback.planned.expenseCents,
        balanceCents: fallback.planned.balanceCents,
      },
    };
  }, [serverSummary, allTransactions, month, isItemizedFilter]);

  const groupedByDate = useMemo(() => {
    const todayIso = getTodayInSaoPaulo();
    const groups: Array<{ date: string; label: string; items: TransactionDto[] }> = [];
    const byDate = new Map<string, TransactionDto[]>();

    for (const tx of allTransactions) {
      const list = byDate.get(tx.effectiveDate) ?? [];
      list.push(tx);
      byDate.set(tx.effectiveDate, list);
    }

    for (const [date, items] of byDate.entries()) {
      groups.push({
        date,
        label: formatRelativeDateGroup(date, todayIso),
        items,
      });
    }

    return groups;
  }, [allTransactions]);

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: keyof ExtractFiltersState; label: string }> = [];
    if (filters.scope !== 'all') {
      chips.push({
        key: 'scope',
        label: filters.scope === 'personal' ? 'Escopo: Pessoal' : 'Escopo: Comercial',
      });
    }
    if (filters.status !== 'all') {
      chips.push({
        key: 'status',
        label: filters.status === 'paid' ? 'Status: Consolidados' : 'Status: Pendentes',
      });
    }
    if (filters.accountId !== ALL_VALUE) {
      chips.push({
        key: 'accountId',
        label: `Conta: ${accountNames.get(filters.accountId) ?? 'Selecionada'}`,
      });
    }
    if (filters.categoryId !== ALL_VALUE) {
      chips.push({
        key: 'categoryId',
        label: `Categoria: ${categoryNames.get(filters.categoryId) ?? 'Selecionada'}`,
      });
    }
    return chips;
  }, [filters, accountNames, categoryNames]);

  const activeFilterCount = activeFilterChips.length;

  const selectedTransactions = useMemo(
    () => allTransactions.filter((tx) => selectedIds.has(tx.id)),
    [allTransactions, selectedIds],
  );
  const selectedTotalCents = useMemo(
    () => selectedTransactions.reduce((sum, tx) => sum + tx.amountCents, 0),
    [selectedTransactions],
  );

  const todayIso = getTodayInSaoPaulo();

  function handleToggleSelectMode() {
    setBatchError(null);
    batchGuard.resetIdempotencyKey();
    setSelectPendingMode((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedIds(new Set());
      }
      return next;
    });
  }

  function handleToggleSelection(txId: string) {
    setBatchError(null);
    batchGuard.resetIdempotencyKey();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(txId)) {
        next.delete(txId);
      } else {
        next.add(txId);
      }
      return next;
    });
  }

  function handleRemoveFilterChip(key: keyof ExtractFiltersState) {
    setFilters((prev) => ({
      ...prev,
      [key]: ALL_VALUE,
    }));
  }

  function handleResetFilters() {
    setFilters({
      scope: 'all',
      status: 'all',
      accountId: ALL_VALUE,
      categoryId: ALL_VALUE,
    });
    setSearchQuery('');
  }

  function openNewTransaction(kind: TransactionFormKind = 'expense') {
    setEditingTx(null);
    setTxSheetKind(kind);
    setTxSheetOpen(true);
  }

  function openEditTransaction(tx: TransactionDto) {
    setEditingTx(tx);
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

  async function handleBatchAction(action: 'reserve' | 'settle') {
    if (selectedIds.size === 0 || batchMutation.isPending || batchGuard.submittingRef.current) {
      return;
    }

    if (action === 'reserve' && !billsPocket) {
      setBatchError(
        'Cadastre uma Caixinha de Contas na Carteira para reservar pendências em lote.',
      );
      return;
    }

    setBatchError(null);
    const ids = Array.from(selectedIds);

    await batchGuard.runExclusive(async (idempotencyKey) => {
      try {
        await batchMutation.mutateAsync({
          input: {
            action,
            transactionIds: ids,
            billsPocketAccountId: action === 'reserve' ? billsPocket?.id : undefined,
            paidDate: action === 'settle' ? getTodayInSaoPaulo() : undefined,
          },
          idempotencyKey,
        });

        showToast({
          message:
            action === 'reserve'
              ? `${ids.length} pendência(s) reservada(s) na Caixinha de Contas.`
              : `${ids.length} lançamento(s) quitado(s) com sucesso.`,
          variant: 'positive',
        });
        setSelectedIds(new Set());
        setSelectPendingMode(false);
      } catch (error) {
        if (isApiClientError(error)) {
          setBatchError(error.message);
        } else {
          setBatchError('Não foi possível concluir a ação em lote. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline; chave de idempotência preservada para retentativa
    });
  }

  async function handleExportPdf() {
    if (exportingPdfRef.current || exportingPdf) {
      return;
    }

    if (!isOnline) {
      showToast({
        message: 'Exportação de PDF requer conexão ativa.',
        variant: 'warning',
      });
      return;
    }

    exportingPdfRef.current = true;
    setExportingPdf(true);
    try {
      let exportTransactions = allTransactions;
      let exportSummary = serverSummary;

      if (transactionsQuery.hasNextPage) {
        const loadedPages = transactionsQuery.data?.pages ?? [];
        const seenIds = new Set<string>();
        const collected: TransactionDto[] = [];

        for (const tx of allTransactions) {
          if (!seenIds.has(tx.id)) {
            seenIds.add(tx.id);
            collected.push(tx);
          }
        }

        let nextCursor = loadedPages[loadedPages.length - 1]?.nextCursor ?? null;
        const visitedCursors = new Set<string>();

        while (nextCursor && !visitedCursors.has(nextCursor)) {
          visitedCursors.add(nextCursor);
          const page = await fetchTransactions({
            ...activeQueryFilters,
            cursor: nextCursor,
          });
          if (!exportSummary && page.summary) {
            exportSummary = page.summary;
          }
          for (const tx of page.transactions) {
            if (!seenIds.has(tx.id)) {
              seenIds.add(tx.id);
              collected.push(tx);
            }
          }
          nextCursor = page.nextCursor;
        }

        exportTransactions = collected;
      }

      const resolvedSummary =
        exportSummary ??
        calculateMonthlySummary(exportTransactions, month, {
          excludeCreditCardItems: !isItemizedFilter,
        });

      const { generateExtractPdf } = await import('./export-extract-pdf');
      const filterSummary = [
        ...activeFilterChips.map((chip) => chip.label),
        ...(searchQuery.trim() ? [`Busca: "${searchQuery.trim()}"`] : []),
      ];

      generateExtractPdf({
        month,
        transactions: exportTransactions,
        accountNames,
        categoryNames,
        summary: {
          incomeCents: resolvedSummary.consolidated.incomeCents,
          expenseCents: resolvedSummary.consolidated.expenseCents,
          balanceCents: resolvedSummary.consolidated.balanceCents,
        },
        activeFiltersSummary: filterSummary,
      });

      showToast({
        message: `Extrato PDF de ${formatYearMonthShort(month)} gerado.`,
        variant: 'positive',
      });
    } catch {
      showToast({
        message: 'Não foi possível gerar o PDF. Tente novamente.',
        variant: 'danger',
      });
    } finally {
      exportingPdfRef.current = false;
      setExportingPdf(false);
    }
  }

  const hasFiltersOrSearch =
    activeFilterCount > 0 || searchQuery.trim().length > 0 || selectPendingMode;

  const isLoading = transactionsQuery.isPending;
  const isError = transactionsQuery.isError;
  const isEmpty = !isLoading && !isError && allTransactions.length === 0;

  return (
    <div className="space-y-4">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          Extrato
        </h1>
      </AppShellHeaderLeft>

      {/* Controles de competência e exportação em linha única */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonthPicker
          label={formatYearMonthShort(month)}
          onPrevious={() => {
            setSelectedIds(new Set());
            setMonth((prev) => addMonthsToYearMonth(prev, -1));
          }}
          onNext={() => {
            setSelectedIds(new Set());
            setMonth((prev) => addMonthsToYearMonth(prev, 1));
          }}
        />

        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label="Exportar extrato em PDF"
          submitting={exportingPdf}
          submittingLabel="Gerando…"
          disabled={isLoading || isError || allTransactions.length === 0}
          onClick={handleExportPdf}
          className="min-h-11 lg:min-h-9 rounded-pill px-3.5"
        >
          <FilePdfIcon size={15} />
          <span>PDF</span>
        </Button>
      </div>

      {/* Linha única: Busca textual + Botão Filtros */}
      <div className="flex items-center gap-2">
        <TextInput
          label="Buscar no extrato"
          srOnlyLabel
          type="search"
          placeholder="Buscar descrição, conta ou categoria…"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          leftIcon={<SearchIcon size={16} />}
          clearable
          clearLabel="Limpar busca"
          onClear={() => setSearchQuery('')}
          containerClassName="flex-1"
        />

        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => setFiltersSheetOpen(true)}
          aria-label={
            activeFilterCount > 0
              ? `Filtros (${activeFilterCount} ativos)`
              : 'Abrir filtros'
          }
          className={
            activeFilterCount > 0
              ? 'border-accent-interactive bg-accent-interactive-soft text-accent-interactive shrink-0'
              : 'shrink-0'
          }
        >
          <FilterIcon size={15} />
          <span>Filtros</span>
          {activeFilterCount > 0 ? (
            <span className="inline-grid place-items-center min-w-5 h-5 px-1.5 rounded-pill bg-accent-solid text-text-on-accent text-xs font-bold tabular-nums">
              {activeFilterCount}
            </span>
          ) : null}
        </Button>
      </div>

      {/* Chips removíveis apenas quando houver filtro ativo */}
      {activeFilterChips.length > 0 ? (
        <div
          aria-label="Filtros ativos"
          className="flex flex-wrap items-center gap-2"
        >
          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => handleRemoveFilterChip(chip.key)}
              className="pressable inline-flex items-center gap-1.5 min-h-8 px-3 rounded-pill bg-accent-interactive-soft border border-accent-interactive text-xs font-semibold text-accent-interactive cursor-pointer"
            >
              <span>{chip.label}</span>
              <CloseIcon size={13} />
            </button>
          ))}
        </div>
      ) : null}

      {batchError ? (
        <div
          role="alert"
          className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3.5 py-2.5 text-xs font-medium text-semantic-danger"
        >
          {batchError}
        </div>
      ) : null}

      {/* Estado de carregamento proporcional */}
      {isLoading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Carregando extrato"
          className="space-y-3.5"
        >
          <Skeleton rounded="card" className="h-28 w-full" />
          <Skeleton rounded="card" className="h-72 w-full" />
        </div>
      ) : isError ? (
        <ScreenStateView
          state="error"
          icon={<ExtractIcon size={24} />}
          emptyTitle="Extrato"
          emptyDescription=""
          errorTitle="Erro ao carregar o extrato"
          errorDescription="Nenhum saldo foi alterado. Verifique sua conexão e tente novamente."
          onRetry={() => transactionsQuery.refetch()}
        />
      ) : isEmpty && !hasFiltersOrSearch ? (
        <ScreenStateView
          state="empty"
          icon={<ExtractIcon size={24} />}
          emptyTitle="Nenhum lançamento neste período"
          emptyDescription="Registre sua primeira despesa, entrada, estorno ou transferência."
          emptyActionLabel="Novo lançamento"
          onEmptyAction={() => openNewTransaction('expense')}
        />
      ) : (
        <>
          {/* Resumo do Recorte Filtrado */}
          <Card aria-label="Resumo do extrato filtrado">
            <div className="grid grid-cols-2 lg:grid-cols-3">
              <div className="p-4 border-r border-b lg:border-b-0 border-border-hairline">
                <span className="block text-xs font-semibold text-text-secondary">
                  Entradas
                </span>
                <strong className="money-value block text-base sm:text-lg font-bold text-semantic-positive mt-0.5">
                  {formatCentsToBRL(summary.consolidated.incomeCents)}
                </strong>
                <span className="money-value block text-xs text-text-muted mt-0.5">
                  Prev. {formatCentsToBRL(summary.planned.incomeCents)}
                </span>
              </div>

              <div className="p-4 border-b lg:border-b-0 lg:border-r border-border-hairline">
                <span className="block text-xs font-semibold text-text-secondary">
                  Despesas líquidas
                </span>
                <strong className="money-value block text-base sm:text-lg font-bold text-text-primary mt-0.5">
                  {formatCentsToBRL(summary.consolidated.expenseCents)}
                </strong>
                <span className="money-value block text-xs text-text-muted mt-0.5">
                  Prev. {formatCentsToBRL(summary.planned.expenseCents)}
                </span>
              </div>

              <div className="col-span-2 lg:col-span-1 px-4 py-3 lg:p-4 flex lg:flex-col items-center lg:items-start justify-between lg:justify-center gap-1">
                <span className="text-xs font-semibold text-text-secondary">
                  Balanço consolidado
                </span>
                <strong
                  className={
                    summary.consolidated.balanceCents < 0
                      ? 'money-value text-base sm:text-lg font-bold text-semantic-danger'
                      : 'money-value text-base sm:text-lg font-bold text-semantic-positive'
                  }
                >
                  {formatCentsToBRL(summary.consolidated.balanceCents)}
                </strong>
              </div>
            </div>
          </Card>

          {/* Lista Hairline Agrupada */}
          <Card aria-label="Lista de lançamentos">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border-hairline">
              <span className="text-xs font-semibold text-text-secondary tabular-nums">
                {transactionsQuery.hasNextPage && totalCount > allTransactions.length
                  ? `Exibindo ${allTransactions.length} de ${totalCount} lançamentos`
                  : totalCount === 1
                    ? '1 lançamento'
                    : `${totalCount} lançamentos`}
              </span>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant={selectPendingMode ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={handleToggleSelectMode}
                  className="rounded-pill"
                >
                  {selectPendingMode ? 'Sair da seleção' : 'Selecionar pendentes'}
                </Button>

                <Button
                  type="button"
                  variant="row-action"
                  size="sm"
                  onClick={() => openNewTransaction('expense')}
                  aria-label="Novo lançamento"
                >
                  <PlusIcon size={14} />
                  <span>Novo</span>
                </Button>
              </div>
            </div>

            {isEmpty ? (
              <div className="py-10 px-6 text-center space-y-3">
                <p className="text-sm font-semibold text-text-primary">
                  {selectPendingMode
                    ? 'Nenhuma pendência neste período'
                    : 'Nenhum lançamento corresponde aos filtros ativos'}
                </p>
                <div className="flex justify-center gap-2">
                  {selectPendingMode ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleToggleSelectMode}
                    >
                      Mostrar todos
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleResetFilters}
                    >
                      Limpar filtros
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div>
                {groupedByDate.map((group) => (
                  <div key={group.date}>
                    <div className="px-4 py-2 bg-surface-subtle/60 border-b border-border-hairline text-xs font-bold text-text-muted tabular-nums">
                      {group.label}
                    </div>

                    {group.items.map((tx) => {
                      const { icon, tone } = getTransactionIcon(tx);
                      const { status, badge, partialBadge, partialMetrics, valueTone } =
                        getRowVisualState(tx, todayIso);
                      const accountName = tx.accountId
                        ? (accountNames.get(tx.accountId) ?? 'Conta')
                        : tx.creditCardId
                          ? (cardNames.get(tx.creditCardId) ?? 'Cartão')
                          : 'Cartão';
                      const categoryName = tx.categoryId
                        ? categoryNames.get(tx.categoryId)
                        : null;
                      const installmentTag =
                        tx.installmentNumber && tx.installmentTotal && tx.installmentTotal > 1
                          ? `${tx.installmentNumber}/${tx.installmentTotal}`
                          : null;

                      const signedPrefix =
                        tx.kind === 'transfer' || tx.kind === 'balance_adjustment'
                          ? ''
                          : tx.direction === 'in'
                            ? '+'
                            : '-';
                      const formattedAmount = `${signedPrefix}${formatCentsToBRL(tx.amountCents)}`;

                      const isSelected = selectedIds.has(tx.id);
                      const canSelect =
                        selectPendingMode && tx.status === 'pending' && !tx.creditCardId;

                      return (
                        <ListRow
                          key={tx.id}
                          icon={icon}
                          iconTone={tone}
                          status={status}
                          title={
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <span>{tx.description}</span>
                              {installmentTag ? (
                                <Badge variant="neutral">{installmentTag}</Badge>
                              ) : null}
                              {badge}
                              {partialBadge}
                            </span>
                          }
                          metadata={
                            <div className="w-full">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                                  <span>{accountName}</span>
                                  {categoryName ? (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{categoryName}</span>
                                    </>
                                  ) : null}
                                  {commercialEnabled && tx.scope === 'business' ? (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>Comercial</span>
                                    </>
                                  ) : null}
                                </div>
                                <span
                                  className={cn(
                                    'money-value text-sm font-bold shrink-0',
                                    EXTRACT_VALUE_TONE_CLASSES[valueTone],
                                  )}
                                >
                                  {formattedAmount}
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
                          leadingSlot={
                            canSelect ? (
                              <Checkbox
                                label={`Selecionar ${tx.description}`}
                                checked={isSelected}
                                onCheckedChange={() => handleToggleSelection(tx.id)}
                                className="[&>label]:sr-only"
                              />
                            ) : undefined
                          }
                          onClick={() => {
                            if (canSelect) {
                              handleToggleSelection(tx.id);
                            } else {
                              openEditTransaction(tx);
                            }
                          }}
                          actionLabel={
                            canSelect
                              ? `Selecionar ${tx.description}`
                              : `Editar ${tx.description}`
                          }
                        />
                      );
                    })}
                  </div>
                ))}

                {transactionsQuery.hasNextPage ? (
                  <div className="p-4 flex justify-center border-t border-border-hairline">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      submitting={transactionsQuery.isFetchingNextPage}
                      submittingLabel="Carregando…"
                      onClick={() => transactionsQuery.fetchNextPage()}
                    >
                      Carregar mais
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </Card>
        </>
      )}

      {/* Barra Fixa de Ações em Lote */}
      <BatchActionBar
        selectedCount={selectedIds.size}
        totalCents={selectedTotalCents}
        onReserve={() => handleBatchAction('reserve')}
        onPay={() => handleBatchAction('settle')}
        reserveSubmitting={
          batchMutation.isPending && batchMutation.variables?.input.action === 'reserve'
        }
        paySubmitting={
          batchMutation.isPending && batchMutation.variables?.input.action === 'settle'
        }
        reserveDisabled={batchMutation.isPending}
        payDisabled={batchMutation.isPending}
      />

      {/* Folha Dedicada de Filtros */}
      <Sheet open={filtersSheetOpen} onOpenChange={setFiltersSheetOpen}>
        <SheetContent
          title="Filtros do extrato"
          description="Combine escopo, status, conta e categoria."
        >
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {commercialEnabled ? (
                <Select
                  label="Escopo"
                  value={filters.scope}
                  onValueChange={(value) =>
                    setFilters((prev) => ({ ...prev, scope: value as ScopeFilter }))
                  }
                  options={[
                    { value: 'all', label: 'Todos' },
                    { value: 'personal', label: 'Pessoal' },
                    { value: 'business', label: 'Comercial' },
                  ]}
                />
              ) : null}

              <Select
                label="Status"
                value={filters.status}
                onValueChange={(value) =>
                  setFilters((prev) => ({ ...prev, status: value as StatusFilter }))
                }
                options={[
                  { value: 'all', label: 'Todos' },
                  { value: 'paid', label: 'Consolidados' },
                  { value: 'pending', label: 'Pendentes' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Conta"
                value={filters.accountId}
                onValueChange={(value) =>
                  setFilters((prev) => ({ ...prev, accountId: value }))
                }
                options={[
                  { value: ALL_VALUE, label: 'Todas' },
                  ...accounts.map((acc) => ({ value: acc.id, label: acc.name })),
                ]}
              />

              <Select
                label="Categoria"
                value={filters.categoryId}
                onValueChange={(value) =>
                  setFilters((prev) => ({ ...prev, categoryId: value }))
                }
                options={[
                  { value: ALL_VALUE, label: 'Todas' },
                  ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
                ]}
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  handleResetFilters();
                  setFiltersSheetOpen(false);
                }}
              >
                Limpar tudo
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={() => setFiltersSheetOpen(false)}
              >
                Aplicar
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Fluxo Único de Lançamento */}
      <TransactionSheet
        open={txSheetOpen}
        onOpenChange={setTxSheetOpen}
        initialKind={txSheetKind}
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

      {/* Folha de Reserva Individual na Caixinha de Contas */}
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
