import { useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogItemType, SalePaymentMode } from '@domain/commercial';
import type {
  CatalogItemDto,
  ClientSummaryDto,
  SaleDto,
} from '@domain/contracts/commercial';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '@domain/date';
import {
  Badge,
  Button,
  HoldToDeleteButton,
  MoneyInput,
  SegmentedControl,
  Select,
  Sheet,
  SheetContent,
  TextInput,
  Textarea,
  formatCentsToBRL,
  type SegmentedControlOption,
  type SelectOption,
} from '@web/components/ui';
import {
  useCatalogItemsQuery,
  useClientsQuery,
  useCreateClientMutation,
  useCreateSaleMutation,
  useDeleteSaleAmortizationMutation,
  useDeleteSaleMutation,
  useUpdateSaleMutation,
} from '@web/features/commercial/use-commercial';
import { useAccountsQuery } from '@web/features/wallet/use-wallet';
import { generateIdempotencyKey, isApiClientError } from '@web/lib/api-client';
import { formatIsoDateShort } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';

export interface SaleSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sale?: SaleDto | null;
  presetClientId?: string | null;
  onRequestAmortize?: (sale: SaleDto) => void;
  onSaleChanged?: (sale: SaleDto) => void;
}

interface DraftSaleItem {
  localId: string;
  catalogItemId: string | null;
  itemName: string;
  itemType: CatalogItemType;
  quantity: number;
  unitPriceCents: number;
}

const PAYMENT_MODE_OPTIONS: readonly SegmentedControlOption<SalePaymentMode>[] = [
  { value: 'cash', label: 'À vista' },
  { value: 'credit_fiado', label: 'Fiado' },
];

const ITEM_TYPE_OPTIONS: readonly SelectOption[] = [
  { value: 'service', label: 'Serviço' },
  { value: 'product', label: 'Produto' },
];

function createLocalId(): string {
  return `line-${Math.random().toString(36).slice(2, 10)}`;
}

