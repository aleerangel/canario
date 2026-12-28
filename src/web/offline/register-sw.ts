export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return null;
  }
  if (!('serviceWorker' in navigator)) {
    return null;
  }
  const isTestEnv = Boolean(
    (import.meta as ImportMeta & { env?: { VITEST?: unknown } }).env?.VITEST,
  );
  if (isTestEnv) {
    return null;
  }

  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}
