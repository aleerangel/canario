import { useEffect, useRef, useState } from 'react';
import type { ClientSummaryDto, SaleDto } from '@domain/contracts/commercial';
import {
  Badge,
  Button,
  ChevronRightIcon,
  Sheet,
  SheetContent,
  Skeleton,
  TextInput,
  Textarea,
  formatCentsToBRL,
} from '@web/components/ui';
import {
  useClientDetailQuery,
  useCreateClientMutation,
  useDeleteClientMutation,
  useUpdateClientMutation,
} from '@web/features/commercial/use-commercial';
import { generateIdempotencyKey, isApiClientError } from '@web/lib/api-client';
import { formatIsoDateShort } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';

export interface ClientFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: ClientSummaryDto | null;
  onSaved?: (client: ClientSummaryDto) => void;
}

export function ClientFormSheet({
  open,
  onOpenChange,
  client,
  onSaved,
}: ClientFormSheetProps) {
  const { showToast } = useToast();
  const createMutation = useCreateClientMutation();
  const updateMutation = useUpdateClientMutation();
  const deleteMutation = useDeleteClientMutation();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(client?.name ?? '');
    setPhone(client?.phone ?? '');
    setNotes(client?.notes ?? '');
    setNameError(undefined);
    setSubmitError(undefined);
    setConfirmArchive(false);
    idempotencyKeyRef.current = null;
  }, [open, client]);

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
      setNameError('Informe o nome do cliente.');
      return;
    }

    const key = idempotencyKeyRef.current ?? generateIdempotencyKey();
    idempotencyKeyRef.current = key;

    try {
      if (client) {
        const result = await updateMutation.mutateAsync({
          id: client.id,
          input: {
            expectedVersion: client.version,
            name: trimmedName,
            phone: phone.trim() ? phone.trim() : null,
            notes: notes.trim() ? notes.trim() : null,
          },
          idempotencyKey: key,
        });
        showToast({
          message: `Cliente "${trimmedName}" atualizado.`,
          variant: 'positive',
        });
        idempotencyKeyRef.current = null;
        onOpenChange(false);
        onSaved?.(result.client);
      } else {
        const result = await createMutation.mutateAsync({
          input: {
            name: trimmedName,
            phone: phone.trim() ? phone.trim() : null,
            notes: notes.trim() ? notes.trim() : null,
          },
          idempotencyKey: key,
        });
        showToast({
          message: `Cliente "${trimmedName}" cadastrado.`,
          variant: 'positive',
        });
        idempotencyKeyRef.current = null;
        onOpenChange(false);
        onSaved?.(result.client);
      }
    } catch (error) {
      if (isApiClientError(error)) {
        const fields = error.fieldErrors;
        if (fields.name?.[0]) {
          setNameError(fields.name[0]);
        }
        setSubmitError(error.message);
      } else {
        setSubmitError(
          'Não foi possível salvar o cliente. Nenhum registro foi alterado.',
        );
      }
    }
  }

  async function handleToggleArchive() {
    if (!client) return;
    setSubmitError(undefined);
    try {
      if (client.archivedAt) {
        await updateMutation.mutateAsync({
          id: client.id,
          input: {
            expectedVersion: client.version,
            archived: false,
          },
          idempotencyKey: generateIdempotencyKey(),
        });
        showToast({
          message: `Cliente "${client.name}" reativado.`,
          variant: 'positive',
        });
      } else {
        const result = await deleteMutation.mutateAsync({
          id: client.id,
          expectedVersion: client.version,
          idempotencyKey: generateIdempotencyKey(),
        });
        showToast({
          message: result.archived
            ? `Cliente "${client.name}" arquivado.`
            : `Cliente "${client.name}" removido.`,
          variant: 'positive',
        });
      }
      onOpenChange(false);
    } catch (error) {
      setSubmitError(
        isApiClientError(error)
          ? error.message
          : 'Não foi possível atualizar o cliente.',
      );
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={client ? 'Editar cliente' : 'Novo cliente'}
        description="Cadastro enxuto para vendas e acompanhamento de fiados."
      >
        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <TextInput
            id="client-form-name"
            label="Nome"
            type="text"
            placeholder="Ex.: Marina Costa"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(undefined);
            }}
            maxLength={120}
            error={nameError}
          />

          <TextInput
            id="client-form-phone"
            label="Telefone (opcional)"
            type="tel"
            placeholder="Ex.: (11) 99999-0000"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={40}
          />

          <Textarea
            id="client-form-notes"
            label="Observações (opcional)"
            placeholder="Preferências ou observações de atendimento"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            rows={3}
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

          {client ? (
            <div className="pt-3 border-t border-border-hairline">
              {client.archivedAt ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  submitting={updateMutation.isPending}
                  submittingLabel="Reativando…"
                  onClick={() => void handleToggleArchive()}
                >
                  Reativar cliente
                </Button>
              ) : confirmArchive ? (
                <div className="rounded-control bg-semantic-danger-soft/40 border border-semantic-danger/30 p-3 space-y-2.5">
                  <p className="text-xs text-text-primary font-medium">
                    Arquivar ou remover este cliente? Clientes com vendas são arquivados preservando todo o histórico.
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
                      onClick={() => void handleToggleArchive()}
                    >
                      Confirmar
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
                  Arquivar / excluir cliente
                </Button>
              )}
            </div>
          ) : null}
        </form>
      </SheetContent>
    </Sheet>
  );
}

