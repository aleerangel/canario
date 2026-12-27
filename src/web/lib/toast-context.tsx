import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { Toast, type ToastVariant } from '@web/components/ui';

export interface ToastInput {
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastState extends ToastInput {
  id: number;
  open: boolean;
}

interface ToastContextValue {
  showToast: (input: ToastInput) => void;
  dismissToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState>({
    id: 0,
    open: false,
    message: '',
    variant: 'positive',
  });

  const showToast = useCallback((input: ToastInput) => {
    setToast((prev) => ({
      ...input,
      id: prev.id + 1,
      open: true,
    }));
  }, []);

  const dismissToast = useCallback(() => {
    setToast((prev) => ({ ...prev, open: false }));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <Toast
        key={toast.id}
        open={toast.open}
        message={toast.message}
        variant={toast.variant}
        durationMs={toast.durationMs}
        actionLabel={toast.actionLabel}
        onAction={toast.onAction}
        onDismiss={dismissToast}
      />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast deve ser utilizado dentro de ToastProvider.');
  }
  return context;
}
