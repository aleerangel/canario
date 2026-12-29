import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import type {
  ButtonHTMLAttributes,
  FocusEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  ReactNode,
} from 'react';
import type { ButtonSize } from './button';
import { cn } from './cn';
import { SpinnerIcon } from './icons';

export interface HoldToDeleteButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'type'> {
  onConfirm: () => void | Promise<unknown>;
  holdDurationMs?: number;
  holdingLabel?: string;
  submitting?: boolean;
  submittingLabel?: string;
  size?: ButtonSize;
  leftIcon?: ReactNode;
  children: ReactNode;
}

const DEFAULT_HOLD_DURATION_MS = 1000;
const MAX_POINTER_DRIFT_PX = 12;

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-11 sm:min-h-9 px-3 text-xs gap-1.5',
  md: 'min-h-11 px-4 text-sm gap-2',
  lg: 'min-h-12 px-5 text-sm gap-2',
  icon: 'min-h-11 min-w-11 p-0',
};

export const HoldToDeleteButton = forwardRef<
  HTMLButtonElement,
  HoldToDeleteButtonProps
>(function HoldToDeleteButton(
  {
    onConfirm,
    holdDurationMs = DEFAULT_HOLD_DURATION_MS,
    holdingLabel,
    submitting = false,
    submittingLabel,
    size = 'md',
    leftIcon,
    disabled = false,
    className,
    children,
    'aria-describedby': ariaDescribedBy,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    onLostPointerCapture,
    onKeyDown,
    onKeyUp,
    onBlur,
    onContextMenu,
    ...props
  },
  ref,
) {
  const hintId = useId();
  const [isHolding, setIsHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [internalSubmitting, setInternalSubmitting] = useState(false);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const isHoldingRef = useRef(false);
  const holdSourceRef = useRef<'pointer' | 'keyboard' | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const pointerOriginRef = useRef<{ x: number; y: number } | null>(null);
  const startTimeRef = useRef(0);
  const timeoutRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const isBusy = submitting || internalSubmitting;
  const isDisabled = disabled || isBusy;

  const clearTimers = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const cancelHold = useCallback(() => {
    clearTimers();
    if (!isHoldingRef.current) {
      return;
    }
    isHoldingRef.current = false;
    holdSourceRef.current = null;
    activePointerIdRef.current = null;
    pointerOriginRef.current = null;
    if (mountedRef.current) {
      setIsHolding(false);
      setProgress(0);
    }
  }, [clearTimers]);

  const completeHold = useCallback(() => {
    if (!isHoldingRef.current || inFlightRef.current || isDisabled) {
      return;
    }

    clearTimers();
    isHoldingRef.current = false;
    holdSourceRef.current = null;
    activePointerIdRef.current = null;
    pointerOriginRef.current = null;
    inFlightRef.current = true;

    if (mountedRef.current) {
      setIsHolding(false);
      setProgress(1);
      setInternalSubmitting(true);
    }

    let result: void | Promise<unknown>;
    try {
      result = onConfirm();
    } catch (error) {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setInternalSubmitting(false);
        setProgress(0);
      }
      throw error;
    }

    if (result && typeof (result as Promise<unknown>).then === 'function') {
      void Promise.resolve(result).finally(() => {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setInternalSubmitting(false);
          setProgress(0);
        }
      });
    } else {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setInternalSubmitting(false);
        setProgress(0);
      }
    }
  }, [clearTimers, isDisabled, onConfirm]);

  const startHold = useCallback(
    (
      source: 'pointer' | 'keyboard',
      pointerId?: number,
      origin?: { x: number; y: number },
    ) => {
      if (isDisabled || inFlightRef.current || isHoldingRef.current) {
        return;
      }

      const duration = Math.max(1, holdDurationMs);
      isHoldingRef.current = true;
      holdSourceRef.current = source;
      activePointerIdRef.current = pointerId ?? null;
      pointerOriginRef.current = origin ?? null;
      startTimeRef.current = performance.now();

      setIsHolding(true);
      setProgress(0);

      timeoutRef.current = window.setTimeout(() => {
        completeHold();
      }, duration);

      const tick = () => {
        if (!isHoldingRef.current || !mountedRef.current) {
          return;
        }
        const elapsed = performance.now() - startTimeRef.current;
        const nextProgress = Math.min(1, Math.max(0, elapsed / duration));
        setProgress(nextProgress);
        if (nextProgress < 1 && isHoldingRef.current) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [completeHold, holdDurationMs, isDisabled],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      isHoldingRef.current = false;
    };
  }, [clearTimers]);

  useEffect(() => {
    if (isDisabled && isHoldingRef.current) {
      cancelHold();
    }
  }, [cancelHold, isDisabled]);

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    onPointerDown?.(event);
    if (event.defaultPrevented || isDisabled || inFlightRef.current) {
      return;
    }
    if (event.isPrimary === false) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    startHold('pointer', event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    onPointerMove?.(event);
    if (
      !isHoldingRef.current ||
      holdSourceRef.current !== 'pointer' ||
      !pointerOriginRef.current
    ) {
      return;
    }
    if (
      activePointerIdRef.current !== null &&
      event.pointerId !== activePointerIdRef.current
    ) {
      return;
    }
    const distance = Math.hypot(
      event.clientX - pointerOriginRef.current.x,
      event.clientY - pointerOriginRef.current.y,
    );
    if (distance > MAX_POINTER_DRIFT_PX) {
      cancelHold();
    }
  }

  function handlePointerEnd(
    event: PointerEvent<HTMLButtonElement>,
    handler?: (event: PointerEvent<HTMLButtonElement>) => void,
  ) {
    handler?.(event);
    if (isHoldingRef.current && holdSourceRef.current === 'pointer') {
      cancelHold();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    onKeyDown?.(event);
    if (event.key === 'Escape') {
      if (isHoldingRef.current) {
        cancelHold();
      }
      return;
    }
    if (event.key !== ' ' && event.key !== 'Enter') {
      return;
    }
    event.preventDefault();
    if (event.repeat || isDisabled || inFlightRef.current) {
      return;
    }
    startHold('keyboard');
  }

  function handleKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    onKeyUp?.(event);
    if (
      (event.key === ' ' || event.key === 'Enter') &&
      isHoldingRef.current &&
      holdSourceRef.current === 'keyboard'
    ) {
      event.preventDefault();
      cancelHold();
    }
  }

  function handleBlur(event: FocusEvent<HTMLButtonElement>) {
    onBlur?.(event);
    cancelHold();
  }

  function handleContextMenu(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    onContextMenu?.(event);
  }

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
  }

  const state = isBusy
    ? 'submitting'
    : isDisabled
      ? 'disabled'
      : isHolding
        ? 'holding'
        : 'idle';
  const progressPercent = Math.round(progress * 100);
  const describedBy = cn(ariaDescribedBy, hintId);

  return (
    <>
      <button
        ref={ref}
        type="button"
        disabled={isDisabled}
        aria-busy={isBusy || undefined}
        aria-describedby={describedBy}
        data-state={state}
        data-hold-progress={progressPercent}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => handlePointerEnd(event, onPointerUp)}
        onPointerCancel={(event) => handlePointerEnd(event, onPointerCancel)}
        onPointerLeave={(event) => handlePointerEnd(event, onPointerLeave)}
        onLostPointerCapture={(event) =>
          handlePointerEnd(event, onLostPointerCapture)
        }
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={handleBlur}
        onContextMenu={handleContextMenu}
        onClick={handleClick}
        className={cn(
          'relative overflow-hidden inline-flex items-center justify-center cursor-pointer',
          'select-none [-webkit-user-select:none] [-webkit-touch-callout:none] touch-none',
          'bg-semantic-danger-soft border border-semantic-danger-border rounded-control font-bold',
          'hover:brightness-110 disabled:opacity-55 disabled:cursor-not-allowed',
          SIZE_CLASSES[size],
          className,
        )}
        {...props}
      >
        {progress > 0 ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 origin-left bg-semantic-danger-fill border-r-2 border-semantic-danger"
            style={{ transform: `scaleX(${progress})` }}
          />
        ) : null}
        <span
          className={cn(
            'relative z-10 inline-flex items-center justify-center gap-2',
            isHolding || isBusy ? 'text-text-primary' : 'text-semantic-danger',
          )}
        >
          {isBusy ? (
            <>
              <SpinnerIcon size={16} />
              <span>{submittingLabel ?? children}</span>
            </>
          ) : (
            <>
              {leftIcon}
              {isHolding && holdingLabel ? holdingLabel : children}
            </>
          )}
        </span>
      </button>
      <span id={hintId} className="sr-only">
        Mantenha pressionado para confirmar
      </span>
    </>
  );
});
