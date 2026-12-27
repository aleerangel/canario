import { useEffect, useState, type FormEvent } from 'react';
import type { CategoryDto } from '@domain/contracts/categories';
import {
  Button,
  Dialog,
  DialogContent,
  Select,
  Sheet,
  SheetContent,
  TextInput,
  TrashIcon,
} from '@web/components/ui';
import {
  useCreatePlanningCategoryMutation,
  useDeleteCategoryMutation,
  useUpdateCategoryMutation,
} from '@web/features/planning/use-planning';
import { isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

export interface CategorySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: CategoryDto | null;
  commercialEnabled: boolean;
}

const CATEGORY_TYPE_OPTIONS = [
  { value: 'expense', label: 'Saída (Despesa)' },
  { value: 'income', label: 'Entrada (Receita)' },
  { value: 'both', label: 'Entrada e Saída (Ambos)' },
];

const CATEGORY_SCOPE_OPTIONS = [
  { value: 'personal', label: 'Pessoal' },
  { value: 'business', label: 'Comercial' },
];

export function CategorySheet({
  open,
  onOpenChange,
  category,
  commercialEnabled,
}: CategorySheetProps) {
  const { showToast } = useToast();
  const createCategory = useCreatePlanningCategoryMutation();
  const updateCategory = useUpdateCategoryMutation();
  const deleteCategory = useDeleteCategoryMutation();

  const submitGuard = useSubmissionGuard();
  const archiveGuard = useSubmissionGuard();
  const deleteGuard = useSubmissionGuard();

  const isEditing = Boolean(category);
  const isArchived = Boolean(category?.archivedAt);

  const [name, setName] = useState('');
  const [type, setType] = useState<'income' | 'expense' | 'both'>('expense');
  const [scope, setScope] = useState<'personal' | 'business'>('personal');
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      submitGuard.resetIdempotencyKey();
      archiveGuard.resetIdempotencyKey();
      deleteGuard.resetIdempotencyKey();
      return;
    }

    submitGuard.resetIdempotencyKey();
    archiveGuard.resetIdempotencyKey();
    deleteGuard.resetIdempotencyKey();
    setNameError(null);
    setFormError(null);
    setDeleteConfirmOpen(false);

    if (category) {
      setName(category.name);
      setType(category.type);
      setScope(category.scope);
    } else {
      setName('');
      setType('expense');
      setScope('personal');
    }
  }, [open, category, submitGuard, archiveGuard, deleteGuard]);

  const isSubmitting =
    createCategory.isPending ||
    updateCategory.isPending ||
    deleteCategory.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || submitGuard.submittingRef.current) {
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Informe o nome da categoria.');
      return;
    }

    setNameError(null);
    setFormError(null);

    await submitGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          if (category) {
            await updateCategory.mutateAsync({
              id: category.id,
              input: {
                name: trimmedName,
                type,
                scope: commercialEnabled ? scope : category.scope,
                expectedVersion: category.version,
              },
              idempotencyKey,
            });
            showToast({
              message: `Categoria "${trimmedName}" atualizada.`,
              variant: 'positive',
            });
          } else {
            await createCategory.mutateAsync({
              input: {
                name: trimmedName,
                type,
                scope: commercialEnabled ? scope : 'personal',
              },
              idempotencyKey,
            });
            showToast({
              message: `Categoria "${trimmedName}" criada.`,
              variant: 'positive',
            });
          }
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
            const firstNameError = error.fieldErrors.name?.[0];
            if (firstNameError) {
              setNameError(firstNameError);
            }
            setFormError(error.message);
          } else {
            setFormError(
              'Não foi possível salvar a categoria. Nenhum dado foi alterado.',
            );
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro tratado inline
      });
  }

  async function handleToggleArchive() {
    if (!category || isSubmitting || archiveGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    await archiveGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          await updateCategory.mutateAsync({
            id: category.id,
            input: {
              archived: !isArchived,
              expectedVersion: category.version,
            },
            idempotencyKey,
          });
          showToast({
            message: isArchived
              ? `Categoria "${category.name}" restaurada.`
              : `Categoria "${category.name}" arquivada (histórico preservado).`,
            variant: 'positive',
          });
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError('Não foi possível alterar o status da categoria.');
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro tratado inline
      });
  }

  async function handleConfirmDelete() {
    if (!category || isSubmitting || deleteGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    await deleteGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          const result = await deleteCategory.mutateAsync({
            id: category.id,
            expectedVersion: category.version,
            idempotencyKey,
          });
          setDeleteConfirmOpen(false);
          showToast({
            message: result.archived
              ? `Categoria "${category.name}" arquivada para preservar lançamentos vinculados.`
              : `Categoria "${category.name}" excluída.`,
            variant: 'positive',
          });
          onOpenChange(false);
        } catch (error) {
          setDeleteConfirmOpen(false);
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError('Não foi possível excluir a categoria.');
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
          title={isEditing ? 'Editar categoria' : 'Nova categoria'}
          description={
            isEditing
              ? 'Categorias podem aceitar entradas, saídas ou ambos.'
              : 'Organize entradas e saídas pessoais ou comerciais.'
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
            <TextInput
              label="Nome"
              placeholder="Ex.: Alimentação, Educação, Equipamentos…"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError(null);
              }}
              error={nameError ?? undefined}
              disabled={isSubmitting}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Aceita em"
                value={type}
                onValueChange={(val) =>
                  setType(val as 'income' | 'expense' | 'both')
                }
                options={CATEGORY_TYPE_OPTIONS}
                disabled={isSubmitting}
              />

              {commercialEnabled ? (
                <Select
                  label="Escopo"
                  value={scope}
                  onValueChange={(val) =>
                    setScope(val as 'personal' | 'business')
                  }
                  options={CATEGORY_SCOPE_OPTIONS}
                  disabled={isSubmitting}
                />
              ) : null}
            </div>

            {isEditing ? (
              <div className="flex gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1 min-h-11"
                  disabled={isSubmitting}
                  onClick={() => {
                    void handleToggleArchive();
                  }}
                >
                  {isArchived ? 'Restaurar categoria' : 'Arquivar categoria'}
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
                submitting={createCategory.isPending || updateCategory.isPending}
                submittingLabel="Salvando…"
              >
                {isEditing ? 'Salvar' : 'Criar'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent
          title="Excluir categoria?"
          description="Se houver lançamentos ou orçamentos vinculados, a categoria será arquivada automaticamente para preservar seu histórico."
        >
          <div className="flex gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1 min-h-11"
              disabled={deleteCategory.isPending}
              onClick={() => setDeleteConfirmOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="flex-1 min-h-11"
              submitting={deleteCategory.isPending}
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