export function SaleSheet({
  open,
  onOpenChange,
  sale = null,
  presetClientId = null,
  onRequestAmortize,
  onSaleChanged,
}: SaleSheetProps) {
  const { showToast } = useToast();

  const clientsQuery = useClientsQuery(
    { includeArchived: false },
    { enabled: open },
  );
  const catalogQuery = useCatalogItemsQuery(
    { includeInactive: false },
    { enabled: open },
  );
  const accountsQuery = useAccountsQuery({ enabled: open });

  const createClientMutation = useCreateClientMutation();
  const createSaleMutation = useCreateSaleMutation();
  const updateSaleMutation = useUpdateSaleMutation();
  const deleteSaleMutation = useDeleteSaleMutation();
  const deleteAmortizationMutation = useDeleteSaleAmortizationMutation();

  const clients: ClientSummaryDto[] = useMemo(
    () => clientsQuery.data?.clients ?? [],
    [clientsQuery.data],
  );
  const catalogItems: CatalogItemDto[] = useMemo(
    () => catalogQuery.data?.items ?? [],
    [catalogQuery.data],
  );
  const operationalAccounts = useMemo(
    () =>
      (accountsQuery.data?.accounts ?? []).filter(
        (account) => !account.archivedAt && account.role === 'operational',
      ),
    [accountsQuery.data],
  );

  // Estado local da venda em edição (atualizado se uma amortização for estornada)
  const [activeSale, setActiveSale] = useState<SaleDto | null>(sale);
  const [clientId, setClientId] = useState('');
  const [inlineClientOpen, setInlineClientOpen] = useState(false);
  const [inlineClientName, setInlineClientName] = useState('');
  const [inlineClientError, setInlineClientError] = useState<string | undefined>(
    undefined,
  );

  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [draftItems, setDraftItems] = useState<DraftSaleItem[]>([]);
  const [paymentMode, setPaymentMode] = useState<SalePaymentMode>('cash');
  const [saleDate, setSaleDate] = useState(() => getTodayInSaoPaulo());
  const [dueDate, setDueDate] = useState(() =>
    addDaysToIsoDate(getTodayInSaoPaulo(), 15),
  );
  const [accountId, setAccountId] = useState('');
  const [initialPaymentCents, setInitialPaymentCents] = useState(0);
  const [notes, setNotes] = useState('');

  const [clientError, setClientError] = useState<string | undefined>(undefined);
  const [itemsError, setItemsError] = useState<string | undefined>(undefined);
  const [accountError, setAccountError] = useState<string | undefined>(undefined);
  const [dueDateError, setDueDateError] = useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmDeleteSale, setConfirmDeleteSale] = useState(false);
  const [confirmReverseAmortId, setConfirmReverseAmortId] = useState<
    string | null
  >(null);

  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;

    setActiveSale(sale);
    setInlineClientOpen(false);
    setInlineClientName('');
    setInlineClientError(undefined);
    setClientError(undefined);
    setItemsError(undefined);
    setAccountError(undefined);
    setDueDateError(undefined);
    setSubmitError(undefined);
    setConfirmDeleteSale(false);
    setConfirmReverseAmortId(null);
    idempotencyKeyRef.current = null;

    const today = getTodayInSaoPaulo();

    if (sale) {
      setClientId(sale.clientId);
      setPaymentMode(sale.paymentMode);
      setSaleDate(sale.saleDate);
      setDueDate(sale.dueDate ?? addDaysToIsoDate(sale.saleDate, 15));
      setAccountId(sale.accountId ?? operationalAccounts[0]?.id ?? '');
      setInitialPaymentCents(0);
      setNotes(sale.notes ?? '');
      setDraftItems(
        sale.items.map((item) => ({
          localId: item.id,
          catalogItemId: item.catalogItemId,
          itemName: item.itemNameSnapshot,
          itemType: item.itemTypeSnapshot,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
        })),
      );
    } else {
      setClientId(presetClientId ?? clients[0]?.id ?? '');
      setPaymentMode('cash');
      setSaleDate(today);
      setDueDate(addDaysToIsoDate(today, 15));
      setAccountId(operationalAccounts[0]?.id ?? '');
      setInitialPaymentCents(0);
      setNotes('');
      setDraftItems([]);
    }
  }, [open, sale, presetClientId]);

  // Preenche conta/cliente/catálogo padrão assim que as queries carregam na criação
  useEffect(() => {
    if (!open || activeSale) return;
    if (!clientId && clients.length > 0) {
      setClientId(presetClientId ?? clients[0]!.id);
    }
  }, [open, activeSale, clientId, clients, presetClientId]);

  useEffect(() => {
    if (!open) return;
    if (!accountId && operationalAccounts.length > 0) {
      setAccountId(operationalAccounts[0]!.id);
    }
  }, [open, accountId, operationalAccounts]);

  useEffect(() => {
    if (!open) return;
    if (!selectedCatalogId && catalogItems.length > 0) {
      setSelectedCatalogId(catalogItems[0]!.id);
    }
  }, [open, selectedCatalogId, catalogItems]);

  const computedTotalCents = useMemo(
    () =>
      draftItems.reduce(
        (sum, line) => sum + line.quantity * line.unitPriceCents,
        0,
      ),
    [draftItems],
  );

  const clientOptions: SelectOption[] = useMemo(() => {
    const list = clients.map((c) => ({ value: c.id, label: c.name }));
    if (
      activeSale &&
      !list.some((option) => option.value === activeSale.clientId)
    ) {
      list.unshift({
        value: activeSale.clientId,
        label: activeSale.clientName,
      });
    }
    return list;
  }, [clients, activeSale]);

  const catalogOptions: SelectOption[] = useMemo(
    () =>
      catalogItems.map((item) => ({
        value: item.id,
        label: `${item.name} (${formatCentsToBRL(item.defaultPriceCents)})`,
      })),
    [catalogItems],
  );

  const accountOptions: SelectOption[] = useMemo(
    () =>
      operationalAccounts.map((account) => ({
        value: account.id,
        label: account.name,
      })),
    [operationalAccounts],
  );

  const isBusy =
    createSaleMutation.isPending ||
    updateSaleMutation.isPending ||
    deleteSaleMutation.isPending ||
    deleteAmortizationMutation.isPending;

  const isBelowPaidClientCheck =
    Boolean(activeSale) &&
    computedTotalCents > 0 &&
    computedTotalCents < (activeSale?.paidAmountCents ?? 0);

  async function handleAddInlineClient() {
    setInlineClientError(undefined);
    const trimmed = inlineClientName.trim();
    if (!trimmed) {
      setInlineClientError('Informe o nome do cliente.');
      return;
    }

    try {
      const result = await createClientMutation.mutateAsync({
        input: { name: trimmed },
        idempotencyKey: generateIdempotencyKey(),
      });
      setClientId(result.client.id);
      setClientError(undefined);
      setInlineClientName('');
      setInlineClientOpen(false);
      showToast({
        message: `Cliente "${result.client.name}" adicionado.`,
        variant: 'positive',
      });
    } catch (error) {
      setInlineClientError(
        isApiClientError(error)
          ? error.message
          : 'Não foi possível criar o cliente.',
      );
    }
  }

  function handleIncludeCatalogItem() {
    const selected = catalogItems.find((item) => item.id === selectedCatalogId);
    if (!selected) return;
    setItemsError(undefined);
    setDraftItems((prev) => [
      ...prev,
      {
        localId: createLocalId(),
        catalogItemId: selected.id,
        itemName: selected.name,
        itemType: selected.itemType,
        quantity: 1,
        unitPriceCents: selected.defaultPriceCents,
      },
    ]);
  }

  function handleAddCustomItem() {
    setItemsError(undefined);
    setDraftItems((prev) => [
      ...prev,
      {
        localId: createLocalId(),
        catalogItemId: null,
        itemName: '',
        itemType: 'service',
        quantity: 1,
        unitPriceCents: 0,
      },
    ]);
  }

  function updateDraftItem(
    localId: string,
    patch: Partial<Omit<DraftSaleItem, 'localId'>>,
  ) {
    setItemsError(undefined);
    setSubmitError(undefined);
    setDraftItems((prev) =>
      prev.map((item) =>
        item.localId === localId ? { ...item, ...patch } : item,
      ),
    );
  }

  function removeDraftItem(localId: string) {
    setItemsError(undefined);
    setSubmitError(undefined);
    setDraftItems((prev) => prev.filter((item) => item.localId !== localId));
  }

  async function handleReverseAmortization(amortizationId: string) {
    if (!activeSale) return;
    setSubmitError(undefined);
    try {
      const result = await deleteAmortizationMutation.mutateAsync({
        saleId: activeSale.id,
        amortizationId,
        idempotencyKey: generateIdempotencyKey(),
      });
      setActiveSale(result.sale);
      setConfirmReverseAmortId(null);
      onSaleChanged?.(result.sale);
      showToast({
        message: 'Amortização estornada e saldo da venda atualizado.',
        variant: 'positive',
      });
    } catch (error) {
      setSubmitError(
        isApiClientError(error)
          ? error.message
          : 'Não foi possível estornar a amortização. Nenhum saldo foi alterado.',
      );
    }
  }

  async function handleDeleteSale() {
    if (!activeSale) return;
    setSubmitError(undefined);
    try {
      await deleteSaleMutation.mutateAsync({
        id: activeSale.id,
        expectedVersion: activeSale.version,
        idempotencyKey: generateIdempotencyKey(),
      });
      showToast({
        message: 'Venda excluída e movimentações revertidas.',
        variant: 'positive',
      });
      onOpenChange(false);
    } catch (error) {
      setSubmitError(
        isApiClientError(error)
          ? error.message
          : 'Não foi possível excluir a venda. Nenhum saldo foi alterado.',
      );
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClientError(undefined);
    setItemsError(undefined);
    setAccountError(undefined);
    setDueDateError(undefined);
    setSubmitError(undefined);

    if (!clientId) {
      setClientError('Selecione ou cadastre um cliente.');
      return;
    }

    if (draftItems.length === 0) {
      setItemsError('Inclua pelo menos um item na venda.');
      return;
    }

    for (const line of draftItems) {
      if (!line.itemName.trim()) {
        setItemsError('Preencha o nome de todos os itens da venda.');
        return;
      }
      if (line.quantity <= 0) {
        setItemsError('A quantidade de cada item deve ser maior que zero.');
        return;
      }
    }

    if (computedTotalCents <= 0) {
      setItemsError('O valor total da venda deve ser maior que R$ 0,00.');
      return;
    }

    if (activeSale && computedTotalCents < activeSale.paidAmountCents) {
      setSubmitError(
        `O novo total (${formatCentsToBRL(computedTotalCents)}) não pode ser menor que o valor já amortizado (${formatCentsToBRL(activeSale.paidAmountCents)}). Estorne as amortizações excedentes acima antes de reduzir a venda.`,
      );
      return;
    }

    if (!activeSale) {
      if (paymentMode === 'cash' && !accountId) {
        setAccountError('Selecione a conta de recebimento.');
        return;
      }
      if (paymentMode === 'credit_fiado') {
        if (!dueDate) {
          setDueDateError('Informe a data de vencimento do fiado.');
          return;
        }
        if (initialPaymentCents > computedTotalCents) {
          setSubmitError(
            'A entrada inicial não pode ser maior que o total da venda.',
          );
          return;
        }
        if (initialPaymentCents > 0 && !accountId) {
          setAccountError(
            'Selecione a conta de recebimento para a entrada inicial.',
          );
          return;
        }
      }
    }

    const itemsPayload = draftItems.map((line) => ({
      catalogItemId: line.catalogItemId,
      itemName: line.itemName.trim(),
      itemType: line.itemType,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    }));

    const key = idempotencyKeyRef.current ?? generateIdempotencyKey();
    idempotencyKeyRef.current = key;

    try {
      if (activeSale) {
        const result = await updateSaleMutation.mutateAsync({
          id: activeSale.id,
          input: {
            expectedVersion: activeSale.version,
            clientId,
            saleDate,
            dueDate: activeSale.paymentMode === 'credit_fiado' ? dueDate : null,
            accountId:
              activeSale.paymentMode === 'cash' ? accountId || null : undefined,
            notes: notes.trim() ? notes.trim() : null,
            items: itemsPayload,
          },
          idempotencyKey: key,
        });
        showToast({
          message: `Venda atualizada · ${formatCentsToBRL(result.sale.totalAmountCents)}.`,
          variant: 'positive',
        });
        idempotencyKeyRef.current = null;
        onSaleChanged?.(result.sale);
        onOpenChange(false);
      } else {
        const result = await createSaleMutation.mutateAsync({
          input: {
            clientId,
            paymentMode,
            saleDate,
            dueDate: paymentMode === 'credit_fiado' ? dueDate : null,
            accountId:
              paymentMode === 'cash' || initialPaymentCents > 0
                ? accountId || null
                : null,
            initialPaymentCents:
              paymentMode === 'credit_fiado' ? initialPaymentCents : 0,
            notes: notes.trim() ? notes.trim() : null,
            items: itemsPayload,
          },
          idempotencyKey: key,
        });
        showToast({
          message: `Venda registrada · ${formatCentsToBRL(result.sale.totalAmountCents)}.`,
          variant: 'positive',
        });
        idempotencyKeyRef.current = null;
        onSaleChanged?.(result.sale);
        onOpenChange(false);
      }
    } catch (error) {
      if (isApiClientError(error)) {
        if (error.code === 'SALE_TOTAL_BELOW_PAID') {
          setSubmitError(
            `${error.message} Estorne as amortizações excedentes acima antes de reduzir o valor da venda.`,
          );
          return;
        }
        const fields = error.fieldErrors;
        if (fields.clientId?.[0]) setClientError(fields.clientId[0]);
        if (fields.items?.[0]) setItemsError(fields.items[0]);
        if (fields.accountId?.[0]) setAccountError(fields.accountId[0]);
        if (fields.dueDate?.[0]) setDueDateError(fields.dueDate[0]);
        setSubmitError(error.message);
      } else {
        setSubmitError(
          'Não foi possível salvar a venda. Nenhum saldo foi alterado.',
        );
      }
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={activeSale ? 'Editar venda' : 'Nova venda'}
        description={
          activeSale
            ? 'Ajuste itens, acompanhe amortizações ou gerencie o fiado.'
            : 'Registre venda à vista ou fiado em um único passo.'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {/* Bloco de Fiado & Amortizações (somente na edição de fiado) */}
          {activeSale && activeSale.paymentMode === 'credit_fiado' ? (
            <div className="rounded-control bg-surface-subtle border border-border-hairline p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-text-primary">
                    {activeSale.remainingAmountCents > 0
                      ? 'Saldo em aberto (fiado)'
                      : 'Fiado quitado'}
                  </div>
                  <div className="text-xs text-text-secondary tabular-nums mt-0.5">
                    Já amortizado:{' '}
                    <span className="whitespace-nowrap">
                      {formatCentsToBRL(activeSale.paidAmountCents)}
                    </span>{' '}
                    de{' '}
                    <span className="whitespace-nowrap">
                      {formatCentsToBRL(activeSale.totalAmountCents)}
                    </span>
                  </div>
                </div>
                <strong
                  className={
                    activeSale.remainingAmountCents === 0
                      ? 'text-base font-extrabold text-semantic-positive tabular-nums whitespace-nowrap'
                      : activeSale.isOverdue
                        ? 'text-base font-extrabold text-semantic-danger tabular-nums whitespace-nowrap'
                        : 'text-base font-extrabold text-semantic-warning tabular-nums whitespace-nowrap'
                  }
                >
                  {formatCentsToBRL(activeSale.remainingAmountCents)}
                </strong>
              </div>

              {activeSale.remainingAmountCents > 0 && onRequestAmortize ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    onOpenChange(false);
                    onRequestAmortize(activeSale);
                  }}
                >
                  Amortizar fiado
                </Button>
              ) : null}

              {activeSale.amortizations.length > 0 ? (
                <div className="pt-2 border-t border-border-hairline space-y-2">
                  <div className="text-xs font-semibold text-text-muted">
                    Amortizações registradas ({activeSale.amortizations.length})
                  </div>
                  <ul className="space-y-1.5">
                    {activeSale.amortizations.map((amort) => {
                      const isConfirming = confirmReverseAmortId === amort.id;
                      return (
                        <li
                          key={amort.id}
                          className="rounded-btn-row bg-surface-card border border-border-hairline px-2.5 py-2 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-text-primary tabular-nums whitespace-nowrap">
                                {formatCentsToBRL(amort.amountCents)}
                              </div>
                              <div className="text-xs text-text-secondary truncate">
                                {formatIsoDateShort(amort.paidDate)}
                                {amort.accountName
                                  ? ` · ${amort.accountName}`
                                  : ''}
                              </div>
                            </div>
                            {!isConfirming ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-semantic-danger hover:text-semantic-danger shrink-0"
                                onClick={() => setConfirmReverseAmortId(amort.id)}
                                disabled={isBusy}
                              >
                                Estornar
                              </Button>
                            ) : null}
                          </div>

                          {isConfirming ? (
                            <div className="space-y-2 pt-1.5 border-t border-border-hairline">
                              <p className="text-xs text-text-secondary">
                                Segure o botão para confirmar o estorno.
                              </p>
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  className="flex-1"
                                  onClick={() => setConfirmReverseAmortId(null)}
                                  disabled={isBusy}
                                >
                                  Cancelar
                                </Button>
                                <HoldToDeleteButton
                                  size="sm"
                                  className="flex-1"
                                  submitting={deleteAmortizationMutation.isPending}
                                  submittingLabel="Estornando…"
                                  onConfirm={() =>
                                    handleReverseAmortization(amort.id)
                                  }
                                >
                                  Confirmar estorno
                                </HoldToDeleteButton>
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Cliente + criação inline sem empilhar modais */}
          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <Select
                  id="sale-client"
                  label="Cliente"
                  value={clientId}
                  onValueChange={(next) => {
                    setClientId(next);
                    setClientError(undefined);
                  }}
                  options={clientOptions}
                  placeholder={
                    clientOptions.length > 0
                      ? 'Selecione o cliente'
                      : 'Nenhum cliente cadastrado'
                  }
                  error={clientError}
                  disabled={clientOptions.length === 0}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                className="shrink-0"
                onClick={() => {
                  setInlineClientOpen((prev) => !prev);
                  setInlineClientError(undefined);
                }}
              >
                + Novo cliente
              </Button>
            </div>

            {inlineClientOpen ? (
              <div className="rounded-control bg-surface-subtle border border-border-strong p-3 space-y-2">
                <div className="flex items-end gap-2">
                  <TextInput
                    id="sale-inline-client-name"
                    label="Nome do novo cliente"
                    type="text"
                    placeholder="Ex.: Ana Paula"
                    value={inlineClientName}
                    onChange={(event) => {
                      setInlineClientName(event.target.value);
                      setInlineClientError(undefined);
                    }}
                    error={inlineClientError}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="primary"
                    className="shrink-0"
                    submitting={createClientMutation.isPending}
                    submittingLabel="Criando…"
                    onClick={() => void handleAddInlineClient()}
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Itens do catálogo */}
          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <Select
                  id="sale-catalog-picker"
                  label="Itens do catálogo"
                  value={selectedCatalogId}
                  onValueChange={setSelectedCatalogId}
                  options={catalogOptions}
                  placeholder={
                    catalogOptions.length > 0
                      ? 'Escolha um produto ou serviço'
                      : 'Catálogo vazio'
                  }
                  disabled={catalogOptions.length === 0}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                className="shrink-0"
                onClick={handleIncludeCatalogItem}
                disabled={catalogOptions.length === 0}
              >
                + Incluir
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-text-muted">
                {draftItems.length === 0
                  ? 'Adicione itens do catálogo ou inclua um item avulso.'
                  : `${draftItems.length} ${draftItems.length === 1 ? 'item na venda' : 'itens na venda'}`}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleAddCustomItem}
              >
                + Item avulso
              </Button>
            </div>

            {draftItems.length > 0 ? (
              <ul className="space-y-2">
                {draftItems.map((line, index) => {
                  const lineTotal = line.quantity * line.unitPriceCents;
                  return (
                    <li
                      key={line.localId}
                      className="rounded-control bg-surface-subtle border border-border-hairline p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {line.catalogItemId ? (
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-text-primary truncate">
                              {line.itemName}
                            </div>
                            <div className="text-xs text-text-secondary">
                              {line.itemType === 'service'
                                ? 'Serviço'
                                : 'Produto'}
                            </div>
                          </div>
                        ) : (
                          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <TextInput
                              id={`sale-item-name-${index}`}
                              label="Nome do item"
                              type="text"
                              placeholder="Ex.: Atendimento avulso"
                              value={line.itemName}
                              onChange={(event) =>
                                updateDraftItem(line.localId, {
                                  itemName: event.target.value,
                                })
                              }
                            />
                            <Select
                              id={`sale-item-type-${index}`}
                              label="Tipo"
                              value={line.itemType}
                              onValueChange={(next) =>
                                updateDraftItem(line.localId, {
                                  itemType: next as CatalogItemType,
                                })
                              }
                              options={[...ITEM_TYPE_OPTIONS]}
                            />
                          </div>
                        )}

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-text-muted hover:text-semantic-danger shrink-0"
                          onClick={() => removeDraftItem(line.localId)}
                        >
                          Remover
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2.5 items-end">
                        <div className="space-y-1.5">
                          <span className="block text-xs font-semibold text-text-secondary">
                            Qtd.
                          </span>
                          <div className="inline-flex items-center gap-1 bg-surface-card border border-border-strong rounded-control p-0.5">
                            <button
                              type="button"
                              aria-label={`Diminuir quantidade de ${line.itemName || 'item'}`}
                              onClick={() =>
                                updateDraftItem(line.localId, {
                                  quantity: Math.max(1, line.quantity - 1),
                                })
                              }
                              className="pressable min-h-11 min-w-11 lg:min-h-9 lg:min-w-9 grid place-items-center rounded-btn-row text-sm font-bold text-text-primary hover:bg-surface-elevated cursor-pointer"
                            >
                              −
                            </button>
                            <span className="min-w-8 text-center text-sm font-bold text-text-primary tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Aumentar quantidade de ${line.itemName || 'item'}`}
                              onClick={() =>
                                updateDraftItem(line.localId, {
                                  quantity: line.quantity + 1,
                                })
                              }
                              className="pressable min-h-11 min-w-11 lg:min-h-9 lg:min-w-9 grid place-items-center rounded-btn-row text-sm font-bold text-text-primary hover:bg-surface-elevated cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <MoneyInput
                          id={`sale-item-price-${index}`}
                          label="Preço unitário"
                          valueCents={line.unitPriceCents}
                          onValueChange={(next) =>
                            updateDraftItem(line.localId, {
                              unitPriceCents: next,
                            })
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1 border-t border-border-hairline">
                        <span className="text-text-secondary">Subtotal</span>
                        <span className="font-bold text-text-primary tabular-nums whitespace-nowrap">
                          {formatCentsToBRL(lineTotal)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {itemsError ? (
              <p
                role="alert"
                className="text-xs font-medium text-semantic-danger"
              >
                {itemsError}
              </p>
            ) : null}
          </div>

          {/* Total calculado da venda */}
          <div className="rounded-control bg-surface-subtle border border-border-strong px-3.5 py-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-text-secondary">
                Valor total da venda
              </div>
              {activeSale ? (
                <div className="mt-0.5">
                  <Badge
                    variant={
                      activeSale.paymentMode === 'cash' ? 'positive' : 'warning'
                    }
                  >
                    {activeSale.paymentMode === 'cash' ? 'À vista' : 'Fiado'}
                  </Badge>
                </div>
              ) : null}
            </div>
            <strong className="text-xl font-extrabold text-text-primary tabular-nums whitespace-nowrap">
              {formatCentsToBRL(computedTotalCents)}
            </strong>
          </div>

          {isBelowPaidClientCheck && activeSale ? (
            <p
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger/30 px-3 py-2.5 text-xs font-medium text-semantic-danger"
            >
              O novo total ({formatCentsToBRL(computedTotalCents)}) é menor que
              o valor já amortizado (
              {formatCentsToBRL(activeSale.paidAmountCents)}). Estorne as
              amortizações excedentes acima antes de reduzir a venda.
            </p>
          ) : null}

          {/* Modo de pagamento (somente na criação) */}
          {!activeSale ? (
            <SegmentedControl
              label="Forma de pagamento da venda"
              options={PAYMENT_MODE_OPTIONS}
              value={paymentMode}
              onValueChange={(next) => {
                setPaymentMode(next);
                setAccountError(undefined);
                setDueDateError(undefined);
              }}
              fullWidth
            />
          ) : null}

          {/* Data e campos específicos por modo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextInput
              id="sale-date"
              label="Data da venda"
              type="date"
              value={saleDate}
              onChange={(event) => setSaleDate(event.target.value)}
            />

            {paymentMode === 'credit_fiado' ? (
              <TextInput
                id="sale-due-date"
                label="Vencimento"
                type="date"
                value={dueDate}
                onChange={(event) => {
                  setDueDate(event.target.value);
                  setDueDateError(undefined);
                }}
                error={dueDateError}
              />
            ) : (
              <Select
                id="sale-account"
                label="Conta de recebimento"
                value={accountId}
                onValueChange={(next) => {
                  setAccountId(next);
                  setAccountError(undefined);
                }}
                options={accountOptions}
                placeholder={
                  accountOptions.length > 0
                    ? 'Selecione a conta'
                    : 'Sem conta operacional'
                }
                error={accountError}
                disabled={accountOptions.length === 0}
              />
            )}
          </div>

          {/* Entrada inicial do fiado (somente criação) */}
          {!activeSale && paymentMode === 'credit_fiado' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <MoneyInput
                id="sale-initial-payment"
                label="Entrada agora (opcional)"
                valueCents={initialPaymentCents}
                onValueChange={setInitialPaymentCents}
              />
              {initialPaymentCents > 0 ? (
                <Select
                  id="sale-fiado-account"
                  label="Conta da entrada"
                  value={accountId}
                  onValueChange={(next) => {
                    setAccountId(next);
                    setAccountError(undefined);
                  }}
                  options={accountOptions}
                  placeholder="Selecione a conta"
                  error={accountError}
                  disabled={accountOptions.length === 0}
                />
              ) : null}
            </div>
          ) : null}

          <Textarea
            id="sale-notes"
            label="Observações (opcional)"
            placeholder="Detalhes do pedido ou combinado com o cliente"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            rows={2}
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
              disabled={isBusy}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="flex-1"
              submitting={
                createSaleMutation.isPending || updateSaleMutation.isPending
              }
              submittingLabel="Salvando…"
              disabled={deleteSaleMutation.isPending}
            >
              Salvar venda
            </Button>
          </div>

          {activeSale ? (
            <div className="pt-3 border-t border-border-hairline">
              {confirmDeleteSale ? (
                <div className="rounded-control bg-semantic-danger-soft/40 border border-semantic-danger/30 p-3 space-y-2.5">
                  <p className="text-xs text-text-primary font-medium">
                    Excluir esta venda permanentemente? As entradas vinculadas no extrato também serão estornadas. Segure o botão para confirmar.
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => setConfirmDeleteSale(false)}
                      disabled={isBusy}
                    >
                      Cancelar
                    </Button>
                    <HoldToDeleteButton
                      size="sm"
                      className="flex-1"
                      submitting={deleteSaleMutation.isPending}
                      submittingLabel="Excluindo…"
                      onConfirm={handleDeleteSale}
                    >
                      Confirmar exclusão
                    </HoldToDeleteButton>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-semantic-danger hover:text-semantic-danger"
                  onClick={() => setConfirmDeleteSale(true)}
                  disabled={isBusy}
                >
                  Excluir venda
                </Button>
              )}
            </div>
          ) : null}
        </form>
      </SheetContent>
    </Sheet>
  );
}
