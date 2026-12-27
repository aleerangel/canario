import type { HTMLAttributes, MouseEventHandler, ReactNode } from 'react';
import { cn } from './cn';

export type ListRowStatus = 'default' | 'overdue' | 'pending' | 'reserved';
export type ListRowIconTone = 'neutral' | 'positive' | 'info' | 'danger' | 'warning';
export type ListRowValueTone = 'default' | 'positive' | 'info' | 'danger' | 'muted';

export interface ListRowProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'onClick'> {
  icon?: ReactNode;
  iconTone?: ListRowIconTone;
  title: ReactNode;
  metadata?: ReactNode;
  value?: ReactNode;
  valueTone?: ListRowValueTone;
  badge?: ReactNode;
  status?: ListRowStatus;
  leadingSlot?: ReactNode;
  trailingSlot?: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  actionLabel?: string;
}

const STATUS_CLASSES: Record<ListRowStatus, string> = {
  default: 'border-l-transparent',
  overdue: 'border-l-semantic-danger bg-row-overdue',
  pending: 'border-l-semantic-warning bg-row-pending',
  reserved: 'border-l-semantic-info bg-row-reserved',
};

const ICON_TONE_CLASSES: Record<ListRowIconTone, string> = {
  neutral: 'bg-surface-subtle text-text-secondary',
  positive: 'bg-semantic-positive-soft text-semantic-positive',
  info: 'bg-semantic-info-soft text-semantic-info',
  danger: 'bg-semantic-danger-soft text-semantic-danger',
  warning: 'bg-semantic-warning-soft text-semantic-warning',
};

const VALUE_TONE_CLASSES: Record<ListRowValueTone, string> = {
  default: 'text-text-primary',
  positive: 'text-semantic-positive',
  info: 'text-semantic-info',
  danger: 'text-semantic-danger',
  muted: 'text-text-secondary',
};

export function ListRow({
  icon,
  iconTone = 'neutral',
  title,
  metadata,
  value,
  valueTone = 'default',
  badge,
  status = 'default',
  leadingSlot,
  trailingSlot,
  onClick,
  actionLabel,
  className,
  ...props
}: ListRowProps) {
  const mainContent = (
    <>
      {icon ? (
        <span
          className={cn(
            'w-9 h-9 rounded-control shrink-0 inline-flex items-center justify-center',
            ICON_TONE_CLASSES[iconTone],
          )}
        >
          {icon}
        </span>
      ) : null}

      <div className="flex-1 min-w-0 text-left">
        <div className="text-sm font-semibold text-text-primary leading-snug break-words">
          {title}
        </div>
        {metadata ? (
          <div className="text-xs text-text-secondary mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
            {metadata}
          </div>
        ) : null}
      </div>

      {value !== undefined || badge !== undefined ? (
        <div className="shrink-0 flex flex-col items-end gap-1">
          {value !== undefined ? (
            <span
              className={cn(
                'money-value text-sm font-bold',
                VALUE_TONE_CLASSES[valueTone],
              )}
            >
              {value}
            </span>
          ) : null}
          {badge}
        </div>
      ) : null}
    </>
  );

  return (
    <div
      data-status={status}
      className={cn(
        'flex items-center gap-3 px-4 py-3 border-b border-border-hairline last:border-b-0 border-l-[3px] min-w-0 transition-colors',
        STATUS_CLASSES[status],
        onClick && 'hover:bg-row-hover',
        className,
      )}
      {...props}
    >
      {leadingSlot ? <div className="shrink-0 flex items-center">{leadingSlot}</div> : null}

      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="pressable flex-1 min-w-0 flex items-center gap-3 bg-transparent border-0 p-0 text-left cursor-pointer min-h-11 rounded-btn-row"
        >
          {actionLabel ? <span className="sr-only">{actionLabel}: </span> : null}
          {mainContent}
        </button>
      ) : (
        <div className="flex-1 min-w-0 flex items-center gap-3">{mainContent}</div>
      )}

      {trailingSlot ? <div className="shrink-0 flex items-center">{trailingSlot}</div> : null}
    </div>
  );
}
