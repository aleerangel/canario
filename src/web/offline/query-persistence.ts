import type { QueryClient } from '@tanstack/react-query';
import {
  idbGetAllCachedQueries,
  idbPutCachedQuery,
  type CachedQueryRecord,
} from './idb-store';
import { isNavigatorOffline, markLastSyncedNow } from './outbox';

const PERSISTABLE_ROOT_KEYS = new Set([
  'me',
  'dashboard',
  'transactions',
  'wallet',
  'accounts',
  'cards',
  'planning',
  'commercial',
  'wrapped',
  'notifications',
]);

const MAX_CACHE_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

function isPersistableQueryKey(queryKey: readonly unknown[]): boolean {
  const first = queryKey[0];
  return typeof first === 'string' && PERSISTABLE_ROOT_KEYS.has(first);
}

function serializeQueryKey(queryKey: readonly unknown[]): string {
  try {
    return JSON.stringify(queryKey);
  } catch {
    return String(queryKey);
  }
}

export async function hydrateQueryCacheFromIdb(queryClient: QueryClient): Promise<number> {
  // Hidratação de cache local ocorre apenas quando offline para nunca mascarar erros HTTP online (UX-SCR-000)
  if (!isNavigatorOffline()) {
    return 0;
  }

  const records = await idbGetAllCachedQueries();
  const now = Date.now();
  const queryCache = queryClient.getQueryCache();
  let restored = 0;

  for (const record of records) {
    if (!record || !Array.isArray(record.queryKey)) {
      continue;
    }
    if (!isPersistableQueryKey(record.queryKey)) {
      continue;
    }
    if (now - record.savedAt > MAX_CACHE_AGE_MS) {
      continue;
    }
    const existing = queryCache.find({ queryKey: record.queryKey, exact: true });
    if (existing?.state.status === 'error' || existing?.state.data !== undefined) {
      continue;
    }
    if (queryClient.getQueryData(record.queryKey) === undefined) {
      queryClient.setQueryData(record.queryKey, record.data, {
        updatedAt: record.savedAt,
      });
      restored += 1;
    }
  }

  return restored;
}

export function attachQueryCachePersistence(queryClient: QueryClient): () => void {
  const cache = queryClient.getQueryCache();

  const handleOffline = () => {
    void hydrateQueryCacheFromIdb(queryClient);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', handleOffline);
  }

  const unsubscribeCache = cache.subscribe((event) => {
    if (event.type !== 'updated') {
      return;
    }
    const { query, action } = event;
    if (action.type !== 'success') {
      return;
    }
    if (!isPersistableQueryKey(query.queryKey)) {
      return;
    }
    if (query.state.data === undefined) {
      return;
    }

    const savedAt = Date.now();
    const record: CachedQueryRecord = {
      key: serializeQueryKey(query.queryKey),
      queryKey: query.queryKey,
      data: query.state.data,
      savedAt,
    };

    void idbPutCachedQuery(record);
    void markLastSyncedNow(savedAt);
  });

  return () => {
    unsubscribeCache();
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', handleOffline);
    }
  };
}
