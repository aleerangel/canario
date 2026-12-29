import { Suspense, lazy, useMemo, useRef, useState } from 'react';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import {
  AppShellHeaderLeft,
  Badge,
  BankIcon,
  Button,
  Card,
  CardContent,
  CardDivider,
  ChevronRightIcon,
  CreditCardIcon,
  ListRow,
  PlusIcon,
  ProgressBar,
  ProgressRing,
  SegmentedControl,
  Skeleton,
  TargetIcon,
  TransferIcon,
  VaultIcon,
  WalletIcon,
  formatCentsToBRL,
} from '@web/components/ui';
import { useCardsQuery } from '@web/features/cards/use-cards';
import { useTransactionsInfiniteQuery } from '@web/features/extract/use-transactions';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import {
  ReservationSheet,
  type ReservationTarget,
} from '@web/features/transactions/reservation-sheet';
import { useWalletOverviewQuery } from '@web/features/wallet/use-wallet';
import {
  AccountActionsSheet,
  AccountFormSheet,
  ReconcileSheet,
  TransferSheet,
  YieldSheet,
} from '@web/features/wallet/wallet-sheets';
import { WalletYieldsCard } from '@web/features/wallet/wallet-yields-card';
import {
  formatBpsPercent,
  formatCdiPercent,
  formatIsoDateShort,
  formatMonthsCoverage,
  formatSignedBpsPercent,
  formatWalletAccountDisplayName,
  getPartialReservationMetrics,
} from '@web/lib/format';

const PatrimonyEvolutionChart = lazy(
  () => import('@web/features/wallet/patrimony-evolution-chart'),
);

interface BillsPocketReservationItem {
  key: string;
  reservationId: string | null;
  reservationVersion: number | null;
  targetType: 'transaction' | 'invoice';
  transactionId: string | null;
  invoiceId: string | null;
  description: string;
  dueDate: string;
  targetAmountCents: number;
  reservedAmountCents: number;
  totalReservedCents: number;
  uncoveredCents: number;
  coverageStatus: 'unreserved' | 'partially_reserved' | 'reserved';
}

export interface WalletPageProps {
  onNavigate: (path: string) => void;
}

