import { useMemo, useState } from 'react';
import {
  buildInvoiceCycleDates,
  type InvoicePaymentType,
  type InvoiceStatus,
} from '@domain/cards';
import type {
  CreditCardSummaryDto,
  InvoiceSummaryDto,
} from '@domain/contracts/cards';
import type { TransactionDto } from '@domain/contracts/transactions';
import { addMonthsToYearMonth } from '@domain/date';
import {
  AppShellHeaderLeft,
  ArrowUpRightIcon,
  Badge,
  Button,
  Card,
  CardContent,
  CardDivider,
  CheckIcon,
  CreditCardIcon,
  ListRow,
  MonthPicker,
  PlusIcon,
  RefundIcon,
  Skeleton,
  formatCentsToBRL,
} from '@web/components/ui';
import { useMeQuery } from '@web/features/auth/use-session';
import {
  CardFormSheet,
  InvoicePaymentSheet,
} from '@web/features/cards/card-sheets';
import {
  CardWalletStack,
  type CardWalletStackItem,
} from '@web/features/cards/card-wallet-stack';
import {
  useCardInvoicesQuery,
  useCardsQuery,
  useInvoiceDetailQuery,
} from '@web/features/cards/use-cards';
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
import {
  formatIsoDateShort,
  formatYearMonthShort,
  getCurrentYearMonth,
  getPartialReservationMetrics,
} from '@web/lib/format';

export interface CardsPageProps {
  onNavigate: (path: string) => void;
}

const INVOICE_STATUS_BADGE: Record<
  InvoiceStatus,
  { label: string; variant: 'neutral' | 'warning' | 'info' | 'positive' }
> = {
  open: { label: 'Aberta', variant: 'neutral' },
  closed: { label: 'Fechada', variant: 'warning' },
  partially_paid: { label: 'Parcialmente paga', variant: 'info' },
  paid: { label: 'Paga', variant: 'positive' },
};

const PAYMENT_TYPE_LABELS: Record<InvoicePaymentType, string> = {
  full: 'Pagamento integral',
  specific_items: 'Pagamento por itens',
  generic_partial: 'Pagamento parcial',
};

function CardsLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Carregando cartões e faturas"
      className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-4 lg:gap-6 items-start"
    >
      <Skeleton rounded="card" className="h-56 w-full" />
      <div className="space-y-4">
        <Skeleton rounded="card" className="h-52 w-full" />
        <Skeleton rounded="card" className="h-64 w-full" />
      </div>
    </div>
  );
}

function buildEmptyInvoiceSummary(
  card: CreditCardSummaryDto,
  billingMonth: string,
): InvoiceSummaryDto {
  const dates = buildInvoiceCycleDates(billingMonth, card.closingDay, card.dueDay);
  return {
    id: null,
    creditCardId: card.id,
    billingMonth: dates.billingMonth,
    closingDate: dates.closingDate,
    dueDate: dates.dueDate,
    status: 'open',
    grossExpensesCents: 0,
    refundsCents: 0,
    netTotalCents: 0,
    paidTotalCents: 0,
    remainingCents: 0,
    reservedCents: 0,
    uncoveredCents: 0,
    coverageStatus: 'unreserved',
    version: null,
  };
}

