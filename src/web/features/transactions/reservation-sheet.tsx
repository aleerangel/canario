import { useEffect, useMemo, useState } from 'react';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import {
  Button,
  MoneyInput,
  SegmentedControl,
  Sheet,
  SheetContent,
  formatCentsToBRL,
  type SegmentedControlOption,
} from '@web/components/ui';
import {
  useCreateReservationMutation,
  useDeleteReservationMutation,
  useUpdateReservationMutation,
  useWalletOverviewQuery,
} from '@web/features/wallet/use-wallet';
import { isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

export interface ReservationTarget {
  transactionId?: string;
  invoiceId?: string;
  description: string;
  amountCents: number;
  currentReservedCents: number;
  reservationId?: string | null;
  reservationVersion?: number | null;
}

export interface ReservationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: ReservationTarget | null;
  billsPocket: AccountSummaryDto | null;
  onNavigateToBillsPocket?: () => void;
  onSuccess?: () => void;
}

type ReservationMode = 'add' | 'total';

const RESERVATION_MODE_OPTIONS: readonly SegmentedControlOption<ReservationMode>[] = [
  { value: 'add', label: 'Adicionar' },
  { value: 'total', label: 'Definir total' },
];

export function ReservationSheet({
  open,
  onOpenChange,
  target,
  billsPocket,
  onNavigateToBillsPocket,
  onSuccess,
}: ReservationSheetProps) {
  const { showToast } = useToast();
  const createReservation = useCreateReservationMutation();
  const updateReservation = useUpdateReservationMutation();
  const deleteReservation = useDeleteReservationMutation();
  const submitGuard = useSubmissionGuard();

  const [mode, setMode] = useState<ReservationMode>('total');
  const [valueCents, setValueCents] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [insufficientFreeBalance, setInsufficientFreeBalance] = useState(false);

  const needsReservationLookup = Boolean(
    open &&
      target &&
      billsPocket &&
      target.currentReservedCents > 0 &&
      (!target.reservationId || !target.reservationVersion),
  );

  const walletLookupQuery = useWalletOverviewQuery(6, {
    enabled: needsReservationLookup,
  });

  const matchedReservation = useMemo(() => {
    if (!needsReservationLookup || !target || !billsPocket || !walletLookupQuery.data) {
      return null;
    }
    return (
      walletLookupQuery.data.reservations.find((item) => {
        if (item.billsPocketAccountId !== billsPocket.id) {
          return false;
        }
        if (target.invoiceId) {
          return item.invoiceId === target.invoiceId;
        }
        if (target.transactionId) {
          return item.transactionId === target.transactionId;
        }
        return false;
      }) ?? null
    );
  }, [needsReservationLookup, target, billsPocket, walletLookupQuery.data]);

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    if (open && target) {
      const remaining = Math.max(0, target.amountCents - target.currentReservedCents);
      const partial = target.currentReservedCents > 0 && remaining > 0;
      if (partial) {
        setMode('add');
        setValueCents(0);
      } else {
        setMode('total');
        const initial =
          target.currentReservedCents > 0
            ? target.currentReservedCents
            : target.amountCents;
        setValueCents(initial);
      }
      setErrorMessage(null);
      setInsufficientFreeBalance(false);
    }
  }, [open, target, submitGuard]);

  if (!target) {
    return null;
  }

  const isSubmitting =
    createReservation.isPending ||
    updateReservation.isPending ||
    deleteReservation.isPending;

  const isResolvingReservation = needsReservationLookup && walletLookupQuery.isPending;
  const resolvedReservationId = target.reservationId ?? matchedReservation?.id ?? null;
  const resolvedReservationVersion =
    target.reservationVersion ?? matchedReservation?.version ?? null;
  const currentReservedCents =
    matchedReservation?.reservedAmountCents ?? target.currentReservedCents;
  const hasExistingReservation = Boolean(
    resolvedReservationId && resolvedReservationVersion,
  );

  const pocketFreeCents = billsPocket ? Math.max(0, billsPocket.freeBalanceCents) : 0;
  const remainingToReserveCents = Math.max(0, target.amountCents - currentReservedCents);
  const isPartiallyReserved = currentReservedCents > 0 && remainingToReserveCents > 0;
  const effectiveMode: ReservationMode = isPartiallyReserved ? mode : 'total';
  const maxAvailableForThisBill = pocketFreeCents + currentReservedCents;

  const resultingReservedCents =
    effectiveMode === 'add' ? currentReservedCents + valueCents : valueCents;
  const resultingRemainingCents = Math.max(0, target.amountCents - resultingReservedCents);
  const isAddPreviewVisible =
    effectiveMode === 'add' &&
    valueCents > 0 &&
    valueCents <= remainingToReserveCents &&
    valueCents <= pocketFreeCents;
  const isTotalPreviewVisible =
    effectiveMode === 'total' &&
    currentReservedCents > 0 &&
    valueCents !== currentReservedCents &&
    valueCents <= target.amountCents &&
    valueCents <= maxAvailableForThisBill;

  function handleModeChange(nextMode: ReservationMode) {
    if (nextMode === effectiveMode) {
      return;
    }
    setMode(nextMode);
    setErrorMessage(null);
    setInsufficientFreeBalance(false);
    if (nextMode === 'add') {
      setValueCents(0);
    } else {
      setValueCents(currentReservedCents);
    }
  }

  function handleQuickFraction(fraction: number) {
    if (!target) return;
    setErrorMessage(null);
    setInsufficientFreeBalance(false);
    if (fraction <= 0) {
      setMode('total');
      setValueCents(0);
      return;
    }
    setValueCents(Math.round(target.amountCents * fraction));
  }

  function handleQuickAmount(amountCents: number) {
    setErrorMessage(null);
    setInsufficientFreeBalance(false);
    setValueCents(Math.max(0, amountCents));
  }

  async function handleConfirm() {
    if (!target || isSubmitting || isResolvingReservation || submitGuard.submittingRef.current) {
      return;
    }

    if (!billsPocket) {
      setErrorMessage(
        'Cadastre uma Caixinha de Contas na Carteira antes de reservar pendências.',
      );
      return;
    }

    if (effectiveMode === 'add') {
      if (valueCents === 0) {
        setErrorMessage(
          'Informe um valor maior que R$ 0,00 para adicionar à reserva, ou alterne para Definir total.',
        );
        setInsufficientFreeBalance(false);
        return;
      }

      if (valueCents > remainingToReserveCents) {
        setErrorMessage(
          `O valor a adicionar ultrapassa o que falta reservar (${formatCentsToBRL(remainingToReserveCents)}).`,
        );
        setInsufficientFreeBalance(false);
        return;
      }

      if (valueCents > pocketFreeCents) {
        setErrorMessage(
          `Saldo livre insuficiente na Caixinha de Contas (livre: ${formatCentsToBRL(pocketFreeCents)}). Reduza o valor ou desreserve outra pendência.`,
        );
        setInsufficientFreeBalance(true);
        return;
      }

      if (!hasExistingReservation || !resolvedReservationId || !resolvedReservationVersion) {
        setErrorMessage(
          'Não foi possível localizar a reserva existente. Recarregue e tente novamente.',
        );
        setInsufficientFreeBalance(false);
        return;
      }

      const addCents = valueCents;
      const nextTotalCents = currentReservedCents + addCents;

      setErrorMessage(null);
      setInsufficientFreeBalance(false);

      await submitGuard
        .runExclusive(async (idempotencyKey) => {
          try {
            await updateReservation.mutateAsync({
              id: resolvedReservationId,
              input: {
                reservedAmountCents: nextTotalCents,
                expectedVersion: resolvedReservationVersion,
              },
              idempotencyKey,
            });
            showToast({
              message: `+${formatCentsToBRL(addCents)} adicionados · Reserva de ${target.description} agora em ${formatCentsToBRL(nextTotalCents)}.`,
              variant: 'positive',
            });
            onSuccess?.();
            onOpenChange(false);
          } catch (error) {
            if (isApiClientError(error)) {
              setErrorMessage(error.message);
              setInsufficientFreeBalance(error.code === 'POCKET_INSUFFICIENT_FREE_BALANCE');
            } else {
              setErrorMessage('Não foi possível atualizar a reserva. Nenhum saldo foi alterado.');
              setInsufficientFreeBalance(false);
            }
            throw error;
          }
        })
        .catch(() => {
          // Erro já tratado inline; chave de idempotência preservada para retentativa
        });
      return;
    }

    if (valueCents > target.amountCents) {
      setErrorMessage(
        `O valor reservado não pode ultrapassar o valor ${target.invoiceId ? 'da fatura' : 'da conta'} (${formatCentsToBRL(target.amountCents)}).`,
      );
      setInsufficientFreeBalance(false);
      return;
    }

    if (valueCents > maxAvailableForThisBill) {
      setErrorMessage(
        `Saldo livre insuficiente na Caixinha de Contas (livre: ${formatCentsToBRL(pocketFreeCents)}). Reduza o valor ou desreserve outra pendência.`,
      );
      setInsufficientFreeBalance(true);
      return;
    }

    setErrorMessage(null);
    setInsufficientFreeBalance(false);

    await submitGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          if (valueCents === 0) {
            if (!hasExistingReservation || !resolvedReservationId || !resolvedReservationVersion) {
              onOpenChange(false);
              return;
            }
            await deleteReservation.mutateAsync({
              id: resolvedReservationId,
              expectedVersion: resolvedReservationVersion,
              idempotencyKey,
            });
            showToast({
              message: `Reserva removida de ${target.description}.`,
              variant: 'positive',
            });
          } else if (
            hasExistingReservation &&
            resolvedReservationId &&
            resolvedReservationVersion
          ) {
            await updateReservation.mutateAsync({
              id: resolvedReservationId,
              input: {
                reservedAmountCents: valueCents,
                expectedVersion: resolvedReservationVersion,
              },
              idempotencyKey,
            });
            showToast({
              message: `Reserva atualizada para ${formatCentsToBRL(valueCents)} em ${target.description}.`,
              variant: 'positive',
            });
          } else if (currentReservedCents > 0) {
            setErrorMessage(
              'Não foi possível localizar a reserva existente. Recarregue e tente novamente.',
            );
            setInsufficientFreeBalance(false);
            return;
          } else {
            await createReservation.mutateAsync({
              input: target.invoiceId
                ? {
                    billsPocketAccountId: billsPocket.id,
                    invoiceId: target.invoiceId,
                    reservedAmountCents: valueCents,
                  }
                : {
                    billsPocketAccountId: billsPocket.id,
                    transactionId: target.transactionId,
                    reservedAmountCents: valueCents,
                  },
              idempotencyKey,
            });
            showToast({
              message: `${formatCentsToBRL(valueCents)} reservados para ${target.description}.`,
              variant: 'positive',
            });
          }

          onSuccess?.();
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
            setErrorMessage(error.message);
            setInsufficientFreeBalance(error.code === 'POCKET_INSUFFICIENT_FREE_BALANCE');
          } else {
            setErrorMessage('Não foi possível atualizar a reserva. Nenhum saldo foi alterado.');
            setInsufficientFreeBalance(false);
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro já tratado inline; chave de idempotência preservada para retentativa
      });
  }

  const sheetTitle =
    hasExistingReservation || currentReservedCents > 0
      ? 'Ajustar reserva'
      : 'Reservar na Caixinha de Contas';

  const confirmLabel = isResolvingReservation
    ? 'Carregando…'
    : effectiveMode === 'add'
      ? 'Adicionar à reserva'
      : valueCents === 0 && hasExistingReservation
        ? 'Remover reserva'
        : 'Confirmar reserva';

  const controlsDisabled = isSubmitting || !billsPocket || isResolvingReservation;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={sheetTitle}
        description={`${target.description} · Total ${formatCentsToBRL(target.amountCents)}`}
      >
        {!billsPocket ? (
          <div
            role="alert"
            className="rounded-control bg-semantic-warning-soft border border-semantic-warning-border px-3.5 py-3 text-xs font-medium text-semantic-warning mb-4"
          >
            Nenhuma Caixinha de Contas ativa encontrada. Crie uma na aba Carteira para separar valores de contas futuras.
          </div>
        ) : (
          <div className="space-y-2.5 mb-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5">
                <span className="block text-xs text-text-secondary">Já reservado</span>
                <strong className="money-value tabular-nums block text-sm font-bold text-text-primary mt-0.5">
                  {formatCentsToBRL(currentReservedCents)}
                </strong>
              </div>
              <div className="min-w-0 rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5">
                <span className="block text-xs text-text-secondary">Falta reservar</span>
                <strong
                  className={`money-value tabular-nums block text-sm font-bold mt-0.5 ${
                    remainingToReserveCents > 0
                      ? 'text-semantic-warning'
                      : 'text-semantic-positive'
                  }`}
                >
                  {formatCentsToBRL(remainingToReserveCents)}
                </strong>
              </div>
            </div>
            <div className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-text-secondary">Livre na Caixinha</span>
              <strong className="money-value tabular-nums text-sm font-bold text-semantic-info shrink-0">
                {formatCentsToBRL(pocketFreeCents)}
              </strong>
            </div>
          </div>
        )}

        {isPartiallyReserved ? (
          <SegmentedControl
            options={RESERVATION_MODE_OPTIONS}
            value={effectiveMode}
            onValueChange={handleModeChange}
            label="Modo de ajuste da reserva"
            size="sm"
            fullWidth
            disabled={controlsDisabled}
            className="mb-3"
          />
        ) : null}

        <MoneyInput
          label={
            effectiveMode === 'add'
              ? 'Valor a adicionar à reserva'
              : target.invoiceId
                ? 'Valor reservado para esta fatura'
                : 'Valor reservado para esta conta'
          }
          valueCents={valueCents}
          onValueChange={(next) => {
            setValueCents(next);
            setErrorMessage(null);
            setInsufficientFreeBalance(false);
          }}
          error={errorMessage ?? undefined}
          disabled={controlsDisabled}
          className="mb-3"
        />

        {isAddPreviewVisible ? (
          <div
            aria-live="polite"
            className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-3"
          >
            <div className="min-w-0">
              <span className="text-text-secondary">Novo total reservado: </span>
              <strong className="money-value tabular-nums font-bold text-text-primary">
                {formatCentsToBRL(resultingReservedCents)}
              </strong>
            </div>
            <span
              className={`money-value tabular-nums font-semibold shrink-0 ${
                resultingRemainingCents === 0
                  ? 'text-semantic-positive'
                  : 'text-text-secondary'
              }`}
            >
              {resultingRemainingCents === 0
                ? '100% reservada'
                : `Faltará ${formatCentsToBRL(resultingRemainingCents)}`}
            </span>
          </div>
        ) : null}

        {isTotalPreviewVisible ? (
          <div
            aria-live="polite"
            className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2 text-xs text-text-secondary mb-3"
          >
            {valueCents === 0 ? (
              <span>
                Reserva será removida (libera{' '}
                <strong className="money-value tabular-nums font-bold text-text-primary">
                  {formatCentsToBRL(currentReservedCents)}
                </strong>{' '}
                na Caixinha)
              </span>
            ) : valueCents > currentReservedCents ? (
              <span>
                Aumentar em{' '}
                <strong className="money-value tabular-nums font-bold text-text-primary">
                  {formatCentsToBRL(valueCents - currentReservedCents)}
                </strong>
              </span>
            ) : (
              <span>
                Reduzir em{' '}
                <strong className="money-value tabular-nums font-bold text-text-primary">
                  {formatCentsToBRL(currentReservedCents - valueCents)}
                </strong>
              </span>
            )}
          </div>
        ) : null}

        {insufficientFreeBalance && onNavigateToBillsPocket ? (
          <div className="mb-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                onNavigateToBillsPocket();
              }}
            >
              Gerenciar reservas na Caixinha de Contas
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2 mb-5">
          {effectiveMode === 'add' ? (
            <>
              {pocketFreeCents > 0 && pocketFreeCents < remainingToReserveCents ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={controlsDisabled}
                  onClick={() => handleQuickAmount(pocketFreeCents)}
                >
                  {`+ Livre (${formatCentsToBRL(pocketFreeCents)})`}
                </Button>
              ) : null}
              {pocketFreeCents >= remainingToReserveCents && remainingToReserveCents > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={controlsDisabled}
                  onClick={() => handleQuickAmount(remainingToReserveCents)}
                >
                  {`Completar (${formatCentsToBRL(remainingToReserveCents)})`}
                </Button>
              ) : null}
              {hasExistingReservation ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={controlsDisabled}
                  onClick={() => handleQuickFraction(0)}
                >
                  Desreservar
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={controlsDisabled}
                onClick={() => handleQuickFraction(1)}
              >
                100%
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={controlsDisabled}
                onClick={() => handleQuickFraction(0.5)}
              >
                50%
              </Button>
              {currentReservedCents === 0 &&
              pocketFreeCents > 0 &&
              pocketFreeCents < target.amountCents ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={controlsDisabled}
                  onClick={() => handleQuickAmount(pocketFreeCents)}
                >
                  {`Usar livre (${formatCentsToBRL(pocketFreeCents)})`}
                </Button>
              ) : null}
              {hasExistingReservation ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={controlsDisabled}
                  onClick={() => handleQuickFraction(0)}
                >
                  Desreservar
                </Button>
              ) : null}
            </>
          )}
        </div>

        <div className="flex gap-2.5">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            className="flex-1"
            disabled={!billsPocket || isResolvingReservation}
            submitting={isSubmitting}
            submittingLabel="Salvando…"
            onClick={handleConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
