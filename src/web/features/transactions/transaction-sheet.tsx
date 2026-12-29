import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { CreditCardSummaryDto } from '@domain/contracts/cards';
import type { CategoryDto } from '@domain/contracts/categories';
import type { AllocationSuggestionDto } from '@domain/contracts/planning';
import type { TransactionDto } from '@domain/contracts/transactions';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { getTodayInSaoPaulo } from '@domain/date';
import { splitInstallmentsCents } from '@domain/ledger';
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
  Textarea,
  TrashIcon,
  formatCentsToBRL,
  type SegmentedControlOption,
  type SelectOption,
} from '@web/components/ui';
import {
  useCreateTransactionMutation,
  useDeleteTransactionMutation,
  useSettleTransactionMutation,
  useUpdateTransactionMutation,
} from '@web/features/extract/use-transactions';
import { useCreateTransferMutation } from '@web/features/wallet/use-wallet';
import { isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

export type TransactionFormKind = 'expense' | 'income' | 'refund' | 'transfer';
export type TransactionPaymentMethod = 'account' | 'card';

export interface SettledWithAllocationsPayload {
  recurrenceId: string;
  recurrenceLabel: string;
  receivedAmountCents: number;
  sourceAccountId: string | null;
  suggestions: AllocationSuggestionDto[];
}

export interface TransactionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialKind?: TransactionFormKind;
  initialPaymentMethod?: TransactionPaymentMethod;
  initialCardId?: string | null;
  transaction?: TransactionDto | null;
  accounts: readonly AccountSummaryDto[];
  cards?: readonly CreditCardSummaryDto[];
  categories: readonly CategoryDto[];
  commercialEnabled: boolean;
  onRequestReserve?: (tx: TransactionDto) => void;
  onSettledWithAllocations?: (payload: SettledWithAllocationsPayload) => void;
  onSuccess?: () => void;
}

const KIND_OPTIONS: readonly SegmentedControlOption<TransactionFormKind>[] = [
  { value: 'expense', label: 'Despesa' },
  { value: 'income', label: 'Entrada' },
  { value: 'refund', label: 'Estorno' },
  { value: 'transfer', label: 'Transf.' },
];

const PAYMENT_METHOD_OPTIONS: readonly SegmentedControlOption<TransactionPaymentMethod>[] = [
  { value: 'account', label: 'Conta' },
  { value: 'card', label: 'Cartão' },
];

const INSTALLMENT_COUNTS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24] as const;

const NONE_CATEGORY_VALUE = '__none__';

