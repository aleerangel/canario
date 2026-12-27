import { useCallback, useMemo, useRef } from 'react';
import { generateIdempotencyKey } from '@web/lib/api-client';

/**
 * Trava síncrona contra duplo clique no mesmo frame (< 50 ms) e gerenciamento
 * de Idempotency-Key estável por tentativa de submissão (renovada apenas após
 * sucesso ou reset explícito ao fechar/alterar o formulário).
 */
export function useSubmissionGuard() {
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const resetIdempotencyKey = useCallback(() => {
    idempotencyKeyRef.current = null;
  }, []);

  const getOrCreateIdempotencyKey = useCallback((): string => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    return idempotencyKeyRef.current;
  }, []);

  const runExclusive = useCallback(
    async (
      task: (idempotencyKey: string) => Promise<void>,
      options?: { resetKeyOnSuccess?: boolean },
    ): Promise<boolean> => {
      if (submittingRef.current) {
        return false;
      }

      submittingRef.current = true;
      const key = getOrCreateIdempotencyKey();
      try {
        await task(key);
        if (options?.resetKeyOnSuccess !== false) {
          idempotencyKeyRef.current = null;
        }
        return true;
      } finally {
        submittingRef.current = false;
      }
    },
    [getOrCreateIdempotencyKey],
  );

  return useMemo(
    () => ({
      submittingRef,
      resetIdempotencyKey,
      getOrCreateIdempotencyKey,
      runExclusive,
    }),
    [resetIdempotencyKey, getOrCreateIdempotencyKey, runExclusive],
  );
}
