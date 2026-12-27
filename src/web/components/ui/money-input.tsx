import { forwardRef, useId } from 'react';
import type { ClipboardEvent, KeyboardEvent, ReactNode } from 'react';
import { cn } from './cn';

const MAX_INPUT_CENTS = 999_999_999_99; // R$ 999.999.999,99 (inteiro seguro em centavos)

export function formatCentsToBRLInput(cents: number): string {
  const safeCents = Number.isSafeInteger(cents) ? Math.max(0, cents) : 0;
  const integerPart = Math.floor(safeCents / 100);
  const decimalPart = safeCents % 100;
  const formattedInt = integerPart
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${formattedInt},${decimalPart.toString().padStart(2, '0')}`;
}

export function formatCentsToBRL(cents: number): string {
  const safeCents = Number.isSafeInteger(cents) ? cents : 0;
  const sign = safeCents < 0 ? '-' : '';
  return `${sign}R$ ${formatCentsToBRLInput(Math.abs(safeCents))}`;
}

export function parsePastedMoneyToCents(raw: string): number | null {
  const trimmed = raw.trim().replace(/^R\$\s*/i, '').trim();
  if (!trimmed) {
    return null;
  }

  // Formato brasileiro com vírgula decimal: ex. "1.250,50" ou "1250,5"
  if (trimmed.includes(',')) {
    const parts = trimmed.split(',');
    if (parts.length !== 2) {
      return null;
    }
    const intDigits = (parts[0] ?? '').replace(/\D/g, '');
    const decDigits = (parts[1] ?? '').replace(/\D/g, '').slice(0, 2).padEnd(2, '0');
    const combined = Number.parseInt(`${intDigits || '0'}${decDigits}`, 10);
    return Number.isSafeInteger(combined) ? Math.min(combined, MAX_INPUT_CENTS) : null;
  }

  // Formato com ponto decimal único e 1 ou 2 casas: ex. "1250.50" ou "10.5"
  const dotDecimalMatch = /^(\d+)\.(\d{1,2})$/.exec(trimmed);
  if (dotDecimalMatch) {
    const intPart = dotDecimalMatch[1] ?? '0';
    const decPart = (dotDecimalMatch[2] ?? '00').padEnd(2, '0');
    const combined = Number.parseInt(`${intPart}${decPart}`, 10);
    return Number.isSafeInteger(combined) ? Math.min(combined, MAX_INPUT_CENTS) : null;
  }

  // Apenas dígitos puros -> interpretados como centavos fixos (ex.: "125050" -> 1.250,50)
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (!digitsOnly) {
    return null;
  }
  const parsed = Number.parseInt(digitsOnly, 10);
  return Number.isSafeInteger(parsed) ? Math.min(parsed, MAX_INPUT_CENTS) : null;
}

export interface MoneyInputProps {
  id?: string;
  name?: string;
  label: string;
  valueCents: number;
  onValueChange: (nextCents: number) => void;
  error?: string;
  errorAction?: ReactNode;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
  maxCents?: number;
  className?: string;
  autoFocus?: boolean;
}

export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  {
    id,
    name,
    label,
    valueCents,
    onValueChange,
    error,
    errorAction,
    hint,
    disabled = false,
    required = false,
    maxCents = MAX_INPUT_CENTS,
    className,
    autoFocus = false,
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? `money-input-${generatedId}`;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const clampedMax = Math.min(maxCents, MAX_INPUT_CENTS);
  const formattedValue = formatCentsToBRLInput(valueCents);

  function commitCents(next: number) {
    const normalized = Math.max(0, Math.min(next, clampedMax));
    onValueChange(normalized);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key >= '0' && event.key <= '9') {
      event.preventDefault();
      const digit = Number.parseInt(event.key, 10);
      const next = valueCents * 10 + digit;
      if (next <= clampedMax) {
        commitCents(next);
      }
      return;
    }

    if (event.key === 'Backspace') {
      event.preventDefault();
      commitCents(Math.floor(valueCents / 10));
      return;
    }

    if (event.key === 'Delete') {
      event.preventDefault();
      commitCents(0);
      return;
    }

    const allowedNavigation = [
      'Tab',
      'Enter',
      'Escape',
      'ArrowLeft',
      'ArrowRight',
      'Home',
      'End',
    ];
    if (!allowedNavigation.includes(event.key)) {
      event.preventDefault();
    }
  }

  function handleChange(rawValue: string) {
    if (disabled) {
      return;
    }
    const digits = rawValue.replace(/\D/g, '');
    if (!digits) {
      commitCents(0);
      return;
    }
    const parsed = Number.parseInt(digits, 10);
    if (Number.isSafeInteger(parsed)) {
      commitCents(parsed);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    if (disabled) {
      return;
    }
    event.preventDefault();
    const pasted = event.clipboardData.getData('text');
    const parsed = parsePastedMoneyToCents(pasted);
    if (parsed !== null) {
      commitCents(parsed);
    }
  }

  const describedBy = [error ? errorId : null, hint ? hintId : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cn('min-w-0', className)}>
      <label
        htmlFor={inputId}
        className="block text-xs font-semibold text-text-secondary mb-1.5"
      >
        {label}
      </label>

      <div
        className={cn(
          'flex items-center gap-2 min-h-13 px-3.5 rounded-control bg-surface-subtle border transition-colors',
          error
            ? 'border-semantic-danger focus-within:border-semantic-danger'
            : 'border-border-strong focus-within:border-accent-interactive focus-within:ring-2 focus-within:ring-accent-interactive-soft',
          disabled && 'opacity-60 cursor-not-allowed',
        )}
      >
        <span
          aria-hidden="true"
          className="text-base font-bold text-text-muted select-none shrink-0"
        >
          R$
        </span>
        <input
          ref={ref}
          id={inputId}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          required={required}
          value={formattedValue}
          onKeyDown={handleKeyDown}
          onChange={(event) => handleChange(event.target.value)}
          onPaste={handlePaste}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy || undefined}
          className={cn(
            'money-value w-full min-w-0 bg-transparent border-0 outline-none focus-visible:outline-none',
            'text-2xl font-extrabold text-text-primary tracking-tight',
          )}
        />
      </div>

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
});
