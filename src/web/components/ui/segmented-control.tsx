import { useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { cn } from './cn';

export interface SegmentedControlOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export type SegmentedControlSize = 'sm' | 'md';
export type SegmentedControlTone = 'elevated' | 'accent';

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedControlOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  label: string;
  showLabel?: boolean;
  size?: SegmentedControlSize;
  tone?: SegmentedControlTone;
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onValueChange,
  label,
  showLabel = false,
  size = 'md',
  tone = 'elevated',
  fullWidth = false,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  const generatedId = useId();
  const labelId = `segmented-label-${generatedId}`;
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const enabledIndices = options.reduce<number[]>((acc, option, index) => {
    if (!disabled && !option.disabled) {
      acc.push(index);
    }
    return acc;
  }, []);

  const selectedIndex = options.findIndex((option) => option.value === value);
  const tabbableIndex =
    selectedIndex >= 0 && enabledIndices.includes(selectedIndex)
      ? selectedIndex
      : (enabledIndices[0] ?? -1);

  function focusAndSelect(nextIndex: number) {
    const targetOption = options[nextIndex];
    if (!targetOption || disabled || targetOption.disabled) {
      return;
    }
    buttonRefs.current[nextIndex]?.focus();
    if (targetOption.value !== value) {
      onValueChange(targetOption.value);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    if (enabledIndices.length === 0) {
      return;
    }

    const currentPos = enabledIndices.indexOf(currentIndex);
    if (currentPos === -1) {
      return;
    }

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextPos = (currentPos + 1) % enabledIndices.length;
      const nextIndex = enabledIndices[nextPos];
      if (nextIndex !== undefined) {
        focusAndSelect(nextIndex);
      }
      return;
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      const prevPos = (currentPos - 1 + enabledIndices.length) % enabledIndices.length;
      const prevIndex = enabledIndices[prevPos];
      if (prevIndex !== undefined) {
        focusAndSelect(prevIndex);
      }
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      const firstIndex = enabledIndices[0];
      if (firstIndex !== undefined) {
        focusAndSelect(firstIndex);
      }
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      const lastIndex = enabledIndices[enabledIndices.length - 1];
      if (lastIndex !== undefined) {
        focusAndSelect(lastIndex);
      }
    }
  }

  return (
    <div className={cn('min-w-0', fullWidth ? 'w-full' : 'inline-block', className)}>
      {showLabel ? (
        <span
          id={labelId}
          className="block text-xs font-semibold text-text-secondary mb-1.5"
        >
          {label}
        </span>
      ) : null}

      <div
        role="radiogroup"
        aria-label={showLabel ? undefined : label}
        aria-labelledby={showLabel ? labelId : undefined}
        aria-disabled={disabled || undefined}
        style={
          fullWidth
            ? { gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` }
            : undefined
        }
        className={cn(
          'gap-1 p-1 rounded-control bg-surface-subtle border border-border-hairline min-w-0',
          fullWidth ? 'grid w-full' : 'inline-flex items-center max-w-full',
        )}
      >
        {options.map((option, index) => {
          const isSelected = option.value === value;
          const isOptionDisabled = disabled || Boolean(option.disabled);

          return (
            <button
              key={option.value}
              ref={(node) => {
                buttonRefs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={isOptionDisabled}
              tabIndex={index === tabbableIndex ? 0 : -1}
              data-state={isSelected ? 'checked' : 'unchecked'}
              onClick={() => {
                if (!isOptionDisabled && option.value !== value) {
                  onValueChange(option.value);
                }
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'pressable inline-flex items-center justify-center rounded-btn-row min-w-0 select-none cursor-pointer',
                'font-semibold text-center whitespace-nowrap transition-colors',
                size === 'sm' ? 'min-h-9 px-2.5 text-xs' : 'min-h-11 px-3 text-xs sm:text-sm',
                isSelected
                  ? tone === 'accent'
                    ? 'bg-accent-interactive-soft text-text-primary border border-accent-interactive'
                    : 'bg-surface-elevated text-text-primary shadow-specular'
                  : 'text-text-muted hover:text-text-primary border border-transparent',
                'disabled:opacity-50 disabled:cursor-not-allowed',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
