import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { useId } from 'react';
import { cn } from './cn';
import { CheckIcon } from './icons';

export interface CheckboxProps {
  id?: string;
  label: string;
  description?: string;
  checked: boolean | 'indeterminate';
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Checkbox({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  className,
}: CheckboxProps) {
  const generatedId = useId();
  const checkboxId = id ?? `checkbox-${generatedId}`;

  return (
    <div className={cn('inline-flex items-start gap-3 min-h-11 py-1.5', className)}>
      <CheckboxPrimitive.Root
        id={checkboxId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(state) => onCheckedChange(state === true)}
        className={cn(
          'pressable mt-0.5 grid place-items-center h-6 w-6 shrink-0 rounded-badge',
          'border border-border-strong bg-surface-subtle text-text-on-accent cursor-pointer',
          'data-[state=checked]:bg-accent-interactive data-[state=checked]:border-accent-interactive',
          'disabled:opacity-50 disabled:cursor-not-allowed',
        )}
      >
        <CheckboxPrimitive.Indicator>
          <CheckIcon size={14} strokeWidth={2.4} />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>

      <label
        htmlFor={checkboxId}
        className={cn(
          'text-sm font-medium text-text-primary select-none cursor-pointer',
          disabled && 'opacity-60 cursor-not-allowed',
        )}
      >
        <span className="block">{label}</span>
        {description ? (
          <span className="block text-xs text-text-secondary mt-0.5">{description}</span>
        ) : null}
      </label>
    </div>
  );
}
