import { useState } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { createQueryClient } from '@web/lib/query-client';
import { ToastProvider } from '@web/lib/toast-context';
import { createAppRouter, type AppRouter } from '@web/routes/router';

export interface AppProps {
  queryClient?: QueryClient;
  router?: AppRouter;
}

export function App({ queryClient: externalQueryClient, router: externalRouter }: AppProps = {}) {
  const [internalQueryClient] = useState<QueryClient>(
    () => externalQueryClient ?? createQueryClient(),
  );
  const [internalRouter] = useState<AppRouter>(
    () => externalRouter ?? createAppRouter(),
  );

  return (
    <QueryClientProvider client={internalQueryClient}>
      <ToastProvider>
        <RouterProvider router={internalRouter} />
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
