import { cn } from './cn';

export type ProgressBarVariant = 'goal' | 'expense-cap' | 'info';

export interface ProgressBarProps {
  value: number;
  max?: number;
  variant?: ProgressBarVariant;
  label: string;
  showPercentage?: boolean;
  className?: string;
}

function resolvePercentage(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) {
    return 0;
  }
  return Math.max(0, (value / max) * 100);
}

export function ProgressBar({
  value,
  max = 100,
  variant = 'goal',
  label,
  showPercentage = false,
  className,
}: ProgressBarProps) {
  const rawPercent = resolvePercentage(value, max);
  const roundedPercent = Math.round(rawPercent);
  const visualPercent = Math.min(100, rawPercent);

  let fillClass = 'bg-semantic-positive';
  let percentClass = 'text-semantic-positive';

  if (variant === 'expense-cap') {
    if (rawPercent >= 100) {
      fillClass = 'bg-semantic-danger';
      percentClass = 'text-semantic-danger';
    } else if (rawPercent >= 80) {
      fillClass = 'bg-semantic-neutral-bar';
      percentClass = 'text-semantic-warning';
    } else {
      fillClass = 'bg-semantic-neutral-bar';
      percentClass = 'text-text-secondary';
    }
  } else if (variant === 'info') {
    fillClass = 'bg-semantic-info';
    percentClass = 'text-semantic-info';
  }

  return (
    <div className={cn('w-full min-w-0', className)}>
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={roundedPercent}
          data-variant={variant}
          className="h-2 flex-1 min-w-0 rounded-pill bg-surface-elevated overflow-hidden"
        >
          <div
            data-slot="progress-fill"
            style={{ width: `${visualPercent}%` }}
            className={cn(
              'h-full rounded-pill transition-[width] duration-200',
              fillClass,
            )}
          />
        </div>

        {showPercentage ? (
          <span
            data-slot="progress-percentage"
            className={cn(
              'text-xs font-semibold tabular-nums shrink-0 whitespace-nowrap',
              percentClass,
            )}
          >
            {roundedPercent}%
          </span>
        ) : null}
      </div>
    </div>
  );
}

export interface ProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label: string;
  showPercentage?: boolean;
  className?: string;
}

export function ProgressRing({
  value,
  max = 100,
  size = 48,
  strokeWidth = 4,
  label,
  showPercentage = true,
  className,
}: ProgressRingProps) {
  const rawPercent = resolvePercentage(value, max);
  const roundedPercent = Math.round(rawPercent);
  const clampedPercent = Math.min(100, rawPercent);

  const radius = Math.max(1, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clampedPercent / 100);
  const center = size / 2;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={roundedPercent}
      style={{ width: size, height: size }}
      className={cn(
        'relative inline-flex items-center justify-center shrink-0',
        className,
      )}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        className="-rotate-90"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-surface-elevated"
        />
        <circle
          data-slot="progress-ring-arc"
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="text-semantic-positive transition-[stroke-dashoffset] duration-200"
        />
      </svg>

      {showPercentage ? (
        <span
          aria-hidden="true"
          className="absolute text-xs font-bold tabular-nums text-semantic-positive leading-none"
        >
          {roundedPercent}%
        </span>
      ) : null}
    </div>
  );
}
