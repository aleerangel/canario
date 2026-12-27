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
  settleTransaction,
  updateTransaction,
  type FetchTransactionsParams,
} from '@web/lib/api-client';
import { WALLET_QUERY_KEYS } from '@web/features/wallet/use-wallet';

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
}

export function useCreateTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTransactionInput) => createTransaction(input),
    onSuccess: () => invalidateAfterTransactionChange(queryClient),
  });
}

export function useUpdateTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTransactionInput }) =>
      updateTransaction(id, input),
    onSuccess: () => invalidateAfterTransactionChange(queryClient),
  });
}

export function useDeleteTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, query }: { id: string; query: DeleteTransactionQuery }) =>
      deleteTransaction(id, query),
    onSuccess: () => invalidateAfterTransactionChange(queryClient),
  });
}

export function useSettleTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SettleTransactionInput }) =>
      settleTransaction(id, input),
    onSuccess: () => invalidateAfterTransactionChange(queryClient),
  });
}

export function useBatchTransactionsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: BatchTransactionsInput) => batchTransactions(input),
    onSuccess: () => invalidateAfterTransactionChange(queryClient),
  });
}
