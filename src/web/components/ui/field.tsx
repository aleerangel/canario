import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { cn } from './cn';
import { CloseIcon } from './icons';

export interface FieldProps {
  id: string;
  label: string;
  srOnlyLabel?: boolean;
  hint?: string;
  error?: string;
  errorAction?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({
  id,
  label,
  srOnlyLabel = false,
  hint,
  error,
  errorAction,
  required = false,
  className,
  children,
}: FieldProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div className={cn('min-w-0', className)}>
      <label
        htmlFor={id}
        className={cn(
          srOnlyLabel
            ? 'sr-only'
            : 'block text-xs font-semibold text-text-secondary mb-1.5',
        )}
      >
        {label}
        {required && !srOnlyLabel ? (
          <span aria-hidden="true" className="text-semantic-danger ml-0.5">
            *
          </span>
        ) : null}
      </label>

      {children}

      {hint && !error ? (
        <p id={hintId} className="text-xs text-text-muted mt-1.5">
          {hint}
        </p>
      ) : null}

      {error ? (
        <div
          id={errorId}
          role="alert"
          className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-medium text-semantic-danger"
        >
          <span>{error}</span>
          {errorAction}
        </div>
      ) : null}
    </div>
  );
}

export type TextInputType =
  | 'text'
  | 'date'
  | 'search'
  | 'email'
  | 'tel'
  | 'url'
  | 'password';

export interface TextInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label: string;
  srOnlyLabel?: boolean;
  type?: TextInputType;
  hint?: string;
  error?: string;
  errorAction?: ReactNode;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  clearable?: boolean;
  clearLabel?: string;
  onClear?: () => void;
  containerClassName?: string;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(
  function TextInput(
    {
      id,
      label,
      srOnlyLabel = false,
      type = 'text',
      hint,
      error,
      errorAction,
      leftIcon,
      rightSlot,
      clearable = false,
      clearLabel = 'Limpar campo',
      onClear,
      required = false,
      disabled = false,
      value,
      className,
      containerClassName,
      'aria-describedby': ariaDescribedBy,
      ...props
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? `text-input-${generatedId}`;
    const errorId = `${inputId}-error`;
    const hintId = `${inputId}-hint`;

    const describedBy = [
      ariaDescribedBy,
      error ? errorId : null,
      hint && !error ? hintId : null,
    ]
      .filter(Boolean)
      .join(' ');

    const hasValue =
      typeof value === 'string'
        ? value.length > 0
        : typeof value === 'number'
          ? true
          : false;
    const showClear = clearable && hasValue && !disabled && Boolean(onClear);

    return (
      <Field
        id={inputId}
        label={label}
        srOnlyLabel={srOnlyLabel}
        hint={hint}
        error={error}
        errorAction={errorAction}
        required={required}
        className={containerClassName}
      >
        <div
          className={cn(
            'flex items-center gap-2 min-h-11 w-full min-w-0 max-w-full px-3 rounded-control bg-surface-subtle border transition-colors',
            error
              ? 'border-semantic-danger focus-within:border-semantic-danger'
              : 'border-border-strong focus-within:border-accent-interactive focus-within:ring-2 focus-within:ring-accent-interactive-soft',
            disabled && 'opacity-60 cursor-not-allowed',
          )}
        >
          {leftIcon ? (
            <span className="shrink-0 text-text-muted flex items-center">
              {leftIcon}
            </span>
          ) : null}

          <input
            ref={ref}
            id={inputId}
            type={type}
            required={required}
            disabled={disabled}
            value={value}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy || undefined}
            className={cn(
              'w-full min-w-0 max-w-full flex-1 bg-transparent border-0 outline-none focus-visible:outline-none',
              'text-base lg:text-sm font-medium text-text-primary placeholder:text-text-muted',
              type === 'date' && 'tabular-nums',
              'disabled:cursor-not-allowed',
              className,
            )}
            {...props}
          />

          {showClear ? (
            <button
              type="button"
              aria-label={clearLabel}
              onClick={onClear}
              className="pressable shrink-0 -mr-1.5 inline-flex items-center justify-center min-h-9 min-w-9 rounded-full text-text-muted hover:text-text-primary hover:bg-surface-elevated cursor-pointer"
            >
              <CloseIcon size={16} />
            </button>
          ) : null}

          {rightSlot ? <span className="shrink-0 flex items-center">{rightSlot}</span> : null}
        </div>
      </Field>
    );
  },
);

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  srOnlyLabel?: boolean;
  hint?: string;
  error?: string;
  errorAction?: ReactNode;
  containerClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea(
    {
      id,
      label,
      srOnlyLabel = false,
      hint,
      error,
      errorAction,
      required = false,
      disabled = false,
      rows = 3,
      className,
      containerClassName,
      'aria-describedby': ariaDescribedBy,
      ...props
    },
    ref,
  ) {
    const generatedId = useId();
    const textareaId = id ?? `textarea-${generatedId}`;
    const errorId = `${textareaId}-error`;
    const hintId = `${textareaId}-hint`;

    const describedBy = [
      ariaDescribedBy,
      error ? errorId : null,
      hint && !error ? hintId : null,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <Field
        id={textareaId}
        label={label}
        srOnlyLabel={srOnlyLabel}
        hint={hint}
        error={error}
        errorAction={errorAction}
        required={required}
        className={containerClassName}
      >
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy || undefined}
          className={cn(
            'block w-full min-w-0 max-w-full min-h-24 px-3 py-2.5 rounded-control bg-surface-subtle border transition-colors',
            'text-base lg:text-sm font-medium text-text-primary placeholder:text-text-muted resize-y',
            error
              ? 'border-semantic-danger focus:border-semantic-danger'
              : 'border-border-strong focus:border-accent-interactive focus:ring-2 focus:ring-accent-interactive-soft',
            'focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed',
            className,
          )}
          {...props}
        />
      </Field>
    );
  },
);
