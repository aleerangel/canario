import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { CreditCardSummaryDto } from '@domain/contracts/cards';
import type { CategoryDto } from '@domain/contracts/categories';
import type { RecurrenceDto } from '@domain/contracts/planning';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { getTodayInSaoPaulo } from '@domain/date';
import {
  Button,
  Dialog,
  DialogContent,
  MoneyInput,
  SegmentedControl,
  Select,
  Sheet,
  SheetContent,
  TextInput,
  TrashIcon,
  type SegmentedControlOption,
} from '@web/components/ui';
import {
  useCreateRecurrenceMutation,
  useDeleteRecurrenceMutation,
  useUpdateRecurrenceMutation,
} from '@web/features/planning/use-planning';
import { isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

export interface RecurrenceSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recurrence: RecurrenceDto | null;
  accounts: readonly AccountSummaryDto[];
  cards: readonly CreditCardSummaryDto[];
  categories: readonly CategoryDto[];
  commercialEnabled: boolean;
  onOpenAllocationRules?: (recurrence: RecurrenceDto) => void;
  onOpenApplyAllocations?: (recurrence: RecurrenceDto) => void;
}

const KIND_OPTIONS: readonly SegmentedControlOption<'expense' | 'income'>[] = [
  { value: 'expense', label: 'Despesa fixa' },
  { value: 'income', label: 'Entrada recorrente' },
];

const PAYMENT_TARGET_OPTIONS: readonly SegmentedControlOption<'account' | 'card'>[] = [
  { value: 'account', label: 'Conta' },
  { value: 'card', label: 'Cartão' },
];

const FREQUENCY_OPTIONS = [
  { value: 'monthly', label: 'Mensal' },
  { value: 'yearly', label: 'Anual' },
];

const SCOPE_OPTIONS = [
  { value: 'personal', label: 'Pessoal' },
  { value: 'business', label: 'Comercial' },
];

const NONE_CATEGORY_VALUE = '__none__';

