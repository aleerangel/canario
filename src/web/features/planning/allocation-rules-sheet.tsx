import { useEffect, useMemo, useState } from 'react';
import type {
  AllocationRuleInput,
  RecurrenceDto,
} from '@domain/contracts/planning';
import type { AccountSummaryDto } from '@domain/contracts/wallet';
import { MAX_PERCENT_BPS } from '@domain/planning';
import {
  Badge,
  Button,
  MoneyInput,
  Select,
  Sheet,
  SheetContent,
  TextInput,
  formatCentsToBRL,
} from '@web/components/ui';
import { useUpdateRecurrenceMutation } from '@web/features/planning/use-planning';
import { isApiClientError } from '@web/lib/api-client';
import { formatBpsPercent } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';
import { useSubmissionGuard } from '@web/lib/use-submission-guard';

export interface AllocationRulesSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recurrence: RecurrenceDto | null;
  accounts: readonly AccountSummaryDto[];
  onRequestApplyNow?: (recurrence: RecurrenceDto) => void;
}

interface DraftRule {
  localId: string;
  id?: string;
  label: string;
  targetAccountId: string;
  mode: 'fixed_cents' | 'percent';
  value: number;
  linkedRecurrenceId: string | null;
}

const RULE_MODE_OPTIONS = [
  { value: 'fixed_cents', label: 'Valor fixo (R$)' },
  { value: 'percent', label: '% da entrada' },
];

