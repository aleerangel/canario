import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { CategoryDto } from '@domain/contracts/categories';
import type { BudgetWithProgressDto } from '@domain/contracts/planning';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { MAX_PERCENT_BPS, type BudgetKind, type BudgetMode, type BudgetScope } from '@domain/planning';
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
  TrashIcon,
  formatCentsToBRL,
  type SegmentedControlOption,
} from '@web/components/ui';
import {
  useCreateBudgetMutation,
  useDeleteBudgetMutation,
  useUpdateBudgetMutation,
} from '@web/features/planning/use-planning';
import { isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

export interface BudgetSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialKind: BudgetKind;
  budget: BudgetWithProgressDto | null;
  categories: readonly CategoryDto[];
  accounts: readonly AccountSummaryDto[];
  expectedIncomeByScope: {
    all: number;
    personal: number;
    business: number;
  };
  commercialEnabled: boolean;
}

const KIND_OPTIONS: readonly SegmentedControlOption<BudgetKind>[] = [
  { value: 'expense_cap', label: 'Teto de despesa' },
  { value: 'savings_goal', label: 'Meta de aporte' },
];

const MODE_OPTIONS: readonly SegmentedControlOption<BudgetMode>[] = [
  { value: 'fixed_cents', label: 'Valor fixo (R$)' },
  { value: 'percent_of_expected_income', label: '% da receita' },
];

const SCOPE_OPTIONS = [
  { value: 'all', label: 'Todos os escopos' },
  { value: 'personal', label: 'Pessoal' },
  { value: 'business', label: 'Comercial' },
];

const ALL_TARGET_VALUE = '__all__';