export interface ClientDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string | null;
  fallbackClient?: ClientSummaryDto | null;
  onEditClient: (client: ClientSummaryDto) => void;
  onNewSaleForClient: (clientId: string) => void;
  onSelectSale: (sale: SaleDto) => void;
}

export function ClientDetailSheet({
  open,
  onOpenChange,
  clientId,
  fallbackClient = null,
  onEditClient,
  onNewSaleForClient,
  onSelectSale,
}: ClientDetailSheetProps) {
  const detailQuery = useClientDetailQuery(clientId, {
    enabled: open && Boolean(clientId),
  });

  const client = detailQuery.data?.client ?? fallbackClient;
  const sales = detailQuery.data?.sales ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={client?.name ?? 'Ficha do cliente'}
        description={
          client?.phone
            ? `Telefone: ${client.phone}`
            : 'Resumo de recebimentos e fiados do cliente.'
        }
      >
        {detailQuery.isPending && !client ? (
          <div aria-busy="true" className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <Skeleton rounded="control" className="h-16 w-full" />
              <Skeleton rounded="control" className="h-16 w-full" />
            </div>
            <Skeleton rounded="control" className="h-28 w-full" />
          </div>
        ) : client ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-control bg-surface-subtle border border-border-hairline p-3">
                <div className="text-xs font-semibold text-text-secondary">
                  Recebido acumulado
                </div>
                <div className="mt-1 text-base font-extrabold text-semantic-positive tabular-nums whitespace-nowrap">
                  {formatCentsToBRL(client.totalReceivedCents)}
                </div>
              </div>
              <div className="rounded-control bg-surface-subtle border border-border-hairline p-3">
                <div className="text-xs font-semibold text-text-secondary">
                  Fiado em aberto
                </div>
                <div
                  className={
                    client.overdueFiadoCents > 0
                      ? 'mt-1 text-base font-extrabold text-semantic-danger tabular-nums whitespace-nowrap'
                      : client.openFiadoCents > 0
                        ? 'mt-1 text-base font-extrabold text-semantic-warning tabular-nums whitespace-nowrap'
                        : 'mt-1 text-base font-extrabold text-text-primary tabular-nums whitespace-nowrap'
                  }
                >
                  {formatCentsToBRL(client.openFiadoCents)}
                </div>
              </div>
            </div>

            {client.notes ? (
              <div className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5 text-xs text-text-secondary">
                {client.notes}
              </div>
            ) : null}

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-text-muted mb-2">
                Histórico de vendas ({sales.length})
              </h3>
              <div className="rounded-control bg-surface-subtle border border-border-hairline overflow-hidden">
                {detailQuery.isPending ? (
                  <div className="p-3 space-y-2">
                    <Skeleton rounded="control" className="h-10 w-full" />
                    <Skeleton rounded="control" className="h-10 w-full" />
                  </div>
                ) : detailQuery.isError ? (
                  <div className="p-4 text-center space-y-2">
                    <p className="text-xs text-text-secondary">
                      Não foi possível carregar o histórico de vendas.
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void detailQuery.refetch()}
                    >
                      Tentar novamente
                    </Button>
                  </div>
                ) : sales.length === 0 ? (
                  <p className="p-4 text-center text-xs text-text-muted">
                    Sem vendas registradas para este cliente.
                  </p>
                ) : (
                  <ul className="divide-y divide-border-hairline">
                    {sales.map((sale) => {
                      const itemsSummary = sale.items
                        .map((item) =>
                          item.quantity > 1
                            ? `${item.quantity}× ${item.itemNameSnapshot}`
                            : item.itemNameSnapshot,
                        )
                        .join(', ');
                      return (
                        <li key={sale.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onOpenChange(false);
                              onSelectSale(sale);
                            }}
                            className="pressable w-full min-h-11 px-3 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-surface-elevated cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-text-primary truncate">
                                {itemsSummary || 'Venda'}
                              </div>
                              <div className="text-xs text-text-secondary mt-0.5 tabular-nums">
                                {formatIsoDateShort(sale.saleDate)}
                                {sale.remainingAmountCents > 0 && sale.dueDate
                                  ? ` · Vence ${formatIsoDateShort(sale.dueDate)}`
                                  : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="flex flex-col items-end gap-1">
                                <span className="text-xs font-bold text-text-primary tabular-nums whitespace-nowrap">
                                  {formatCentsToBRL(sale.totalAmountCents)}
                                </span>
                                {sale.remainingAmountCents > 0 ? (
                                  <Badge
                                    variant={sale.isOverdue ? 'danger' : 'warning'}
                                  >
                                    {sale.isOverdue
                                      ? `Vencido · ${formatCentsToBRL(sale.remainingAmountCents)}`
                                      : `Falta ${formatCentsToBRL(sale.remainingAmountCents)}`}
                                  </Badge>
                                ) : (
                                  <Badge variant="positive">Quitada</Badge>
                                )}
                              </div>
                              <ChevronRightIcon
                                size={14}
                                className="text-text-muted shrink-0"
                              />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2">
              <Button
                type="button"
                variant="secondary"
                className="sm:flex-1"
                onClick={() => {
                  onOpenChange(false);
                  onEditClient(client);
                }}
              >
                Editar cliente
              </Button>
              <Button
                type="button"
                variant="primary"
                className="sm:flex-1"
                onClick={() => {
                  onOpenChange(false);
                  onNewSaleForClient(client.id);
                }}
              >
                Nova venda
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-text-secondary py-4 text-center">
            Cliente não encontrado.
          </p>
        )}
      </SheetContent>
    </Sheet>
  );
}