export function CardsPage({ onNavigate }: CardsPageProps) {
  const meQuery = useMeQuery();
  const commercialEnabled = meQuery.data?.user.businessModeEnabled ?? false;

  const cardsQuery = useCardsQuery();
  const accountsQuery = useAccountsQuery();
  const categoriesQuery = useCategoriesQuery();

  const activeCards = useMemo(
    () => (cardsQuery.data?.cards ?? []).filter((card) => card.archivedAt === null),
    [cardsQuery.data],
  );

  const accounts = useMemo(
    () => (accountsQuery.data?.accounts ?? []).filter((acc) => acc.archivedAt === null),
    [accountsQuery.data],
  );
  const categories = useMemo(
    () => categoriesQuery.data?.categories ?? [],
    [categoriesQuery.data],
  );
  const categoryNames = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat.name])),
    [categories],
  );
  const billsPocket = useMemo(
    () => accounts.find((acc) => acc.role === 'bills_pocket') ?? null,
    [accounts],
  );

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

  // Folhas operacionais (sem empilhar modais)
  const [cardFormOpen, setCardFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardSummaryDto | null>(null);

  const [paymentSheetOpen, setPaymentSheetOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState<InvoicePaymentType>('full');

  const [reserveSheetOpen, setReserveSheetOpen] = useState(false);
  const [reserveTarget, setReserveTarget] = useState<ReservationTarget | null>(null);

  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [txSheetKind, setTxSheetKind] = useState<TransactionFormKind>('expense');
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);

  const activeCard = useMemo(() => {
    if (activeCards.length === 0) {
      return null;
    }
    if (selectedCardId) {
      const found = activeCards.find((card) => card.id === selectedCardId);
      if (found) {
        return found;
      }
    }
    return activeCards[0] ?? null;
  }, [activeCards, selectedCardId]);

  const effectiveMonth =
    selectedMonth ?? activeCard?.currentInvoice.billingMonth ?? getCurrentYearMonth();

  const cardInvoicesQuery = useCardInvoicesQuery(activeCard?.id ?? null, effectiveMonth, {
    enabled: Boolean(activeCard),
  });

  const matchedInvoiceSummary: InvoiceSummaryDto | null = useMemo(() => {
    if (!activeCard) {
      return null;
    }
    const invoices = cardInvoicesQuery.data?.invoices ?? [];
    const fromMonthQuery = invoices.find((inv) => inv.billingMonth === effectiveMonth);
    if (fromMonthQuery) {
      return fromMonthQuery;
    }
    if (activeCard.currentInvoice.billingMonth === effectiveMonth) {
      return activeCard.currentInvoice;
    }
    return buildEmptyInvoiceSummary(activeCard, effectiveMonth);
  }, [activeCard, cardInvoicesQuery.data, effectiveMonth]);

  const invoiceId = matchedInvoiceSummary?.id ?? null;
  const invoiceDetailQuery = useInvoiceDetailQuery(invoiceId, {
    enabled: Boolean(invoiceId),
  });

  const invoiceSummary: InvoiceSummaryDto | null =
    invoiceDetailQuery.data?.invoice ?? matchedInvoiceSummary;
  const invoiceItems = invoiceDetailQuery.data?.items ?? [];
  const invoicePayments = invoiceDetailQuery.data?.payments ?? [];
  const invoiceReservations = invoiceDetailQuery.data?.reservations ?? [];

  const walletStackItems: CardWalletStackItem[] = useMemo(
    () =>
      activeCards.map((card) => ({
        cardId: card.id,
        name: card.name,
        resolvedVisualTheme: card.resolvedVisualTheme,
        currentInvoiceCents: card.currentInvoice.remainingCents,
        closingDate: card.currentInvoice.closingDate,
        dueDate: card.currentInvoice.dueDate,
        usedLimitCents: card.usedLimitCents,
        availableLimitCents: card.availableLimitCents,
        limitCents: card.limitCents,
        invoiceStatus: card.currentInvoice.status,
        reservedCents: card.currentInvoice.reservedCents,
        uncoveredCents: card.currentInvoice.uncoveredCents,
        coverageStatus: card.currentInvoice.coverageStatus,
      })),
    [activeCards],
  );

  function handleSelectCard(cardId: string) {
    setSelectedCardId(cardId);
    const nextCard = activeCards.find((card) => card.id === cardId);
    if (nextCard) {
      setSelectedMonth(nextCard.currentInvoice.billingMonth);
    }
  }

  function handleChangeMonth(delta: number) {
    setSelectedMonth(addMonthsToYearMonth(effectiveMonth, delta));
  }

  function openNewCard() {
    setEditingCard(null);
    setCardFormOpen(true);
  }

  function openEditActiveCard() {
    if (!activeCard) return;
    setEditingCard(activeCard);
    setCardFormOpen(true);
  }

  function openNewCardTransaction(kind: 'expense' | 'refund') {
    setEditingTx(null);
    setTxSheetKind(kind);
    setTxSheetOpen(true);
  }

  function openEditInvoiceItem(item: TransactionDto) {
    setEditingTx(item);
    setTxSheetKind(item.kind === 'refund' ? 'refund' : 'expense');
    setTxSheetOpen(true);
  }

  function openInvoicePayment(mode: InvoicePaymentType) {
    setPaymentMode(mode);
    setPaymentSheetOpen(true);
  }

  function openInvoiceReservation() {
    if (!activeCard || !invoiceSummary || !invoiceSummary.id) {
      return;
    }
    const existing = invoiceReservations[0] ?? null;
    setReserveTarget({
      invoiceId: invoiceSummary.id,
      description: `Fatura ${activeCard.name} (${formatYearMonthShort(invoiceSummary.billingMonth)})`,
      amountCents: invoiceSummary.remainingCents,
      currentReservedCents: invoiceSummary.reservedCents,
      reservationId: existing?.id ?? null,
      reservationVersion: existing?.version ?? null,
    });
    setReserveSheetOpen(true);
  }

  const isLoading = cardsQuery.isPending;
  const isError = cardsQuery.isError;
  const isEmpty = !isLoading && !isError && activeCards.length === 0;
  const isInvoiceLoading =
    Boolean(activeCard) &&
    (cardInvoicesQuery.isPending || (Boolean(invoiceId) && invoiceDetailQuery.isPending));

  const statusMeta = invoiceSummary
    ? INVOICE_STATUS_BADGE[invoiceSummary.status]
    : INVOICE_STATUS_BADGE.open;
  const canPayOrReserve = Boolean(
    invoiceSummary && invoiceSummary.id && invoiceSummary.remainingCents > 0,
  );
  const invoicePartialMetrics =
    invoiceSummary && invoiceSummary.coverageStatus === 'partially_reserved'
      ? getPartialReservationMetrics({
          totalCents: invoiceSummary.remainingCents,
          reservedCents: invoiceSummary.reservedCents,
          uncoveredCents: invoiceSummary.uncoveredCents,
          coverageStatus: invoiceSummary.coverageStatus,
        })
      : null;

  return (
    <div className="space-y-4">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          Cartões
        </h1>
      </AppShellHeaderLeft>

      {/* Sub-navegação por URL real + ações de cartão */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <nav
          aria-label="Seções da Carteira"
          className="grid grid-cols-2 gap-1 p-1 rounded-control bg-surface-card border border-border-hairline w-full sm:w-auto sm:min-w-[320px] max-w-[380px]"
        >
          <button
            type="button"
            onClick={() => onNavigate('/carteira')}
            className="pressable min-h-11 lg:min-h-10 rounded-btn-row text-text-muted hover:text-text-primary text-xs sm:text-sm font-semibold cursor-pointer"
          >
            Contas &amp; Caixinhas
          </button>
          <button
            type="button"
            aria-current="page"
            onClick={() => onNavigate('/carteira/cartoes')}
            className="pressable min-h-11 lg:min-h-10 rounded-btn-row bg-surface-elevated text-text-primary shadow-specular text-xs sm:text-sm font-semibold cursor-pointer"
          >
            Cartões &amp; Faturas
          </button>
        </nav>

        <div className="flex items-center gap-2 flex-wrap">
          {activeCard ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={openEditActiveCard}
                className="rounded-pill min-h-11 lg:min-h-9"
              >
                Configurar
              </Button>
              <Button
                type="button"
                variant="row-action"
                size="sm"
                onClick={() => openNewCardTransaction('expense')}
                className="rounded-pill min-h-11 lg:min-h-9"
              >
                <PlusIcon size={14} />
                <span>Compra</span>
              </Button>
            </>
          ) : null}

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openNewCard}
            className="rounded-pill min-h-11 lg:min-h-9"
          >
            <PlusIcon size={14} />
            <span>Cartão</span>
          </Button>
        </div>
      </div>

      {/* Estados Transversais */}
      {isLoading ? (
        <CardsLoadingSkeleton />
      ) : isError ? (
        <ScreenStateView
          state="error"
          icon={<CreditCardIcon size={24} />}
          emptyTitle="Cartões"
          emptyDescription=""
          errorTitle="Erro ao carregar cartões"
          errorDescription="Nenhum saldo foi alterado. Verifique sua conexão e tente novamente."
          onRetry={() => cardsQuery.refetch()}
        />
      ) : isEmpty ? (
        <ScreenStateView
          state="empty"
          icon={<CreditCardIcon size={24} />}
          emptyTitle="Nenhum cartão cadastrado"
          emptyDescription="Adicione seu primeiro cartão de crédito para acompanhar limites e faturas."
          emptyActionLabel="Adicionar cartão"
          onEmptyAction={openNewCard}
        />
      ) : activeCard && invoiceSummary ? (
        <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-4 lg:gap-6 items-start">
          {/* Coluna Esquerda: Wallet Empilhada */}
          <div className="min-w-0">
            <CardWalletStack
              cards={walletStackItems}
              activeCardId={activeCard.id}
              onSelectCard={handleSelectCard}
            />
          </div>

          {/* Coluna Direita: Fatura + Ações + Itens + Pagamentos */}
          <div className="space-y-4 min-w-0">
            <Card aria-label="Resumo da fatura">
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-1.5 text-section font-bold tracking-tight text-text-primary break-words">
                      <span>{activeCard.name}</span>
                      {invoiceSummary.coverageStatus === 'reserved' ? (
                        <Badge variant="info">Reservada</Badge>
                      ) : invoicePartialMetrics ? (
                        <Badge variant="warning">
                          {invoicePartialMetrics.percent}% reservada
                        </Badge>
                      ) : null}
                    </h2>
                    <p className="text-xs text-text-secondary tabular-nums mt-0.5">
                      Fecha {formatIsoDateShort(invoiceSummary.closingDate)} · Vence{' '}
                      {formatIsoDateShort(invoiceSummary.dueDate)}
                    </p>
                  </div>

                  <MonthPicker
                    label={formatYearMonthShort(effectiveMonth)}
                    onPrevious={() => handleChangeMonth(-1)}
                    onNext={() => handleChangeMonth(1)}
                    previousLabel="Competência anterior"
                    nextLabel="Próxima competência"
                  />
                </div>

                {/* Badges de Status da Fatura */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  {invoiceSummary.refundsCents > 0 ? (
                    <Badge variant="info">
                      Estornos -{formatCentsToBRL(invoiceSummary.refundsCents)}
                    </Badge>
                  ) : null}
                </div>

                {/* KPIs da Fatura (1 + 2 em mobile; 3 colunas em Desktop; sem truncamento) */}
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                  <div className="min-w-0 col-span-2 lg:col-span-1">
                    <span className="block text-xs text-text-secondary">
                      Restante a pagar
                    </span>
                    <strong className="money-value block text-lg font-extrabold text-text-primary mt-0.5">
                      {formatCentsToBRL(invoiceSummary.remainingCents)}
                    </strong>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs text-text-secondary">
                      Total da fatura
                    </span>
                    <strong className="money-value block text-base font-bold text-text-secondary mt-1">
                      {formatCentsToBRL(invoiceSummary.netTotalCents)}
                    </strong>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs text-text-secondary">Já pago</span>
                    <strong className="money-value block text-base font-bold text-semantic-positive mt-1">
                      {formatCentsToBRL(invoiceSummary.paidTotalCents)}
                    </strong>
                  </div>
                </div>

                {/* Cobertura Parcial na Caixinha (sem sub-card, fiel a DS-COMP-004) */}
                {invoicePartialMetrics ? (
                  <div className="border-t border-border-hairline pt-3 grid grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <span className="block text-xs text-text-secondary">
                        Reservado na caixinha
                      </span>
                      <strong className="money-value block text-base font-bold text-text-primary mt-0.5">
                        {formatCentsToBRL(invoicePartialMetrics.reservedCents)}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-xs text-text-secondary">
                        Falta reservar
                      </span>
                      <strong className="money-value block text-base font-bold text-semantic-warning mt-0.5">
                        {formatCentsToBRL(invoicePartialMetrics.uncoveredCents)}
                      </strong>
                    </div>
                  </div>
                ) : null}

                {/* Faixa de Ações Operacionais */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={!canPayOrReserve}
                    onClick={() => openInvoicePayment('full')}
                    className="min-h-11 lg:min-h-10"
                  >
                    Pagar fatura
                  </Button>
                  <Button
                    type="button"
                    variant="row-action"
                    size="sm"
                    disabled={!canPayOrReserve}
                    onClick={() => openInvoicePayment('generic_partial')}
                    className="min-h-11 lg:min-h-10"
                  >
                    Parcial
                  </Button>
                  <Button
                    type="button"
                    variant="row-action"
                    size="sm"
                    disabled={!canPayOrReserve}
                    onClick={openInvoiceReservation}
                    className="min-h-11 lg:min-h-10"
                  >
                    {invoiceSummary.reservedCents > 0 ? 'Ajustar reserva' : 'Reservar'}
                  </Button>
                  <Button
                    type="button"
                    variant="row-action"
                    size="sm"
                    onClick={() => openNewCardTransaction('refund')}
                    className="min-h-11 lg:min-h-10"
                  >
                    + Estorno
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Lista Hairline de Itens da Fatura */}
            <Card aria-label="Lançamentos da fatura">
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border-hairline">
                <h3 className="text-sm font-bold text-text-primary">
                  Lançamentos da fatura
                </h3>
                <span className="text-xs font-semibold text-text-secondary tabular-nums">
                  {invoiceItems.length === 1
                    ? '1 item'
                    : `${invoiceItems.length} itens`}
                </span>
              </div>

              {isInvoiceLoading ? (
                <div className="p-4 space-y-2.5" aria-busy="true">
                  <Skeleton rounded="control" className="h-12 w-full" />
                  <Skeleton rounded="control" className="h-12 w-full" />
                </div>
              ) : invoiceDetailQuery.isError ? (
                <div role="alert" className="p-5 text-center space-y-2.5">
                  <p className="text-xs text-semantic-danger">
                    Erro ao carregar itens da fatura. Nenhum saldo foi alterado.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => invoiceDetailQuery.refetch()}
                    className="min-h-11 lg:min-h-9"
                  >
                    Tentar novamente
                  </Button>
                </div>
              ) : invoiceItems.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-3">
                  <p className="text-sm font-semibold text-text-primary">
                    Nenhum lançamento nesta fatura
                  </p>
                  <p className="text-xs text-text-muted">
                    Registre uma compra ou estorno para acompanhar esta competência.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => openNewCardTransaction('expense')}
                    className="min-h-11 lg:min-h-9"
                  >
                    Nova compra
                  </Button>
                </div>
              ) : (
                <div>
                  {invoiceItems.map((item) => {
                    const isRefund = item.kind === 'refund';
                    const isItemPaid = Boolean(item.invoicePaymentId);
                    const categoryName = item.categoryId
                      ? categoryNames.get(item.categoryId)
                      : null;
                    const installmentTag =
                      item.installmentNumber &&
                      item.installmentTotal &&
                      item.installmentTotal > 1
                        ? `${item.installmentNumber}/${item.installmentTotal}`
                        : null;

                    return (
                      <ListRow
                        key={item.id}
                        icon={
                          isRefund ? (
                            <RefundIcon size={17} />
                          ) : (
                            <ArrowUpRightIcon size={17} />
                          )
                        }
                        iconTone={isRefund ? 'info' : 'neutral'}
                        title={
                          <span className="inline-flex items-center flex-wrap gap-1.5">
                            <span>{item.description}</span>
                            {installmentTag ? (
                              <Badge variant="neutral">{installmentTag}</Badge>
                            ) : null}
                            {isRefund ? <Badge variant="info">Estorno</Badge> : null}
                          </span>
                        }
                        metadata={
                          <>
                            <span>{formatIsoDateShort(item.dueDate)}</span>
                            {categoryName ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{categoryName}</span>
                              </>
                            ) : null}
                          </>
                        }
                        value={
                          isRefund
                            ? `- ${formatCentsToBRL(item.amountCents)}`
                            : formatCentsToBRL(item.amountCents)
                        }
                        valueTone={isRefund ? 'info' : 'default'}
                        badge={
                          isItemPaid ? (
                            <Badge variant="positive">Quitado</Badge>
                          ) : undefined
                        }
                        onClick={() => openEditInvoiceItem(item)}
                        actionLabel={`Editar ${item.description}`}
                      />
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Pagamentos já registrados nesta fatura */}
            {invoicePayments.length > 0 ? (
              <Card aria-label="Pagamentos registrados na fatura">
                <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border-hairline">
                  <h3 className="text-sm font-bold text-text-primary">
                    Pagamentos registrados
                  </h3>
                  <span className="text-xs font-semibold text-text-secondary tabular-nums">
                    {invoicePayments.length}
                  </span>
                </div>
                <CardDivider />
                <div>
                  {invoicePayments.map((payment) => (
                    <ListRow
                      key={payment.id}
                      icon={<CheckIcon size={16} />}
                      iconTone="positive"
                      title={PAYMENT_TYPE_LABELS[payment.paymentType]}
                      metadata={
                        <>
                          <span>{formatIsoDateShort(payment.paidDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{payment.accountName ?? 'Conta pagadora'}</span>
                        </>
                      }
                      value={formatCentsToBRL(payment.amountCents)}
                      valueTone="positive"
                    />
                  ))}
                </div>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Folha de Cadastro / Edição de Cartão */}
      <CardFormSheet
        open={cardFormOpen}
        onOpenChange={setCardFormOpen}
        card={editingCard}
        accounts={accounts}
        onReloadConflict={() => {
          void cardsQuery.refetch();
        }}
        onSaved={(savedId) => {
          if (savedId) {
            setSelectedCardId(savedId);
          }
        }}
        onDeleted={() => {
          setSelectedCardId(null);
          setSelectedMonth(null);
        }}
      />

      {/* Folha de Pagamento de Fatura (Integral / Por item / Valor livre) */}
      {activeCard ? (
        <InvoicePaymentSheet
          open={paymentSheetOpen}
          onOpenChange={setPaymentSheetOpen}
          initialMode={paymentMode}
          cardName={activeCard.name}
          defaultAccountId={activeCard.defaultAccountId}
          invoice={invoiceSummary}
          items={invoiceItems}
          accounts={accounts}
        />
      ) : null}

      {/* Folha de Reserva da Fatura na Caixinha de Contas */}
      <ReservationSheet
        open={reserveSheetOpen}
        onOpenChange={setReserveSheetOpen}
        target={reserveTarget}
        billsPocket={billsPocket}
        onNavigateToBillsPocket={() => onNavigate('/carteira')}
      />

      {/* Fluxo Único de Lançamento (Compra parcelada / Estorno / Edição de item da fatura) */}
      <TransactionSheet
        open={txSheetOpen}
        onOpenChange={(open) => {
          setTxSheetOpen(open);
          if (!open) {
            setEditingTx(null);
          }
        }}
        initialKind={txSheetKind}
        initialPaymentMethod="card"
        initialCardId={activeCard?.id ?? null}
        transaction={editingTx}
        accounts={accounts}
        cards={activeCards}
        categories={categories}
        commercialEnabled={commercialEnabled}
      />
    </div>
  );
}
