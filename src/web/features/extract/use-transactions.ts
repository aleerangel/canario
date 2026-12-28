import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  BatchTransactionsInput,
  CreateTransactionInput,
  DeleteTransactionQuery,
  SettleTransactionInput,
  UpdateTransactionInput,
} from '@domain/contracts/transactions';
import {
  batchTransactions,
  createTransaction,
  deleteTransaction,
  fetchTransactions,
  generateIdempotencyKey,
  settleTransaction,
  updateTransaction,
  type CreateTransactionResponse,
  type FetchTransactionsParams,
  type SettleTransactionResponse,
  type UpdateTransactionResponse,
} from '@web/lib/api-client';
import { WALLET_QUERY_KEYS } from '@web/features/wallet/use-wallet';
import {
  enqueueOutboxMutation,
  isNavigatorOffline,
  isOfflineOrNetworkError,
} from '@web/offline/outbox';

export const TRANSACTIONS_QUERY_KEYS = {
  all: ['transactions'] as const,
  list: (filters: Omit<FetchTransactionsParams, 'cursor'>) =>
    ['transactions', 'list', filters] as const,
};

export function useTransactionsInfiniteQuery(
  filters: Omit<FetchTransactionsParams, 'cursor'>,
  options?: { enabled?: boolean },
) {
  return useInfiniteQuery({
    queryKey: TRANSACTIONS_QUERY_KEYS.list(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchTransactions({
        ...filters,
        cursor: pageParam,
        limit: filters.limit ?? 50,
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: options?.enabled ?? true,
  });
}

function invalidateAfterTransactionChange(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: TRANSACTIONS_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.accounts });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['cards'] });
  void queryClient.invalidateQueries({ queryKey: ['planning'] });
}

const TRANSACTION_INVALIDATE_KEYS = [
  ['transactions'],
  ['wallet'],
  ['accounts'],
  ['dashboard'],
  ['cards'],
  ['planning'],
] as const;

export function useCreateTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      input,
      idempotencyKey,
    }: {
      input: CreateTransactionInput;
      idempotencyKey?: string;
    }): Promise<CreateTransactionResponse & { queuedOffline?: boolean }> => {
      const key = idempotencyKey ?? generateIdempotencyKey();
      const enqueue = async () => {
        await enqueueOutboxMutation({
          method: 'POST',
          url: '/api/v1/transactions',
          body: input as unknown as Record<string, unknown>,
          idempotencyKey: key,
          entityLabel: input.description,
          operationLabel: 'Criar lançamento',
          invalidateKeys: TRANSACTION_INVALIDATE_KEYS,
        });
        return { queuedOffline: true } as unknown as CreateTransactionResponse & {
          queuedOffline?: boolean;
        };
      };

      if (isNavigatorOffline()) {
        return enqueue();
      }
      try {
        return await createTransaction(input, { idempotencyKey: key });
      } catch (error) {
        if (isOfflineOrNetworkError(error)) {
          return enqueue();
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      if (!result?.queuedOffline) {
        invalidateAfterTransactionChange(queryClient);
      }
    },
  });
}

export function useUpdateTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateTransactionInput;
      idempotencyKey?: string;
    }): Promise<UpdateTransactionResponse & { queuedOffline?: boolean }> => {
      const key = idempotencyKey ?? generateIdempotencyKey();
      const enqueue = async () => {
        await enqueueOutboxMutation({
          method: 'PATCH',
          url: `/api/v1/transactions/${id}`,
          body: input as unknown as Record<string, unknown>,
          idempotencyKey: key,
          entityLabel: input.description ?? 'Lançamento',
          operationLabel: 'Editar lançamento',
          invalidateKeys: TRANSACTION_INVALIDATE_KEYS,
        });
        return { queuedOffline: true } as unknown as UpdateTransactionResponse & {
          queuedOffline?: boolean;
        };
      };

      if (isNavigatorOffline()) {
        return enqueue();
      }
      try {
        return await updateTransaction(id, input, { idempotencyKey: key });
      } catch (error) {
        if (isOfflineOrNetworkError(error)) {
          return enqueue();
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      if (!result?.queuedOffline) {
        invalidateAfterTransactionChange(queryClient);
      }
    },
  });
}

export function useDeleteTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      query,
      idempotencyKey,
    }: {
      id: string;
      query: DeleteTransactionQuery;
      idempotencyKey?: string;
    }) => deleteTransaction(id, query, { idempotencyKey }),
    onSuccess: () => invalidateAfterTransactionChange(queryClient),
  });
}

export function useSettleTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: SettleTransactionInput;
      idempotencyKey?: string;
    }): Promise<SettleTransactionResponse & { queuedOffline?: boolean }> => {
      const key = idempotencyKey ?? generateIdempotencyKey();
      const enqueue = async () => {
        await enqueueOutboxMutation({
          method: 'POST',
          url: `/api/v1/transactions/${id}/settle`,
          body: input as unknown as Record<string, unknown>,
          idempotencyKey: key,
          entityLabel: 'Pendência financeira',
          operationLabel: 'Quitar lançamento',
          invalidateKeys: TRANSACTION_INVALIDATE_KEYS,
        });
        return { queuedOffline: true } as unknown as SettleTransactionResponse & {
          queuedOffline?: boolean;
        };
      };

      if (isNavigatorOffline()) {
        return enqueue();
      }
      try {
        return await settleTransaction(id, input, { idempotencyKey: key });
      } catch (error) {
        if (isOfflineOrNetworkError(error)) {
          return enqueue();
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      if (!result?.queuedOffline) {
        invalidateAfterTransactionChange(queryClient);
      }
    },
  });
}

export function useBatchTransactionsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: BatchTransactionsInput;
      idempotencyKey?: string;
    }) => batchTransactions(input, { idempotencyKey }),
    onSuccess: () => invalidateAfterTransactionChange(queryClient),
  });
}
