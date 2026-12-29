import { useRef, useState } from 'react';
import type {
  TodayPendingCardDto,
  TodayPendingItemDto,
} from '@domain/contracts/dashboard';
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  Badge,
  Button,
  Card,
  CardDivider,
  ChevronDownIcon,
  CreditCardIcon,
  ListRow,
  RefundIcon,
  cn,
  formatCentsToBRL,
  type ListRowIconTone,
} from '@web/components/ui';
import { usePayInvoiceMutation } from '@web/features/cards/use-cards';
import { useSettleTransactionMutation } from '@web/features/extract/use-transactions';
import {
  AllocationSuggestionSheet,
  type AllocationSuggestionSheetContext,
} from '@web/features/planning/allocation-suggestion-sheet';
import { generateIdempotencyKey, isApiClientError } from '@web/lib/api-client';
import { formatRelativeDateGroup, getPartialReservationMetrics } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';

export interface TodayPendingCardProps {
  card: TodayPendingCardDto;
  referenceDate: string;
}

function getPendingItemIcon(item: TodayPendingItemDto): {
  icon: React.ReactNode;
  tone: ListRowIconTone;
} {
  if (item.itemType === 'invoice') {
    return {
      icon: <CreditCardIcon size={17} />,
      tone: item.isOverdue ? 'danger' : 'neutral',
    };
  }
  if (item.kind === 'income') {
    return {
      icon: <ArrowDownLeftIcon size={17} />,
      tone: 'positive',
    };
  }
  if (item.kind === 'refund') {
    return {
      icon: <RefundIcon size={17} />,
      tone: 'info',
    };
  }
  if (item.isOverdue) {
    return {
      icon: <ArrowUpRightIcon size={17} />,
      tone: 'danger',
    };
  }
  return {
    icon: <ArrowUpRightIcon size={17} />,
    tone: 'neutral',
  };
}