export function TransactionSheet({
  open,
  onOpenChange,
  initialKind = 'expense',
  initialPaymentMethod = 'account',
  initialCardId = null,
  transaction = null,
  accounts,
  cards = [],
  categories,
  commercialEnabled,
  onRequestReserve,
  onSettledWithAllocations,
  onSuccess,
}: TransactionSheetProps) {
  const { showToast } = useToast();
  const createTransaction = useCreateTransactionMutation();
  const updateTransaction = useUpdateTransactionMutation();
  const deleteTransaction = useDeleteTransactionMutation();
  const settleTransaction = useSettleTransactionMutation();
  const createTransfer = useCreateTransferMutation();

  const isEditing = Boolean(transaction);
  const isCardEditing = Boolean(transaction?.creditCardId);
  const isTransferEditing =
    transaction?.kind === 'transfer' ||
    transaction?.kind === 'balance_adjustment' ||
    transaction?.kind === 'yield';

  const activeAccounts = useMemo(
    () => accounts.filter((account) => account.archivedAt === null),
    [accounts],
  );

  const activeCards = useMemo(
    () => cards.filter((card) => card.archivedAt === null),
    [cards],
  );

  const submitGuard = useSubmissionGuard();
  const settleGuard = useSubmissionGuard();
  const deleteGuard = useSubmissionGuard();

  const [kind, setKind] = useState<TransactionFormKind>(initialKind);
  const [paymentMethod, setPaymentMethod] =
    useState<TransactionPaymentMethod>(initialPaymentMethod);
  const [amountCents, setAmountCents] = useState(0);
  const [description, setDescription] = useState('');
  const [accountId, setAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [categoryId, setCategoryId] = useState(NONE_CATEGORY_VALUE);
  const [scope, setScope] = useState<'personal' | 'business'>('personal');
  const [date, setDate] = useState(() => getTodayInSaoPaulo());
  const [status, setStatus] = useState<'paid' | 'pending'>('paid');
  const [installmentTotal, setInstallmentTotal] = useState('1');
  const [showNotes, setShowNotes] = useState(false);
  const [notes, setNotes] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      submitGuard.resetIdempotencyKey();
      settleGuard.resetIdempotencyKey();
      deleteGuard.resetIdempotencyKey();
      return;
    }

    submitGuard.resetIdempotencyKey();
    settleGuard.resetIdempotencyKey();
    deleteGuard.resetIdempotencyKey();
    setFieldErrors({});
    setFormError(null);
    setDeleteDialogOpen(false);

    if (transaction) {
      const normalizedKind: TransactionFormKind =
        transaction.kind === 'income' ||
        transaction.kind === 'expense' ||
        transaction.kind === 'refund'
          ? transaction.kind
          : 'expense';

      setKind(normalizedKind);
      setPaymentMethod(transaction.creditCardId ? 'card' : 'account');
      setAmountCents(transaction.amountCents);
      setDescription(transaction.description);
      setAccountId(transaction.accountId ?? activeAccounts[0]?.id ?? '');
      setCreditCardId(transaction.creditCardId ?? activeCards[0]?.id ?? '');
      setDestinationAccountId(activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? '');
      setCategoryId(transaction.categoryId ?? NONE_CATEGORY_VALUE);
      setScope(transaction.scope);
      setDate(transaction.status === 'paid' && transaction.paidDate ? transaction.paidDate : transaction.dueDate);
      setStatus(transaction.status);
      setInstallmentTotal(String(transaction.installmentTotal ?? 1));
      setNotes(transaction.notes ?? '');
      setShowNotes(Boolean(transaction.notes && transaction.notes.trim().length > 0));
      return;
    }

    const canUseCard =
      (initialKind === 'expense' || initialKind === 'refund') &&
      activeCards.length > 0;
    const resolvedMethod: TransactionPaymentMethod =
      canUseCard && (initialPaymentMethod === 'card' || Boolean(initialCardId))
        ? 'card'
        : 'account';

    setKind(initialKind);
    setPaymentMethod(resolvedMethod);
    setAmountCents(0);
    setDescription('');
    const defaultSource =
      activeAccounts.find((a) => a.role === 'operational')?.id ??
      activeAccounts[0]?.id ??
      '';
    const defaultDest =
      activeAccounts.find((a) => a.id !== defaultSource)?.id ?? defaultSource;
    setAccountId(defaultSource);
    setCreditCardId(
      (initialCardId && activeCards.some((c) => c.id === initialCardId)
        ? initialCardId
        : activeCards[0]?.id) ?? '',
    );
    setDestinationAccountId(defaultDest);
    setCategoryId(NONE_CATEGORY_VALUE);
    setScope('personal');
    setDate(getTodayInSaoPaulo());
    setStatus(resolvedMethod === 'card' ? 'pending' : 'paid');
    setInstallmentTotal('1');
    setNotes('');
    setShowNotes(false);
  }, [
    open,
    transaction,
    initialKind,
    initialPaymentMethod,
    initialCardId,
    activeAccounts,
    activeCards,
    submitGuard,
    settleGuard,
    deleteGuard,
  ]);

  const compatibleCategories = useMemo(() => {
    const active = categories.filter((c) => c.archivedAt === null);
    return active.filter((c) => {
      if (!commercialEnabled && c.scope === 'business') {
        return false;
      }
      if (kind === 'income') {
        return c.type === 'income' || c.type === 'both';
      }
      if (kind === 'expense' || kind === 'refund') {
        return c.type === 'expense' || c.type === 'both';
      }
      return true;
    });
  }, [categories, commercialEnabled, kind]);

  const accountOptions = useMemo(
    () =>
      activeAccounts.map((account) => ({
        value: account.id,
        label: account.name,
      })),
    [activeAccounts],
  );

  const categoryOptions = useMemo(
    () => [
      { value: NONE_CATEGORY_VALUE, label: 'Sem categoria' },
      ...compatibleCategories.map((category) => ({
        value: category.id,
        label: category.name,
      })),
    ],
    [compatibleCategories],
  );

  const cardOptions = useMemo(
    () =>
      activeCards.map((card) => ({
        value: card.id,
        label: card.name,
      })),
    [activeCards],
  );

  const canChooseCard =
    !isEditing &&
    (kind === 'expense' || kind === 'refund') &&
    activeCards.length > 0;
  const isCardFlow = isCardEditing || (canChooseCard && paymentMethod === 'card');

  const installmentOptions = useMemo<SelectOption[]>(
    () =>
      INSTALLMENT_COUNTS.map((count) => {
        const label = count === 1 ? 'À vista (1x)' : `${count}x`;
        let secondaryLabel: string | undefined;

        if (amountCents > 0 && amountCents >= count) {
          if (count === 1) {
            secondaryLabel = formatCentsToBRL(amountCents);
          } else {
            const parts = splitInstallmentsCents(amountCents, count);
            secondaryLabel = formatCentsToBRL(parts[1] ?? parts[0] ?? 0);
          }
        }

        return {
          value: String(count),
          label,
          secondaryLabel,
        };
      }),
    [amountCents],
  );

  const parsedInstallments = Number.parseInt(installmentTotal, 10) || 1;
  const installmentPreview = useMemo(() => {
    if (
      isEditing ||
      kind !== 'expense' ||
      parsedInstallments <= 1 ||
      amountCents < parsedInstallments
    ) {
      return null;
    }
    const parts = splitInstallmentsCents(amountCents, parsedInstallments);
    const first = parts[0] ?? 0;
    const rest = parts[1] ?? first;
    return {
      count: parsedInstallments,
      firstCents: first,
      restCents: rest,
      hasRemainder: first !== rest,
    };
  }, [isEditing, kind, parsedInstallments, amountCents]);

  const isSubmitting =
    createTransaction.isPending ||
    updateTransaction.isPending ||
    deleteTransaction.isPending ||
    settleTransaction.isPending ||
    createTransfer.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (amountCents <= 0) {
      nextErrors.amountCents = 'Informe um valor maior que R$ 0,00.';
    }
    if (kind !== 'transfer' && description.trim().length === 0) {
      nextErrors.description = 'Informe uma descrição para o lançamento.';
    }
    if (isCardFlow) {
      if (!isCardEditing && !creditCardId) {
        nextErrors.creditCardId = 'Selecione um cartão de crédito.';
      }
    } else if (!accountId) {
      nextErrors.accountId = 'Selecione uma conta.';
    }
    if (kind === 'transfer') {
      if (!destinationAccountId) {
        nextErrors.destinationAccountId = 'Selecione a conta de destino.';
      } else if (destinationAccountId === accountId) {
        nextErrors.destinationAccountId = 'A conta de destino deve ser diferente da origem.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setFormError(null);

    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        if (kind === 'transfer' && !isEditing) {
          await createTransfer.mutateAsync({
            input: {
              sourceAccountId: accountId,
              destinationAccountId,
              amountCents,
              date,
              description: description.trim() || undefined,
              notes: showNotes && notes.trim() ? notes.trim() : null,
            },
            idempotencyKey,
          });
          showToast({
            message: `Transferência de ${formatCentsToBRL(amountCents)} registrada.`,
            variant: 'positive',
          });
        } else if (transaction) {
          await updateTransaction.mutateAsync({
            id: transaction.id,
            input: {
              description: description.trim(),
              amountCents,
              scope,
              dueDate: transaction.status === 'pending' ? date : undefined,
              paidDate: transaction.status === 'paid' ? date : undefined,
              ...(isCardEditing ? {} : { accountId }),
              categoryId: categoryId === NONE_CATEGORY_VALUE ? null : categoryId,
              notes: showNotes && notes.trim() ? notes.trim() : null,
              expectedVersion: transaction.version,
            },
            idempotencyKey,
          });
          showToast({
            message: `Lançamento "${description.trim()}" atualizado.`,
            variant: 'positive',
          });
        } else if (isCardFlow) {
          const effectiveInstallments = kind === 'refund' ? 1 : parsedInstallments;
          await createTransaction.mutateAsync({
            input: {
              kind: kind === 'refund' ? 'refund' : 'expense',
              scope,
              status: 'pending',
              amountCents,
              description: description.trim(),
              notes: showNotes && notes.trim() ? notes.trim() : null,
              dueDate: date,
              creditCardId,
              categoryId: categoryId === NONE_CATEGORY_VALUE ? null : categoryId,
              installmentTotal: effectiveInstallments,
            },
            idempotencyKey,
          });
          const cardName =
            activeCards.find((card) => card.id === creditCardId)?.name ?? 'cartão';
          showToast({
            message:
              kind === 'refund'
                ? `Estorno de ${formatCentsToBRL(amountCents)} lançado no ${cardName}.`
                : effectiveInstallments > 1
                  ? `Compra de ${formatCentsToBRL(amountCents)} (${effectiveInstallments}x) lançada no ${cardName}.`
                  : `Compra de ${formatCentsToBRL(amountCents)} lançada no ${cardName}.`,
            variant: 'positive',
          });
        } else {
          const effectiveStatus = parsedInstallments > 1 ? 'pending' : status;
          await createTransaction.mutateAsync({
            input: {
              kind: kind === 'transfer' ? 'expense' : kind,
              scope,
              status: effectiveStatus,
              amountCents,
              description: description.trim(),
              notes: showNotes && notes.trim() ? notes.trim() : null,
              dueDate: date,
              paidDate: effectiveStatus === 'paid' ? date : undefined,
              accountId,
              categoryId: categoryId === NONE_CATEGORY_VALUE ? null : categoryId,
              installmentTotal: parsedInstallments,
            },
            idempotencyKey,
          });
          const labelMap: Record<TransactionFormKind, string> = {
            expense: 'Despesa',
            income: 'Entrada',
            refund: 'Estorno',
            transfer: 'Transferência',
          };
          showToast({
            message: `${labelMap[kind]} de ${formatCentsToBRL(amountCents)} salva com sucesso.`,
            variant: 'positive',
          });
        }

        onSuccess?.();
        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          const serverFieldErrors = error.fieldErrors;
          const mapped: Record<string, string> = {};
          for (const [key, messages] of Object.entries(serverFieldErrors)) {
            if (messages[0]) {
              mapped[key] = messages[0];
            }
          }
          if (Object.keys(mapped).length > 0) {
            setFieldErrors(mapped);
          }
          setFormError(error.message);
        } else {
          setFormError('Não foi possível salvar o lançamento. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline; chave de idempotência preservada para retentativa segura
    });
  }

  async function handleSettleNow() {
    if (!transaction || isSubmitting || settleGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    await settleGuard.runExclusive(async (idempotencyKey) => {
      try {
        const settleResult = await settleTransaction.mutateAsync({
          id: transaction.id,
          input: {
            accountId: accountId || undefined,
            paidDate: getTodayInSaoPaulo(),
            expectedVersion: transaction.version,
          },
          idempotencyKey,
        });
        showToast({
          message: `${transaction.description} (${formatCentsToBRL(transaction.amountCents)}) confirmado.`,
          variant: 'positive',
        });
        onSuccess?.();
        onOpenChange(false);

        const suggestions = settleResult?.allocationSuggestions ?? [];
        const settledTx = settleResult?.transaction;
        const recurrenceId = settledTx?.recurrenceId ?? null;
        if (suggestions.length > 0 && recurrenceId && settledTx) {
          onSettledWithAllocations?.({
            recurrenceId,
            recurrenceLabel: settledTx.description,
            receivedAmountCents: settledTx.amountCents,
            sourceAccountId: settledTx.accountId,
            suggestions,
          });
        }
      } catch (error) {
        if (isApiClientError(error)) {
          setFormError(error.message);
        } else {
          setFormError('Não foi possível quitar o lançamento. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline
    });
  }

  async function handleConfirmDelete(deleteScope: 'single' | 'all_installments') {
    if (!transaction || isSubmitting || deleteGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    await deleteGuard.runExclusive(async (idempotencyKey) => {
      try {
        await deleteTransaction.mutateAsync({
          id: transaction.id,
          query: {
            scope: deleteScope,
            expectedVersion: transaction.version,
          },
          idempotencyKey,
        });
        setDeleteDialogOpen(false);
        showToast({
          message:
            deleteScope === 'all_installments'
              ? `Todas as parcelas de "${transaction.description}" foram excluídas.`
              : `Lançamento "${transaction.description}" excluído.`,
          variant: 'positive',
        });
        onSuccess?.();
        onOpenChange(false);
      } catch (error) {
        setDeleteDialogOpen(false);
        if (isApiClientError(error)) {
          setFormError(error.message);
        } else {
          setFormError('Não foi possível excluir o lançamento. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro já tratado inline
    });
  }

  const isInstallmentGroup = Boolean(
    transaction?.installmentGroupId && (transaction.installmentTotal ?? 1) > 1,
  );

  const sheetTitle = isEditing
    ? transaction?.kind === 'transfer'
      ? 'Detalhes da transferência'
      : 'Editar lançamento'
    : 'Novo lançamento';

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          title={sheetTitle}
          description={
            isEditing && transaction
              ? `${transaction.status === 'paid' ? 'Consolidado' : 'Pendente'} · ${formatCentsToBRL(transaction.amountCents)}`
              : 'Preencha os dados essenciais para registrar.'
          }
        >
          {!isEditing ? (
            <SegmentedControl
              label="Natureza do lançamento"
              options={KIND_OPTIONS}
              value={kind}
              onValueChange={(nextKind) => {
                setKind(nextKind);
                if (nextKind === 'income' || nextKind === 'transfer') {
                  setPaymentMethod('account');
                }
                if (nextKind === 'refund') {
                  setInstallmentTotal('1');
                }
                setFieldErrors({});
                setFormError(null);
              }}
              size="sm"
              fullWidth
              className="mb-3"
            />
          ) : null}

          {canChooseCard ? (
            <SegmentedControl
              label="Meio de pagamento"
              options={PAYMENT_METHOD_OPTIONS}
              value={paymentMethod}
              onValueChange={(nextMethod) => {
                setPaymentMethod(nextMethod);
                if (nextMethod === 'card') {
                  setStatus('pending');
                  if (!creditCardId && activeCards[0]) {
                    setCreditCardId(activeCards[0].id);
                  }
                } else {
                  setInstallmentTotal('1');
                }
                setFieldErrors({});
                setFormError(null);
              }}
              size="sm"
              fullWidth
              className="mb-4"
            />
          ) : null}

          {kind === 'refund' && !isEditing ? (
            <div className="rounded-control bg-semantic-info-soft px-3 py-2.5 text-xs text-semantic-info mb-4">
              {isCardFlow ? (
                <>
                  Estorno no cartão entra como crédito na fatura,{' '}
                  <strong>abatendo o total a pagar e o limite usado</strong>.
                </>
              ) : (
                <>
                  Estorno soma no saldo da conta e{' '}
                  <strong>abate a categoria de despesa</strong> sem inflar suas entradas.
                </>
              )}
            </div>
          ) : null}

          {kind === 'transfer' && !isEditing ? (
            <div className="rounded-control bg-semantic-info-soft px-3 py-2.5 text-xs text-semantic-info mb-4">
              Movimentação entre suas contas — não conta como entrada nem despesa.
            </div>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-4"
            >
              {formError}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            <MoneyInput
              label="Valor"
              valueCents={amountCents}
              onValueChange={(next) => {
                setAmountCents(next);
                if (fieldErrors.amountCents) {
                  setFieldErrors((prev) => ({ ...prev, amountCents: '' }));
                }
              }}
              error={fieldErrors.amountCents || undefined}
              disabled={isSubmitting || isTransferEditing}
              required
            />

            <TextInput
              label="Descrição"
              placeholder={
                kind === 'transfer'
                  ? 'Opcional (ex.: Reserva para contas do mês)'
                  : 'Ex.: Supermercado, Aluguel, Salário…'
              }
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                if (fieldErrors.description) {
                  setFieldErrors((prev) => ({ ...prev, description: '' }));
                }
              }}
              error={fieldErrors.description || undefined}
              disabled={isSubmitting || isTransferEditing}
              required={kind !== 'transfer'}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {isCardFlow ? (
                <Select
                  label="Cartão de crédito"
                  value={creditCardId}
                  onValueChange={setCreditCardId}
                  options={cardOptions}
                  placeholder={
                    cardOptions.length === 0 ? 'Cadastre um cartão' : 'Selecionar cartão'
                  }
                  error={fieldErrors.creditCardId || undefined}
                  disabled={isSubmitting || isCardEditing || cardOptions.length === 0}
                />
              ) : (
                <Select
                  label={kind === 'transfer' ? 'Conta de origem' : 'Conta'}
                  value={accountId}
                  onValueChange={setAccountId}
                  options={accountOptions}
                  placeholder={
                    accountOptions.length === 0 ? 'Cadastre uma conta' : 'Selecionar conta'
                  }
                  error={fieldErrors.accountId || undefined}
                  disabled={isSubmitting || isTransferEditing || accountOptions.length === 0}
                />
              )}

              {kind === 'transfer' && !isEditing ? (
                <Select
                  label="Conta de destino"
                  value={destinationAccountId}
                  onValueChange={setDestinationAccountId}
                  options={accountOptions}
                  placeholder="Selecionar destino"
                  error={fieldErrors.destinationAccountId || undefined}
                  disabled={isSubmitting || accountOptions.length < 2}
                />
              ) : (
                <Select
                  label="Categoria"
                  value={categoryId}
                  onValueChange={setCategoryId}
                  options={categoryOptions}
                  placeholder="Sem categoria"
                  disabled={isSubmitting || isTransferEditing}
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {commercialEnabled && kind !== 'transfer' ? (
                <Select
                  label="Escopo"
                  value={scope}
                  onValueChange={(value) => setScope(value as 'personal' | 'business')}
                  options={[
                    { value: 'personal', label: 'Pessoal' },
                    { value: 'business', label: 'Comercial' },
                  ]}
                  disabled={isSubmitting || isTransferEditing}
                />
              ) : null}

              <TextInput
                label={isCardFlow ? 'Data da compra' : 'Data'}
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                disabled={isSubmitting || isTransferEditing}
              />
            </div>

            {kind !== 'transfer' && !isEditing ? (
              <div className="space-y-2.5">
                <div
                  className={
                    isCardFlow ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                  }
                >
                  {!isCardFlow ? (
                    <Select
                      label="Status"
                      value={status}
                      onValueChange={(value) => {
                        const nextStatus = value as 'paid' | 'pending';
                        setStatus(nextStatus);
                        if (nextStatus === 'paid') {
                          setInstallmentTotal('1');
                        }
                      }}
                      options={[
                        { value: 'paid', label: 'Consolidado (pago/recebido)' },
                        { value: 'pending', label: 'Pendente' },
                      ]}
                      disabled={isSubmitting}
                    />
                  ) : null}

                  {kind === 'expense' && (isCardFlow || status === 'pending') ? (
                    <Select
                      label="Parcelas"
                      value={installmentTotal}
                      onValueChange={setInstallmentTotal}
                      options={installmentOptions}
                      tabularNums
                      disabled={isSubmitting}
                    />
                  ) : null}
                </div>

                {installmentPreview ? (
                  <div
                    role="status"
                    className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2 text-xs text-text-secondary tabular-nums"
                  >
                    {installmentPreview.hasRemainder ? (
                      <>
                        1ª parcela:{' '}
                        <strong className="money-value text-text-primary">
                          {formatCentsToBRL(installmentPreview.firstCents)}
                        </strong>{' '}
                        · demais {installmentPreview.count - 1}x de{' '}
                        <strong className="money-value text-text-primary">
                          {formatCentsToBRL(installmentPreview.restCents)}
                        </strong>
                      </>
                    ) : (
                      <>
                        {installmentPreview.count}x de{' '}
                        <strong className="money-value text-text-primary">
                          {formatCentsToBRL(installmentPreview.firstCents)}
                        </strong>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Campo secundário recolhido sob demanda */}
            {!isTransferEditing ? (
              <div>
                <button
                  type="button"
                  onClick={() => setShowNotes((prev) => !prev)}
                  className={
                    showNotes
                      ? 'pressable inline-flex items-center min-h-9 px-3 rounded-btn-row border border-accent-interactive bg-accent-interactive-soft text-xs font-semibold text-accent-interactive cursor-pointer'
                      : 'pressable inline-flex items-center min-h-9 px-3 rounded-btn-row border border-dashed border-border-strong text-xs font-semibold text-text-secondary hover:text-text-primary cursor-pointer'
                  }
                >
                  {showNotes ? 'Ocultar observação' : '+ Observação'}
                </button>

                {showNotes ? (
                  <Textarea
                    label="Observação"
                    placeholder="Nota opcional para referência futura"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    disabled={isSubmitting}
                    rows={2}
                    containerClassName="mt-2.5"
                  />
                ) : null}
              </div>
            ) : null}

            {/* Ações contextuais quando editando pendência de conta */}
            {isEditing && transaction && transaction.status === 'pending' && !isCardEditing ? (
              <div className="rounded-control bg-surface-subtle border border-border-hairline p-3 space-y-2.5">
                <div>
                  <p className="text-xs font-bold text-text-primary">Pendência em aberto</p>
                  <p className="text-xs text-text-secondary tabular-nums mt-0.5">
                    {transaction.reservedAmountCents > 0
                      ? `${formatCentsToBRL(transaction.reservedAmountCents)} reservados na Caixinha de Contas`
                      : 'Sem reserva vinculada na Caixinha de Contas'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="row-action"
                    size="sm"
                    className="flex-1 min-h-10"
                    submitting={settleTransaction.isPending}
                    disabled={isSubmitting}
                    onClick={handleSettleNow}
                  >
                    {transaction.kind === 'income' ? 'Receber agora' : 'Pagar agora'}
                  </Button>
                  {transaction.kind === 'expense' && onRequestReserve ? (
                    <Button
                      type="button"
                      variant="row-action"
                      size="sm"
                      className="flex-1 min-h-10"
                      disabled={isSubmitting}
                      onClick={() => onRequestReserve(transaction)}
                    >
                      {transaction.reservedAmountCents > 0 ? 'Ajustar reserva' : 'Reservar'}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="flex items-center gap-2.5 pt-2">
              {isEditing && transaction ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isSubmitting}
                  onClick={() => setDeleteDialogOpen(true)}
                  aria-label="Excluir lançamento"
                >
                  <TrashIcon size={16} />
                  <span>Excluir</span>
                </Button>
              ) : null}

              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                disabled={isSubmitting}
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>

              {!isTransferEditing ? (
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1"
                  submitting={
                    createTransaction.isPending ||
                    updateTransaction.isPending ||
                    createTransfer.isPending
                  }
                  submittingLabel="Salvando…"
                >
                  Salvar
                </Button>
              ) : null}
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Diálogo dedicado de exclusão segura — Escape sempre cancela sem efeito colateral */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent
          title="Confirmar exclusão"
          description={
            isInstallmentGroup
              ? `"${transaction?.description}" faz parte de um parcelamento (${transaction?.installmentNumber}/${transaction?.installmentTotal}). Escolha o alcance e segure o botão para confirmar:`
              : `Deseja excluir "${transaction?.description}" (${formatCentsToBRL(transaction?.amountCents ?? 0)})? Esta ação não pode ser desfeita. Segure o botão para confirmar.`
          }
        >
          <div className="flex flex-col gap-2.5">
            {isInstallmentGroup ? (
              <>
                <HoldToDeleteButton
                  submitting={deleteTransaction.isPending}
                  onConfirm={() => handleConfirmDelete('single')}
                >
                  Excluir só esta parcela
                </HoldToDeleteButton>
                <HoldToDeleteButton
                  submitting={deleteTransaction.isPending}
                  onConfirm={() => handleConfirmDelete('all_installments')}
                >
                  Excluir todas as parcelas
                </HoldToDeleteButton>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={deleteTransaction.isPending}
                  onClick={() => setDeleteDialogOpen(false)}
                >
                  Cancelar
                </Button>
              </>
            ) : (
              <div className="flex gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  disabled={deleteTransaction.isPending}
                  onClick={() => setDeleteDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <HoldToDeleteButton
                  className="flex-1"
                  submitting={deleteTransaction.isPending}
                  onConfirm={() => handleConfirmDelete('single')}
                >
                  Excluir
                </HoldToDeleteButton>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
