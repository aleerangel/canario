import * as DialogPrimitive from '@radix-ui/react-dialog';
import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { cn } from './cn';
import { CloseIcon } from './icons';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export interface DialogContentProps
  extends Omit<ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, 'title'> {
  title: ReactNode;
  description?: ReactNode;
  showCloseButton?: boolean;
  closeLabel?: string;
  onCancel?: () => void;
}

export const DialogContent = forwardRef<HTMLDivElement, DialogContentProps>(
  function DialogContent(
    {
      title,
      description,
      showCloseButton = true,
      closeLabel = 'Fechar diálogo',
      onCancel,
      onEscapeKeyDown,
      onPointerDownOutside,
      className,
      children,
      ...props
    },
    ref,
  ) {
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-surface-backdrop backdrop-blur-sm" />
        <DialogPrimitive.Content
          ref={ref}
          onEscapeKeyDown={(event) => {
            onCancel?.();
            onEscapeKeyDown?.(event);
          }}
          onPointerDownOutside={(event) => {
            onCancel?.();
            onPointerDownOutside?.(event);
          }}
          className={cn(
            'fixed z-50 w-full min-w-0 overflow-y-auto overflow-x-hidden no-scrollbar',
            'bg-surface-card border border-border-strong shadow-dialog text-text-primary',
            // Mobile: Bottom Sheet com safe-area-inset-bottom
            'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-[24px] border-b-0 px-4 pt-3 pb-[calc(1.5rem+var(--safe-area-bottom))]',
            // Desktop: Diálogo centralizado único
            'lg:inset-auto lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2',
            'lg:max-w-[460px] lg:max-h-[88dvh] lg:rounded-card lg:border-b lg:p-5',
            className,
          )}
          {...props}
        >
          {/* Alça visual de folha inferior no mobile */}
          <div
            aria-hidden="true"
            className="mx-auto mb-3.5 h-1 w-9 rounded-pill bg-border-strong lg:hidden"
          />

          <div className="flex items-start justify-between gap-3 mb-4 min-w-0">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-base font-bold text-text-primary tracking-tight">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="text-xs text-text-secondary mt-1">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">
                  {typeof title === 'string' ? title : 'Conteúdo do diálogo'}
                </DialogPrimitive.Description>
              )}
            </div>

            {showCloseButton ? (
              <DialogPrimitive.Close
                type="button"
                aria-label={closeLabel}
                onClick={() => onCancel?.()}
                className="pressable shrink-0 grid place-items-center h-9 w-9 min-h-11 min-w-11 -mr-1 -mt-1 rounded-pill bg-surface-subtle text-text-secondary hover:text-text-primary hover:bg-surface-elevated cursor-pointer"
              >
                <CloseIcon size={16} />
              </DialogPrimitive.Close>
            ) : null}
          </div>

          <div className="min-w-0">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );
  },
);

export const Sheet = Dialog;
export const SheetTrigger = DialogTrigger;
export const SheetClose = DialogClose;
export const SheetContent = DialogContent;
