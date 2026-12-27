import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CategoriesResponse, CreateCategoryInput } from '@domain/contracts/categories';
import type {
  CreateAccountInput,
  CreateReservationInput,
  CreateTransferInput,
  ReconcileAccountInput,
  RecordYieldInput,
  UpdateAccountInput,
  UpdateReservationInput,
} from '@domain/contracts/wallet';
import {
  createAccount,
  createCategory,
  createReservation,
  createTransfer,
  deleteAccount,
  deleteReservation,
  fetchAccounts,
  fetchCategories,
  fetchWalletOverview,
  reconcileAccount,
  recordAccountYield,
  updateAccount,
  updateReservation,
  type AccountsListResponse,
  type WalletOverviewResponse,
} from '@web/lib/api-client';

export const WALLET_QUERY_KEYS = {
  all: ['wallet'] as const,
  overview: (evolutionMonths: 6 | 12) => ['wallet', 'overview', evolutionMonths] as const,
  accounts: ['accounts'] as const,
  categories: ['categories'] as const,
};

export function useWalletOverviewQuery(evolutionMonths: 6 | 12 = 6) {
  return useQuery<WalletOverviewResponse>({
    queryKey: WALLET_QUERY_KEYS.overview(evolutionMonths),
    queryFn: () => fetchWalletOverview(evolutionMonths),
  });
}

export function useAccountsQuery(options?: { enabled?: boolean }) {
  return useQuery<AccountsListResponse>({
    queryKey: WALLET_QUERY_KEYS.accounts,
    queryFn: () => fetchAccounts(),
    enabled: options?.enabled ?? true,
  });
}

export function useCategoriesQuery(options?: { enabled?: boolean }) {
  return useQuery<CategoriesResponse>({
    queryKey: WALLET_QUERY_KEYS.categories,
    queryFn: () => fetchCategories(),
    enabled: options?.enabled ?? true,
  });
}

function invalidateFinancialQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.accounts });
  void queryClient.invalidateQueries({ queryKey: ['transactions'] });
}

export function useCreateAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAccountInput) => createAccount(input),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useUpdateAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateAccountInput }) =>
      updateAccount(id, input),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useDeleteAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) =>
      deleteAccount(id, expectedVersion),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useReconcileAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReconcileAccountInput }) =>
      reconcileAccount(id, input),
    onSuccess: (_data, variables) => {
      if (variables.input.confirm) {
        invalidateFinancialQueries(queryClient);
      }
    },
  });
}

export function useRecordYieldMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RecordYieldInput }) =>
      recordAccountYield(id, input),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useCreateTransferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTransferInput) => createTransfer(input),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useCreateReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateReservationInput) => createReservation(input),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useUpdateReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateReservationInput }) =>
      updateReservation(id, input),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useDeleteReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) =>
      deleteReservation(id, expectedVersion),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useCreateCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCategoryInput) => createCategory(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.categories });
    },
  });
}
