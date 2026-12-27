import { forwardRef, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { cn } from './cn';
import { SpinnerIcon } from './icons';

export type ButtonVariant =
  | 'primary'
  | 'inverted'
  | 'row-action'
  | 'secondary'
  | 'ghost'
  | 'destructive'
  | 'fab';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  submitting?: boolean;
  submittingLabel?: string;
  leftIcon?: ReactNode;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent-solid text-text-on-accent font-semibold rounded-control hover:bg-accent-solid-hover active:bg-accent-solid-active',
  inverted:
    'bg-text-primary text-surface-canvas font-bold rounded-control hover:brightness-95 active:brightness-90',
  'row-action':
    'bg-surface-row-action border border-border-strong text-text-primary font-semibold rounded-btn-row hover:bg-surface-elevated',
  secondary:
    'bg-surface-subtle border border-border-strong text-text-secondary font-semibold rounded-control hover:text-text-primary hover:bg-surface-elevated',
  ghost:
    'bg-transparent text-text-secondary font-semibold rounded-control hover:bg-surface-subtle hover:text-text-primary',
  destructive:
    'bg-semantic-danger-soft border border-semantic-danger-border text-semantic-danger font-bold rounded-control hover:brightness-110',
  fab: 'bg-accent-solid text-text-on-accent font-semibold rounded-fab shadow-fab hover:bg-accent-solid-hover active:bg-accent-solid-active',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-xs gap-1.5',
  md: 'min-h-11 px-4 text-sm gap-2',
  lg: 'min-h-12 px-5 text-sm gap-2',
  icon: 'min-h-11 min-w-11 p-0',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    submitting = false,
    submittingLabel,
    leftIcon,
    disabled = false,
    type = 'button',
    className,
    children,
    onClick,
    ...props
  },
  ref,
) {
  const [internalSubmitting, setInternalSubmitting] = useState(false);
  const inFlightRef = useRef(false);

  const isBusy = submitting || internalSubmitting;
  const isDisabled = disabled || isBusy;

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (isDisabled || inFlightRef.current) {
      event.preventDefault();
      return;
    }
    if (!onClick) {
      return;
    }

    const result = onClick(event);
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      inFlightRef.current = true;
      setInternalSubmitting(true);
      void Promise.resolve(result).finally(() => {
        inFlightRef.current = false;
        setInternalSubmitting(false);
      });
    }
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={isBusy || undefined}
      data-state={isBusy ? 'submitting' : isDisabled ? 'disabled' : 'idle'}
      onClick={handleClick}
      className={cn(
        'pressable inline-flex items-center justify-center select-none cursor-pointer',
        'disabled:opacity-55 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        variant === 'fab' ? 'h-12 w-12 p-0' : SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {isBusy ? (
        <>
          <SpinnerIcon size={16} />
          {variant !== 'fab' ? <span>{submittingLabel ?? children}</span> : null}
        </>
      ) : (
        <>
          {leftIcon}
          {children}
        </>
      )}
    </button>
  );
});