export function BudgetSheet({
  open,
  onOpenChange,
  initialKind,
  budget,
  categories,
  accounts,
  expectedIncomeByScope,
  commercialEnabled,
}: BudgetSheetProps) {
  const { showToast } = useToast();
  const createBudget = useCreateBudgetMutation();
  const updateBudget = useUpdateBudgetMutation();
  const deleteBudget = useDeleteBudgetMutation();

  const submitGuard = useSubmissionGuard();
  const deleteGuard = useSubmissionGuard();

  const isEditing = Boolean(budget);
  const [selectedKind, setSelectedKind] = useState<BudgetKind>(
    budget?.budgetKind ?? initialKind,
  );
  const budgetKind: BudgetKind = budget ? budget.budgetKind : selectedKind;

  const expenseCategories = useMemo(
    () =>
      categories
        .filter((cat) => cat.archivedAt === null)
        .filter((cat) => cat.type === 'expense' || cat.type === 'both')
        .filter((cat) => commercialEnabled || cat.scope !== 'business'),
    [categories, commercialEnabled],
  );

  const savingsAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) =>
          acc.archivedAt === null &&
          (acc.role === 'goal_pocket' || acc.role === 'emergency_reserve'),
      ),
    [accounts],
  );

  const [scope, setScope] = useState<BudgetScope>('all');
  const [categoryId, setCategoryId] = useState<string>(ALL_TARGET_VALUE);
  const [targetAccountId, setTargetAccountId] = useState<string>(ALL_TARGET_VALUE);
  const [mode, setMode] = useState<BudgetMode>('fixed_cents');
  const [amountCents, setAmountCents] = useState(0);
  const [percentText, setPercentText] = useState('10');
  const [percentTouched, setPercentTouched] = useState(false);
  const [valueError, setValueError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      submitGuard.resetIdempotencyKey();
      deleteGuard.resetIdempotencyKey();
      return;
    }

    submitGuard.resetIdempotencyKey();
    deleteGuard.resetIdempotencyKey();
    setValueError(null);
    setFormError(null);
    setDeleteConfirmOpen(false);
    setPercentTouched(false);

    if (budget) {
      setSelectedKind(budget.budgetKind);
      setScope(budget.scope);
      setCategoryId(budget.categoryId ?? ALL_TARGET_VALUE);
      setTargetAccountId(budget.targetAccountId ?? ALL_TARGET_VALUE);
      setMode(budget.mode);
      if (budget.mode === 'fixed_cents') {
        setAmountCents(budget.targetValue);
        setPercentText('10');
      } else {
        setAmountCents(0);
        setPercentText(String(Number((budget.targetValue / 100).toFixed(2))));
      }
    } else {
      setSelectedKind(initialKind);
      setScope('all');
      setCategoryId(expenseCategories[0]?.id ?? ALL_TARGET_VALUE);
      setTargetAccountId(ALL_TARGET_VALUE);
      setMode('fixed_cents');
      setAmountCents(0);
      setPercentText(initialKind === 'savings_goal' ? '15' : '10');
    }
  }, [open, budget, initialKind, expenseCategories, submitGuard, deleteGuard]);

  function handleKindChange(nextKind: BudgetKind) {
    setSelectedKind(nextKind);
    setValueError(null);
    setFormError(null);
    if (!percentTouched) {
      setPercentText(nextKind === 'savings_goal' ? '15' : '10');
    }
  }

  const effectiveScope: BudgetScope = commercialEnabled ? scope : 'all';
  const expectedIncomeCents = expectedIncomeByScope[effectiveScope] ?? 0;

  const parsedPercent = Number(percentText.replace(',', '.'));
  const previewCents =
    mode === 'percent_of_expected_income' &&
    Number.isFinite(parsedPercent) &&
    parsedPercent > 0
      ? Math.round((expectedIncomeCents * Math.round(parsedPercent * 100)) / MAX_PERCENT_BPS)
      : 0;

  const isSubmitting =
    createBudget.isPending || updateBudget.isPending || deleteBudget.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    let resolvedTargetValue = 0;
    if (mode === 'fixed_cents') {
      if (amountCents <= 0) {
        setValueError('Informe um valor maior que R$ 0,00.');
        return;
      }
      resolvedTargetValue = amountCents;
    } else {
      if (!Number.isFinite(parsedPercent) || parsedPercent <= 0 || parsedPercent > 100) {
        setValueError('Informe um percentual válido entre 1% e 100%.');
        return;
      }
      resolvedTargetValue = Math.round(parsedPercent * 100);
    }

    setValueError(null);
    setFormError(null);

    await submitGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          if (budget) {
            await updateBudget.mutateAsync({
              id: budget.id,
              input: {
                scope: effectiveScope,
                categoryId:
                  budgetKind === 'expense_cap'
                    ? categoryId === ALL_TARGET_VALUE
                      ? null
                      : categoryId
                    : undefined,
                targetAccountId:
                  budgetKind === 'savings_goal'
                    ? targetAccountId === ALL_TARGET_VALUE
                      ? null
                      : targetAccountId
                    : undefined,
                mode,
                targetValue: resolvedTargetValue,
                expectedVersion: budget.version,
              },
              idempotencyKey,
            });
            showToast({
              message:
                budgetKind === 'expense_cap'
                  ? 'Teto de despesa atualizado.'
                  : 'Meta de dinheiro guardado atualizada.',
              variant: 'positive',
            });
          } else {
            await createBudget.mutateAsync({
              input: {
                budgetKind,
                scope: effectiveScope,
                categoryId:
                  budgetKind === 'expense_cap' && categoryId !== ALL_TARGET_VALUE
                    ? categoryId
                    : null,
                targetAccountId:
                  budgetKind === 'savings_goal' && targetAccountId !== ALL_TARGET_VALUE
                    ? targetAccountId
                    : null,
                mode,
                targetValue: resolvedTargetValue,
                active: true,
              },
              idempotencyKey,
            });
            showToast({
              message:
                budgetKind === 'expense_cap'
                  ? 'Teto de despesa criado.'
                  : 'Meta de dinheiro guardado criada.',
              variant: 'positive',
            });
          }
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError(
              'Não foi possível salvar a regra de orçamento. Nenhum dado foi alterado.',
            );
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro tratado inline
      });
  }

  async function handleConfirmDelete() {
    if (!budget || isSubmitting || deleteGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    await deleteGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          await deleteBudget.mutateAsync({
            id: budget.id,
            expectedVersion: budget.version,
            idempotencyKey,
          });
          setDeleteConfirmOpen(false);
          showToast({
            message:
              budget.budgetKind === 'expense_cap'
                ? 'Teto de despesa removido.'
                : 'Meta de dinheiro guardado removida.',
            variant: 'positive',
          });
          onOpenChange(false);
        } catch (error) {
          setDeleteConfirmOpen(false);
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError('Não foi possível excluir a regra de orçamento.');
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro tratado inline
      });
  }

  const title =
    budgetKind === 'expense_cap'
      ? isEditing
        ? 'Editar teto de despesa'
        : 'Novo teto de despesa'
      : isEditing
        ? 'Editar meta de dinheiro guardado'
        : 'Nova meta de dinheiro guardado';

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          title={title}
          description={
            budgetKind === 'expense_cap'
              ? 'Defina um limite mensal fixo ou percentual da receita prevista.'
              : 'Acompanhe seus aportes mensais em caixinhas de meta e reserva.'
          }
        >
          {formError ? (
            <div
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger mb-4"
            >
              {formError}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {!isEditing ? (
              <SegmentedControl
                label="Tipo de orçamento"
                options={KIND_OPTIONS}
                value={selectedKind}
                onValueChange={handleKindChange}
                disabled={isSubmitting}
                fullWidth
              />
            ) : null}

            {budgetKind === 'expense_cap' ? (
              <Select
                label="Categoria"
                value={categoryId}
                onValueChange={setCategoryId}
                options={[
                  { value: ALL_TARGET_VALUE, label: 'Todas as despesas' },
                  ...expenseCategories.map((cat) => ({
                    value: cat.id,
                    label: cat.name,
                  })),
                ]}
                disabled={isSubmitting}
              />
            ) : (
              <Select
                label="Caixinha alvo"
                value={targetAccountId}
                onValueChange={setTargetAccountId}
                options={[
                  { value: ALL_TARGET_VALUE, label: 'Aportes mensais em caixinhas (todas)' },
                  ...savingsAccounts.map((acc) => ({
                    value: acc.id,
                    label: acc.name,
                  })),
                ]}
                disabled={isSubmitting}
              />
            )}

            {commercialEnabled ? (
              <Select
                label="Escopo"
                value={scope}
                onValueChange={(val) => setScope(val as BudgetScope)}
                options={SCOPE_OPTIONS}
                disabled={isSubmitting}
              />
            ) : null}

            <SegmentedControl
              label="Modo de cálculo"
              options={MODE_OPTIONS}
              value={mode}
              onValueChange={(val) => {
                setMode(val);
                setValueError(null);
              }}
              size="sm"
              fullWidth
            />

            {mode === 'fixed_cents' ? (
              <MoneyInput
                label={budgetKind === 'expense_cap' ? 'Limite mensal' : 'Meta mensal'}
                valueCents={amountCents}
                onValueChange={(next) => {
                  setAmountCents(next);
                  if (valueError) setValueError(null);
                }}
                error={valueError ?? undefined}
                disabled={isSubmitting}
                required
              />
            ) : (
              <div className="space-y-1.5">
                <TextInput
                  label="Percentual da receita prevista (%)"
                  type="text"
                  inputMode="decimal"
                  value={percentText}
                  onChange={(event) => {
                    setPercentTouched(true);
                    setPercentText(event.target.value);
                    if (valueError) setValueError(null);
                  }}
                  error={valueError ?? undefined}
                  disabled={isSubmitting}
                  required
                />
                <p className="money-value text-xs font-semibold text-semantic-positive">
                  Equivale a {formatCentsToBRL(previewCents)} neste mês
                </p>
              </div>
            )}

            {isEditing ? (
              <div className="pt-1">
                <Button
                  type="button"
                  variant="destructive"
                  className="w-full min-h-11"
                  disabled={isSubmitting}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <TrashIcon size={15} />
                  <span>
                    {budgetKind === 'expense_cap' ? 'Excluir teto' : 'Excluir meta'}
                  </span>
                </Button>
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
                submitting={createBudget.isPending || updateBudget.isPending}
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
          title={
            budgetKind === 'expense_cap'
              ? 'Excluir teto de despesa?'
              : 'Excluir meta de dinheiro guardado?'
          }
          description="Nenhum lançamento ou saldo será alterado. Você pode recriar esta regra a qualquer momento. Segure o botão para confirmar."
        >
          <div className="flex gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1 min-h-11"
              disabled={deleteBudget.isPending}
              onClick={() => setDeleteConfirmOpen(false)}
            >
              Cancelar
            </Button>
            <HoldToDeleteButton
              className="flex-1 min-h-11"
              submitting={deleteBudget.isPending}
              submittingLabel="Excluindo…"
              onConfirm={handleConfirmDelete}
            >
              Confirmar exclusão
            </HoldToDeleteButton>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
