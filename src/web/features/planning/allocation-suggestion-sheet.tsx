import { useEffect, useMemo, useState } from 'react';
import type { AllocationSuggestionDto } from '@domain/contracts/planning';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { getTodayInSaoPaulo } from '@domain/date';
import {
  Badge,
  Button,
  Checkbox,
  MoneyInput,
  Select,
  Sheet,
  SheetContent,
  Skeleton,
  formatCentsToBRL,
} from '@web/components/ui';
import {
  useApplyRecurrenceAllocationsMutation,
  useRecurrenceAllocationSuggestionsQuery,
} from '@web/features/planning/use-planning';
import { useAccountsQuery } from '@web/features/wallet/use-wallet';
import { isApiClientError } from '@web/lib/api-client';
import { formatBpsPercent, formatIsoDateShort } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

export interface AllocationSuggestionSheetContext {
  recurrenceId: string;
  recurrenceLabel: string;
  receivedAmountCents?: number;
  sourceAccountId?: string | null;
  initialSuggestions?: readonly AllocationSuggestionDto[];
}

export interface AllocationSuggestionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: AllocationSuggestionSheetContext | null;
  accounts?: readonly AccountSummaryDto[];
  onApplied?: () => void;
}

interface EditableAllocationRow {
  ruleId: string;
  label: string;
  targetAccountId: string;
  targetAccountName: string;
  mode: 'fixed_cents' | 'percent';
  ruleValue: number;
  selected: boolean;
  amountCents: number;
  linkedTransactionId: string | null;
  linkedTransactionDescription: string | null;
  linkedTransactionDueDate: string | null;
}

function buildEditableRows(
  suggestions: readonly AllocationSuggestionDto[],
): EditableAllocationRow[] {
  return suggestions.map((item) => ({
    ruleId: item.ruleId,
    label: item.label,
    targetAccountId: item.targetAccountId,
    targetAccountName: item.targetAccountName,
    mode: item.mode,
    ruleValue: item.ruleValue,
    selected: true,
    amountCents: item.suggestedAmountCents,
    linkedTransactionId: item.linkedTransactionId,
    linkedTransactionDescription: item.linkedTransactionDescription,
    linkedTransactionDueDate: item.linkedTransactionDueDate,
  }));
}

