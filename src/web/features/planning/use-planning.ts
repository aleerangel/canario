import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from '@domain/contracts/categories';
import type {
  AllocationSuggestionsQuery,
  ApplyAllocationsInput,
  CreateBudgetInput,
  CreateRecurrenceInput,
  PlanningOverviewResponseDto,
  UpdateBudgetInput,
  UpdateRecurrenceInput,
} from '@domain/contracts/planning';
import {
  applyRecurrenceAllocations,
  createBudget,
  createCategory,
  createRecurrence,
  deleteBudget,
  deleteCategory,
  deleteRecurrence,
  fetchPlanningOverview,
  fetchRecurrenceAllocationSuggestions,
  updateBudget,
  updateCategory,
  updateRecurrence,
  type FetchPlanningParams,
  type RecurrenceAllocationSuggestionsResponse,
} from '@web/lib/api-client';
import { WALLET_QUERY_KEYS } from '@web/features/wallet/use-wallet';

export const PLANNING_QUERY_KEYS = {
  all: ['planning'] as const,
  overview: (params: FetchPlanningParams) => ['planning', 'overview', params] as const,
  allocationSuggestions: (
    recurrenceId: string,
    query?: AllocationSuggestionsQuery,
  ) => ['planning', 'allocation-suggestions', recurrenceId, query ?? {}] as const,
};

export function usePlanningOverviewQuery(
  params: FetchPlanningParams,
  options?: { enabled?: boolean },
) {
  return useQuery<PlanningOverviewResponseDto>({
    queryKey: PLANNING_QUERY_KEYS.overview(params),
    queryFn: () => fetchPlanningOverview(params),
    enabled: options?.enabled ?? true,
  });
}

export function useRecurrenceAllocationSuggestionsQuery(
  recurrenceId: string | null,
  query?: AllocationSuggestionsQuery,
  options?: { enabled?: boolean },
) {
  return useQuery<RecurrenceAllocationSuggestionsResponse>({
    queryKey: PLANNING_QUERY_KEYS.allocationSuggestions(recurrenceId ?? '', query),
    queryFn: () => fetchRecurrenceAllocationSuggestions(recurrenceId!, query),
    enabled: Boolean(recurrenceId) && (options?.enabled ?? true),
  });
}

function invalidatePlanningAndFinancialQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  void queryClient.invalidateQueries({ queryKey: PLANNING_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.categories });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.accounts });
  void queryClient.invalidateQueries({ queryKey: ['transactions'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['cards'] });
}

export function useCreateRecurrenceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateRecurrenceInput;
      idempotencyKey?: string;
    }) => createRecurrence(input, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useUpdateRecurrenceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateRecurrenceInput;
      idempotencyKey?: string;
    }) => updateRecurrence(id, input, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useDeleteRecurrenceMutation() {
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
    }) => deleteRecurrence(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useCreateBudgetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateBudgetInput;
      idempotencyKey?: string;
    }) => createBudget(input, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useUpdateBudgetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateBudgetInput;
      idempotencyKey?: string;
    }) => updateBudget(id, input, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useDeleteBudgetMutation() {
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
    }) => deleteBudget(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useCreatePlanningCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateCategoryInput;
      idempotencyKey?: string;
    }) => createCategory(input, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useUpdateCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateCategoryInput;
      idempotencyKey?: string;
    }) => updateCategory(id, input, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useDeleteCategoryMutation() {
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
    }) => deleteCategory(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}

export function useApplyRecurrenceAllocationsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      recurrenceId,
      input,
      idempotencyKey,
    }: {
      recurrenceId: string;
      input: ApplyAllocationsInput;
      idempotencyKey?: string;
    }) => applyRecurrenceAllocations(recurrenceId, input, { idempotencyKey }),
    onSuccess: () => invalidatePlanningAndFinancialQueries(queryClient),
  });
}
