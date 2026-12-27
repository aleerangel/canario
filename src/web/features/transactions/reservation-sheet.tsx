import { useEffect, useState } from 'react';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import {
  Button,
  MoneyInput,
  Sheet,
  SheetContent,
  formatCentsToBRL,
} from '@web/components/ui';
import {
  useCreateReservationMutation,
  useDeleteReservationMutation,
  useUpdateReservationMutation,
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

  const [valueCents, setValueCents] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [insufficientFreeBalance, setInsufficientFreeBalance] = useState(false);

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    if (open && target) {
      const initial =
        target.currentReservedCents > 0
          ? target.currentReservedCents
          : target.amountCents;
      setValueCents(initial);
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

  const pocketFreeCents = billsPocket ? Math.max(0, billsPocket.freeBalanceCents) : 0;
  const maxAvailableForThisBill = pocketFreeCents + target.currentReservedCents;
  const hasExistingReservation = Boolean(target.reservationId && target.reservationVersion);

  function handleQuickFraction(fraction: number) {
    if (!target) return;
    setErrorMessage(null);
    if (fraction <= 0) {
      setValueCents(0);
      return;
    }
    setValueCents(Math.round(target.amountCents * fraction));
  }

  async function handleConfirm() {
    if (!target || isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    if (!billsPocket) {
      setErrorMessage(
        'Cadastre uma Caixinha de Contas na Carteira antes de reservar pendências.',
      );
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

    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        if (valueCents === 0) {
          if (!hasExistingReservation || !target.reservationId || !target.reservationVersion) {
            onOpenChange(false);
            return;
          }
          await deleteReservation.mutateAsync({
            id: target.reservationId,
            expectedVersion: target.reservationVersion,
            idempotencyKey,
          });
          showToast({
            message: `Reserva removida de ${target.description}.`,
            variant: 'positive',
          });
        } else if (hasExistingReservation && target.reservationId && target.reservationVersion) {
          await updateReservation.mutateAsync({
            id: target.reservationId,
            input: {
              reservedAmountCents: valueCents,
              expectedVersion: target.reservationVersion,
            },
            idempotencyKey,
          });
          showToast({
            message: `Reserva atualizada para ${formatCentsToBRL(valueCents)} em ${target.description}.`,
            variant: 'positive',
          });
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
    }).catch(() => {
      // Erro já tratado inline; chave de idempotência preservada para retentativa
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={hasExistingReservation ? 'Ajustar reserva' : 'Reservar na Caixinha de Contas'}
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
          <div className="grid grid-cols-2 gap-2.5 mb-4">
            <div className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5">
              <span className="block text-xs text-text-secondary">Livre na Caixinha</span>
              <strong className="money-value block text-sm font-bold text-semantic-info mt-0.5">
                {formatCentsToBRL(pocketFreeCents)}
              </strong>
            </div>
            <div className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5">
              <span className="block text-xs text-text-secondary">Já reservado</span>
              <strong className="money-value block text-sm font-bold text-text-primary mt-0.5">
                {formatCentsToBRL(target.currentReservedCents)}
              </strong>
            </div>
          </div>
        )}

        <MoneyInput
          label={
            target.invoiceId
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
          disabled={isSubmitting || !billsPocket}
          className="mb-3"
        />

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
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isSubmitting || !billsPocket}
            onClick={() => handleQuickFraction(1)}
          >
            100%
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isSubmitting || !billsPocket}
            onClick={() => handleQuickFraction(0.5)}
          >
            50%
          </Button>
          {hasExistingReservation ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSubmitting || !billsPocket}
              onClick={() => handleQuickFraction(0)}
            >
              Desreservar
            </Button>
          ) : null}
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
            disabled={!billsPocket}
            submitting={isSubmitting}
            submittingLabel="Salvando…"
            onClick={handleConfirm}
          >
            {valueCents === 0 && hasExistingReservation
              ? 'Remover reserva'
              : 'Confirmar reserva'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