export function AllocationSuggestionSheet({
  open,
  onOpenChange,
  context,
  accounts: providedAccounts,
  onApplied,
}: AllocationSuggestionSheetProps) {
  const { showToast } = useToast();
  const applyMutation = useApplyRecurrenceAllocationsMutation();
  const submitGuard = useSubmissionGuard();

  const shouldFetchSuggestions = Boolean(
    open &&
      context?.recurrenceId &&
      (!context.initialSuggestions || context.initialSuggestions.length === 0),
  );

  const suggestionsQuery = useRecurrenceAllocationSuggestionsQuery(
    context?.recurrenceId ?? null,
    context?.receivedAmountCents
      ? {
          amountCents: context.receivedAmountCents,
          sourceAccountId: context.sourceAccountId ?? undefined,
        }
      : undefined,
    { enabled: shouldFetchSuggestions },
  );

  const accountsQuery = useAccountsQuery({
    enabled: open && !providedAccounts,
  });

  const activeAccounts = useMemo(() => {
    const raw = providedAccounts ?? accountsQuery.data?.accounts ?? [];
    return raw.filter((acc) => acc.archivedAt === null);
  }, [providedAccounts, accountsQuery.data]);

  const resolvedSuggestions = useMemo(() => {
    if (context?.initialSuggestions && context.initialSuggestions.length > 0) {
      return context.initialSuggestions;
    }
    return suggestionsQuery.data?.suggestions ?? [];
  }, [context?.initialSuggestions, suggestionsQuery.data]);

  const resolvedReceivedAmountCents =
    context?.receivedAmountCents ?? suggestionsQuery.data?.receivedAmountCents ?? 0;

  const [rows, setRows] = useState<EditableAllocationRow[]>([]);
  const [sourceAccountId, setSourceAccountId] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      submitGuard.resetIdempotencyKey();
      setFormError(null);
      return;
    }
    submitGuard.resetIdempotencyKey();
    setFormError(null);
  }, [open, submitGuard]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setRows(buildEditableRows(resolvedSuggestions));
  }, [open, resolvedSuggestions]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const preferredSource =
      context?.sourceAccountId ??
      suggestionsQuery.data?.sourceAccountId ??
      resolvedSuggestions[0]?.sourceAccountId ??
      activeAccounts.find((a) => a.role === 'operational')?.id ??
      activeAccounts[0]?.id ??
      '';
    setSourceAccountId(preferredSource);
  }, [
    open,
    context?.sourceAccountId,
    suggestionsQuery.data?.sourceAccountId,
    resolvedSuggestions,
    activeAccounts,
  ]);

  const selectedRows = useMemo(
    () => rows.filter((row) => row.selected && row.amountCents > 0),
    [rows],
  );

  const totalSelectedCents = useMemo(
    () => selectedRows.reduce((sum, row) => sum + row.amountCents, 0),
    [selectedRows],
  );

  const remainingCents = resolvedReceivedAmountCents - totalSelectedCents;
  const exceedsReceived =
    resolvedReceivedAmountCents > 0 && totalSelectedCents > resolvedReceivedAmountCents;

  const accountOptions = useMemo(
    () =>
      activeAccounts.map((acc) => ({
        value: acc.id,
        label: acc.name,
      })),
    [activeAccounts],
  );

  const sourceAccountName = useMemo(
    () => activeAccounts.find((acc) => acc.id === sourceAccountId)?.name ?? null,
    [activeAccounts, sourceAccountId],
  );

  function handleToggleRow(ruleId: string, checked: boolean) {
    setFormError(null);
    submitGuard.resetIdempotencyKey();
    setRows((prev) =>
      prev.map((row) =>
        row.ruleId === ruleId ? { ...row, selected: checked } : row,
      ),
    );
  }

  function handleAmountChange(ruleId: string, nextCents: number) {
    setFormError(null);
    submitGuard.resetIdempotencyKey();
    setRows((prev) =>
      prev.map((row) =>
        row.ruleId === ruleId ? { ...row, amountCents: nextCents } : row,
      ),
    );
  }

  async function handleConfirm() {
    if (!context || applyMutation.isPending || submitGuard.submittingRef.current) {
      return;
    }

    if (!sourceAccountId) {
      setFormError('Selecione a conta de origem da distribuição.');
      return;
    }

    if (selectedRows.length === 0) {
      setFormError('Selecione ao menos uma distribuição com valor maior que R$ 0,00.');
      return;
    }

    setFormError(null);

    await submitGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          const result = await applyMutation.mutateAsync({
            recurrenceId: context.recurrenceId,
            input: {
              sourceAccountId,
              date: getTodayInSaoPaulo(),
              items: selectedRows.map((row) => ({
                targetAccountId: row.targetAccountId,
                amountCents: row.amountCents,
                description: `Distribuição · ${row.label}`,
                reserveTransactionId: row.linkedTransactionId,
              })),
            },
            idempotencyKey,
          });

          const count = result.transfers.length;
          showToast({
            message:
              count === 1
                ? `1 distribuição aplicada · ${formatCentsToBRL(result.totalAllocatedCents)}`
                : `${count} distribuições aplicadas · ${formatCentsToBRL(result.totalAllocatedCents)}`,
            variant: 'positive',
          });
          onApplied?.();
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError(
              'Não foi possível aplicar a distribuição. Nenhum saldo foi alterado.',
            );
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro já exibido inline; chave de idempotência preservada para retentativa
      });
  }

  const isLoading = shouldFetchSuggestions && suggestionsQuery.isPending;
  const isError = shouldFetchSuggestions && suggestionsQuery.isError;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Sugestão de distribuição"
        description={
          context
            ? resolvedReceivedAmountCents > 0
              ? `${context.recurrenceLabel} · ${formatCentsToBRL(resolvedReceivedAmountCents)}`
              : context.recurrenceLabel
            : 'Separe sua entrada nas caixinhas em 1 confirmação.'
        }
      >
        {isLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Carregando sugestões de distribuição"
            className="space-y-3 py-2"
          >
            <Skeleton rounded="control" className="h-16 w-full" />
            <Skeleton rounded="control" className="h-16 w-full" />
          </div>
        ) : isError ? (
          <div className="space-y-4 py-2">
            <div
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3.5 py-3 text-xs font-medium text-semantic-danger"
            >
              Não foi possível carregar as sugestões de distribuição. Nenhum saldo foi alterado.
            </div>
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={() => onOpenChange(false)}
              >
                Dispensar
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={() => {
                  void suggestionsQuery.refetch();
                }}
              >
                Tentar novamente
              </Button>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <div className="space-y-4 py-2 text-center">
            <p className="text-sm text-text-secondary">
              Nenhuma regra de distribuição ativa encontrada para esta entrada.
            </p>
            <Button
              type="button"
              variant="secondary"
              className="w-full min-h-11"
              onClick={() => onOpenChange(false)}
            >
              Fechar
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {formError ? (
              <div
                role="alert"
                className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger"
              >
                {formError}
              </div>
            ) : null}

            {accountOptions.length > 0 ? (
              <Select
                label="Conta de origem"
                value={sourceAccountId}
                onValueChange={(val) => {
                  setSourceAccountId(val);
                  setFormError(null);
                  submitGuard.resetIdempotencyKey();
                }}
                options={accountOptions}
                disabled={applyMutation.isPending}
              />
            ) : sourceAccountName ? (
              <div className="text-xs text-text-secondary">
                Origem: <strong className="text-text-primary">{sourceAccountName}</strong>
              </div>
            ) : null}

            <div className="space-y-2.5">
              {rows.map((row) => (
                <div
                  key={row.ruleId}
                  className="rounded-control bg-surface-subtle border border-border-hairline p-3 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Checkbox
                      label={row.label}
                      description={`Destino: ${row.targetAccountName}`}
                      checked={row.selected}
                      onCheckedChange={(checked) =>
                        handleToggleRow(row.ruleId, checked)
                      }
                      disabled={applyMutation.isPending}
                      className="flex-1 min-w-0"
                    />
                    <Badge variant="neutral" className="mt-2 shrink-0">
                      {row.mode === 'percent'
                        ? formatBpsPercent(row.ruleValue, 0)
                        : 'Fixo'}
                    </Badge>
                  </div>

                  {row.linkedTransactionDescription ? (
                    <p className="text-xs text-semantic-info">
                      Reserva automática para {row.linkedTransactionDescription}
                      {row.linkedTransactionDueDate
                        ? ` (${formatIsoDateShort(row.linkedTransactionDueDate)})`
                        : ''}
                    </p>
                  ) : null}

                  {row.selected ? (
                    <MoneyInput
                      label={`Valor para ${row.label}`}
                      valueCents={row.amountCents}
                      onValueChange={(nextCents) =>
                        handleAmountChange(row.ruleId, nextCents)
                      }
                      disabled={applyMutation.isPending}
                    />
                  ) : null}
                </div>
              ))}
            </div>

            <div className="rounded-control bg-surface-subtle border border-border-hairline p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-text-secondary">Total a distribuir</span>
                <strong className="money-value text-sm font-bold text-semantic-positive">
                  {formatCentsToBRL(totalSelectedCents)}
                </strong>
              </div>
              {resolvedReceivedAmountCents > 0 ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-text-secondary">Restante na conta</span>
                  <strong
                    className={
                      exceedsReceived
                        ? 'money-value text-xs font-bold text-semantic-warning'
                        : 'money-value text-xs font-semibold text-text-primary'
                    }
                  >
                    {formatCentsToBRL(remainingCents)}
                  </strong>
                </div>
              ) : null}
            </div>

            {exceedsReceived ? (
              <div
                role="status"
                className="rounded-control bg-semantic-warning-soft px-3 py-2 text-xs font-medium text-semantic-warning"
              >
                O total selecionado excede o valor recebido. Verifique se há saldo disponível na conta de origem.
              </div>
            ) : null}

            <div className="flex gap-2.5 pt-1">
              <Button
                type="button"
                variant="secondary"
                className="flex-1 min-h-11"
                disabled={applyMutation.isPending}
                onClick={() => onOpenChange(false)}
              >
                Dispensar
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1 min-h-11"
                submitting={applyMutation.isPending}
                submittingLabel="Aplicando…"
                disabled={selectedRows.length === 0 || !sourceAccountId}
                onClick={() => {
                  void handleConfirm();
                }}
              >
                Confirmar distribuição
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
