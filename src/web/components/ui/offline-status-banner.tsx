import { cn } from './cn';
import { WifiOffIcon } from './icons';

export interface OfflineStatusBannerProps {
  offline: boolean;
  lastSyncMinutesAgo?: number | null;
  queuedCount?: number;
  className?: string;
}

export function OfflineStatusBanner({
  offline,
  lastSyncMinutesAgo = null,
  queuedCount = 0,
  className,
}: OfflineStatusBannerProps) {
  if (!offline && queuedCount <= 0) {
    return null;
  }

  const syncText =
    lastSyncMinutesAgo === null
      ? 'Offline · Aguardando reconexão'
      : lastSyncMinutesAgo <= 0
        ? 'Offline · Última sinc. agora'
        : `Offline · Última sinc. há ${lastSyncMinutesAgo} min`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 mb-3.5 rounded-control',
        'bg-semantic-warning-soft border border-semantic-warning-border text-semantic-warning',
        'text-xs font-semibold',
        className,
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOffIcon size={16} />
        <span>{offline ? syncText : 'Sincronizando pendências salvas offline'}</span>
      </div>

      {queuedCount > 0 ? (
        <span className="px-2 py-0.5 rounded-pill bg-semantic-warning-pill text-semantic-warning-pill-text text-xs font-bold tabular-nums whitespace-nowrap">
          {queuedCount} na fila segura
        </span>
      ) : null}
    </div>
  );
}
