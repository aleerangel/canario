import * as SwitchPrimitive from '@radix-ui/react-switch';
import { useId } from 'react';
import { cn } from './cn';

export interface SwitchProps {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Switch({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  className,
}: SwitchProps) {
  const generatedId = useId();
  const switchId = id ?? `switch-${generatedId}`;

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 min-h-11',
        className,
      )}
    >
      <label
        htmlFor={switchId}
        className={cn(
          'min-w-0 cursor-pointer select-none',
          disabled && 'opacity-60 cursor-not-allowed',
        )}
      >
        <span className="block text-sm font-semibold text-text-primary">{label}</span>
        {description ? (
          <span className="block text-xs text-text-secondary mt-0.5">{description}</span>
        ) : null}
      </label>

      <SwitchPrimitive.Root
        id={switchId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-pill border cursor-pointer transition-colors',
          'bg-surface-elevated border-border-strong',
          'data-[state=checked]:bg-accent-interactive data-[state=checked]:border-accent-interactive',
          'disabled:opacity-50 disabled:cursor-not-allowed',
        )}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            'block h-5 w-5 rounded-pill bg-text-on-accent transition-transform',
            'translate-x-1 data-[state=checked]:translate-x-6',
          )}
        />
      </SwitchPrimitive.Root>
    </div>
  );
}
