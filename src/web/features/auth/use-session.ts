import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MeResponse, UpdatePreferencesInput } from '@domain/contracts/me';
import {
  fetchMe,
  logoutSession,
  updateMePreferences,
} from '@web/lib/api-client';

export const ME_QUERY_KEY = ['me'] as const;

export function getUserInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);

  if (parts.length === 0) {
    return 'CN';
  }

  const first = parts[0]?.[0] ?? 'C';
  if (parts.length === 1) {
    return first.toUpperCase();
  }

  const last = parts[parts.length - 1]?.[0] ?? '';
  return `${first}${last}`.toUpperCase();
}

export function useMeQuery(options?: { enabled?: boolean }) {
  return useQuery<MeResponse>({
    queryKey: ME_QUERY_KEY,
    queryFn: () => fetchMe(),
    enabled: options?.enabled ?? true,
  });
}

export function useUpdatePreferencesMutation() {
  const queryClient = useQueryClient();

  return useMutation<MeResponse, Error, UpdatePreferencesInput>({
    mutationFn: (input) => updateMePreferences(input),
    onSuccess: (data) => {
      queryClient.setQueryData<MeResponse>(ME_QUERY_KEY, data);
    },
  });
}

export function useLogoutMutation() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, void>({
    mutationFn: () => logoutSession(),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