export function RecurrenceSheet({
  open,
  onOpenChange,
  recurrence,
  accounts,
  cards,
  categories,
  commercialEnabled,
  onOpenAllocationRules,
  onOpenApplyAllocations,
}: RecurrenceSheetProps) {
  const { showToast } = useToast();
  const createRecurrence = useCreateRecurrenceMutation();
  const updateRecurrence = useUpdateRecurrenceMutation();
  const deleteRecurrence = useDeleteRecurrenceMutation();

  const submitGuard = useSubmissionGuard();
  const pauseGuard = useSubmissionGuard();
  const deleteGuard = useSubmissionGuard();

  const isEditing = Boolean(recurrence);

  const activeAccounts = useMemo(
    () => accounts.filter((acc) => acc.archivedAt === null),
    [accounts],
  );
  const activeCards = useMemo(
    () => cards.filter((card) => card.archivedAt === null),
    [cards],
  );

  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [targetType, setTargetType] = useState<'account' | 'card'>('account');
  const [description, setDescription] = useState('');
  const [amountCents, setAmountCents] = useState(0);
  const [frequency, setFrequency] = useState<'monthly' | 'yearly'>('monthly');
  const [expectedDay, setExpectedDay] = useState('5');
  const [pessimisticDay, setPessimisticDay] = useState('');
  const [startDate, setStartDate] = useState(() => getTodayInSaoPaulo());
  const [accountId, setAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [categoryId, setCategoryId] = useState(NONE_CATEGORY_VALUE);
  const [scope, setScope] = useState<'personal' | 'business'>('personal');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      submitGuard.resetIdempotencyKey();
      pauseGuard.resetIdempotencyKey();
      deleteGuard.resetIdempotencyKey();
      return;
    }

    submitGuard.resetIdempotencyKey();
    pauseGuard.resetIdempotencyKey();
    deleteGuard.resetIdempotencyKey();
    setFieldErrors({});
    setFormError(null);
    setDeleteConfirmOpen(false);

    const defaultAccount =
      activeAccounts.find((a) => a.role === 'operational')?.id ??
      activeAccounts[0]?.id ??
      '';
    const defaultCard = activeCards[0]?.id ?? '';

    if (recurrence) {
      setKind(recurrence.kind);
      setTargetType(recurrence.creditCardId ? 'card' : 'account');
      setDescription(recurrence.description);
      setAmountCents(recurrence.amountCents);
      setFrequency(recurrence.frequency);
      setExpectedDay(String(recurrence.expectedDay));
      setPessimisticDay(
        recurrence.pessimisticDay !== null ? String(recurrence.pessimisticDay) : '',
      );
      setStartDate(recurrence.startDate);
      setAccountId(recurrence.accountId ?? defaultAccount);
      setCreditCardId(recurrence.creditCardId ?? defaultCard);
      setCategoryId(recurrence.categoryId ?? NONE_CATEGORY_VALUE);
      setScope(recurrence.scope);
    } else {
      setKind('expense');
      setTargetType('account');
      setDescription('');
      setAmountCents(0);
      setFrequency('monthly');
      setExpectedDay('5');
      setPessimisticDay('');
      setStartDate(getTodayInSaoPaulo());
      setAccountId(defaultAccount);
      setCreditCardId(defaultCard);
      setCategoryId(NONE_CATEGORY_VALUE);
      setScope('personal');
    }
  }, [open, recurrence, activeAccounts, activeCards, submitGuard, pauseGuard, deleteGuard]);

  const compatibleCategories = useMemo(() => {
    return categories
      .filter((c) => c.archivedAt === null)
      .filter((c) => {
        if (!commercialEnabled && c.scope === 'business') {
          return false;
        }
        return kind === 'income'
          ? c.type === 'income' || c.type === 'both'
          : c.type === 'expense' || c.type === 'both';
      });
  }, [categories, commercialEnabled, kind]);

  const canChooseCard = kind === 'expense' && activeCards.length > 0;
  const usesCard = kind === 'expense' && targetType === 'card' && activeCards.length > 0;

  const isSubmitting =
    createRecurrence.isPending ||
    updateRecurrence.isPending ||
    deleteRecurrence.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    const nextErrors: Record<string, string> = {};
    const trimmedDescription = description.trim();
    const parsedDay = Number.parseInt(expectedDay, 10);
    const parsedPessDay =
      kind === 'income' && pessimisticDay.trim().length > 0
        ? Number.parseInt(pessimisticDay, 10)
        : null;

    if (!trimmedDescription) {
      nextErrors.description = 'Informe a descrição da recorrência.';
    }
    if (amountCents <= 0) {
      nextErrors.amountCents = 'Informe um valor maior que R$ 0,00.';
    }
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      nextErrors.expectedDay = 'Informe um dia válido entre 1 e 31.';
    }
    if (
      parsedPessDay !== null &&
      (!Number.isInteger(parsedPessDay) || parsedPessDay < 1 || parsedPessDay > 31)
    ) {
      nextErrors.pessimisticDay = 'Informe um dia pessimista entre 1 e 31.';
    }
    if (usesCard) {
      if (!creditCardId) {
        nextErrors.creditCardId = 'Selecione um cartão de crédito.';
      }
    } else if (!accountId) {
      nextErrors.accountId = 'Selecione uma conta.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setFormError(null);

    await submitGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          if (recurrence) {
            await updateRecurrence.mutateAsync({
              id: recurrence.id,
              input: {
                description: trimmedDescription,
                amountCents,
                frequency,
                expectedDay: parsedDay,
                pessimisticDay: kind === 'income' ? parsedPessDay : null,
                startDate,
                scope: commercialEnabled ? scope : recurrence.scope,
                accountId: usesCard ? null : accountId,
                creditCardId: usesCard ? creditCardId : null,
                categoryId: categoryId === NONE_CATEGORY_VALUE ? null : categoryId,
                expectedVersion: recurrence.version,
              },
              idempotencyKey,
            });
            showToast({
              message: `"${trimmedDescription}" atualizada (lançamentos já pagos preservados).`,
              variant: 'positive',
            });
          } else {
            await createRecurrence.mutateAsync({
              input: {
                kind,
                scope: commercialEnabled ? scope : 'personal',
                description: trimmedDescription,
                amountCents,
                frequency,
                expectedDay: parsedDay,
                pessimisticDay: kind === 'income' ? parsedPessDay : null,
                startDate,
                accountId: usesCard ? null : accountId,
                creditCardId: usesCard ? creditCardId : null,
                categoryId: categoryId === NONE_CATEGORY_VALUE ? null : categoryId,
                active: true,
                allocationRules: [],
              },
              idempotencyKey,
            });
            showToast({
              message: `Recorrência "${trimmedDescription}" criada.`,
              variant: 'positive',
            });
          }
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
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
            setFormError(
              'Não foi possível salvar a recorrência. Nenhum dado foi alterado.',
            );
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro tratado inline
      });
  }

  async function handleTogglePause() {
    if (!recurrence || isSubmitting || pauseGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    await pauseGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          const nextActive = !recurrence.active;
          await updateRecurrence.mutateAsync({
            id: recurrence.id,
            input: {
              active: nextActive,
              expectedVersion: recurrence.version,
            },
            idempotencyKey,
          });
          showToast({
            message: nextActive
              ? `"${recurrence.description}" retomada.`
              : `"${recurrence.description}" pausada (lançamentos já pagos preservados).`,
            variant: 'positive',
          });
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError('Não foi possível alterar o status da recorrência.');
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro tratado inline
      });
  }

  async function handleConfirmDelete() {
    if (!recurrence || isSubmitting || deleteGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    await deleteGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          await deleteRecurrence.mutateAsync({
            id: recurrence.id,
            expectedVersion: recurrence.version,
            idempotencyKey,
          });
          setDeleteConfirmOpen(false);
          showToast({
            message: `"${recurrence.description}" excluída (lançamentos já pagos mantidos).`,
            variant: 'positive',
          });
          onOpenChange(false);
        } catch (error) {
          setDeleteConfirmOpen(false);
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError('Não foi possível excluir a recorrência.');
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro tratado inline
      });
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          title={isEditing ? 'Editar recorrência' : 'Nova recorrência'}
          description={
            isEditing
              ? 'Materialização automática para os próximos 60 dias.'
              : 'Cadastre entradas recorrentes ou despesas fixas.'
          }
        >
          {!isEditing ? (
            <SegmentedControl
              label="Tipo de recorrência"
              options={KIND_OPTIONS}
              value={kind}
              onValueChange={(next) => {
                setKind(next);
                if (next === 'income') {
                  setTargetType('account');
                }
                setFieldErrors({});
                setFormError(null);
              }}
              size="sm"
              fullWidth
              className="mb-4"
            />
          ) : (
            <div className="rounded-control bg-semantic-info-soft px-3 py-2.5 text-xs text-semantic-info mb-4">
              Alterações, pausa ou exclusão afetam apenas os próximos vencimentos pendentes —{' '}
              <strong>lançamentos já pagos são preservados</strong>.
            </div>
          )}

          {formError ? (
            <div
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-4"
            >
              {formError}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            <TextInput
              label="Descrição"
              placeholder={
                kind === 'income'
                  ? 'Ex.: Salário Mensal, Pró-labore…'
                  : 'Ex.: Aluguel, Condomínio, Internet…'
              }
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                if (fieldErrors.description) {
                  setFieldErrors((prev) => ({ ...prev, description: '' }));
                }
              }}
              error={fieldErrors.description || undefined}
              disabled={isSubmitting}
              required
            />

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
              disabled={isSubmitting}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Frequência"
                value={frequency}
                onValueChange={(val) => setFrequency(val as 'monthly' | 'yearly')}
                options={FREQUENCY_OPTIONS}
                disabled={isSubmitting}
              />

              <TextInput
                label="Dia previsto"
                type="text"
                inputMode="numeric"
                value={expectedDay}
                onChange={(event) => {
                  setExpectedDay(event.target.value.replace(/[^\d]/g, '').slice(0, 2));
                  if (fieldErrors.expectedDay) {
                    setFieldErrors((prev) => ({ ...prev, expectedDay: '' }));
                  }
                }}
                error={fieldErrors.expectedDay || undefined}
                disabled={isSubmitting}
                required
              />
            </div>

            {kind === 'income' ? (
              <TextInput
                label="Dia pessimista (opcional)"
                type="text"
                inputMode="numeric"
                placeholder="Ex.: 7"
                value={pessimisticDay}
                onChange={(event) => {
                  setPessimisticDay(event.target.value.replace(/[^\d]/g, '').slice(0, 2));
                  if (fieldErrors.pessimisticDay) {
                    setFieldErrors((prev) => ({ ...prev, pessimisticDay: '' }));
                  }
                }}
                hint="Usado no cálculo conservador do Livre para gastar caso esta entrada atrase."
                error={fieldErrors.pessimisticDay || undefined}
                disabled={isSubmitting}
              />
            ) : null}

            {canChooseCard ? (
              <SegmentedControl
                label="Forma de pagamento da despesa fixa"
                options={PAYMENT_TARGET_OPTIONS}
                value={targetType}
                onValueChange={(val) => setTargetType(val)}
                size="sm"
                fullWidth
              />
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {usesCard ? (
                <Select
                  label="Cartão de crédito"
                  value={creditCardId}
                  onValueChange={setCreditCardId}
                  options={activeCards.map((card) => ({
                    value: card.id,
                    label: card.name,
                  }))}
                  placeholder="Selecionar cartão"
                  error={fieldErrors.creditCardId || undefined}
                  disabled={isSubmitting}
                />
              ) : (
                <Select
                  label="Conta"
                  value={accountId}
                  onValueChange={setAccountId}
                  options={activeAccounts.map((acc) => ({
                    value: acc.id,
                    label: acc.name,
                  }))}
                  placeholder={
                    activeAccounts.length === 0
                      ? 'Cadastre uma conta'
                      : 'Selecionar conta'
                  }
                  error={fieldErrors.accountId || undefined}
                  disabled={isSubmitting || activeAccounts.length === 0}
                />
              )}

              <Select
                label="Categoria"
                value={categoryId}
                onValueChange={setCategoryId}
                options={[
                  { value: NONE_CATEGORY_VALUE, label: 'Sem categoria' },
                  ...compatibleCategories.map((cat) => ({
                    value: cat.id,
                    label: cat.name,
                  })),
                ]}
                disabled={isSubmitting}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                label="Data de início"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                disabled={isSubmitting}
              />

              {commercialEnabled ? (
                <Select
                  label="Escopo"
                  value={scope}
                  onValueChange={(val) => setScope(val as 'personal' | 'business')}
                  options={SCOPE_OPTIONS}
                  disabled={isSubmitting}
                />
              ) : null}
            </div>

            {isEditing && recurrence ? (
              <div className="space-y-2 pt-1">
                {recurrence.kind === 'income' ? (
                  <div className="flex flex-wrap gap-2">
                    {onOpenAllocationRules ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="flex-1 min-h-11"
                        disabled={isSubmitting}
                        onClick={() => {
                          onOpenChange(false);
                          onOpenAllocationRules(recurrence);
                        }}
                      >
                        Regras de distribuição
                      </Button>
                    ) : null}
                    {recurrence.allocationRules.length > 0 &&
                    onOpenApplyAllocations ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="flex-1 min-h-11"
                        disabled={isSubmitting}
                        onClick={() => {
                          onOpenChange(false);
                          onOpenApplyAllocations(recurrence);
                        }}
                      >
                        Distribuir agora
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="flex-1 min-h-11"
                    disabled={isSubmitting}
                    onClick={() => {
                      void handleTogglePause();
                    }}
                  >
                    {recurrence.active ? 'Pausar recorrência' : 'Retomar recorrência'}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-11 px-3.5"
                    disabled={isSubmitting}
                    onClick={() => setDeleteConfirmOpen(true)}
                  >
                    <TrashIcon size={15} />
                    <span>Excluir</span>
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex gap-2.5 pt-2">
              <Button
                type="button"
                variant="secondary"
                className="flex-1 min-h-11"
                disabled={isSubmitting}
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                className="flex-1 min-h-11"
                submitting={createRecurrence.isPending || updateRecurrence.isPending}
                submittingLabel="Salvando…"
              >
                Salvar
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent
          title="Excluir recorrência?"
          description="Apenas ocorrências futuras pendentes serão removidas. Todos os lançamentos já pagos permanecem intactos no extrato."
        >
          <div className="flex gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1 min-h-11"
              disabled={deleteRecurrence.isPending}
              onClick={() => setDeleteConfirmOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="flex-1 min-h-11"
              submitting={deleteRecurrence.isPending}
              submittingLabel="Excluindo…"
              onClick={() => {
                void handleConfirmDelete();
              }}
            >
              Confirmar exclusão
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