export function AllocationRulesSheet({
  open,
  onOpenChange,
  recurrence,
  accounts,
  onRequestApplyNow,
}: AllocationRulesSheetProps) {
  const { showToast } = useToast();
  const updateRecurrence = useUpdateRecurrenceMutation();
  const submitGuard = useSubmissionGuard();

  const activeAccounts = useMemo(
    () => accounts.filter((acc) => acc.archivedAt === null),
    [accounts],
  );

  // Prioriza caixinhas/reserva de contas como destino, mas permite qualquer conta ativa diferente da origem
  const destinationAccounts = useMemo(() => {
    const candidates = activeAccounts.filter(
      (acc) => acc.id !== recurrence?.accountId,
    );
    const list = candidates.length > 0 ? candidates : activeAccounts;
    return [...list].sort((a, b) => {
      const rank = (role: AccountSummaryDto['role']) => {
        if (role === 'emergency_reserve') return 0;
        if (role === 'goal_pocket') return 1;
        if (role === 'bills_pocket') return 2;
        return 3;
      };
      return rank(a.role) - rank(b.role);
    });
  }, [activeAccounts, recurrence?.accountId]);

  const accountNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of activeAccounts) {
      map.set(acc.id, acc.name);
    }
    return map;
  }, [activeAccounts]);

  const [rules, setRules] = useState<DraftRule[]>([]);
  const [newTargetAccountId, setNewTargetAccountId] = useState('');
  const [newMode, setNewMode] = useState<'fixed_cents' | 'percent'>('fixed_cents');
  const [newAmountCents, setNewAmountCents] = useState(0);
  const [newPercent, setNewPercent] = useState('10');
  const [newLabel, setNewLabel] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      submitGuard.resetIdempotencyKey();
      return;
    }

    submitGuard.resetIdempotencyKey();
    setAddError(null);
    setFormError(null);
    setNewMode('fixed_cents');
    setNewAmountCents(0);
    setNewPercent('10');
    setNewLabel('');
    setNewTargetAccountId(destinationAccounts[0]?.id ?? '');

    if (recurrence) {
      setRules(
        recurrence.allocationRules.map((rule) => ({
          localId: rule.id,
          id: rule.id,
          label: rule.label,
          targetAccountId: rule.targetAccountId,
          mode: rule.mode,
          value: rule.value,
          linkedRecurrenceId: rule.linkedRecurrenceId,
        })),
      );
    } else {
      setRules([]);
    }
  }, [open, recurrence, destinationAccounts, submitGuard]);

  const totalDistributedCents = useMemo(() => {
    if (!recurrence) return 0;
    return rules.reduce((sum, rule) => {
      if (rule.mode === 'fixed_cents') {
        return sum + rule.value;
      }
      return sum + Math.round((recurrence.amountCents * rule.value) / MAX_PERCENT_BPS);
    }, 0);
  }, [rules, recurrence]);

  const exceedsRecurrenceAmount = Boolean(
    recurrence && totalDistributedCents > recurrence.amountCents,
  );

  function handleAddRule() {
    setAddError(null);
    setFormError(null);

    if (!newTargetAccountId) {
      setAddError('Selecione uma conta ou caixinha de destino.');
      return;
    }

    let resolvedValue = 0;
    if (newMode === 'fixed_cents') {
      if (newAmountCents <= 0) {
        setAddError('Informe um valor maior que R$ 0,00.');
        return;
      }
      resolvedValue = newAmountCents;
    } else {
      const parsedPct = Number(newPercent.replace(',', '.'));
      if (!Number.isFinite(parsedPct) || parsedPct <= 0 || parsedPct > 100) {
        setAddError('Informe um percentual entre 1% e 100%.');
        return;
      }
      resolvedValue = Math.round(parsedPct * 100);
    }

    const fallbackName = accountNames.get(newTargetAccountId) ?? 'Destino';
    const label = newLabel.trim() || fallbackName;

    setRules((prev) => [
      ...prev,
      {
        localId: `draft-${Date.now()}-${prev.length}`,
        label,
        targetAccountId: newTargetAccountId,
        mode: newMode,
        value: resolvedValue,
        linkedRecurrenceId: null,
      },
    ]);

    setNewAmountCents(0);
    setNewLabel('');
    submitGuard.resetIdempotencyKey();
  }

  function handleRemoveRule(localId: string) {
    setFormError(null);
    submitGuard.resetIdempotencyKey();
    setRules((prev) => prev.filter((rule) => rule.localId !== localId));
  }

  async function handleSave() {
    if (!recurrence || updateRecurrence.isPending || submitGuard.submittingRef.current) {
      return;
    }

    setFormError(null);
    const payloadRules: AllocationRuleInput[] = rules.map((rule) => ({
      ...(rule.id ? { id: rule.id } : {}),
      label: rule.label,
      targetAccountId: rule.targetAccountId,
      mode: rule.mode,
      value: rule.value,
      linkedRecurrenceId: rule.linkedRecurrenceId,
    }));

    await submitGuard
      .runExclusive(async (idempotencyKey) => {
        try {
          await updateRecurrence.mutateAsync({
            id: recurrence.id,
            input: {
              allocationRules: payloadRules,
              expectedVersion: recurrence.version,
            },
            idempotencyKey,
          });
          showToast({
            message: `Regras de distribuição de "${recurrence.description}" salvas.`,
            variant: 'positive',
          });
          onOpenChange(false);
        } catch (error) {
          if (isApiClientError(error)) {
            setFormError(error.message);
          } else {
            setFormError(
              'Não foi possível salvar as regras de distribuição. Nenhum dado foi alterado.',
            );
          }
          throw error;
        }
      })
      .catch(() => {
        // Erro já exibido inline
      });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Regras de distribuição"
        description={
          recurrence
            ? `${recurrence.description} · ${formatCentsToBRL(recurrence.amountCents)}`
            : 'Configure quanto separar ao confirmar esta entrada.'
        }
      >
        <div className="space-y-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2.5 text-xs font-medium text-semantic-danger"
            >
              {formError}
            </div>
          ) : null}

          {rules.length === 0 ? (
            <div className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-4 text-center text-xs text-text-muted">
              Nenhuma regra configurada ainda. Adicione abaixo para sugerir transferências ao receber esta entrada.
            </div>
          ) : (
            <div className="space-y-2">
              {rules.map((rule) => {
                const calculatedCents =
                  rule.mode === 'fixed_cents'
                    ? rule.value
                    : Math.round(
                        ((recurrence?.amountCents ?? 0) * rule.value) /
                          MAX_PERCENT_BPS,
                      );
                const targetName =
                  accountNames.get(rule.targetAccountId) ?? 'Conta / Caixinha';

                return (
                  <div
                    key={rule.localId}
                    className="rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-body-compact font-semibold text-text-primary">
                          {rule.label}
                        </span>
                        {rule.label !== targetName ? (
                          <Badge variant="neutral">{targetName}</Badge>
                        ) : null}
                      </div>
                      <p className="money-value text-xs text-text-secondary mt-0.5">
                        {rule.mode === 'percent'
                          ? `${formatBpsPercent(rule.value, 0)} (${formatCentsToBRL(calculatedCents)})`
                          : formatCentsToBRL(calculatedCents)}
                      </p>
                    </div>

                    <Button
                      type="button"
                      variant="row-action"
                      size="sm"
                      onClick={() => handleRemoveRule(rule.localId)}
                      disabled={updateRecurrence.isPending}
                      className="min-h-11 lg:min-h-9 shrink-0"
                    >
                      Remover
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="border-t border-border-hairline pt-3.5 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
              Adicionar regra
            </p>

            {addError ? (
              <div
                role="alert"
                className="rounded-control bg-semantic-danger-soft border border-semantic-danger-border px-3 py-2 text-xs font-medium text-semantic-danger"
              >
                {addError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Destino"
                value={newTargetAccountId}
                onValueChange={(val) => {
                  setNewTargetAccountId(val);
                  setAddError(null);
                }}
                options={destinationAccounts.map((acc) => ({
                  value: acc.id,
                  label: acc.name,
                }))}
                placeholder={
                  destinationAccounts.length === 0
                    ? 'Cadastre uma caixinha'
                    : 'Selecionar destino'
                }
                disabled={updateRecurrence.isPending || destinationAccounts.length === 0}
              />

              <Select
                label="Tipo"
                value={newMode}
                onValueChange={(val) => {
                  setNewMode(val as 'fixed_cents' | 'percent');
                  setAddError(null);
                }}
                options={RULE_MODE_OPTIONS}
                disabled={updateRecurrence.isPending}
              />
            </div>

            {newMode === 'fixed_cents' ? (
              <MoneyInput
                label="Valor da regra"
                valueCents={newAmountCents}
                onValueChange={(val) => {
                  setNewAmountCents(val);
                  setAddError(null);
                }}
                disabled={updateRecurrence.isPending}
              />
            ) : (
              <TextInput
                label="Percentual da entrada (%)"
                type="text"
                inputMode="decimal"
                value={newPercent}
                onChange={(event) => {
                  setNewPercent(event.target.value);
                  setAddError(null);
                }}
                hint={
                  recurrence && Number(newPercent.replace(',', '.')) > 0
                    ? `Equivale a ${formatCentsToBRL(
                        Math.round(
                          (recurrence.amountCents *
                            Math.round(Number(newPercent.replace(',', '.')) * 100)) /
                            MAX_PERCENT_BPS,
                        ),
                      )} por recebimento`
                    : undefined
                }
                disabled={updateRecurrence.isPending}
              />
            )}

            <TextInput
              label="Rótulo (opcional)"
              placeholder="Ex.: Reserva de Emergência, Casamento…"
              value={newLabel}
              onChange={(event) => setNewLabel(event.target.value)}
              disabled={updateRecurrence.isPending}
            />

            <Button
              type="button"
              variant="secondary"
              className="w-full min-h-11"
              disabled={updateRecurrence.isPending || destinationAccounts.length === 0}
              onClick={handleAddRule}
            >
              + Adicionar regra
            </Button>
          </div>

          <div className="rounded-control bg-surface-subtle border border-border-hairline px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-text-secondary">Total distribuído</span>
            <strong
              className={
                exceedsRecurrenceAmount
                  ? 'money-value text-sm font-bold text-semantic-warning'
                  : 'money-value text-sm font-bold text-semantic-positive'
              }
            >
              {formatCentsToBRL(totalDistributedCents)}
            </strong>
          </div>

          {exceedsRecurrenceAmount ? (
            <p className="text-xs text-semantic-warning">
              O total distribuído ultrapassa o valor padrão desta entrada recorrente.
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2.5 pt-1">
            {recurrence &&
            recurrence.allocationRules.length > 0 &&
            onRequestApplyNow ? (
              <Button
                type="button"
                variant="secondary"
                className="w-full min-h-11"
                disabled={updateRecurrence.isPending}
                onClick={() => {
                  onOpenChange(false);
                  onRequestApplyNow(recurrence);
                }}
              >
                Aplicar distribuição agora
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              className="flex-1 min-h-11"
              disabled={updateRecurrence.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              className="flex-1 min-h-11"
              submitting={updateRecurrence.isPending}
              submittingLabel="Salvando…"
              onClick={() => {
                void handleSave();
              }}
            >
              Salvar regras
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
