import type { HTMLAttributes } from 'react';
import { cn } from './cn';

export type BadgeVariant = 'positive' | 'warning' | 'danger' | 'info' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  positive: 'bg-semantic-positive-soft text-semantic-positive',
  warning: 'bg-semantic-warning-soft text-semantic-warning',
  danger: 'bg-semantic-danger-soft text-semantic-danger',
  info: 'bg-semantic-info-soft text-semantic-info',
  neutral: 'bg-surface-subtle text-text-secondary',
};

export function Badge({
  variant = 'neutral',
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-badge text-xs font-semibold whitespace-nowrap tabular-nums',
        BADGE_CLASSES[variant],
        className,
      )}
      {...props}
    />
  );
}
