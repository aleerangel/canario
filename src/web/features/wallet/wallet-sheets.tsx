import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AccountSummaryDto, YieldDestinationInput } from '@domain/contracts/wallet';
import { getTodayInSaoPaulo } from '@domain/date';
import {
  isGoalTargetSupportedRole,
  isYieldSupportedRole,
  type AccountRole,
} from '@domain/ledger';
import {
  Button,
  Dialog,
  DialogContent,
  HoldToDeleteButton,
  MoneyInput,
  SegmentedControl,
  Select,
  Sheet,
  SheetContent,
  TextInput,
  formatCentsToBRL,
} from '@web/components/ui';
import {
  useCreateAccountMutation,
  useCreateTransferMutation,
  useDeleteAccountMutation,
  useReconcileAccountMutation,
  useRecordYieldMutation,
  useUpdateAccountMutation,
} from '@web/features/wallet/use-wallet';
import { isApiClientError } from '@web/lib/api-client';
import { formatIsoDateShort } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

// ============================================================================
// 1. Folha de Ações da Conta / Caixinha
// ============================================================================

export interface AccountActionsSheetProps {
  account: AccountSummaryDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReconcile: (account: AccountSummaryDto) => void;
  onTransferFrom: (account: AccountSummaryDto) => void;
  onDepositTo: (account: AccountSummaryDto) => void;
  onRecordYield: (account: AccountSummaryDto) => void;
  onEdit: (account: AccountSummaryDto) => void;
}

export function AccountActionsSheet({
  account,
  open,
  onOpenChange,
  onReconcile,
  onTransferFrom,
  onDepositTo,
  onRecordYield,
  onEdit,
}: AccountActionsSheetProps) {
  const { showToast } = useToast();
  const deleteAccount = useDeleteAccountMutation();
  const deleteGuard = useSubmissionGuard();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      deleteGuard.resetIdempotencyKey();
      setConfirmDeleteOpen(false);
      setDeleteError(null);
    }
  }, [open, deleteGuard]);

  if (!account) {
    return null;
  }

  const isOperational = account.role === 'operational';
  const supportsYield = isYieldSupportedRole(account.role);

  async function handleConfirmDelete() {
    if (!account || deleteAccount.isPending || deleteGuard.submittingRef.current) {
      return;
    }
    setDeleteError(null);
    await deleteGuard.runExclusive(async (idempotencyKey) => {
      try {
        const result = await deleteAccount.mutateAsync({
          id: account.id,
          expectedVersion: account.version,
          idempotencyKey,
        });
        setConfirmDeleteOpen(false);
        onOpenChange(false);
        showToast({
          message: result.archived
            ? `Conta "${account.name}" arquivada preservando o histórico.`
            : `Conta "${account.name}" excluída.`,
          variant: 'positive',
        });
      } catch (error) {
        setConfirmDeleteOpen(false);
        if (isApiClientError(error)) {
          setDeleteError(error.message);
        } else {
          setDeleteError('Não foi possível remover a conta. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline
    });
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          title={account.name}
          description={`Saldo atual: ${formatCentsToBRL(account.currentBalanceCents)}`}
        >
          {deleteError ? (
            <div
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-3"
            >
              {deleteError}
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5">
            {isOperational ? (
              <>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    onOpenChange(false);
                    onReconcile(account);
                  }}
                >
                  Bater saldo
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    onOpenChange(false);
                    onTransferFrom(account);
                  }}
                >
                  Transferir
                </Button>
              </>
            ) : (
              <>
                {supportsYield ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => {
                      onOpenChange(false);
                      onRecordYield(account);
                    }}
                  >
                    Lançar rendimento
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant={supportsYield ? 'secondary' : 'primary'}
                  onClick={() => {
                    onOpenChange(false);
                    onDepositTo(account);
                  }}
                >
                  Aportar
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    onOpenChange(false);
                    onTransferFrom(account);
                  }}
                >
                  Resgatar
                </Button>
              </>
            )}

            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                onOpenChange(false);
                onEdit(account);
              }}
            >
              Editar detalhes
            </Button>

            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmDeleteOpen(true)}
            >
              Excluir ou arquivar
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent
          title="Remover conta"
          description={`Deseja remover "${account.name}"? Se houver lançamentos vinculados, ela será arquivada preservando todo o histórico. Segure o botão para confirmar.`}
        >
          <div className="flex gap-2.5">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              disabled={deleteAccount.isPending}
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Cancelar
            </Button>
            <HoldToDeleteButton
              className="flex-1"
              submitting={deleteAccount.isPending}
              onConfirm={handleConfirmDelete}
            >
              Confirmar
            </HoldToDeleteButton>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ============================================================================
