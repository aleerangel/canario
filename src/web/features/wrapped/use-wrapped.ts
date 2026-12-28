import { useQuery } from '@tanstack/react-query';
import { fetchWrapped } from '@web/lib/api-client';

export const WRAPPED_QUERY_KEYS = {
  all: ['wrapped'] as const,
  month: (month?: string) => ['wrapped', month ?? 'default'] as const,
};

export function useWrappedQuery(month?: string) {
  return useQuery({
    queryKey: WRAPPED_QUERY_KEYS.month(month),
    queryFn: () => fetchWrapped(month),
  });
}