export function WalletPage({ onNavigate }: WalletPageProps) {
  const [evolutionMonths, setEvolutionMonths] = useState<6 | 12>(6);
  const walletQuery = useWalletOverviewQuery(evolutionMonths);
  const pendingTxQuery = useTransactionsInfiniteQuery(
    { status: 'pending', limit: 50 },
    { enabled: Boolean(walletQuery.data) },
  );

  const reservationsSectionRef = useRef<HTMLDivElement | null>(null);

  const [selectedAccount, setSelectedAccount] = useState<AccountSummaryDto | null>(null);
  const [actionsSheetOpen, setActionsSheetOpen] = useState(false);
  const [reconcileSheetOpen, setReconcileSheetOpen] = useState(false);
  const [yieldSheetOpen, setYieldSheetOpen] = useState(false);
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountSummaryDto | null>(null);

  const [transferSheetOpen, setTransferSheetOpen] = useState(false);
  const [transferSourceId, setTransferSourceId] = useState<string | undefined>(undefined);
  const [transferDestId, setTransferDestId] = useState<string | undefined>(undefined);

  const [reserveSheetOpen, setReserveSheetOpen] = useState(false);
  const [reserveTarget, setReserveTarget] = useState<ReservationTarget | null>(null);

  const cardsQuery = useCardsQuery({
    enabled: yieldSheetOpen && selectedAccount?.role === 'bills_pocket',
  });

  const data = walletQuery.data;

  const allAccounts = useMemo(
    () => (data?.accounts ?? []).filter((acc) => acc.archivedAt === null),
    [data],
  );

  const operationalAccounts = useMemo(
    () => allAccounts.filter((acc) => acc.role === 'operational'),
    [allAccounts],
  );

  const billsPocket = useMemo(
    () => allAccounts.find((acc) => acc.role === 'bills_pocket') ?? null,
    [allAccounts],
  );

  const emergencyReserves = useMemo(
    () => allAccounts.filter((acc) => acc.role === 'emergency_reserve'),
    [allAccounts],
  );

  const goalPockets = useMemo(
    () => allAccounts.filter((acc) => acc.role === 'goal_pocket'),
    [allAccounts],
  );

  const walletReservations = useMemo<BillsPocketReservationItem[]>(() => {
    if (!billsPocket) {
      return [];
    }

    if (data?.reservations !== undefined) {
      return data.reservations
        .filter((item) => item.billsPocketAccountId === billsPocket.id)
        .map((item) => ({
          key: item.id,
          reservationId: item.id,
          reservationVersion: item.version,
          targetType: item.targetType,
          transactionId: item.transactionId,
          invoiceId: item.invoiceId,
          description: item.description,
          dueDate: item.dueDate,
          targetAmountCents: item.targetAmountCents,
          reservedAmountCents: item.reservedAmountCents,
          totalReservedCents: item.totalReservedCents,
          uncoveredCents: item.uncoveredCents,
          coverageStatus: item.coverageStatus,
        }));
    }

    // Fallback defensivo exclusivo quando o payload legado/mock omite `reservations`
    const pages = pendingTxQuery.data?.pages ?? [];
    return pages
      .flatMap((page) => page.transactions)
      .filter((tx) => tx.reservedAmountCents > 0)
      .map((tx) => {
        const uncoveredCents = Math.max(0, tx.amountCents - tx.reservedAmountCents);
        const isPartial = tx.amountCents > 0 && tx.reservedAmountCents < tx.amountCents;
        return {
          key: tx.id,
          reservationId: null,
          reservationVersion: null,
          targetType: 'transaction' as const,
          transactionId: tx.id,
          invoiceId: null,
          description: tx.description,
          dueDate: tx.dueDate,
          targetAmountCents: tx.amountCents,
          reservedAmountCents: tx.reservedAmountCents,
          totalReservedCents: tx.reservedAmountCents,
          uncoveredCents,
          coverageStatus: isPartial ? ('partially_reserved' as const) : ('reserved' as const),
        };
      });
  }, [billsPocket, data?.reservations, pendingTxQuery.data]);

  const uncoveredPendingBills = useMemo(() => {
    const pages = pendingTxQuery.data?.pages ?? [];
    return pages
      .flatMap((page) => page.transactions)
      .filter(
        (tx) =>
          tx.kind === 'expense' &&
          tx.status === 'pending' &&
          tx.amountCents - tx.reservedAmountCents > 0,
      )
      .map((tx) => ({
        id: tx.id,
        description: tx.description,
        dueDate: tx.dueDate,
        amountCents: tx.amountCents,
        reservedAmountCents: tx.reservedAmountCents,
        uncoveredCents: Math.max(0, tx.amountCents - tx.reservedAmountCents),
      }));
  }, [pendingTxQuery.data]);

  const uncoveredInvoices = useMemo(() => {
    const cards = cardsQuery.data?.cards ?? [];
    return cards
      .filter(
        (card) =>
          card.archivedAt === null &&
          card.currentInvoice.id !== null &&
          card.currentInvoice.remainingCents > 0 &&
          card.currentInvoice.uncoveredCents > 0,
      )
      .map((card) => ({
        id: card.currentInvoice.id as string,
        cardName: card.name,
        billingMonth: card.currentInvoice.billingMonth,
        dueDate: card.currentInvoice.dueDate,
        remainingCents: card.currentInvoice.remainingCents,
        reservedCents: card.currentInvoice.reservedCents,
        uncoveredCents: card.currentInvoice.uncoveredCents,
      }));
  }, [cardsQuery.data]);

  const operationalTotalCents = useMemo(
    () =>
      operationalAccounts.reduce(
        (sum, acc) => sum + acc.currentBalanceCents,
        0,
      ),
    [operationalAccounts],
  );

  const firstOperationalId = operationalAccounts[0]?.id;

  function openAccountActions(account: AccountSummaryDto) {
    setSelectedAccount(account);
    setActionsSheetOpen(true);
  }

  function openTransfer(sourceId?: string, destId?: string) {
    setTransferSourceId(sourceId);
    setTransferDestId(destId);
    setTransferSheetOpen(true);
  }

  function openNewAccount() {
    setEditingAccount(null);
    setAccountFormOpen(true);
  }

  function openEditAccount(account: AccountSummaryDto) {
    setEditingAccount(account);
    setAccountFormOpen(true);
  }

  function openReservationSheet(item: BillsPocketReservationItem) {
    setReserveTarget({
      transactionId: item.transactionId ?? undefined,
      invoiceId: item.invoiceId ?? undefined,
      description: item.description,
      amountCents: item.targetAmountCents,
      currentReservedCents: item.reservedAmountCents,
      reservationId: item.reservationId,
      reservationVersion: item.reservationVersion,
    });
    setReserveSheetOpen(true);
  }

  function scrollToReservations() {
    reservationsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const firstReservation = walletReservations[0];
    if (firstReservation) {
      openReservationSheet(firstReservation);
    }
  }

  const isLoading = walletQuery.isPending;
  const isError = walletQuery.isError;
  const isEmpty = !isLoading && !isError && allAccounts.length === 0;

  const patrimonyTotalCents = data?.patrimony.totalCents ?? 0;
  const byRole = data?.patrimony.byRole ?? {
    operationalCents: 0,
    billsPocketCents: 0,
    goalPocketCents: 0,
    emergencyReserveCents: 0,
  };
  const evolutionPoints = data?.patrimony.evolution ?? [];

  const monthlyChangeBps = useMemo(() => {
    if (evolutionPoints.length < 2) {
      return null;
    }
    const prev = evolutionPoints[evolutionPoints.length - 2]?.totalCents ?? 0;
    const curr = evolutionPoints[evolutionPoints.length - 1]?.totalCents ?? 0;
    if (prev <= 0) {
      return null;
    }
    return Math.round(((curr - prev) / prev) * 10_000);
  }, [evolutionPoints]);

  const decompositionParts = [
    {
      key: 'operational',
      label: 'Operacional',
      valueCents: byRole.operationalCents,
      dotClass: 'bg-accent-interactive',
    },
    {
      key: 'bills',
      label: 'Caixinha de Contas',
      valueCents: byRole.billsPocketCents,
      dotClass: 'bg-semantic-info',
    },
    {
      key: 'emergency',
      label: 'Reserva Emerg.',
      valueCents: byRole.emergencyReserveCents,
      dotClass: 'bg-semantic-positive',
    },
    {
      key: 'goals',
      label: 'Metas',
      valueCents: byRole.goalPocketCents,
      dotClass: 'bg-semantic-warning',
    },
  ];

  const positiveSumForBar = decompositionParts.reduce(
    (sum, part) => sum + Math.max(0, part.valueCents),
    0,
  );

  const cdiAnnualBps = data?.cdi.annualRateBps ?? 1415;

  const billsPocketReservedPct =
    billsPocket && billsPocket.currentBalanceCents > 0
      ? Math.min(
          100,
          Math.round((billsPocket.reservedTotalCents / billsPocket.currentBalanceCents) * 100),
        )
      : 0;

  const pockets = [...emergencyReserves, ...goalPockets];
  const emergencyCoverage = data?.emergencyReserve ?? null;

  return (
    <div className="space-y-4">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          Carteira
        </h1>
      </AppShellHeaderLeft>

      {/* Sub-navegação por URL real + ações da página */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <nav
          aria-label="Seções da Carteira"
          className="grid grid-cols-2 gap-1 p-1 rounded-control bg-surface-card border border-border-hairline w-full sm:w-auto sm:min-w-[320px] max-w-[380px]"
        >
          <button
            type="button"
            aria-current="page"
            onClick={() => onNavigate('/carteira')}
            className="pressable min-h-10 rounded-btn-row bg-surface-elevated text-text-primary shadow-specular text-xs sm:text-sm font-semibold cursor-pointer"
          >
            Contas &amp; Caixinhas
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/carteira/cartoes')}
            className="pressable min-h-10 rounded-btn-row text-text-muted hover:text-text-primary text-xs sm:text-sm font-semibold cursor-pointer"
          >
            Cartões &amp; Faturas
          </button>
        </nav>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={allAccounts.length < 2}
            onClick={() => openTransfer()}
            className="rounded-pill"
          >
            <TransferIcon size={15} />
            <span>Transferir</span>
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openNewAccount}
            className="rounded-pill"
          >
            <PlusIcon size={15} />
            <span>Nova</span>
          </Button>
        </div>
      </div>

      {/* Estados transversais */}
      {isLoading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Carregando carteira"
          className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4 lg:gap-6"
        >
          <div className="space-y-4">
            <Skeleton rounded="card" className="h-64 w-full" />
            <Skeleton rounded="card" className="h-44 w-full" />
          </div>
          <div className="space-y-4">
            <Skeleton rounded="card" className="h-56 w-full" />
            <Skeleton rounded="card" className="h-80 w-full" />
          </div>
        </div>
      ) : isError ? (
        <ScreenStateView
          state="error"
          icon={<WalletIcon size={24} />}
          emptyTitle="Carteira"
          emptyDescription=""
          errorTitle="Erro ao carregar carteira"
          errorDescription="Nenhum saldo foi alterado. Verifique sua conexão e tente novamente."
          onRetry={() => walletQuery.refetch()}
        />
      ) : isEmpty ? (
        <ScreenStateView
          state="empty"
          icon={<WalletIcon size={24} />}
          emptyTitle="Nenhuma conta cadastrada"
          emptyDescription="Crie sua primeira conta operacional ou caixinha para acompanhar seu patrimônio."
          emptyActionLabel="Criar primeira conta"
          onEmptyAction={openNewAccount}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4 lg:gap-6 items-start">
          {/* COLUNA ESQUERDA: PATRIMÔNIO + RENDIMENTOS DA CARTEIRA + CONTAS OPERACIONAIS + CAIXINHA DE CONTAS */}
          <div className="space-y-4 min-w-0">
            {/* Patrimônio Consolidado */}
            <Card variant="hero-liquidity" aria-label="Patrimônio consolidado">
              <CardContent className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-secondary">
                    Patrimônio total
                  </span>
                  {monthlyChangeBps !== null ? (
                    <Badge variant={monthlyChangeBps >= 0 ? 'positive' : 'danger'}>
                      {formatSignedBpsPercent(monthlyChangeBps, 1)} mês
                    </Badge>
                  ) : null}
                </div>

                <div className="money-value text-3xl lg:text-4xl font-extrabold tracking-tight text-text-primary mt-1.5 mb-3">
                  {formatCentsToBRL(patrimonyTotalCents)}
                </div>

                {/* Barra de decomposição por papel */}
                <div
                  aria-hidden="true"
                  className="flex h-2 rounded-pill overflow-hidden gap-0.5 bg-surface-elevated mb-3"
                >
                  {decompositionParts.map((part) => {
                    const widthPct =
                      positiveSumForBar > 0
                        ? (Math.max(0, part.valueCents) / positiveSumForBar) * 100
                        : 25;
                    return (
                      <div
                        key={part.key}
                        style={{ width: `${widthPct}%` }}
                        className={`h-full transition-[width] duration-200 ${part.dotClass}`}
                      />
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                  {decompositionParts.map((part) => (
                    <div
                      key={part.key}
                      className="flex items-center justify-between gap-2 text-xs min-w-0"
                    >
                      <span className="flex items-center gap-1.5 text-text-secondary min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-full shrink-0 ${part.dotClass}`}
                        />
                        <span className="truncate">{part.label}</span>
                      </span>
                      <strong className="money-value font-bold text-text-primary shrink-0">
                        {formatCentsToBRL(part.valueCents)}
                      </strong>
                    </div>
                  ))}
                </div>

                <CardDivider className="my-4" />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-text-primary">
                    Evolução patrimonial
                  </span>
                  <SegmentedControl
                    label="Período de evolução patrimonial"
                    options={[
                      { value: '6', label: '6m' },
                      { value: '12', label: '12m' },
                    ]}
                    value={String(evolutionMonths)}
                    onValueChange={(val) => setEvolutionMonths(val === '12' ? 12 : 6)}
                    size="sm"
                  />
                </div>

                <Suspense
                  fallback={<Skeleton rounded="control" className="h-28 w-full mt-3" />}
                >
                  <PatrimonyEvolutionChart points={evolutionPoints} />
                </Suspense>
              </CardContent>
            </Card>

            {/* Rendimentos da carteira */}
            <WalletYieldsCard
              yields={data?.yields}
              cdi={
                data?.cdi ?? {
                  annualRateBps: cdiAnnualBps,
                  referenceDate: '',
                  isFallback: false,
                }
              }
              accounts={allAccounts}
              onSelectAccount={openAccountActions}
              onCreateAccount={openNewAccount}
            />

            {/* Contas Operacionais */}
            <Card aria-label="Contas operacionais">
              <div className="flex items-center justify-between gap-2 px-4 py-3.5">
                <h2 className="text-sm font-bold text-text-primary">
                  Contas operacionais
                </h2>
                <span className="money-value text-xs font-bold text-text-secondary">
                  {formatCentsToBRL(operationalTotalCents)}
                </span>
              </div>
              <CardDivider />

              {operationalAccounts.length === 0 ? (
                <div className="p-5 text-center space-y-2.5">
                  <p className="text-xs text-text-secondary">
                    Nenhuma conta operacional cadastrada.
                  </p>
                  <Button type="button" variant="secondary" size="sm" onClick={openNewAccount}>
                    Adicionar conta operacional
                  </Button>
                </div>
              ) : (
                <div>
                  {operationalAccounts.map((acc) => (
                    <ListRow
                      key={acc.id}
                      icon={<BankIcon size={17} />}
                      iconTone="neutral"
                      title={acc.name}
                      metadata="Conta operacional"
                      value={formatCentsToBRL(acc.currentBalanceCents)}
                      trailingSlot={
                        <ChevronRightIcon size={16} className="text-text-muted" />
                      }
                      onClick={() => openAccountActions(acc)}
                      actionLabel={`Abrir ações de ${acc.name}`}
                    />
                  ))}
                </div>
              )}
            </Card>

            {/* Caixinha de Contas (bills_pocket) */}
            {billsPocket ? (
              <Card aria-label="Caixinha de Contas">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <h2 className="text-sm font-bold text-text-primary">
                        {formatWalletAccountDisplayName(billsPocket.name, billsPocket.role)}
                      </h2>
                      {billsPocket.cdiPercentBps !== null ? (
                        <Badge variant="neutral">
                          {formatCdiPercent(billsPocket.cdiPercentBps)}
                        </Badge>
                      ) : null}
                    </div>
                    <strong className="money-value whitespace-nowrap text-base font-bold text-text-primary shrink-0">
                      {formatCentsToBRL(billsPocket.currentBalanceCents)}
                    </strong>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 mt-3.5">
                    <div className="rounded-control bg-surface-subtle px-3 py-2.5">
                      <span className="block text-xs text-text-muted">Reservado</span>
                      <strong className="money-value whitespace-nowrap block text-sm font-bold text-semantic-info mt-0.5">
                        {formatCentsToBRL(billsPocket.reservedTotalCents)}
                      </strong>
                    </div>
                    <div className="rounded-control bg-surface-subtle px-3 py-2.5">
                      <span className="block text-xs text-text-muted">Livre para sacar</span>
                      <strong className="money-value whitespace-nowrap block text-sm font-bold text-semantic-positive mt-0.5">
                        {formatCentsToBRL(Math.max(0, billsPocket.freeBalanceCents))}
                      </strong>
                    </div>
                  </div>

                  <ProgressBar
                    value={billsPocketReservedPct}
                    max={100}
                    variant="info"
                    label="Percentual reservado na Caixinha de Contas"
                    showPercentage
                    className="mt-3"
                  />

                  {billsPocket.cdiProjection !== null || billsPocket.totalYieldCents > 0 ? (
                    <div className="grid grid-cols-2 gap-3 pt-3 mt-3 border-t border-border-hairline">
                      {billsPocket.totalYieldCents > 0 ? (
                        <div>
                          <span className="block text-xs text-text-muted">
                            Rendimento acumulado
                          </span>
                          <strong className="money-value whitespace-nowrap block text-xs sm:text-sm font-bold text-semantic-positive mt-0.5">
                            +{formatCentsToBRL(billsPocket.totalYieldCents)}
                          </strong>
                        </div>
                      ) : null}
                      {billsPocket.cdiProjection !== null ? (
                        <div>
                          <span className="block text-xs text-text-muted">
                            Projeção líquida (12m)
                          </span>
                          <strong className="money-value whitespace-nowrap block text-xs sm:text-sm font-bold text-semantic-positive mt-0.5">
                            +{formatCentsToBRL(billsPocket.cdiProjection.projected12MonthsYieldCents)}
                          </strong>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 mt-3.5">
                    <Button
                      type="button"
                      variant="row-action"
                      size="sm"
                      onClick={() => {
                        setSelectedAccount(billsPocket);
                        setYieldSheetOpen(true);
                      }}
                    >
                      Lançar rendimento
                    </Button>
                    <Button
                      type="button"
                      variant="row-action"
                      size="sm"
                      disabled={allAccounts.length < 2}
                      onClick={() => openTransfer(billsPocket.id, firstOperationalId)}
                    >
                      Sacar / Transferir
                    </Button>
                    <Button
                      type="button"
                      variant="row-action"
                      size="sm"
                      disabled={allAccounts.length < 2}
                      onClick={() => openTransfer(firstOperationalId, billsPocket.id)}
                    >
                      Depositar
                    </Button>
                    <Button
                      type="button"
                      variant="row-action"
                      size="sm"
                      onClick={() => openAccountActions(billsPocket)}
                    >
                      Gerenciar
                    </Button>
                  </div>
                </CardContent>

                <CardDivider />

                <div ref={reservationsSectionRef}>
                  <div className="px-4 pt-3 pb-1 text-xs font-bold text-text-muted uppercase tracking-wide">
                    Pendências reservadas
                  </div>

                  {walletReservations.length === 0 ? (
                    <div className="px-4 py-4 text-xs text-text-secondary">
                      Nenhuma pendência reservada no momento.
                    </div>
                  ) : (
                    <div>
                      {walletReservations.map((item) => {
                        const isPartial =
                          item.coverageStatus === 'partially_reserved' ||
                          (item.coverageStatus !== 'reserved' && item.uncoveredCents > 0);
                        const metrics = getPartialReservationMetrics({
                          totalCents: item.targetAmountCents,
                          reservedCents: item.totalReservedCents,
                          uncoveredCents: item.uncoveredCents,
                          coverageStatus: isPartial ? 'partially_reserved' : 'reserved',
                        });
                        return (
                          <ListRow
                            key={item.key}
                            title={
                              <span className="flex flex-wrap items-center gap-1.5">
                                {item.targetType === 'invoice' ? (
                                  <CreditCardIcon
                                    size={14}
                                    aria-hidden="true"
                                    className="shrink-0 text-text-secondary"
                                  />
                                ) : null}
                                <span>{item.description}</span>
                                <Badge variant={isPartial ? 'warning' : 'info'}>
                                  {isPartial ? `${metrics.percent}% reservada` : 'Reservada'}
                                </Badge>
                              </span>
                            }
                            metadata={
                              <>
                                <span>{formatIsoDateShort(item.dueDate)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="money-value whitespace-nowrap">
                                  {formatCentsToBRL(item.reservedAmountCents)} de{' '}
                                  {formatCentsToBRL(item.targetAmountCents)}
                                </span>
                                {isPartial && metrics.uncoveredCents > 0 ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="money-value whitespace-nowrap font-semibold text-semantic-warning">
                                      Falta {formatCentsToBRL(metrics.uncoveredCents)}
                                    </span>
                                  </>
                                ) : null}
                              </>
                            }
                            trailingSlot={
                              <ChevronRightIcon size={16} className="text-text-muted" />
                            }
                            onClick={() => openReservationSheet(item)}
                            actionLabel={`Ajustar reserva de ${item.description}`}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </Card>
            ) : null}
          </div>

          {/* COLUNA DIREITA: RESERVA DE EMERGÊNCIA + CAIXINHAS DE META (CDI) */}
          <div className="space-y-4 min-w-0">
            <section
              aria-label="Reserva de emergência e caixinhas de meta"
              className="space-y-3"
            >
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-sm font-bold text-text-primary">
                  Reserva &amp; Metas
                </h2>
                <Badge variant="info">
                  CDI {formatBpsPercent(cdiAnnualBps, 2)} a.a.
                </Badge>
              </div>

              {pockets.length === 0 ? (
                <Card>
                  <div className="p-6 text-center space-y-3">
                    <p className="text-xs text-text-secondary">
                      Crie uma Reserva de Emergência ou Caixinha de Meta para acompanhar rendimento e projeção líquida.
                    </p>
                    <Button type="button" variant="secondary" size="sm" onClick={openNewAccount}>
                      Criar caixinha
                    </Button>
                  </div>
                </Card>
              ) : (
                <div className="space-y-3">
                  {pockets.map((pocket) => {
                    const isEmergency = pocket.role === 'emergency_reserve';
                    const projection = pocket.cdiProjection;
                    const progressPct =
                      projection?.progressBps !== null && projection?.progressBps !== undefined
                        ? Math.round(projection.progressBps / 100)
                        : pocket.targetAmountCents && pocket.targetAmountCents > 0
                          ? Math.round((pocket.currentBalanceCents / pocket.targetAmountCents) * 100)
                          : null;

                    const emergencyTargetMonths = pocket.targetMonths ?? 6;
                    const emergencyCoverageMonths = emergencyCoverage?.coverageMonths ?? null;
                    const emergencyProgressPct =
                      isEmergency && emergencyCoverageMonths !== null && emergencyTargetMonths > 0
                        ? Math.min(100, Math.round((emergencyCoverageMonths / emergencyTargetMonths) * 100))
                        : null;

                    return (
                      <Card key={pocket.id} className="p-4 sm:p-5 space-y-3">
                        <button
                          type="button"
                          onClick={() => openAccountActions(pocket)}
                          className="pressable w-full min-h-11 text-left flex items-start justify-between gap-3 cursor-pointer rounded-btn-row"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            {isEmergency ? (
                              <span className="w-11 h-11 rounded-control bg-semantic-positive-soft text-semantic-positive grid place-items-center shrink-0">
                                <VaultIcon size={20} />
                              </span>
                            ) : progressPct !== null ? (
                              <ProgressRing
                                value={progressPct}
                                max={100}
                                size={46}
                                strokeWidth={4}
                                label={`Progresso de ${pocket.name}`}
                              />
                            ) : (
                              <span className="w-11 h-11 rounded-control bg-accent-interactive-soft text-accent-interactive grid place-items-center shrink-0">
                                <TargetIcon size={20} />
                              </span>
                            )}

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-bold text-text-primary">
                                  {pocket.name}
                                </span>
                                {pocket.cdiPercentBps !== null ? (
                                  <Badge variant="neutral">
                                    {formatCdiPercent(pocket.cdiPercentBps)}
                                  </Badge>
                                ) : null}
                              </div>

                              <p className="text-xs text-text-secondary mt-0.5 tabular-nums">
                                {isEmergency
                                  ? emergencyCoverageMonths !== null
                                    ? `Cobertura: ${formatMonthsCoverage(emergencyCoverageMonths)} (meta ${emergencyTargetMonths}m)`
                                    : `Meta de cobertura: ${emergencyTargetMonths} meses`
                                  : pocket.targetAmountCents
                                    ? `Meta ${formatCentsToBRL(pocket.targetAmountCents)}${pocket.targetDate ? ` · até ${formatIsoDateShort(pocket.targetDate)}` : ''}`
                                    : 'Caixinha de Meta'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <strong className="money-value whitespace-nowrap text-sm sm:text-base font-bold text-text-primary">
                              {formatCentsToBRL(pocket.currentBalanceCents)}
                            </strong>
                            <ChevronRightIcon size={16} className="text-text-muted" />
                          </div>
                        </button>

                        {isEmergency && emergencyProgressPct !== null ? (
                          <ProgressBar
                            value={emergencyProgressPct}
                            max={100}
                            variant="goal"
                            label={`Cobertura da ${pocket.name}`}
                            showPercentage
                          />
                        ) : null}

                        <div className="grid grid-cols-2 gap-3 rounded-control bg-surface-subtle p-3">
                          <div>
                            <span className="block text-xs text-text-muted">
                              Projeção líquida (12m)
                            </span>
                            <strong className="money-value whitespace-nowrap block text-xs sm:text-sm font-bold text-semantic-positive mt-0.5">
                              {projection
                                ? `+${formatCentsToBRL(projection.projected12MonthsYieldCents)}`
                                : '—'}
                            </strong>
                          </div>

                          <div>
                            <span className="block text-xs text-text-muted">
                              Rendimento acumulado
                            </span>
                            <strong className="money-value whitespace-nowrap block text-xs sm:text-sm font-bold text-semantic-positive mt-0.5">
                              +{formatCentsToBRL(pocket.totalYieldCents)}
                            </strong>
                          </div>

                          <div>
                            <span className="block text-xs text-text-muted">
                              Média real de aportes
                            </span>
                            <strong className="money-value whitespace-nowrap block text-xs sm:text-sm font-bold text-text-primary mt-0.5">
                              {formatCentsToBRL(pocket.averageMonthlyContributionCents)}/mês
                            </strong>
                          </div>

                          <div>
                            <span className="block text-xs text-text-muted">
                              {isEmergency ? 'Custo mensal base' : 'Aporte necessário'}
                            </span>
                            <strong className="money-value whitespace-nowrap block text-xs sm:text-sm font-bold text-text-primary mt-0.5">
                              {isEmergency
                                ? emergencyCoverage?.averageMonthlyCostCents
                                  ? `${formatCentsToBRL(emergencyCoverage.averageMonthlyCostCents)}/mês`
                                  : 'Sem histórico'
                                : projection?.requiredMonthlyContributionCents !== null &&
                                    projection?.requiredMonthlyContributionCents !== undefined
                                  ? `${formatCentsToBRL(projection.requiredMonthlyContributionCents)}/mês`
                                  : 'Sem prazo'}
                            </strong>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Folhas de interação */}
      <AccountActionsSheet
        account={selectedAccount}
        open={actionsSheetOpen}
        onOpenChange={setActionsSheetOpen}
        onReconcile={(acc) => {
          setSelectedAccount(acc);
          setReconcileSheetOpen(true);
        }}
        onTransferFrom={(acc) => openTransfer(acc.id, firstOperationalId)}
        onDepositTo={(acc) => openTransfer(firstOperationalId, acc.id)}
        onRecordYield={(acc) => {
          setSelectedAccount(acc);
          setYieldSheetOpen(true);
        }}
        onEdit={openEditAccount}
      />

      <ReconcileSheet
        account={selectedAccount}
        open={reconcileSheetOpen}
        onOpenChange={setReconcileSheetOpen}
      />

      <YieldSheet
        account={selectedAccount}
        open={yieldSheetOpen}
        onOpenChange={setYieldSheetOpen}
        accounts={allAccounts}
        uncoveredPendingBills={uncoveredPendingBills}
        uncoveredInvoices={uncoveredInvoices}
        isLoadingTargets={
          selectedAccount?.role === 'bills_pocket' &&
          (pendingTxQuery.isPending || cardsQuery.isPending)
        }
      />

      <TransferSheet
        open={transferSheetOpen}
        onOpenChange={setTransferSheetOpen}
        accounts={allAccounts}
        initialSourceId={transferSourceId}
        initialDestinationId={transferDestId}
        onGoToReservations={billsPocket ? scrollToReservations : undefined}
      />

      <AccountFormSheet
        open={accountFormOpen}
        onOpenChange={setAccountFormOpen}
        editingAccount={editingAccount}
      />

      <ReservationSheet
        open={reserveSheetOpen}
        onOpenChange={setReserveSheetOpen}
        target={reserveTarget}
        billsPocket={billsPocket}
      />
    </div>
  );
}
