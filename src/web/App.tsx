import { useEffect, useState } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import {
  attachQueryCachePersistence,
  hydrateQueryCacheFromIdb,
} from '@web/offline/query-persistence';
import { createAppRouter, type AppRouter } from '@web/routes/router';

export interface AppProps {
  queryClient?: QueryClient;
  router?: AppRouter;
  enableOfflinePersistence?: boolean;
}

export function App({
  queryClient: externalQueryClient,
  router: externalRouter,
  enableOfflinePersistence,
}: AppProps = {}) {
  const [internalQueryClient] = useState<QueryClient>(
    () => externalQueryClient ?? createQueryClient(),
  );
  const [internalRouter] = useState<AppRouter>(
    () => externalRouter ?? createAppRouter(),
  );

  const isTestEnv = Boolean(
    (import.meta as ImportMeta & { env?: { VITEST?: unknown } }).env?.VITEST,
  );
  const shouldPersist =
    enableOfflinePersistence ?? (!externalQueryClient && !isTestEnv);

  useEffect(() => {
    if (!shouldPersist) {
      return;
    }
    void hydrateQueryCacheFromIdb(internalQueryClient);
    const unsubscribe = attachQueryCachePersistence(internalQueryClient);
    return unsubscribe;
  }, [internalQueryClient, shouldPersist]);

  return (
    <QueryClientProvider client={internalQueryClient}>
      <ToastProvider>
        <RouterProvider router={internalRouter} />
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
