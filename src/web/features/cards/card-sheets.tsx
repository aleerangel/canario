import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  CARD_VISUAL_THEMES,
  CARD_VISUAL_THEME_LABELS,
  resolveCardVisualTheme,
  type CardVisualTheme,
  type InvoicePaymentType,
} from '@domain/cards';
import type {
  CreditCardSummaryDto,
  InvoiceSummaryDto,
} from '@domain/contracts/cards';
import type { TransactionDto } from '@domain/contracts/transactions';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { getTodayInSaoPaulo } from '@domain/date';
import {
  Button,
  CheckIcon,
  Checkbox,
  HoldToDeleteButton,
  MoneyInput,
  SegmentedControl,
  Select,
  Sheet,
  SheetContent,
  TextInput,
  TrashIcon,
  cn,
  formatCentsToBRL,
  type SegmentedControlOption,
} from '@web/components/ui';
import {
  useCreateCardMutation,
  useDeleteCardMutation,
  usePayInvoiceMutation,
  useUpdateCardMutation,
} from '@web/features/cards/use-cards';
import { isApiClientError } from '@web/lib/api-client';
import { formatIsoDateShort } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';
import { useNetworkStatus } from '@web/offline/network-status';

const NONE_ACCOUNT_VALUE = '__none__';

export interface CardFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  card?: CreditCardSummaryDto | null;
  accounts: readonly AccountSummaryDto[];
  onReloadConflict?: () => void;
  onSaved?: (cardId?: string) => void;
  onDeleted?: () => void;
}

