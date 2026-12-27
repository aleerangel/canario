import * as SelectPrimitive from '@radix-ui/react-select';
import { useId } from 'react';
import { cn } from './cn';
import { CheckIcon, ChevronDownIcon } from './icons';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
}

export function Select({
  id,
  label,
  value,
  onValueChange,
  options,
  placeholder = 'Selecionar',
  error,
  disabled = false,
  className,
}: SelectProps) {
  const generatedId = useId();
  const triggerId = id ?? `select-${generatedId}`;
  const errorId = `${triggerId}-error`;

  return (
    <div className={cn('min-w-0', className)}>
      <label
        htmlFor={triggerId}
        className="block text-xs font-semibold text-text-secondary mb-1.5"
      >
        {label}
      </label>

      <SelectPrimitive.Root
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
      >
        <SelectPrimitive.Trigger
          id={triggerId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            'flex w-full min-w-0 items-center justify-between gap-2 min-h-11 px-3 rounded-control',
            'bg-surface-subtle border text-sm font-medium text-text-primary cursor-pointer',
            'disabled:opacity-60 disabled:cursor-not-allowed',
            error ? 'border-semantic-danger' : 'border-border-strong',
          )}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDownIcon size={16} className="text-text-secondary" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={6}
            className={cn(
              'z-50 max-h-64 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-control',
              'bg-surface-elevated border border-border-strong shadow-dialog text-text-primary',
            )}
          >
            <SelectPrimitive.Viewport className="p-1">
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className={cn(
                    'relative flex items-center justify-between gap-2 rounded-btn-row px-3 py-2.5 text-sm font-medium',
                    'cursor-pointer select-none outline-none',
                    'data-[highlighted]:bg-accent-interactive-soft data-[highlighted]:text-text-primary',
                    'data-[disabled]:opacity-45 data-[disabled]:pointer-events-none',
                  )}
                >
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator>
                    <CheckIcon size={15} className="text-accent-interactive" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>

      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-semantic-danger mt-1.5">
          {error}
        </p>
      ) : null}
    </div>
  );
}
