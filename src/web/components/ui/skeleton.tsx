import type { HTMLAttributes } from 'react';
import { cn } from './cn';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  rounded?: 'control' | 'card' | 'pill';
}

const RADIUS_CLASSES: Record<NonNullable<SkeletonProps['rounded']>, string> = {
  control: 'rounded-control',
  card: 'rounded-card',
  pill: 'rounded-pill',
};

export function Skeleton({
  rounded = 'control',
  className,
  ...props
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('canario-skeleton', RADIUS_CLASSES[rounded], className)}
      {...props}
    />
  );
}
