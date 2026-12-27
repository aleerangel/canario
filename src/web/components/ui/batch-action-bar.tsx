import type { ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';
import { formatCentsToBRL } from './money-input';

export interface BatchActionBarProps {
  selectedCount: number;
  totalCents: number;
  countLabel?: string;
  onReserve?: () => void | Promise<unknown>;
  onPay?: () => void | Promise<unknown>;
  reserveLabel?: string;
  payLabel?: string;
  reserveSubmitting?: boolean;
  paySubmitting?: boolean;
  reserveDisabled?: boolean;
  payDisabled?: boolean;
  actions?: ReactNode;
  ariaLabel?: string;
  className?: string;
}

export function BatchActionBar({
  selectedCount,
  totalCents,
  countLabel,
  onReserve,
  onPay,
  reserveLabel = 'Reservar',
  payLabel = 'Quitar lote',
  reserveSubmitting = false,
  paySubmitting = false,
  reserveDisabled = false,
  payDisabled = false,
  actions,
  ariaLabel = 'Ações em lote',
  className,
}: BatchActionBarProps) {
  if (selectedCount <= 0) {
    return null;
  }

  const resolvedCountLabel =
    countLabel ??
    (selectedCount === 1
      ? '1 selecionada'
      : `${selectedCount} selecionadas`);

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      className={cn(
        'fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-xl',
        'bottom-[calc(5.25rem+var(--safe-area-bottom))] lg:bottom-6',
        'rounded-2xl bg-surface-elevated border border-border-strong shadow-dialog',
        'px-3.5 py-3 safe-area-bottom lg:pb-3',
        'flex items-center justify-between gap-3 min-w-0',
        className,
      )}
    >
      <div className="min-w-0">
        <span className="block text-xs font-medium text-text-secondary tabular-nums">
          {resolvedCountLabel}
        </span>
        <strong className="money-value block text-sm font-bold text-text-primary">
          {formatCentsToBRL(totalCents)}
        </strong>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {actions ?? (
          <>
            {onReserve ? (
              <Button
                variant="row-action"
                size="sm"
                submitting={reserveSubmitting}
                disabled={reserveDisabled}
                onClick={onReserve}
                className="min-h-11 px-3.5"
              >
                {reserveLabel}
              </Button>
            ) : null}
            {onPay ? (
              <Button
                variant="primary"
                size="sm"
                submitting={paySubmitting}
                disabled={payDisabled}
                onClick={onPay}
                className="min-h-11 px-3.5"
              >
                {payLabel}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
