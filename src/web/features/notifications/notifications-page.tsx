import { useId, useState } from 'react';
import type {
  NotificationAlertType,
  NotificationDto,
  UpdateNotificationPreferencesInput,
} from '@domain/contracts/notifications';
import {
  AppShellHeaderLeft,
  Badge,
  BellIcon,
  Button,
  Card,
  CardContent,
  ChevronRightIcon,
  SegmentedControl,
  Skeleton,
  Switch,
  cn,
  type SegmentedControlOption,
} from '@web/components/ui';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import { isApiClientError } from '@web/lib/api-client';
import { formatIsoDateShort } from '@web/lib/format';
import { useToast } from '@web/lib/toast-context';
import { PushSettingsCard } from './push-settings-card';
import {
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotificationsQuery,
  useUpdateNotificationPreferencesMutation,
} from './use-notifications';

export interface NotificationsPageProps {
  onNavigate?: (path: string) => void;
}

type NotificationsTab = 'alerts' | 'prefs';

const TAB_OPTIONS: readonly SegmentedControlOption<NotificationsTab>[] = [
  { value: 'alerts', label: 'Alertas' },
  { value: 'prefs', label: 'Preferências & Push' },
];

function getAlertBadge(alertType: NotificationAlertType): {
  label: string;
  variant: 'danger' | 'warning' | 'info' | 'positive';
} {
  switch (alertType) {
    case 'fiado_overdue':
      return { label: 'Vencido', variant: 'danger' };
    case 'invoice_due':
    case 'upcoming_expense':
      return { label: 'Vencimento', variant: 'warning' };
    case 'invoice_closing':
      return { label: 'Fatura', variant: 'info' };
    case 'fiado_upcoming':
      return { label: 'Fiado', variant: 'warning' };
    case 'overdue_income':
      return { label: 'Receita', variant: 'info' };
    case 'push_test':
      return { label: 'Teste', variant: 'positive' };
  }
}

function formatCreatedAtDate(isoString: string): string {
  const datePart = isoString.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return formatIsoDateShort(datePart);
  }
  return isoString;
}