export function TodayPendingCard({
  card,
  referenceDate,
}: TodayPendingCardProps) {
  const { showToast } = useToast();
  const settleMutation = useSettleTransactionMutation();
  const payInvoiceMutation = usePayInvoiceMutation();
  const [collapsed, setCollapsed] = useState(false);
  const [submittingIds, setSubmittingIds] = useState<Set<string>>(() => new Set());
  const [allocationContext, setAllocationContext] =
    useState<AllocationSuggestionSheetContext | null>(null);
  const submittingRef = useRef<Set<string>>(new Set());
  const idempotencyKeysRef = useRef<Map<string, string>>(new Map());

  if (card.count <= 0 || card.items.length === 0) {
    if (!allocationContext) {
      return null;
    }
    return (
      <AllocationSuggestionSheet
        open={Boolean(allocationContext)}
        onOpenChange={(open) => {
          if (!open) {
            setAllocationContext(null);
          }
        }}
        context={allocationContext}
      />
    );
  }

  const titleText =
    card.count === 1 ? '1 pendência' : `${card.count} pendências`;
  const overdueText =
    card.overdueCount > 0
      ? card.overdueCount === 1
        ? '1 atrasada'
        : `${card.overdueCount} atrasadas`
      : null;

  async function handleConfirmItem(item: TodayPendingItemDto) {
    if (submittingRef.current.has(item.id)) {
      return;
    }

    submittingRef.current.add(item.id);
    setSubmittingIds((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });

    let key = idempotencyKeysRef.current.get(item.id);
    if (!key) {
      key = generateIdempotencyKey();
      idempotencyKeysRef.current.set(item.id, key);
    }

    try {
      if (item.itemType === 'invoice') {
        await payInvoiceMutation.mutateAsync({
          invoiceId: item.invoiceId ?? item.id,
          input: {
            paymentType: 'full',
            accountId: item.accountId ?? undefined,
            paidDate: referenceDate,
            expectedVersion: item.version,
          },
          idempotencyKey: key,
        });
      } else {
        const settleResult = await settleMutation.mutateAsync({
          id: item.id,
          input: {
            paidDate: referenceDate,
            expectedVersion: item.version,
          },
          idempotencyKey: key,
        });

        const suggestions = settleResult?.allocationSuggestions ?? [];
        const settledTx = settleResult?.transaction;
        const recurrenceId = settledTx?.recurrenceId ?? null;
        if (suggestions.length > 0 && recurrenceId && settledTx) {
          setAllocationContext({
            recurrenceId,
            recurrenceLabel: settledTx.description,
            receivedAmountCents: settledTx.amountCents,
            sourceAccountId: settledTx.accountId,
            initialSuggestions: suggestions,
          });
        }
      }

      idempotencyKeysRef.current.delete(item.id);

      const isIncoming = item.kind === 'income' || item.kind === 'refund';
      const accountLabel = item.accountName ?? 'conta vinculada';
      showToast({
        message: isIncoming
          ? `${item.description} recebido em ${accountLabel} · ${formatCentsToBRL(item.amountCents)}`
          : `${item.description} pago em ${accountLabel} · ${formatCentsToBRL(item.amountCents)}`,
        variant: 'positive',
      });
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível confirmar a pendência. Nenhum saldo foi alterado.';
      showToast({
        message,
        variant: 'danger',
      });
    } finally {
      submittingRef.current.delete(item.id);
      setSubmittingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }

  return (
    <Card aria-label="Pendências de hoje e atrasadas">
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((prev) => !prev)}
        className="pressable w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-row-hover"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className={cn(
              'h-2 w-2 rounded-pill shrink-0',
              card.overdueCount > 0
                ? 'bg-semantic-danger'
                : 'bg-semantic-warning',
            )}
          />
          <div className="min-w-0">
            <span className="block text-sm font-bold text-text-primary tabular-nums">
              {titleText}
            </span>
            {overdueText ? (
              <span className="block text-xs font-medium text-text-secondary tabular-nums">
                {overdueText}
              </span>
            ) : null}
          </div>
        </div>

        <ChevronDownIcon
          size={18}
          className={cn(
            'text-text-secondary shrink-0 transition-transform duration-150',
            collapsed && '-rotate-90',
          )}
        />
      </button>

      {!collapsed ? (
        <>
          <CardDivider />
          <div>
            {card.items.map((item) => {
              const { icon, tone } = getPendingItemIcon(item);
              const isIncoming = item.kind === 'income' || item.kind === 'refund';
              const verb = isIncoming ? 'Receber' : 'Pagar';
              const isSubmitting = submittingIds.has(item.id);

              const partialMetrics =
                item.coverageStatus === 'partially_reserved'
                  ? getPartialReservationMetrics({
                      totalCents: item.amountCents,
                      reservedCents: item.reservedCents,
                      uncoveredCents: item.uncoveredCents,
                      coverageStatus: item.coverageStatus,
                    })
                  : null;

              const overdueBadge = item.isOverdue ? (
                <Badge variant="danger">Atrasada</Badge>
              ) : null;
              const coverageBadge =
                item.coverageStatus === 'reserved' ? (
                  <Badge variant="info">Reservada</Badge>
                ) : partialMetrics ? (
                  <Badge variant="warning">{partialMetrics.percent}% reservada</Badge>
                ) : null;

              return (
                <ListRow
                  key={item.id}
                  icon={icon}
                  iconTone={tone}
                  status={
                    item.isOverdue
                      ? 'overdue'
                      : item.coverageStatus === 'reserved'
                        ? 'reserved'
                        : item.coverageStatus === 'partially_reserved'
                          ? 'pending'
                          : 'default'
                  }
                  title={
                    <span className="inline-flex items-center flex-wrap gap-1.5">
                      <span>{item.description}</span>
                      {overdueBadge}
                      {coverageBadge}
                    </span>
                  }
                  metadata={
                    <div className="w-full">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>{formatRelativeDateGroup(item.dueDate, referenceDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.accountName ?? 'Sem conta'}</span>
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
                  value={`${isIncoming ? '+ ' : ''}${formatCentsToBRL(item.amountCents)}`}
                  valueTone={isIncoming ? 'positive' : 'default'}
                  trailingSlot={
                    <Button
                      variant="row-action"
                      size="sm"
                      submitting={isSubmitting}
                      submittingLabel="Salvando…"
                      aria-label={`${verb} ${item.description}`}
                      onClick={() => {
                        void handleConfirmItem(item);
                      }}
                      className="min-h-11 lg:min-h-9 min-w-[82px]"
                    >
                      {verb}
                    </Button>
                  }
                />
              );
            })}
          </div>
        </>
      ) : null}

      <AllocationSuggestionSheet
        open={Boolean(allocationContext)}
        onOpenChange={(open) => {
          if (!open) {
            setAllocationContext(null);
          }
        }}
        context={allocationContext}
      />
    </Card>
  );
}
