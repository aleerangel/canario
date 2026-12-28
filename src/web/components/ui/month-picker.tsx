import { cn } from './cn';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';

export interface MonthPickerProps {
  label: string;
  onPrevious: () => void;
  onNext: () => void;
  previousLabel?: string;
  nextLabel?: string;
  disablePrevious?: boolean;
  disableNext?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function MonthPicker({
  label,
  onPrevious,
  onNext,
  previousLabel = 'Mês anterior',
  nextLabel = 'Próximo mês',
  disablePrevious = false,
  disableNext = false,
  ariaLabel = 'Seletor de mês',
  className,
}: MonthPickerProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-pill bg-surface-card border border-border-hairline p-0.5 min-w-0 shrink-0',
        className,
      )}
    >
      <button
        type="button"
        aria-label={previousLabel}
        disabled={disablePrevious}
        onClick={onPrevious}
        className={cn(
          'pressable inline-flex items-center justify-center h-8 w-8 lg:h-11 lg:w-11 rounded-full',
          'text-text-secondary hover:bg-surface-subtle hover:text-text-primary cursor-pointer',
          'disabled:opacity-45 disabled:cursor-not-allowed',
        )}
      >
        <ChevronLeftIcon size={16} />
      </button>

      <span
        aria-live="polite"
        className="tabular-nums text-[13px] lg:text-sm font-bold text-text-primary px-1 lg:px-1.5 min-w-[68px] lg:min-w-20 text-center whitespace-nowrap select-none"
      >
        {label}
      </span>

      <button
        type="button"
        aria-label={nextLabel}
        disabled={disableNext}
        onClick={onNext}
        className={cn(
          'pressable inline-flex items-center justify-center h-8 w-8 lg:h-11 lg:w-11 rounded-full',
          'text-text-secondary hover:bg-surface-subtle hover:text-text-primary cursor-pointer',
          'disabled:opacity-45 disabled:cursor-not-allowed',
        )}
      >
        <ChevronRightIcon size={16} />
      </button>
    </div>
  );
}