export function CardFormSheet({
  open,
  onOpenChange,
  card = null,
  accounts,
  onReloadConflict,
  onSaved,
  onDeleted,
}: CardFormSheetProps) {
  const { showToast } = useToast();
  const { isOnline } = useNetworkStatus();
  const createCard = useCreateCardMutation();
  const updateCard = useUpdateCardMutation();
  const deleteCard = useDeleteCardMutation();
  const submitGuard = useSubmissionGuard();
  const deleteGuard = useSubmissionGuard();

  const isEditing = Boolean(card);
  const operationalAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) => acc.archivedAt === null && acc.role === 'operational',
      ),
    [accounts],
  );

  const accountOptions = useMemo(
    () => [
      { value: NONE_ACCOUNT_VALUE, label: 'Nenhuma conta padrão' },
      ...operationalAccounts.map((acc) => ({
        value: acc.id,
        label: acc.name,
      })),
    ],
    [operationalAccounts],
  );

  const [name, setName] = useState('');
  const [limitCents, setLimitCents] = useState(0);
  const [closingDay, setClosingDay] = useState('25');
  const [dueDay, setDueDay] = useState('5');
  const [defaultAccountId, setDefaultAccountId] = useState(NONE_ACCOUNT_VALUE);
  const [visualTheme, setVisualTheme] = useState<CardVisualTheme | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [hasVersionConflict, setHasVersionConflict] = useState(false);
  const themeRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    deleteGuard.resetIdempotencyKey();
    if (!open) {
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setHasVersionConflict(false);
    setConfirmingDelete(false);

    if (card) {
      setName(card.name);
      setLimitCents(card.limitCents);
      setClosingDay(String(card.closingDay));
      setDueDay(String(card.dueDay));
      setDefaultAccountId(card.defaultAccountId ?? NONE_ACCOUNT_VALUE);
      setVisualTheme(card.visualTheme);
      return;
    }

    setName('');
    setLimitCents(0);
    setClosingDay('25');
    setDueDay('5');
    setDefaultAccountId(operationalAccounts[0]?.id ?? NONE_ACCOUNT_VALUE);
    setVisualTheme(null);
  }, [open, card, operationalAccounts, submitGuard, deleteGuard]);

  const resolvedPreviewTheme = resolveCardVisualTheme(name, visualTheme);

  function handleThemeRadioKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    const totalOptions = CARD_VISUAL_THEMES.length + 1;
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % totalOptions;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + totalOptions) % totalOptions;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = totalOptions - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    const nextTheme = nextIndex === 0 ? null : (CARD_VISUAL_THEMES[nextIndex - 1] ?? null);
    setVisualTheme(nextTheme);
    themeRadioRefs.current[nextIndex]?.focus();
  }

  const isSubmitting =
    createCard.isPending || updateCard.isPending || deleteCard.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    if (!isOnline) {
      setFormError(
        'Alterações estruturais de cartão exigem conexão ativa. Reconecte-se e tente novamente.',
      );
      return;
    }

    const nextErrors: Record<string, string> = {};
    const trimmedName = name.trim();
    const parsedClosing = Number.parseInt(closingDay, 10);
    const parsedDue = Number.parseInt(dueDay, 10);

    if (!trimmedName) {
      nextErrors.name = 'Informe o nome do cartão.';
    }
    if (!Number.isInteger(parsedClosing) || parsedClosing < 1 || parsedClosing > 31) {
      nextErrors.closingDay = 'Informe um dia entre 1 e 31.';
    }
    if (!Number.isInteger(parsedDue) || parsedDue < 1 || parsedDue > 31) {
      nextErrors.dueDay = 'Informe um dia entre 1 e 31.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setHasVersionConflict(false);

    const resolvedDefaultAccountId =
      defaultAccountId === NONE_ACCOUNT_VALUE ? null : defaultAccountId;

    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        if (card) {
          await updateCard.mutateAsync({
            id: card.id,
            input: {
              name: trimmedName,
              limitCents,
              closingDay: parsedClosing,
              dueDay: parsedDue,
              defaultAccountId: resolvedDefaultAccountId,
              visualTheme,
              expectedVersion: card.version,
            },
            idempotencyKey,
          });
          showToast({
            message: `Cartão "${trimmedName}" atualizado.`,
            variant: 'positive',
          });
          onSaved?.(card.id);
        } else {
          const result = await createCard.mutateAsync({
            input: {
              name: trimmedName,
              limitCents,
              closingDay: parsedClosing,
              dueDay: parsedDue,
              defaultAccountId: resolvedDefaultAccountId,
              visualTheme,
            },
            idempotencyKey,
          });
          const createdId =
            'card' in result && result.card ? result.card.id : undefined;
          showToast({
            message: `Cartão "${trimmedName}" cadastrado.`,
            variant: 'positive',
          });
          onSaved?.(createdId);
        }

        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          if (error.code === 'VERSION_CONFLICT') {
            setHasVersionConflict(true);
          }
          const mapped: Record<string, string> = {};
          for (const [key, messages] of Object.entries(error.fieldErrors)) {
            if (messages[0]) {
              mapped[key] = messages[0];
            }
          }
          if (Object.keys(mapped).length > 0) {
            setFieldErrors(mapped);
          }
          setFormError(error.message);
        } else {
          setFormError('Não foi possível salvar o cartão. Nenhum dado foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro exibido inline
    });
  }

  async function handleConfirmDelete() {
    if (!card || isSubmitting || deleteGuard.submittingRef.current) {
      return;
    }

    if (!isOnline) {
      setFormError(
        'Arquivar ou excluir cartões exige conexão ativa. Reconecte-se e tente novamente.',
      );
      return;
    }

    setFormError(null);
    setHasVersionConflict(false);

    await deleteGuard.runExclusive(async (idempotencyKey) => {
      try {
        const result = await deleteCard.mutateAsync({
          id: card.id,
          expectedVersion: card.version,
          idempotencyKey,
        });
        const wasArchived = 'archived' in result && Boolean(result.archived);
        showToast({
          message: wasArchived
            ? `Cartão "${card.name}" arquivado com histórico preservado.`
            : `Cartão "${card.name}" excluído.`,
          variant: 'positive',
        });
        onDeleted?.();
        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          if (error.code === 'VERSION_CONFLICT') {
            setHasVersionConflict(true);
          }
          setFormError(error.message);
        } else {
          setFormError('Não foi possível remover o cartão. Nenhum saldo foi alterado.');
        }
        throw error;
      }
    }).catch(() => {
      // Erro exibido inline
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={isEditing ? 'Configurar cartão' : 'Novo cartão de crédito'}
        description={
          isEditing && card
            ? `${card.name} · Fechamento dia ${card.closingDay} · Vencimento dia ${card.dueDay}`
            : 'Defina limite, fechamento e vencimento do cartão.'
        }
      >
        {!isOnline ? (
          <div
            role="status"
            className="rounded-control bg-semantic-warning-soft border border-semantic-warning-border px-3 py-2.5 text-xs font-medium text-semantic-warning mb-4"
          >
            Você está offline. Criar, editar ou arquivar cartões requer conexão com a internet.
          </div>
        ) : null}

        {formError ? (
          <div
            role="alert"
            className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-4 space-y-2"
          >
            <p>{formError}</p>
            {hasVersionConflict && onReloadConflict ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  onReloadConflict();
                  onOpenChange(false);
                }}
              >
                Manter versão do servidor
              </Button>
            ) : null}
          </div>
        ) : null}

        {confirmingDelete && card ? (
          <div className="space-y-4">
            <div className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border p-3.5 space-y-1.5">
              <p className="text-sm font-bold text-text-primary">
                Remover {card.name}?
              </p>
              <p className="text-xs text-text-secondary">
                Cartões com compras ou faturas registradas são arquivados preservando todo o histórico. Cartões sem movimentações são excluídos definitivamente. Segure o botão para confirmar.
              </p>
            </div>
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                disabled={isSubmitting}
                onClick={() => setConfirmingDelete(false)}
              >
                Cancelar
              </Button>
              <HoldToDeleteButton
                className="flex-1"
                disabled={!isOnline}
                submitting={deleteCard.isPending}
                submittingLabel="Removendo…"
                onConfirm={handleConfirmDelete}
              >
                Confirmar remoção
              </HoldToDeleteButton>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            <TextInput
              label="Nome do cartão"
              placeholder="Ex.: Nubank Ultravioleta, Itaú Black"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: '' }));
                }
              }}
              error={fieldErrors.name || undefined}
              disabled={isSubmitting}
              required
            />

            <div className="space-y-2.5" role="radiogroup" aria-label="Aparência">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-text-secondary">Aparência</span>
                <button
                  ref={(el) => {
                    themeRadioRefs.current[0] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={visualTheme === null}
                  aria-label="Automático"
                  tabIndex={visualTheme === null ? 0 : -1}
                  disabled={isSubmitting}
                  onClick={() => setVisualTheme(null)}
                  onKeyDown={(event) => handleThemeRadioKeyDown(event, 0)}
                  className={cn(
                    'pressable inline-flex items-center justify-center min-h-11 px-3.5 rounded-pill border text-xs font-semibold cursor-pointer',
                    visualTheme === null
                      ? 'bg-accent-interactive-soft border-accent-interactive text-text-primary ring-2 ring-accent-interactive/40'
                      : 'bg-surface-subtle border-border-hairline text-text-secondary hover:text-text-primary hover:border-border-strong',
                  )}
                >
                  Automático
                </button>
              </div>

              <div
                data-testid="card-theme-preview"
                data-card-theme={resolvedPreviewTheme}
                className="rounded-wallet border px-4 py-3 flex items-center justify-between gap-3 min-w-0"
              >
                <span className="text-sm font-bold text-text-primary truncate min-w-0">
                  {name.trim() || 'Novo cartão'}
                </span>
                <span className="card-theme-badge inline-flex items-center px-2 py-0.5 rounded-badge text-xs font-semibold text-text-secondary shrink-0">
                  {CARD_VISUAL_THEME_LABELS[resolvedPreviewTheme]}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2.5">
                {CARD_VISUAL_THEMES.map((theme, index) => {
                  const selected = visualTheme === theme;
                  const label = CARD_VISUAL_THEME_LABELS[theme];
                  return (
                    <button
                      key={theme}
                      ref={(el) => {
                        themeRadioRefs.current[index + 1] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={label}
                      tabIndex={selected ? 0 : -1}
                      data-card-theme-swatch={theme}
                      disabled={isSubmitting}
                      onClick={() => setVisualTheme(theme)}
                      onKeyDown={(event) => handleThemeRadioKeyDown(event, index + 1)}
                      className={cn(
                        'pressable relative flex items-center justify-center min-h-11 min-w-11 w-full rounded-control border cursor-pointer',
                        selected &&
                          'border-accent-interactive ring-2 ring-accent-interactive/40 outline-2 outline-offset-1 outline-accent-interactive',
                      )}
                    >
                      {selected ? (
                        <span className="card-theme-badge inline-flex items-center justify-center rounded-pill p-1">
                          <CheckIcon size={14} className="text-text-primary" />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <MoneyInput
              label="Limite total"
              valueCents={limitCents}
              onValueChange={(next) => {
                setLimitCents(next);
                if (fieldErrors.limitCents) {
                  setFieldErrors((prev) => ({ ...prev, limitCents: '' }));
                }
              }}
              error={fieldErrors.limitCents || undefined}
              disabled={isSubmitting}
            />

            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-3">
                <TextInput
                  label="Dia de fechamento"
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  placeholder="1 a 31"
                  value={closingDay}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, '').slice(0, 2);
                    setClosingDay(digits);
                    if (fieldErrors.closingDay) {
                      setFieldErrors((prev) => ({ ...prev, closingDay: '' }));
                    }
                  }}
                  error={fieldErrors.closingDay || undefined}
                  disabled={isSubmitting}
                  required
                />

                <TextInput
                  label="Dia de vencimento"
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  placeholder="1 a 31"
                  value={dueDay}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, '').slice(0, 2);
                    setDueDay(digits);
                    if (fieldErrors.dueDay) {
                      setFieldErrors((prev) => ({ ...prev, dueDay: '' }));
                    }
                  }}
                  error={fieldErrors.dueDay || undefined}
                  disabled={isSubmitting}
                  required
                />
              </div>
              <p className="text-xs text-text-muted">
                Em meses mais curtos, dias 29 a 31 ajustam automaticamente ao último dia do mês.
              </p>
            </div>

            <Select
              label="Conta padrão para pagamento"
              value={defaultAccountId}
              onValueChange={setDefaultAccountId}
              options={accountOptions}
              disabled={isSubmitting}
            />

            <div className="flex items-center gap-2.5 pt-2">
              {isEditing ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isSubmitting || !isOnline}
                  onClick={() => setConfirmingDelete(true)}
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

              <Button
                type="submit"
                variant="primary"
                className="flex-1"
                disabled={!isOnline}
                submitting={createCard.isPending || updateCard.isPending}
                submittingLabel="Salvando…"
              >
                Salvar
              </Button>
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

export interface InvoicePaymentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: InvoicePaymentType;
  cardName: string;
  defaultAccountId: string | null;
  invoice: InvoiceSummaryDto | null;
  items: readonly TransactionDto[];
  accounts: readonly AccountSummaryDto[];
  onSuccess?: () => void;
}

const PAYMENT_MODE_OPTIONS: readonly SegmentedControlOption<InvoicePaymentType>[] = [
  { value: 'full', label: 'Integral' },
  { value: 'specific_items', label: 'Por item' },
  { value: 'generic_partial', label: 'Valor livre' },
];

export function InvoicePaymentSheet({
  open,
  onOpenChange,
  initialMode = 'full',
  cardName,
  defaultAccountId,
  invoice,
  items,
  accounts,
  onSuccess,
}: InvoicePaymentSheetProps) {
  const { showToast } = useToast();
  const payInvoiceMutation = usePayInvoiceMutation();
  const submitGuard = useSubmissionGuard();

  const [mode, setMode] = useState<InvoicePaymentType>(initialMode);
  const [accountId, setAccountId] = useState('');
  const [paidDate, setPaidDate] = useState(() => getTodayInSaoPaulo());
  const [genericAmountCents, setGenericAmountCents] = useState(0);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(() => new Set());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const payableAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) =>
          acc.archivedAt === null &&
          (acc.role === 'operational' || acc.role === 'bills_pocket'),
      ),
    [accounts],
  );

  const accountOptions = useMemo(
    () =>
      payableAccounts.map((acc) => ({
        value: acc.id,
        label:
          acc.role === 'bills_pocket'
            ? `${acc.name} (Caixinha de Contas)`
            : acc.name,
      })),
    [payableAccounts],
  );

  const selectableItems = useMemo(
    () =>
      items.filter(
        (item) => item.kind === 'expense' && !item.invoicePaymentId,
      ),
    [items],
  );

  useEffect(() => {
    submitGuard.resetIdempotencyKey();
    if (!open || !invoice) {
      return;
    }

    setMode(initialMode);
    setPaidDate(getTodayInSaoPaulo());
    setGenericAmountCents(0);
    setSelectedItemIds(new Set());
    setErrorMessage(null);

    const billsPocket = payableAccounts.find((acc) => acc.role === 'bills_pocket');
    const cardDefault = defaultAccountId
      ? payableAccounts.find((acc) => acc.id === defaultAccountId)
      : null;
    const firstOperational = payableAccounts.find((acc) => acc.role === 'operational');

    if (invoice.reservedCents > 0 && billsPocket && initialMode === 'full') {
      setAccountId(billsPocket.id);
    } else {
      setAccountId(cardDefault?.id ?? firstOperational?.id ?? payableAccounts[0]?.id ?? '');
    }
  }, [open, invoice, initialMode, defaultAccountId, payableAccounts, submitGuard]);

  const selectedItemsTotalCents = useMemo(
    () =>
      selectableItems
        .filter((item) => selectedItemIds.has(item.id))
        .reduce((sum, item) => sum + item.amountCents, 0),
    [selectableItems, selectedItemIds],
  );

  if (!invoice || !invoice.id) {
    return null;
  }

  const activeInvoice = invoice;
  const activeInvoiceId = invoice.id;

  const selectedAccount = payableAccounts.find((acc) => acc.id === accountId) ?? null;
  const isSubmitting = payInvoiceMutation.isPending;

  function toggleItem(itemId: string) {
    setErrorMessage(null);
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    if (!accountId) {
      setErrorMessage('Selecione a conta pagadora.');
      return;
    }

    if (mode === 'generic_partial') {
      if (genericAmountCents <= 0) {
        setErrorMessage('Informe um valor maior que R$ 0,00.');
        return;
      }
      if (genericAmountCents > activeInvoice.remainingCents) {
        setErrorMessage(
          `O valor não pode ultrapassar o saldo restante (${formatCentsToBRL(activeInvoice.remainingCents)}).`,
        );
        return;
      }
    }

    if (mode === 'specific_items') {
      if (selectedItemIds.size === 0) {
        setErrorMessage('Selecione ao menos um item da fatura para quitar.');
        return;
      }
      if (selectedItemsTotalCents > activeInvoice.remainingCents) {
        setErrorMessage(
          `A soma dos itens selecionados (${formatCentsToBRL(selectedItemsTotalCents)}) excede o saldo restante (${formatCentsToBRL(activeInvoice.remainingCents)}).`,
        );
        return;
      }
    }

    setErrorMessage(null);

    await submitGuard.runExclusive(async (idempotencyKey) => {
      try {
        const paidAmountCents =
          mode === 'full'
            ? activeInvoice.remainingCents
            : mode === 'specific_items'
              ? selectedItemsTotalCents
              : genericAmountCents;

        await payInvoiceMutation.mutateAsync({
          invoiceId: activeInvoiceId,
          input: {
            paymentType: mode,
            accountId,
            paidDate,
            expectedVersion: activeInvoice.version ?? undefined,
            ...(mode === 'generic_partial'
              ? { amountCents: genericAmountCents }
              : {}),
            ...(mode === 'specific_items'
              ? { itemIds: Array.from(selectedItemIds) }
              : {}),
          },
          idempotencyKey,
        });

        const accountLabel = selectedAccount?.name ?? 'conta selecionada';
        showToast({
          message: `Fatura ${cardName} paga em ${accountLabel} · ${formatCentsToBRL(paidAmountCents)}`,
          variant: 'positive',
        });

        onSuccess?.();
        onOpenChange(false);
      } catch (error) {
        if (isApiClientError(error)) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage(
            'Não foi possível registrar o pagamento da fatura. Nenhum saldo foi alterado.',
          );
        }
        throw error;
      }
    }).catch(() => {
      // Erro exibido inline; chave de idempotência preservada
    });
  }

  const confirmLabel =
    mode === 'full'
      ? `Pagar ${formatCentsToBRL(activeInvoice.remainingCents)}`
      : mode === 'specific_items'
        ? selectedItemsTotalCents > 0
          ? `Pagar ${formatCentsToBRL(selectedItemsTotalCents)}`
          : 'Pagar itens'
        : genericAmountCents > 0
          ? `Pagar ${formatCentsToBRL(genericAmountCents)}`
          : 'Pagar parcial';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={mode === 'full' ? 'Pagar fatura' : 'Pagamento parcial da fatura'}
        description={`${cardName} · Saldo em aberto ${formatCentsToBRL(activeInvoice.remainingCents)}`}
      >
        <SegmentedControl
          label="Modo de pagamento da fatura"
          options={PAYMENT_MODE_OPTIONS}
          value={mode}
          onValueChange={(next) => {
            setMode(next);
            setErrorMessage(null);
          }}
          size="sm"
          fullWidth
          className="mb-4"
        />

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-4"
          >
            {errorMessage}
          </div>
        ) : null}

        <form onSubmit={handleConfirm} noValidate className="space-y-3.5">
          {mode === 'full' ? (
            <div className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">
                Saldo restante a pagar
              </span>
              <strong className="money-value text-lg font-extrabold text-text-primary">
                {formatCentsToBRL(activeInvoice.remainingCents)}
              </strong>
            </div>
          ) : null}

          {mode === 'generic_partial' ? (
            <MoneyInput
              label="Valor a pagar agora"
              valueCents={genericAmountCents}
              onValueChange={(next) => {
                setGenericAmountCents(next);
                setErrorMessage(null);
              }}
              disabled={isSubmitting}
              required
            />
          ) : null}

          {mode === 'specific_items' ? (
            <div className="space-y-2">
              {selectableItems.length === 0 ? (
                <p className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-3 text-xs text-text-secondary">
                  Todos os itens desta fatura já foram quitados individualmente.
                </p>
              ) : (
                <div className="rounded-control bg-surface-subtle border border-border-hairline divide-y divide-border-hairline max-h-56 overflow-y-auto">
                  {selectableItems.map((item) => {
                    const checked = selectedItemIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 min-h-11"
                      >
                        <div className="min-w-0 flex-1">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleItem(item.id)}
                            label={`${item.description} (${formatIsoDateShort(item.dueDate)})`}
                          />
                        </div>
                        <span className="money-value text-xs font-bold text-text-primary shrink-0">
                          {formatCentsToBRL(item.amountCents)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between text-xs px-1">
                <span className="text-text-secondary">Total dos itens marcados</span>
                <strong className="money-value text-sm font-bold text-text-primary">
                  {formatCentsToBRL(selectedItemsTotalCents)}
                </strong>
              </div>
            </div>
          ) : null}

          {activeInvoice.reservedCents > 0 ? (
            <div className="rounded-control bg-semantic-info-soft px-3 py-2.5 text-xs text-semantic-info">
              Esta fatura possui{' '}
              <strong className="money-value">
                {formatCentsToBRL(activeInvoice.reservedCents)}
              </strong>{' '}
              reservados na Caixinha de Contas.
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Conta pagadora"
              value={accountId}
              onValueChange={(next) => {
                setAccountId(next);
                setErrorMessage(null);
              }}
              options={accountOptions}
              placeholder={
                accountOptions.length === 0 ? 'Cadastre uma conta' : 'Selecionar conta'
              }
              disabled={isSubmitting || accountOptions.length === 0}
            />

            <TextInput
              label="Data do pagamento"
              type="date"
              value={paidDate}
              onChange={(event) => setPaidDate(event.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="flex gap-2.5 pt-2">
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
              disabled={accountOptions.length === 0}
              submitting={isSubmitting}
              submittingLabel="Pagando…"
            >
              {confirmLabel}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