// 2. Folha Bater Saldo (Reconcile — balance_adjustment atômico)
// ============================================================================

interface PendingItemPreview {
  id: string;
  description: string;
  dueDate: string;
  amountCents: number;
  direction: 'in' | 'out';
}

export interface ReconcileSheetProps {
  account: AccountSummaryDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReconcileSheet({
  account,
  open,
  onOpenChange,
}: ReconcileSheetProps) {
  const { showToast } = useToast();
  const reconcileMutation = useReconcileAccountMutation();
  const submitGuard = useSubmissionGuard();

  const [bankBalanceCents, setBankBalanceCents] = useState(0);
  const [openPending, setOpenPending] = useState<PendingItemPreview[]>([]);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    if (!open || !account) {
      return;
    }

    setBankBalanceCents(Math.max(0, account.currentBalanceCents));
    setErrorMessage(null);
    setOpenPending([]);
    setPreviewLoaded(false);

    let cancelled = false;
    void reconcileMutation
      .mutateAsync({
        id: account.id,
        input: {
          bankBalanceCents: account.currentBalanceCents,
          confirm: false,
        },
      })
      .then((result) => {
        if (cancelled) return;
        const list = Array.isArray(result.pendingTransactions)
          ? (result.pendingTransactions as PendingItemPreview[])
          : [];
        setOpenPending(list);
        setPreviewLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, account?.id]);

  if (!account) {
    return null;
  }

  const diffCents = bankBalanceCents - account.currentBalanceCents;
  const isSubmitting = reconcileMutation.isPending && previewLoaded;

  async function handleConfirm() {
    if (!account || isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    setErrorMessage(null);
    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        await reconcileMutation.mutateAsync({
          id: account.id,
          input: {
            bankBalanceCents,
            confirm: true,
            date: getTodayInSaoPaulo(),
          },
          idempotencyKey,
        });
        showToast({
          message:
            diffCents === 0
              ? `Saldo de ${account.name} conferido sem diferença.`
              : `Saldo de ${account.name} ajustado em ${diffCents > 0 ? '+' : ''}${formatCentsToBRL(diffCents)}.`,
          variant: 'positive',
        });
        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage('Não foi possível bater o saldo. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Bater saldo" description={account.name}>
        {errorMessage ? (
          <div
            role="alert"
            className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-3"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="flex items-center justify-between rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 mb-3.5">
          <span className="text-xs font-medium text-text-secondary">
            Saldo atual no app
          </span>
          <strong className="money-value text-sm font-bold text-text-primary">
            {formatCentsToBRL(account.currentBalanceCents)}
          </strong>
        </div>

        <MoneyInput
          label="Saldo real no banco agora"
          valueCents={bankBalanceCents}
          onValueChange={setBankBalanceCents}
          disabled={isSubmitting}
          className="mb-3.5"
        />

        <div className="flex items-center justify-between rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 mb-4">
          <span className="text-xs font-medium text-text-secondary">
            Diferença do ajuste
          </span>
          <strong
            className={
              diffCents > 0
                ? 'money-value text-sm font-bold text-semantic-positive'
                : diffCents < 0
                  ? 'money-value text-sm font-bold text-semantic-danger'
                  : 'money-value text-sm font-bold text-text-secondary'
            }
          >
            {diffCents > 0 ? `+${formatCentsToBRL(diffCents)}` : formatCentsToBRL(diffCents)}
          </strong>
        </div>

        <div className="mb-4">
          <p className="text-xs font-bold text-text-muted uppercase tracking-wide mb-2">
            Pendências abertas nesta conta
          </p>
          {openPending.length === 0 ? (
            <div className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 text-xs text-text-secondary">
              Nenhuma pendência em aberto nesta conta.
            </div>
          ) : (
            <div className="rounded-control bg-surface-subtle border border-border-hairline divide-y divide-border-hairline">
              {openPending.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-text-primary truncate">
                      {item.description}
                    </p>
                    <p className="text-xs text-text-secondary tabular-nums">
                      Vence {formatIsoDateShort(item.dueDate)}
                    </p>
                  </div>
                  <strong className="money-value text-xs font-bold text-text-primary shrink-0">
                    {formatCentsToBRL(item.amountCents)}
                  </strong>
                </div>
              ))}
            </div>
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
            submitting={isSubmitting}
            submittingLabel="Confirmando…"
            onClick={handleConfirm}
          >
            Confirmar ajuste
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ============================================================================
// 3. Folha Lançar Rendimento (CDI — bloqueio inline YIELD_BALANCE_BELOW_CURRENT)
// ============================================================================

export interface YieldUncoveredBillOption {
  id: string;
  description: string;
  dueDate: string;
  amountCents: number;
  reservedAmountCents: number;
  uncoveredCents: number;
}

export interface YieldUncoveredInvoiceOption {
  id: string;
  cardName: string;
  billingMonth: string;
  dueDate: string;
  remainingCents: number;
  reservedCents: number;
  uncoveredCents: number;
}

type YieldDestinationType = YieldDestinationInput['type'];

interface ReservationTargetOption {
  key: string;
  kind: 'transaction' | 'invoice';
  id: string;
  shortName: string;
  label: string;
  dueDate: string;
  uncoveredCents: number;
}

function formatCentsToBrlNoBreak(cents: number): string {
  return formatCentsToBRL(cents).replace(/\s+/g, '\u00A0');
}

const YIELD_DESTINATION_OPTIONS: Array<{ value: YieldDestinationType; label: string }> = [
  { value: 'keep_in_pocket', label: 'Manter na caixinha' },
  { value: 'transfer', label: 'Enviar para outra conta' },
  { value: 'apply_reservation', label: 'Aplicar em reserva' },
];

export interface YieldSheetProps {
  account: AccountSummaryDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts?: readonly AccountSummaryDto[];
  uncoveredPendingBills?: readonly YieldUncoveredBillOption[];
  uncoveredInvoices?: readonly YieldUncoveredInvoiceOption[];
  isLoadingTargets?: boolean;
}

export function YieldSheet({
  account,
  open,
  onOpenChange,
  accounts = [],
  uncoveredPendingBills = [],
  uncoveredInvoices = [],
  isLoadingTargets = false,
}: YieldSheetProps) {
  const { showToast } = useToast();
  const yieldMutation = useRecordYieldMutation();
  const submitGuard = useSubmissionGuard();

  const [mode, setMode] = useState<'yield_amount' | 'bank_balance'>('yield_amount');
  const [valueCents, setValueCents] = useState(0);
  const [destinationType, setDestinationType] = useState<YieldDestinationType>('keep_in_pocket');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [reservationTargetKey, setReservationTargetKey] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBillsPocket = account?.role === 'bills_pocket';

  const transferDestinationAccounts = useMemo(() => {
    if (!account) {
      return [];
    }
    return accounts.filter((item) => item.archivedAt === null && item.id !== account.id);
  }, [accounts, account]);

  const reservationTargets = useMemo<ReservationTargetOption[]>(() => {
    const billTargets: ReservationTargetOption[] = uncoveredPendingBills
      .filter((bill) => bill.uncoveredCents > 0)
      .map((bill) => ({
        key: `tx:${bill.id}`,
        kind: 'transaction',
        id: bill.id,
        shortName: bill.description,
        label: `${bill.description} · ${formatIsoDateShort(bill.dueDate)} · Falta\u00A0${formatCentsToBrlNoBreak(bill.uncoveredCents)}`,
        dueDate: bill.dueDate,
        uncoveredCents: bill.uncoveredCents,
      }));

    const invoiceTargets: ReservationTargetOption[] = uncoveredInvoices
      .filter((inv) => inv.uncoveredCents > 0)
      .map((inv) => ({
        key: `inv:${inv.id}`,
        kind: 'invoice',
        id: inv.id,
        shortName: `Fatura ${inv.cardName}`,
        label: `Fatura ${inv.cardName} · ${formatIsoDateShort(inv.dueDate)} · Falta\u00A0${formatCentsToBrlNoBreak(inv.uncoveredCents)}`,
        dueDate: inv.dueDate,
        uncoveredCents: inv.uncoveredCents,
      }));

    return [...billTargets, ...invoiceTargets].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [uncoveredPendingBills, uncoveredInvoices]);

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    if (open && account) {
      setMode('yield_amount');
      setValueCents(0);
      setDestinationType('keep_in_pocket');
      setErrorMessage(null);
      const defaultTransferAcc =
        transferDestinationAccounts.find((item) => item.role === 'operational') ??
        transferDestinationAccounts[0] ??
        null;
      setDestinationAccountId(defaultTransferAcc?.id ?? '');
      setReservationTargetKey(reservationTargets[0]?.key ?? '');
    }
  }, [open, account?.id, submitGuard]);

  useEffect(() => {
    if (!open || !isBillsPocket) {
      return;
    }
    if (
      destinationAccountId === '' ||
      !transferDestinationAccounts.some((item) => item.id === destinationAccountId)
    ) {
      const fallback =
        transferDestinationAccounts.find((item) => item.role === 'operational') ??
        transferDestinationAccounts[0] ??
        null;
      setDestinationAccountId(fallback?.id ?? '');
    }
  }, [open, isBillsPocket, transferDestinationAccounts, destinationAccountId]);

  useEffect(() => {
    if (!open || !isBillsPocket) {
      return;
    }
    if (
      reservationTargetKey === '' ||
      !reservationTargets.some((item) => item.key === reservationTargetKey)
    ) {
      setReservationTargetKey(reservationTargets[0]?.key ?? '');
    }
  }, [open, isBillsPocket, reservationTargets, reservationTargetKey]);

  if (!account) {
    return null;
  }

  const calculatedYieldCents =
    mode === 'bank_balance' ? valueCents - account.currentBalanceCents : valueCents;
  const isBelowCurrent =
    mode === 'bank_balance' && valueCents > 0 && valueCents < account.currentBalanceCents;

  const selectedDestAccount =
    transferDestinationAccounts.find((item) => item.id === destinationAccountId) ?? null;
  const selectedReservationTarget =
    reservationTargets.find((item) => item.key === reservationTargetKey) ?? null;

  const isMissingTransferDestination =
    isBillsPocket && destinationType === 'transfer' && !selectedDestAccount;
  const isMissingReservationTarget =
    isBillsPocket && destinationType === 'apply_reservation' && !selectedReservationTarget;

  const appliedPreviewCents =
    selectedReservationTarget && calculatedYieldCents > 0
      ? Math.min(calculatedYieldCents, selectedReservationTarget.uncoveredCents)
      : 0;
  const remainderPreviewCents =
    selectedReservationTarget && calculatedYieldCents > 0
      ? Math.max(0, calculatedYieldCents - appliedPreviewCents)
      : 0;

  const liveError =
    errorMessage ??
    (isBelowCurrent
      ? 'O saldo informado é menor que o saldo atual da caixinha. Para redução de saldo, registre um resgate ou ajuste de saldo.'
      : null);

  async function handleConfirm() {
    if (!account || yieldMutation.isPending || submitGuard.submittingRef.current) {
      return;
    }

    if (mode === 'yield_amount' && valueCents <= 0) {
      setErrorMessage('Informe um rendimento maior que R$ 0,00.');
      return;
    }

    if (mode === 'bank_balance' && valueCents < account.currentBalanceCents) {
      setErrorMessage(
        'O saldo informado é menor que o saldo atual da caixinha. Para redução de saldo, registre um resgate ou ajuste de saldo.',
      );
      return;
    }

    if (mode === 'bank_balance' && valueCents === account.currentBalanceCents) {
      setErrorMessage(
        'O saldo informado é igual ao saldo atual da caixinha. Nenhum rendimento a registrar.',
      );
      return;
    }

    let destinationPayload: YieldDestinationInput | undefined;
    if (isBillsPocket) {
      if (destinationType === 'keep_in_pocket') {
        destinationPayload = { type: 'keep_in_pocket' };
      } else if (destinationType === 'transfer') {
        if (!selectedDestAccount) {
          setErrorMessage('Selecione uma conta de destino ativa.');
          return;
        }
        destinationPayload = {
          type: 'transfer',
          destinationAccountId: selectedDestAccount.id,
        };
      } else {
        if (!selectedReservationTarget) {
          setErrorMessage('Nenhuma despesa pendente ou fatura descoberta disponível para reservar.');
          return;
        }
        destinationPayload =
          selectedReservationTarget.kind === 'transaction'
            ? { type: 'apply_reservation', transactionId: selectedReservationTarget.id }
            : { type: 'apply_reservation', invoiceId: selectedReservationTarget.id };
      }
    }

    setErrorMessage(null);
    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        const result = await yieldMutation.mutateAsync({
          id: account.id,
          input: {
            mode,
            valueCents,
            date: getTodayInSaoPaulo(),
            ...(destinationPayload ? { destination: destinationPayload } : {}),
          },
          idempotencyKey,
        });
        const confirmedYieldCents = result.yieldCents ?? Math.max(0, calculatedYieldCents);
        let toastMessage = `Rendimento de +${formatCentsToBRL(confirmedYieldCents)} registrado em ${account.name}.`;

        if (isBillsPocket && destinationType === 'transfer' && selectedDestAccount) {
          toastMessage = `Rendimento de +${formatCentsToBRL(confirmedYieldCents)} registrado e transferido para ${selectedDestAccount.name}.`;
        } else if (
          isBillsPocket &&
          destinationType === 'apply_reservation' &&
          selectedReservationTarget
        ) {
          const appliedCents = result.reservation?.appliedCents ?? appliedPreviewCents;
          const remainderCents =
            result.reservation?.unallocatedRemainderCents ?? remainderPreviewCents;
          toastMessage =
            remainderCents > 0
              ? `Rendimento de +${formatCentsToBRL(confirmedYieldCents)} registrado: ${formatCentsToBRL(appliedCents)} reservados em ${selectedReservationTarget.shortName} e ${formatCentsToBRL(remainderCents)} livres na caixinha.`
              : `Rendimento de +${formatCentsToBRL(confirmedYieldCents)} aplicado na reserva de ${selectedReservationTarget.shortName}.`;
        }

        showToast({
          message: toastMessage,
          variant: 'positive',
        });
        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage('Não foi possível registrar o rendimento. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Lançar rendimento"
        description={`${account.name} · Saldo atual ${formatCentsToBrlNoBreak(account.currentBalanceCents)}`}
      >
        <SegmentedControl
          label="Modo de lançamento de rendimento"
          options={[
            { value: 'yield_amount', label: 'Valor rendido' },
            { value: 'bank_balance', label: 'Saldo no banco' },
          ]}
          value={mode}
          onValueChange={(nextMode) => {
            setMode(nextMode);
            setErrorMessage(null);
            setValueCents(
              nextMode === 'bank_balance' ? Math.max(0, account.currentBalanceCents) : 0,
            );
          }}
          size="sm"
          fullWidth
          className="mb-4"
        />

        <MoneyInput
          label={mode === 'yield_amount' ? 'Valor líquido rendido' : 'Saldo atual no banco'}
          valueCents={valueCents}
          onValueChange={(next) => {
            setValueCents(next);
            setErrorMessage(null);
          }}
          error={liveError ?? undefined}
          disabled={yieldMutation.isPending}
          className="mb-3.5"
        />

        {mode === 'bank_balance' && calculatedYieldCents >= 0 ? (
          <div className="flex items-center justify-between gap-2 rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 mb-3.5">
            <span className="text-xs font-medium text-text-secondary">
              Rendimento calculado
            </span>
            <strong className="money-value whitespace-nowrap text-sm font-bold text-semantic-positive">
              +{formatCentsToBRL(calculatedYieldCents)}
            </strong>
          </div>
        ) : null}

        {isBillsPocket ? (
          <div className="space-y-3 mb-4">
            <Select
              label="Destino do rendimento"
              value={destinationType}
              onValueChange={(next) => {
                setDestinationType(next as YieldDestinationType);
                setErrorMessage(null);
              }}
              options={YIELD_DESTINATION_OPTIONS}
              disabled={yieldMutation.isPending}
            />

            {destinationType === 'transfer' ? (
              transferDestinationAccounts.length > 0 ? (
                <Select
                  label="Conta de destino"
                  value={destinationAccountId}
                  onValueChange={(next) => {
                    setDestinationAccountId(next);
                    setErrorMessage(null);
                  }}
                  options={transferDestinationAccounts.map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                  disabled={yieldMutation.isPending}
                />
              ) : (
                <div
                  role="status"
                  className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 text-xs text-text-secondary"
                >
                  Nenhuma outra conta ativa disponível para transferência.
                </div>
              )
            ) : null}

            {destinationType === 'apply_reservation' ? (
              isLoadingTargets && reservationTargets.length === 0 ? (
                <div
                  role="status"
                  className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 text-xs text-text-secondary"
                >
                  Carregando pendências e faturas…
                </div>
              ) : reservationTargets.length > 0 ? (
                <Select
                  label="Despesa ou fatura"
                  value={reservationTargetKey}
                  onValueChange={(next) => {
                    setReservationTargetKey(next);
                    setErrorMessage(null);
                  }}
                  options={reservationTargets.map((item) => ({
                    value: item.key,
                    label: item.label,
                  }))}
                  disabled={yieldMutation.isPending}
                />
              ) : (
                <div
                  role="status"
                  className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 text-xs text-text-secondary"
                >
                  Nenhuma despesa pendente ou fatura descoberta disponível para reservar.
                </div>
              )
            ) : null}

            {calculatedYieldCents > 0 && destinationType === 'transfer' && selectedDestAccount ? (
              <div className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 text-xs text-text-secondary leading-relaxed">
                Rendimento de{' '}
                <strong className="money-value whitespace-nowrap font-bold text-semantic-positive">
                  +{formatCentsToBRL(calculatedYieldCents)}
                </strong>{' '}
                registrado na Caixinha e transferido para{' '}
                <strong className="font-semibold text-text-primary">
                  {selectedDestAccount.name}
                </strong>
                .
              </div>
            ) : null}

            {calculatedYieldCents > 0 &&
            destinationType === 'apply_reservation' &&
            selectedReservationTarget ? (
              <div className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-text-secondary">Reservado</span>
                  <strong className="money-value whitespace-nowrap font-bold text-semantic-info">
                    {formatCentsToBRL(appliedPreviewCents)}
                  </strong>
                </div>
                {remainderPreviewCents > 0 ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-text-secondary">Excedente livre na caixinha</span>
                    <strong className="money-value whitespace-nowrap font-bold text-semantic-positive">
                      {formatCentsToBRL(remainderPreviewCents)}
                    </strong>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex gap-2.5">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            disabled={yieldMutation.isPending}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            className="flex-1"
            disabled={
              isBelowCurrent || isMissingTransferDestination || isMissingReservationTarget
            }
            submitting={yieldMutation.isPending}
            submittingLabel="Registrando…"
            onClick={handleConfirm}
          >
            Registrar
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ============================================================================
// 4. Folha Transferência Atômica (com bloqueio inline POCKET_INSUFFICIENT_FREE_BALANCE)
// ============================================================================

export interface TransferSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: readonly AccountSummaryDto[];
  initialSourceId?: string;
  initialDestinationId?: string;
  onGoToReservations?: () => void;
}

export function TransferSheet({
  open,
  onOpenChange,
  accounts,
  initialSourceId,
  initialDestinationId,
  onGoToReservations,
}: TransferSheetProps) {
  const { showToast } = useToast();
  const transferMutation = useCreateTransferMutation();
  const submitGuard = useSubmissionGuard();

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.archivedAt === null),
    [accounts],
  );

  const [sourceId, setSourceId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [amountCents, setAmountCents] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showReleaseShortcut, setShowReleaseShortcut] = useState(false);

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    if (!open) {
      return;
    }

    const resolvedSource =
      initialSourceId ??
      activeAccounts.find((a) => a.role === 'operational')?.id ??
      activeAccounts[0]?.id ??
      '';
    const resolvedDest =
      initialDestinationId && initialDestinationId !== resolvedSource
        ? initialDestinationId
        : (activeAccounts.find((a) => a.id !== resolvedSource)?.id ?? '');

    setSourceId(resolvedSource);
    setDestinationId(resolvedDest);
    setAmountCents(0);
    setErrorMessage(null);
    setShowReleaseShortcut(false);
  }, [open, initialSourceId, initialDestinationId, activeAccounts]);

  const sourceAccount = activeAccounts.find((a) => a.id === sourceId) ?? null;
  const exceedsPocketFree =
    sourceAccount?.role === 'bills_pocket' &&
    amountCents > Math.max(0, sourceAccount.freeBalanceCents);

  const inlineError =
    errorMessage ??
    (exceedsPocketFree && sourceAccount
      ? `Saldo livre insuficiente na Caixinha de Contas (livre: ${formatCentsToBRL(Math.max(0, sourceAccount.freeBalanceCents))}). Reduza ou desreserve pendências antes de sacar.`
      : null);

  const shouldShowReleaseBtn = exceedsPocketFree || showReleaseShortcut;

  async function handleConfirm() {
    if (transferMutation.isPending || submitGuard.submittingRef.current) {
      return;
    }

    if (!sourceId || !destinationId || sourceId === destinationId) {
      setErrorMessage('Selecione contas de origem e destino diferentes.');
      return;
    }

    if (amountCents <= 0) {
      setErrorMessage('Informe um valor maior que R$ 0,00.');
      return;
    }

    if (exceedsPocketFree) {
      setShowReleaseShortcut(true);
      return;
    }

    setErrorMessage(null);
    setShowReleaseShortcut(false);

    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        await transferMutation.mutateAsync({
          input: {
            sourceAccountId: sourceId,
            destinationAccountId: destinationId,
            amountCents,
            date: getTodayInSaoPaulo(),
          },
          idempotencyKey,
        });
        showToast({
          message: `Transferência de ${formatCentsToBRL(amountCents)} concluída.`,
          variant: 'positive',
        });
        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          setErrorMessage(error.message);
          if (error.code === 'POCKET_INSUFFICIENT_FREE_BALANCE') {
            setShowReleaseShortcut(true);
          }
        } else {
          setErrorMessage('Não foi possível concluir a transferência. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline
    });
  }

  const options = activeAccounts.map((acc) => ({
    value: acc.id,
    label: acc.name,
  }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Transferir entre contas"
        description="Movimentação atômica que não altera suas receitas nem despesas."
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Origem"
              value={sourceId}
              onValueChange={(next) => {
                setSourceId(next);
                setErrorMessage(null);
                setShowReleaseShortcut(false);
              }}
              options={options}
              disabled={transferMutation.isPending || options.length === 0}
            />
            <Select
              label="Destino"
              value={destinationId}
              onValueChange={(next) => {
                setDestinationId(next);
                setErrorMessage(null);
              }}
              options={options}
              disabled={transferMutation.isPending || options.length < 2}
            />
          </div>

          {sourceAccount?.role === 'bills_pocket' ? (
            <div className="flex items-center justify-between rounded-control bg-surface-subtle border border-border-hairline px-3 py-2 text-xs">
              <span className="text-text-secondary">Livre para sacar na Caixinha</span>
              <strong className="money-value font-bold text-semantic-positive">
                {formatCentsToBRL(Math.max(0, sourceAccount.freeBalanceCents))}
              </strong>
            </div>
          ) : null}

          <MoneyInput
            label="Valor"
            valueCents={amountCents}
            onValueChange={(next) => {
              setAmountCents(next);
              setErrorMessage(null);
            }}
            error={inlineError ?? undefined}
            errorAction={
              shouldShowReleaseBtn && onGoToReservations ? (
                <Button
                  type="button"
                  variant="row-action"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onGoToReservations();
                  }}
                >
                  Reduzir / desreservar pendências
                </Button>
              ) : undefined
            }
            disabled={transferMutation.isPending}
          />

          <div className="flex gap-2.5 pt-1">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              disabled={transferMutation.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              className="flex-1"
              disabled={exceedsPocketFree}
              submitting={transferMutation.isPending}
              submittingLabel="Transferindo…"
              onClick={handleConfirm}
            >
              Transferir
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ============================================================================
// 5. Folha Criar / Editar Conta ou Caixinha
// ============================================================================

export interface AccountFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingAccount?: AccountSummaryDto | null;
}

const ROLE_OPTIONS: Array<{ value: AccountRole; label: string }> = [
  { value: 'operational', label: 'Conta Operacional' },
  { value: 'bills_pocket', label: 'Caixinha de Contas' },
  { value: 'goal_pocket', label: 'Caixinha de Meta' },
  { value: 'emergency_reserve', label: 'Reserva de Emergência' },
];

export function AccountFormSheet({
  open,
  onOpenChange,
  editingAccount = null,
}: AccountFormSheetProps) {
  const { showToast } = useToast();
  const createAccount = useCreateAccountMutation();
  const updateAccount = useUpdateAccountMutation();
  const submitGuard = useSubmissionGuard();

  const isEditing = Boolean(editingAccount);

  const [name, setName] = useState('');
  const [role, setRole] = useState<AccountRole>('operational');
  const [initialBalanceCents, setInitialBalanceCents] = useState(0);
  const [cdiPercentText, setCdiPercentText] = useState('100');
  const [targetAmountCents, setTargetAmountCents] = useState(0);
  const [targetDate, setTargetDate] = useState('');
  const [targetMonthsText, setTargetMonthsText] = useState('6');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    if (!open) {
      return;
    }

    setErrorMessage(null);
    if (editingAccount) {
      setName(editingAccount.name);
      setRole(editingAccount.role);
      setInitialBalanceCents(Math.max(0, editingAccount.initialBalanceCents));
      setCdiPercentText(
        editingAccount.cdiPercentBps !== null
          ? String(editingAccount.cdiPercentBps / 100)
          : editingAccount.role === 'bills_pocket'
            ? ''
            : '100',
      );
      setTargetAmountCents(editingAccount.targetAmountCents ?? 0);
      setTargetDate(editingAccount.targetDate ?? '');
      setTargetMonthsText(
        editingAccount.targetMonths !== null ? String(editingAccount.targetMonths) : '6',
      );
    } else {
      setName('');
      setRole('operational');
      setInitialBalanceCents(0);
      setCdiPercentText('100');
      setTargetAmountCents(0);
      setTargetDate('');
      setTargetMonthsText('6');
    }
  }, [open, editingAccount]);

  const isSubmitting = createAccount.isPending || updateAccount.isPending;
  const showCdiFields = isYieldSupportedRole(role);
  const isBillsPocketRole = role === 'bills_pocket';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    if (name.trim().length === 0) {
      setErrorMessage('Informe um nome para a conta ou caixinha.');
      return;
    }

    const trimmedCdi = cdiPercentText.trim();
    let cdiPercentBps: number | null = null;
    if (showCdiFields && trimmedCdi.length > 0) {
      const parsedCdi = Number.parseFloat(trimmedCdi.replace(',', '.'));
      if (!Number.isFinite(parsedCdi) || parsedCdi < 0) {
        setErrorMessage('Informe um percentual do CDI válido (maior ou igual a 0).');
        return;
      }
      cdiPercentBps = Math.round(parsedCdi * 100);
    }
    const parsedTargetMonths = Number.parseInt(targetMonthsText, 10);
    const targetMonths =
      role === 'emergency_reserve' &&
      Number.isInteger(parsedTargetMonths) &&
      parsedTargetMonths >= 1 &&
      parsedTargetMonths <= 120
        ? parsedTargetMonths
        : null;

    setErrorMessage(null);
    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        if (editingAccount) {
          await updateAccount.mutateAsync({
            id: editingAccount.id,
            input: {
              name: name.trim(),
              cdiPercentBps,
              targetAmountCents:
                role === 'goal_pocket' && targetAmountCents > 0 ? targetAmountCents : null,
              targetDate: role === 'goal_pocket' && targetDate ? targetDate : null,
              targetMonths,
              expectedVersion: editingAccount.version,
            },
            idempotencyKey,
          });
          showToast({
            message: `Conta "${name.trim()}" atualizada.`,
            variant: 'positive',
          });
        } else {
          await createAccount.mutateAsync({
            input: {
              name: name.trim(),
              role,
              initialBalanceCents,
              cdiPercentBps,
              targetAmountCents:
                role === 'goal_pocket' && targetAmountCents > 0 ? targetAmountCents : null,
              targetDate: role === 'goal_pocket' && targetDate ? targetDate : null,
              targetMonths,
            },
            idempotencyKey,
          });
          showToast({
            message: `Conta "${name.trim()}" criada com sucesso.`,
            variant: 'positive',
          });
        }
        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage('Não foi possível salvar a conta. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={isEditing ? 'Editar conta' : 'Nova conta ou caixinha'}
        description="Configure papel, saldo inicial e parâmetros de meta."
      >
        {errorMessage ? (
          <div
            role="alert"
            className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-3"
          >
            {errorMessage}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          <TextInput
            label="Nome"
            placeholder="Ex.: Itaú Conta, Viagem Japão, Reserva"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={isSubmitting}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Tipo"
              value={role}
              onValueChange={(value) => {
                const nextRole = value as AccountRole;
                setRole(nextRole);
                if (nextRole === 'bills_pocket') {
                  setCdiPercentText('');
                } else if (isGoalTargetSupportedRole(nextRole)) {
                  setCdiPercentText((prev) => (prev.trim() === '' ? '100' : prev));
                }
              }}
              options={ROLE_OPTIONS}
              disabled={isSubmitting || isEditing}
            />

            {showCdiFields ? (
              <TextInput
                label={isBillsPocketRole ? '% do CDI (opcional)' : '% do CDI'}
                placeholder={
                  isBillsPocketRole ? 'Ex.: 100 (deixe vazio se não render)' : undefined
                }
                value={cdiPercentText}
                onChange={(event) => setCdiPercentText(event.target.value)}
                inputMode="decimal"
                disabled={isSubmitting}
              />
            ) : null}
          </div>

          {!isEditing ? (
            <MoneyInput
              label="Saldo inicial"
              valueCents={initialBalanceCents}
              onValueChange={setInitialBalanceCents}
              disabled={isSubmitting}
            />
          ) : null}

          {role === 'goal_pocket' ? (
            <div className="space-y-3">
              <MoneyInput
                label="Valor da meta (opcional)"
                valueCents={targetAmountCents}
                onValueChange={setTargetAmountCents}
                disabled={isSubmitting}
              />
              <TextInput
                label="Data alvo (opcional)"
                type="date"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
                disabled={isSubmitting}
              />
            </div>
          ) : null}

          {role === 'emergency_reserve' ? (
            <TextInput
              label="Meta de cobertura (meses)"
              value={targetMonthsText}
              onChange={(event) => setTargetMonthsText(event.target.value)}
              inputMode="numeric"
              disabled={isSubmitting}
            />
          ) : null}

          <div className="flex gap-2.5 pt-1">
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
              type="submit"
              variant="primary"
              className="flex-1"
              submitting={isSubmitting}
              submittingLabel="Salvando…"
            >
              {isEditing ? 'Salvar' : 'Criar'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