export function NotificationsPage({ onNavigate }: NotificationsPageProps) {
  const [activeTab, setActiveTab] = useState<NotificationsTab>('alerts');
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const { showToast } = useToast();

  const expenseDaysId = useId();
  const invoiceDaysId = useId();
  const fiadoDaysId = useId();

  const notificationsQuery = useNotificationsQuery();
  const markReadMutation = useMarkNotificationReadMutation();
  const markAllReadMutation = useMarkAllNotificationsReadMutation();
  const updatePrefsMutation = useUpdateNotificationPreferencesMutation();

  const data = notificationsQuery.data;
  const unreadCount = data?.unreadCount ?? 0;
  const items = data?.items ?? [];
  const preferences = data?.preferences;

  async function handleMarkRead(item: NotificationDto) {
    if (item.readAt !== null || markReadMutation.isPending) {
      return;
    }
    try {
      const result = await markReadMutation.mutateAsync({
        id: item.id,
        title: item.title,
      });
      showToast({
        message: result.queuedOffline
          ? 'Leitura salva na fila segura offline'
          : 'Notificação marcada como lida',
        variant: 'positive',
      });
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível marcar a notificação como lida.';
      showToast({ message, variant: 'danger' });
    }
  }

  async function handleOpenTarget(item: NotificationDto) {
    if (item.readAt === null) {
      void markReadMutation.mutateAsync({ id: item.id, title: item.title }).catch(() => undefined);
    }
    if (item.targetRoute && item.targetRoute.startsWith('/')) {
      onNavigate?.(item.targetRoute);
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markAllReadMutation.isPending) {
      return;
    }
    try {
      const result = await markAllReadMutation.mutateAsync({});
      showToast({
        message: result.queuedOffline
          ? 'Ação salva na fila segura offline'
          : 'Todas as notificações marcadas como lidas',
        variant: 'positive',
      });
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível marcar todas como lidas.';
      showToast({ message, variant: 'danger' });
    }
  }

  async function handleUpdatePreference(
    patch: Omit<UpdateNotificationPreferencesInput, 'expectedVersion'>,
  ) {
    if (!preferences || updatePrefsMutation.isPending) {
      return;
    }
    setConflictMessage(null);
    try {
      const result = await updatePrefsMutation.mutateAsync({
        input: {
          ...patch,
          expectedVersion: preferences.version,
        },
      });
      showToast({
        message: result.queuedOffline
          ? 'Preferência salva na fila segura offline'
          : 'Preferência de alerta atualizada',
        variant: 'positive',
      });
    } catch (error) {
      if (isApiClientError(error) && error.httpStatus === 409) {
        const msg =
          'Suas preferências foram atualizadas em outro dispositivo. Recarregue para sincronizar a versão mais recente.';
        setConflictMessage(msg);
        showToast({ message: msg, variant: 'warning' });
        return;
      }
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível atualizar a preferência de alerta.';
      showToast({ message, variant: 'danger' });
    }
  }

  return (
    <section className="max-w-[680px] space-y-4">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          Notificações
        </h1>
      </AppShellHeaderLeft>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <SegmentedControl<NotificationsTab>
          label="Seções de notificações"
          value={activeTab}
          onValueChange={(next) => setActiveTab(next)}
          options={TAB_OPTIONS}
          className="max-w-[360px]"
        />

        {unreadCount > 0 ? (
          <div className="flex items-center gap-2">
            <Badge variant="info" className="tabular-nums">
              {unreadCount} {unreadCount === 1 ? 'nova' : 'novas'}
            </Badge>

            {activeTab === 'alerts' ? (
              <Button
                variant="secondary"
                size="sm"
                submitting={markAllReadMutation.isPending}
                submittingLabel="Marcando…"
                onClick={() => {
                  void handleMarkAllRead();
                }}
              >
                Marcar todas como lidas
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {notificationsQuery.isPending ? (
        <div role="status" aria-busy="true" aria-label="Carregando notificações" className="space-y-3">
          <Skeleton rounded="card" className="h-24 w-full" />
          <Skeleton rounded="card" className="h-44 w-full" />
        </div>
      ) : notificationsQuery.isError || !data ? (
        <ScreenStateView
          state="error"
          icon={<BellIcon size={24} />}
          emptyTitle="Notificações"
          emptyDescription=""
          errorTitle="Não foi possível carregar as notificações"
          errorDescription="Nenhum saldo foi alterado. Verifique sua conexão e tente novamente."
          onRetry={() => {
            void notificationsQuery.refetch();
          }}
        />
      ) : activeTab === 'alerts' ? (
        items.length === 0 ? (
          <ScreenStateView
            state="empty"
            icon={<BellIcon size={24} />}
            emptyTitle="Tudo em dia por aqui"
            emptyDescription="Nenhum alerta pendente no momento."
            emptyActionLabel="Voltar ao Painel"
            onEmptyAction={() => onNavigate?.('/painel')}
          />
        ) : (
          <Card>
            <ul aria-label="Lista de notificações">
              {items.map((item) => {
                const isUnread = item.readAt === null;
                const typeBadge = getAlertBadge(item.alertType);
                return (
                  <li
                    key={item.id}
                    className={cn(
                      'flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3.5 border-b border-border-hairline last:border-b-0 border-l-[3px]',
                      isUnread
                        ? 'border-l-accent-interactive bg-accent-interactive-soft/30'
                        : 'border-l-transparent',
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-text-primary">
                          {item.title}
                        </p>
                        {isUnread ? <Badge variant="info">Nova</Badge> : null}
                        <Badge variant={typeBadge.variant}>{typeBadge.label}</Badge>
                      </div>
                      <p className="text-xs text-text-secondary">{item.body}</p>
                      <p className="text-xs text-text-muted tabular-nums">
                        {formatCreatedAtDate(item.createdAt)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isUnread ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={markReadMutation.isPending}
                          onClick={() => {
                            void handleMarkRead(item);
                          }}
                        >
                          Marcar lida
                        </Button>
                      ) : null}

                      {item.targetRoute && item.targetRoute.startsWith('/') ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Abrir ${item.title}`}
                          onClick={() => {
                            void handleOpenTarget(item);
                          }}
                        >
                          <span>Abrir</span>
                          <ChevronRightIcon size={14} />
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        )
      ) : (
        <div className="space-y-4">
          <PushSettingsCard
            vapidPublicKey={data.vapidPublicKey}
            subscriptionsCount={data.pushSubscriptionsCount}
          />

          {conflictMessage ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-semantic-warning-soft border border-semantic-warning-border px-3.5 py-3 text-xs text-semantic-warning font-medium"
            >
              <span>{conflictMessage}</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setConflictMessage(null);
                  void notificationsQuery.refetch();
                }}
              >
                Recarregar
              </Button>
            </div>
          ) : null}

          {preferences ? (
            <Card>
              <CardContent className="p-0 divide-y divide-border-hairline">
                {/* 1. Vencimentos próximos */}
                <div className="p-4 space-y-3">
                  <Switch
                    label="Vencimentos próximos"
                    description={`Avisar ${preferences.upcomingExpenseDays} ${preferences.upcomingExpenseDays === 1 ? 'dia' : 'dias'} antes do vencimento`}
                    checked={preferences.upcomingExpenseEnabled}
                    disabled={updatePrefsMutation.isPending}
                    onCheckedChange={(checked) => {
                      void handleUpdatePreference({ upcomingExpenseEnabled: checked });
                    }}
                  />
                  {preferences.upcomingExpenseEnabled ? (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <label
                        htmlFor={expenseDaysId}
                        className="text-xs font-medium text-text-secondary"
                      >
                        Antecedência (dias)
                      </label>
                      <select
                        id={expenseDaysId}
                        value={String(preferences.upcomingExpenseDays)}
                        disabled={updatePrefsMutation.isPending}
                        onChange={(event) => {
                          void handleUpdatePreference({
                            upcomingExpenseDays: Number(event.target.value),
                          });
                        }}
                        className="h-11 min-w-[96px] px-3 rounded-control bg-surface-subtle border border-border-strong text-base lg:text-sm text-text-primary tabular-nums"
                      >
                        {[0, 1, 2, 3, 5, 7, 15].map((days) => (
                          <option key={days} value={days}>
                            {days === 0 ? 'No dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>

                {/* 2. Faturas de cartão */}
                <div className="p-4 space-y-3">
                  <Switch
                    label="Fechamento e vencimento de faturas"
                    description={`Avisar ${preferences.invoiceDaysBefore} ${preferences.invoiceDaysBefore === 1 ? 'dia' : 'dias'} antes`}
                    checked={preferences.invoiceAlertsEnabled}
                    disabled={updatePrefsMutation.isPending}
                    onCheckedChange={(checked) => {
                      void handleUpdatePreference({ invoiceAlertsEnabled: checked });
                    }}
                  />
                  {preferences.invoiceAlertsEnabled ? (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <label
                        htmlFor={invoiceDaysId}
                        className="text-xs font-medium text-text-secondary"
                      >
                        Antecedência faturas (dias)
                      </label>
                      <select
                        id={invoiceDaysId}
                        value={String(preferences.invoiceDaysBefore)}
                        disabled={updatePrefsMutation.isPending}
                        onChange={(event) => {
                          void handleUpdatePreference({
                            invoiceDaysBefore: Number(event.target.value),
                          });
                        }}
                        className="h-11 min-w-[96px] px-3 rounded-control bg-surface-subtle border border-border-strong text-base lg:text-sm text-text-primary tabular-nums"
                      >
                        {[0, 1, 2, 3, 5, 7].map((days) => (
                          <option key={days} value={days}>
                            {days === 0 ? 'No dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>

                {/* 3. Fiados */}
                <div className="p-4 space-y-3">
                  <Switch
                    label="Fiados a vencer ou vencidos"
                    description={`Avisar ${preferences.fiadoDaysBefore} ${preferences.fiadoDaysBefore === 1 ? 'dia' : 'dias'} antes`}
                    checked={preferences.fiadoAlertsEnabled}
                    disabled={updatePrefsMutation.isPending}
                    onCheckedChange={(checked) => {
                      void handleUpdatePreference({ fiadoAlertsEnabled: checked });
                    }}
                  />
                  {preferences.fiadoAlertsEnabled ? (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <label
                        htmlFor={fiadoDaysId}
                        className="text-xs font-medium text-text-secondary"
                      >
                        Antecedência fiados (dias)
                      </label>
                      <select
                        id={fiadoDaysId}
                        value={String(preferences.fiadoDaysBefore)}
                        disabled={updatePrefsMutation.isPending}
                        onChange={(event) => {
                          void handleUpdatePreference({
                            fiadoDaysBefore: Number(event.target.value),
                          });
                        }}
                        className="h-11 min-w-[96px] px-3 rounded-control bg-surface-subtle border border-border-strong text-base lg:text-sm text-text-primary tabular-nums"
                      >
                        {[0, 1, 2, 3, 5, 7].map((days) => (
                          <option key={days} value={days}>
                            {days === 0 ? 'No dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>

                {/* 4. Receita prevista atrasada */}
                <div className="p-4">
                  <Switch
                    label="Receita prevista atrasada"
                    description="Avisa quando uma entrada planejada não foi confirmada na data"
                    checked={preferences.overdueIncomeEnabled}
                    disabled={updatePrefsMutation.isPending}
                    onCheckedChange={(checked) => {
                      void handleUpdatePreference({ overdueIncomeEnabled: checked });
                    }}
                  />
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </section>
  );
}
