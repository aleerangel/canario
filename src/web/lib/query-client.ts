import { QueryClient } from '@tanstack/react-query';
import { isApiClientError } from './api-client';

const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 409, 422]);

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (isApiClientError(error) && NON_RETRYABLE_STATUSES.has(error.httpStatus)) {
            return false;
          }
          return failureCount < 1;
        },
      },
      mutations: {
        retry: false,
        networkMode: 'always',
      },
    },
  });
}
