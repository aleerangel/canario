import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircleIcon,
  Badge,
  Button,
  Dialog,
  DialogContent,
  formatCentsToBRL,
} from '@web/components/ui';
import { useToast } from '@web/lib/toast-context';
import {
  resolveConflictKeepServer,
  resolveConflictReapply,
  type OutboxMutationItem,
} from './outbox';

export interface ConflictResolutionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conflictItem: OutboxMutationItem | null;
}

const FIELD_LABELS: Record<string, string> = {
  description: 'Descrição',
  amountCents: 'Valor',
  status: 'Status',
  dueDate: 'Vencimento',
  paidDate: 'Data de pagamento',
  notes: 'Observação',
  expectedVersion: 'Versão enviada',
  currentVersion: 'Versão no servidor',
  version: 'Versão',
  upcomingExpenseEnabled: 'Vencimentos próximos',
  upcomingExpenseDays: 'Antecedência vencimentos',
  invoiceAlertsEnabled: 'Alertas de fatura',
  invoiceDaysBefore: 'Antecedência fatura',
  fiadoAlertsEnabled: 'Alertas de fiado',
  fiadoDaysBefore: 'Antecedência fiado',
  overdueIncomeEnabled: 'Receita prevista atrasada',
  pushEnabled: 'Web Push',
};

function formatFieldValue(key: string, value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Ativado' : 'Desativado';
  }
  if (typeof value === 'number') {
    if (key.toLowerCase().includes('cents')) {
      return formatCentsToBRL(value);
    }
    if (key.toLowerCase().includes('days')) {
      return `${value} ${value === 1 ? 'dia' : 'dias'}`;
    }
    return String(value);
  }
  if (typeof value === 'string') {
    return value;
  }
  return JSON.stringify(value);
}

function extractReadableEntries(
  record: Record<string, unknown> | null | undefined,
): Array<{ label: string; value: string; isMoney: boolean }> {
  if (!record) {
    return [];
  }
  const hiddenKeys = new Set(['id', 'userId', 'createdAt', 'updatedAt', 'fieldErrors']);
  return Object.entries(record)
    .filter(([key, value]) => !hiddenKeys.has(key) && value !== undefined)
    .slice(0, 8)
    .map(([key, value]) => ({
      label: FIELD_LABELS[key] ?? key,
      value: formatFieldValue(key, value),
      isMoney: key.toLowerCase().includes('cents'),
    }));
}

export function ConflictResolutionDialog({
  open,
  onOpenChange,
  conflictItem,
}: ConflictResolutionDialogProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [submittingAction, setSubmittingAction] = useState<'keep' | 'reapply' | null>(null);

  if (!conflictItem) {
    return null;
  }

  const localEntries = extractReadableEntries(conflictItem.body);
  const serverEntries = extractReadableEntries(
    conflictItem.conflictPayload?.serverSnapshot ?? null,
  );
  const canReapply =
    conflictItem.body !== null &&
    conflictItem.body !== undefined &&
    (conflictItem.conflictPayload?.code === 'VERSION_CONFLICT' ||
      typeof conflictItem.conflictPayload?.currentVersion === 'number');

  async function handleKeepServer() {
    if (!conflictItem || submittingAction) {
      return;
    }
    setSubmittingAction('keep');
    try {
      await resolveConflictKeepServer(conflictItem.id, { queryClient });
      showToast({
        message: 'Versão do servidor mantida e item removido da fila.',
        variant: 'positive',
      });
      onOpenChange(false);
    } finally {
      setSubmittingAction(null);
    }
  }

  async function handleReapply() {
    if (!conflictItem || submittingAction) {
      return;
    }
    setSubmittingAction('reapply');
    try {
      const result = await resolveConflictReapply(conflictItem.id, { queryClient });
      if (result.conflictCount === 0) {
        showToast({
          message: 'Sua alteração foi reaplicada com sucesso.',
          variant: 'positive',
        });
        onOpenChange(false);
      } else {
        showToast({
          message: 'Novo conflito detectado. Revise as versões antes de continuar.',
          variant: 'warning',
        });
      }
    } finally {
      setSubmittingAction(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Conflito de sincronização"
        description={`${conflictItem.operationLabel} · ${conflictItem.entityLabel}`}
      >
        <div className="space-y-4">
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-control bg-semantic-warning-soft border border-semantic-warning-border px-3.5 py-3 text-xs text-semantic-warning font-medium"
          >
            <AlertCircleIcon size={16} className="mt-0.5 shrink-0" />
            <p>
              {conflictItem.conflictPayload?.message ??
                'Este registro foi alterado no servidor enquanto você estava offline. Escolha qual versão deve prevalecer.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-control bg-surface-subtle border border-border-hairline p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-text-primary">
                  Sua alteração local
                </span>
                <Badge variant="info">Fila offline</Badge>
              </div>
              {localEntries.length > 0 ? (
                <dl className="space-y-1.5 text-xs">
                  {localEntries.map((entry) => (
                    <div
                      key={entry.label}
                      className="flex items-baseline justify-between gap-2"
                    >
                      <dt className="text-text-muted">{entry.label}</dt>
                      <dd
                        className={
                          entry.isMoney
                            ? 'money-value font-semibold text-text-primary'
                            : 'font-semibold text-text-primary text-right'
                        }
                      >
                        {entry.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-text-secondary">
                  {conflictItem.operationLabel}
                </p>
              )}
            </div>

            <div className="rounded-control bg-surface-subtle border border-border-hairline p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-text-primary">
                  Versão no servidor
                </span>
                {typeof conflictItem.conflictPayload?.currentVersion === 'number' ? (
                  <Badge variant="warning">
                    v{conflictItem.conflictPayload.currentVersion}
                  </Badge>
                ) : (
                  <Badge variant="neutral">Atual</Badge>
                )}
              </div>
              {serverEntries.length > 0 ? (
                <dl className="space-y-1.5 text-xs">
                  {serverEntries.map((entry) => (
                    <div
                      key={entry.label}
                      className="flex items-baseline justify-between gap-2"
                    >
                      <dt className="text-text-muted">{entry.label}</dt>
                      <dd
                        className={
                          entry.isMoney
                            ? 'money-value font-semibold text-text-primary'
                            : 'font-semibold text-text-primary text-right'
                        }
                      >
                        {entry.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-text-secondary">
                  Os dados mais recentes estão salvos no servidor.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-border-hairline">
            <Button
              variant="secondary"
              disabled={submittingAction !== null}
              submitting={submittingAction === 'keep'}
              submittingLabel="Aplicando…"
              onClick={() => {
                void handleKeepServer();
              }}
            >
              Manter versão do servidor
            </Button>
            {canReapply ? (
              <Button
                variant="primary"
                disabled={submittingAction !== null}
                submitting={submittingAction === 'reapply'}
                submittingLabel="Reaplicando…"
                onClick={() => {
                  void handleReapply();
                }}
              >
                Reaplicar minha alteração
              </Button>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
