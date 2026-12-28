import { useEffect } from 'react';
import { cn } from './cn';
import { CloseIcon } from './icons';

export type ToastVariant = 'positive' | 'warning' | 'danger' | 'info';

export interface ToastProps {
  open: boolean;
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  className?: string;
}

const DOT_CLASSES: Record<ToastVariant, string> = {
  positive: 'bg-semantic-positive',
  warning: 'bg-semantic-warning',
  danger: 'bg-semantic-danger',
  info: 'bg-semantic-info',
};

const PROGRESS_CLASSES: Record<ToastVariant, string> = {
  positive: 'bg-semantic-positive',
  warning: 'bg-semantic-warning',
  danger: 'bg-semantic-danger',
  info: 'bg-semantic-info',
};

export function Toast({
  open,
  message,
  variant = 'positive',
  durationMs = 3000,
  actionLabel,
  onAction,
  onDismiss,
  className,
}: ToastProps) {
  const isError = variant === 'danger';
  const effectiveDurationMs = isError && durationMs === 3000 ? 0 : durationMs;

  useEffect(() => {
    if (!open || effectiveDurationMs <= 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      onDismiss();
    }, effectiveDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, effectiveDurationMs, onDismiss]);

  if (!open) {
    return null;
  }

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      className={cn(
        'fixed safe-area-toast-top lg:top-5 inset-x-4 lg:left-auto lg:right-5 lg:w-[360px] z-50 overflow-hidden',
        'rounded-control bg-surface-elevated border border-border-strong shadow-toast',
        'text-sm font-medium text-text-primary',
        className,
      )}
    >
      <div className="flex items-center gap-2.5 px-3.5 py-3">
        <span
          aria-hidden="true"
          className={cn('h-2 w-2 rounded-pill shrink-0', DOT_CLASSES[variant])}
        />
        <p className="flex-1 min-w-0 text-sm leading-snug">{message}</p>

        {actionLabel && onAction ? (
          <button
            type="button"
            onClick={onAction}
            className="pressable shrink-0 px-2.5 py-1.5 rounded-btn-row bg-surface-subtle border border-border-strong text-xs font-semibold text-text-primary hover:bg-surface-card cursor-pointer"
          >
            {actionLabel}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso"
          className="pressable shrink-0 grid place-items-center h-8 w-8 rounded-pill text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer"
        >
          <CloseIcon size={14} />
        </button>
      </div>

      {effectiveDurationMs > 0 ? (
        <div
          aria-hidden="true"
          className="h-0.5 w-full bg-border-hairline overflow-hidden"
        >
          <div
            data-testid="toast-progress-bar"
            className={cn(
              'h-full w-full canario-toast-progress',
              PROGRESS_CLASSES[variant],
            )}
            style={{ animationDuration: `${effectiveDurationMs}ms` }}
          />
        </div>
      ) : null}
    </div>
  );
}
