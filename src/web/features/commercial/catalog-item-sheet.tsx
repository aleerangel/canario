import { useEffect, useRef, useState } from 'react';
import type { CatalogItemType } from '@domain/commercial';
import type { CatalogItemDto } from '@domain/contracts/commercial';
import {
  Button,
  MoneyInput,
  SegmentedControl,
  Sheet,
  SheetContent,
  TextInput,
  type SegmentedControlOption,
} from '@web/components/ui';
import {
  useCreateCatalogItemMutation,
  useDeleteCatalogItemMutation,
  useUpdateCatalogItemMutation,
} from '@web/features/commercial/use-commercial';
import { generateIdempotencyKey, isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';

export interface CatalogItemSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: CatalogItemDto | null;
}

const ITEM_TYPE_OPTIONS: readonly SegmentedControlOption<CatalogItemType>[] = [
  { value: 'service', label: 'Serviço' },
  { value: 'product', label: 'Produto' },
];

export function CatalogItemSheet({
  open,
  onOpenChange,
  item,
}: CatalogItemSheetProps) {
  const { showToast } = useToast();
  const createMutation = useCreateCatalogItemMutation();
  const updateMutation = useUpdateCatalogItemMutation();
  const deleteMutation = useDeleteCatalogItemMutation();

  const [name, setName] = useState('');
  const [itemType, setItemType] = useState<CatalogItemType>('service');
  const [defaultPriceCents, setDefaultPriceCents] = useState(0);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setName(item?.name ?? '');
    setItemType(item?.itemType ?? 'service');
    setDefaultPriceCents(item?.defaultPriceCents ?? 0);
    setNameError(undefined);
    setSubmitError(undefined);
    setConfirmArchive(false);
    idempotencyKeyRef.current = null;
  }, [open, item]);

  const isSubmitting =
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNameError(undefined);
    setSubmitError(undefined);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Informe o nome do produto ou serviço.');
      return;
    }

    const key = idempotencyKeyRef.current ?? generateIdempotencyKey();
    idempotencyKeyRef.current = key;

    try {
      if (item) {
        await updateMutation.mutateAsync({
          id: item.id,
          input: {
            expectedVersion: item.version,
            name: trimmedName,
            itemType,
            defaultPriceCents,
          },
          idempotencyKey: key,
        });
        showToast({
          message: `"${trimmedName}" atualizado no catálogo.`,
          variant: 'positive',
        });
      } else {
        await createMutation.mutateAsync({
          input: {
            name: trimmedName,
            itemType,
            defaultPriceCents,
            active: true,
          },
          idempotencyKey: key,
        });
        showToast({
          message: `"${trimmedName}" salvo no catálogo.`,
          variant: 'positive',
        });
      }
      idempotencyKeyRef.current = null;
      onOpenChange(false);
    } catch (error) {
      if (isApiClientError(error)) {
        const fields = error.fieldErrors;
        if (fields.name?.[0]) {
          setNameError(fields.name[0]);
        }
        setSubmitError(error.message);
      } else {
        setSubmitError(
          'Não foi possível salvar o item. Nenhum registro foi alterado.',
        );
      }
    }
  }

  async function handleToggleActive() {
    if (!item) return;
    setSubmitError(undefined);

    try {
      if (item.active) {
        const result = await deleteMutation.mutateAsync({
          id: item.id,
          expectedVersion: item.version,
          idempotencyKey: generateIdempotencyKey(),
        });
        showToast({
          message: result.deactivated
            ? `"${item.name}" inativado no catálogo.`
            : `"${item.name}" removido do catálogo.`,
          variant: 'positive',
        });
      } else {
        await updateMutation.mutateAsync({
          id: item.id,
          input: {
            expectedVersion: item.version,
            active: true,
          },
          idempotencyKey: generateIdempotencyKey(),
        });
        showToast({
          message: `"${item.name}" reativado no catálogo.`,
          variant: 'positive',
        });
      }
      onOpenChange(false);
    } catch (error) {
      setSubmitError(
        isApiClientError(error)
          ? error.message
          : 'Não foi possível atualizar o status do item.',
      );
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={item ? 'Editar item do catálogo' : 'Novo item do catálogo'}
        description="Preço padrão editável livremente em cada venda."
      >
        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <TextInput
            id="catalog-item-name"
            label="Nome"
            type="text"
            placeholder="Ex.: Consultoria, Produto X"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(undefined);
            }}
            maxLength={120}
            error={nameError}
          />

          <SegmentedControl
            label="Tipo"
            showLabel
            options={ITEM_TYPE_OPTIONS}
            value={itemType}
            onValueChange={setItemType}
            fullWidth
          />

          <MoneyInput
            id="catalog-item-price"
            label="Preço padrão"
            valueCents={defaultPriceCents}
            onValueChange={setDefaultPriceCents}
          />

          {submitError ? (
            <p
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger/30 px-3 py-2.5 text-xs font-medium text-semantic-danger"
            >
              {submitError}
            </p>
          ) : null}

          <div className="flex items-center gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="flex-1"
              submitting={createMutation.isPending || updateMutation.isPending}
              submittingLabel="Salvando…"
              disabled={deleteMutation.isPending}
            >
              Salvar
            </Button>
          </div>

          {item ? (
            <div className="pt-3 border-t border-border-hairline">
              {item.active ? (
                confirmArchive ? (
                  <div className="rounded-control bg-semantic-danger-soft/40 border border-semantic-danger/30 p-3 space-y-2.5">
                    <p className="text-xs text-text-primary font-medium">
                      Inativar ou excluir este item? Vendas anteriores preservam o histórico.
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        onClick={() => setConfirmArchive(false)}
                        disabled={isSubmitting}
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="flex-1"
                        submitting={deleteMutation.isPending}
                        submittingLabel="Processando…"
                        onClick={() => void handleToggleActive()}
                      >
                        Confirmar inativação
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full text-semantic-danger hover:text-semantic-danger"
                    onClick={() => setConfirmArchive(true)}
                    disabled={isSubmitting}
                  >
                    Inativar / excluir item
                  </Button>
                )
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  submitting={updateMutation.isPending}
                  submittingLabel="Reativando…"
                  onClick={() => void handleToggleActive()}
                >
                  Reativar item no catálogo
                </Button>
              )}
            </div>
          ) : null}
        </form>
      </SheetContent>
    </Sheet>
  );
}
