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

export function useWalletOverviewQuery(
  evolutionMonths: 6 | 12 = 6,
  options?: { enabled?: boolean },
) {
  return useQuery<WalletOverviewResponse>({
    queryKey: WALLET_QUERY_KEYS.overview(evolutionMonths),
    queryFn: () => fetchWalletOverview(evolutionMonths),
    enabled: options?.enabled ?? true,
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
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['cards'] });
  void queryClient.invalidateQueries({ queryKey: ['planning'] });
}

export function useCreateAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateAccountInput;
      idempotencyKey?: string;
    }) => createAccount(input, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useUpdateAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateAccountInput;
      idempotencyKey?: string;
    }) => updateAccount(id, input, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useDeleteAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      expectedVersion,
      idempotencyKey,
    }: {
      id: string;
      expectedVersion: number;
      idempotencyKey?: string;
    }) => deleteAccount(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useReconcileAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: ReconcileAccountInput;
      idempotencyKey?: string;
    }) => reconcileAccount(id, input, { idempotencyKey }),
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
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: RecordYieldInput;
      idempotencyKey?: string;
    }) => recordAccountYield(id, input, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useCreateTransferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateTransferInput;
      idempotencyKey?: string;
    }) => createTransfer(input, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useCreateReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateReservationInput;
      idempotencyKey?: string;
    }) => createReservation(input, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useUpdateReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateReservationInput;
      idempotencyKey?: string;
    }) => updateReservation(id, input, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useDeleteReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      expectedVersion,
      idempotencyKey,
    }: {
      id: string;
      expectedVersion: number;
      idempotencyKey?: string;
    }) => deleteReservation(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => invalidateFinancialQueries(queryClient),
  });
}

export function useCreateCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateCategoryInput;
      idempotencyKey?: string;
    }) => createCategory(input, { idempotencyKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.categories });
    },
  });
}
