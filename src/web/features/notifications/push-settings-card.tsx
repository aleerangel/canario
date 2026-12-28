import { useEffect, useState } from 'react';
import { Badge, BellIcon, Button, Card, CardContent } from '@web/components/ui';
import { isApiClientError } from '@web/lib/api-client';
import { useToast } from '@web/lib/toast-context';
import { useNetworkStatus } from '@web/offline/network-status';
import {
  useCreatePushSubscriptionMutation,
  useDeletePushSubscriptionMutation,
  useSendTestPushMutation,
} from './use-notifications';
import {
  getCurrentBrowserPushSubscription,
  getNotificationPermission,
  isIosOutsideStandalone,
  isPushSupported,
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
} from './web-push-client';

export interface PushSettingsCardProps {
  vapidPublicKey: string | null;
  subscriptionsCount?: number;
  onManageNotifications?: () => void;
}

export function PushSettingsCard({
  vapidPublicKey,
  subscriptionsCount = 0,
  onManageNotifications,
}: PushSettingsCardProps) {
  const { isOnline } = useNetworkStatus();
  const { showToast } = useToast();

  const createSubscription = useCreatePushSubscriptionMutation();
  const deleteSubscription = useDeletePushSubscriptionMutation();
  const sendTestPush = useSendTestPushMutation();

  const [browserSubscribed, setBrowserSubscribed] = useState(false);
  const [busyAction, setBusyAction] = useState<'toggle' | 'test' | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const supported = isPushSupported();
  const iosNeedsInstall = isIosOutsideStandalone();
  const permission = getNotificationPermission();
  const hasActiveSubscription = browserSubscribed || subscriptionsCount > 0;

  useEffect(() => {
    let active = true;
    void getCurrentBrowserPushSubscription().then((sub) => {
      if (active) {
        setBrowserSubscribed(Boolean(sub));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleEnablePush() {
    if (!isOnline || busyAction) {
      return;
    }
    setStatusError(null);

    if (!vapidPublicKey) {
      setStatusError(
        'As chaves Web Push ainda não foram configuradas no servidor.',
      );
      return;
    }

    setBusyAction('toggle');
    try {
      const payload = await subscribeBrowserToPush(vapidPublicKey);
      await createSubscription.mutateAsync(payload);
      setBrowserSubscribed(true);
      showToast({
        message: 'Web Push ativado neste dispositivo',
        variant: 'positive',
      });
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Não foi possível ativar notificações Web Push.';
      setStatusError(message);
      showToast({ message, variant: 'danger' });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDisablePush() {
    if (!isOnline || busyAction) {
      return;
    }
    setStatusError(null);
    setBusyAction('toggle');
    try {
      const endpoint = await unsubscribeBrowserFromPush();
      if (endpoint) {
        await deleteSubscription.mutateAsync(endpoint);
      }
      setBrowserSubscribed(false);
      showToast({
        message: 'Web Push desativado neste dispositivo',
        variant: 'positive',
      });
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível desativar o Web Push.';
      setStatusError(message);
      showToast({ message, variant: 'danger' });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendTestPush() {
    if (!isOnline || busyAction) {
      return;
    }
    setStatusError(null);
    setBusyAction('test');
    try {
      const result = await sendTestPush.mutateAsync();
      if (result.sentCount > 0) {
        showToast({
          message: `Push de teste enviado para ${result.sentCount} ${result.sentCount === 1 ? 'dispositivo' : 'dispositivos'}.`,
          variant: 'positive',
        });
      } else {
        showToast({
          message: 'Nenhum dispositivo ativo recebeu o push de teste.',
          variant: 'warning',
        });
      }
    } catch (error) {
      const message = isApiClientError(error)
        ? error.message
        : 'Não foi possível enviar o push de teste.';
      setStatusError(message);
      showToast({ message, variant: 'danger' });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="h-10 w-10 rounded-control bg-surface-subtle grid place-items-center text-accent-interactive shrink-0"
            >
              <BellIcon size={18} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-text-primary">
                  Web Push neste dispositivo
                </h2>
                {hasActiveSubscription ? (
                  <Badge variant="positive">Ativo</Badge>
                ) : null}
              </div>
              <p className="text-xs text-text-secondary mt-0.5">
                {hasActiveSubscription
                  ? `Inscrito · ${Math.max(1, subscriptionsCount)} ${Math.max(1, subscriptionsCount) === 1 ? 'dispositivo conectado' : 'dispositivos conectados'}`
                  : 'Receba lembretes mesmo com o app fechado'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {browserSubscribed ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={!isOnline || busyAction !== null}
                submitting={busyAction === 'toggle'}
                submittingLabel="Desativando…"
                onClick={() => {
                  void handleDisablePush();
                }}
              >
                Desativar Push
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                disabled={
                  !isOnline ||
                  !supported ||
                  iosNeedsInstall ||
                  permission === 'denied' ||
                  !vapidPublicKey ||
                  busyAction !== null
                }
                submitting={busyAction === 'toggle'}
                submittingLabel="Ativando…"
                onClick={() => {
                  void handleEnablePush();
                }}
              >
                Ativar Push
              </Button>
            )}

            {hasActiveSubscription ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={!isOnline || busyAction !== null}
                submitting={busyAction === 'test'}
                submittingLabel="Enviando…"
                onClick={() => {
                  void handleSendTestPush();
                }}
              >
                Enviar push de teste
              </Button>
            ) : null}

            {onManageNotifications ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={onManageNotifications}
              >
                Configurar alertas
              </Button>
            ) : null}
          </div>
        </div>

        {iosNeedsInstall ? (
          <div className="rounded-control bg-semantic-info-soft border border-border-hairline px-3.5 py-2.5 text-xs text-semantic-info">
            No iPhone, instale o Canário na Tela de Início (Compartilhar → Adicionar à Tela de Início) e abra o app instalado para ativar notificações Web Push.
          </div>
        ) : null}

        {!iosNeedsInstall && !supported ? (
          <p className="text-xs text-text-muted">
            Este navegador não oferece suporte à API de Web Push.
          </p>
        ) : null}

        {permission === 'denied' ? (
          <p className="text-xs text-semantic-warning">
            As notificações estão bloqueadas neste navegador. Libere a permissão nas configurações do site para ativar o Web Push.
          </p>
        ) : null}

        {!isOnline ? (
          <p className="text-xs text-text-muted">
            Ativar, desativar ou testar Web Push exige conexão com a internet.
          </p>
        ) : null}

        {statusError ? (
          <p role="alert" className="text-xs text-semantic-danger font-medium">
            {statusError}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
