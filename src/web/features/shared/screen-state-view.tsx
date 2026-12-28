import type { ReactNode } from 'react';
import {
  Button,
  Card,
  CardContent,
  OfflineStatusBanner,
  Skeleton,
} from '@web/components/ui';

export type ScreenLifecycleState =
  | 'normal'
  | 'loading'
  | 'empty'
  | 'error'
  | 'offline'
  | 'submitting'
  | 'success';

export interface ScreenStateViewProps {
  state: ScreenLifecycleState;
  icon: ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void | Promise<unknown>;
  errorTitle?: string;
  errorDescription?: string;
  onRetry?: () => void | Promise<unknown>;
  errorSecondaryActionLabel?: string;
  onErrorSecondaryAction?: () => void | Promise<unknown>;
  offline?: boolean;
  lastSyncMinutesAgo?: number | null;
  queuedCount?: number;
  submittingLabel?: string;
  successMessage?: string;
  children?: ReactNode;
}

export function ScreenStateView({
  state,
  icon,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  errorTitle = 'Não foi possível carregar os dados',
  errorDescription = 'Nenhum saldo foi alterado. Verifique sua conexão e tente novamente.',
  onRetry,
  errorSecondaryActionLabel,
  onErrorSecondaryAction,
  offline = false,
  lastSyncMinutesAgo = null,
  queuedCount = 0,
  submittingLabel = 'Salvando…',
  successMessage,
  children,
}: ScreenStateViewProps) {
  const showOfflineBanner = offline || state === 'offline';

  return (
    <div className="space-y-4">
      {showOfflineBanner ? (
        <OfflineStatusBanner
          offline
          lastSyncMinutesAgo={lastSyncMinutesAgo}
          queuedCount={queuedCount}
        />
      ) : null}

      {state === 'success' && successMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-control bg-semantic-positive-soft border border-border-hairline px-3.5 py-2.5 text-sm font-medium text-semantic-positive"
        >
          {successMessage}
        </div>
      ) : null}

      {state === 'loading' ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Carregando conteúdo"
          className="space-y-3.5 max-w-[680px]"
        >
          <Skeleton rounded="card" className="h-36 w-full" />
          <Skeleton rounded="card" className="h-24 w-full" />
          <Skeleton rounded="card" className="h-24 w-full" />
        </div>
      ) : null}

      {state === 'error' ? (
        <Card role="alert" className="max-w-[440px] mx-auto my-8 text-center">
          <CardContent className="py-10 px-6 flex flex-col items-center">
            <div
              aria-hidden="true"
              className="h-13 w-13 rounded-fab bg-semantic-danger-soft text-semantic-danger grid place-items-center mb-3.5"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 8v4" />
                <path d="M12 16h.01" />
              </svg>
            </div>
            <h2 className="text-base font-bold text-text-primary mb-1.5">
              {errorTitle}
            </h2>
            <p className="text-sm text-text-secondary mb-5 max-w-[340px]">
              {errorDescription}
            </p>
            {onRetry || (errorSecondaryActionLabel && onErrorSecondaryAction) ? (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {onRetry ? (
                  <Button variant="primary" onClick={onRetry}>
                    Tentar novamente
                  </Button>
                ) : null}
                {errorSecondaryActionLabel && onErrorSecondaryAction ? (
                  <Button variant="secondary" onClick={onErrorSecondaryAction}>
                    {errorSecondaryActionLabel}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {state === 'empty' || state === 'submitting' ? (
        <Card className="max-w-[440px] mx-auto my-8 text-center">
          <CardContent className="py-10 px-6 flex flex-col items-center">
            <div
              aria-hidden="true"
              className="h-13 w-13 rounded-fab bg-surface-subtle text-accent-interactive grid place-items-center mb-3.5"
            >
              {icon}
            </div>
            <h2 className="text-base font-bold text-text-primary mb-1.5">
              {emptyTitle}
            </h2>
            <p className="text-sm text-text-secondary mb-5 max-w-[340px]">
              {emptyDescription}
            </p>
            {emptyActionLabel && onEmptyAction ? (
              <Button
                variant="primary"
                submitting={state === 'submitting'}
                submittingLabel={submittingLabel}
                onClick={onEmptyAction}
              >
                {emptyActionLabel}
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {state === 'normal' || state === 'offline' || state === 'success'
        ? children
        : null}
    </div>
  );
}
