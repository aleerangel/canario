import { useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import {
  drainOutboxQueue,
  getOutboxSnapshot,
  initializeOutboxStore,
  subscribeOutbox,
  type DrainOutboxResult,
  type OutboxMutationItem,
} from './outbox';

export interface NetworkStatus {
  isOnline: boolean;
  lastSyncMinutesAgo: number | null;
  queuedCount: number;
  conflictCount: number;
  conflictItems: readonly OutboxMutationItem[];
  isSyncing: boolean;
  syncNow: () => Promise<DrainOutboxResult>;
}

function readNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
    return true;
  }
  return navigator.onLine;
}

export function useNetworkStatus(initialQueuedCount = 0): NetworkStatus {
  const queryClient = useContext(QueryClientContext);
  const outbox = useSyncExternalStore(
    subscribeOutbox,
    getOutboxSnapshot,
    getOutboxSnapshot,
  );
  const [isOnline, setIsOnline] = useState<boolean>(readNavigatorOnline);
  const [lastOnlineAt, setLastOnlineAt] = useState<number>(() => Date.now());
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    void initializeOutboxStore();
  }, []);

  const syncNow = useCallback(async (): Promise<DrainOutboxResult> => {
    return drainOutboxQueue({ queryClient });
  }, [queryClient]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    function triggerForegroundSync() {
      if (readNavigatorOnline() && getOutboxSnapshot().pendingCount > 0) {
        void drainOutboxQueue({ queryClient });
      }
    }

    function handleOnline() {
      const timestamp = Date.now();
      setIsOnline(true);
      setLastOnlineAt(timestamp);
      setNow(timestamp);
      triggerForegroundSync();
    }

    function handleOffline() {
      setIsOnline(false);
      setNow(Date.now());
    }

    function handleFocus() {
      triggerForegroundSync();
    }

    function handleVisibilityChange() {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerForegroundSync();
      }
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [queryClient]);

  useEffect(() => {
    if (isOnline || typeof window === 'undefined') {
      return;
    }

    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [isOnline]);

  const referenceSyncTimestamp = outbox.lastSyncedAt ?? lastOnlineAt;
  const lastSyncMinutesAgo = isOnline
    ? 0
    : Math.max(0, Math.floor((now - referenceSyncTimestamp) / 60_000));

  const conflictItems = outbox.items.filter((item) => item.status === 'conflict');
  const queuedCount = outbox.pendingCount + outbox.conflictCount + initialQueuedCount;

  return {
    isOnline,
    lastSyncMinutesAgo,
    queuedCount,
    conflictCount: outbox.conflictCount,
    conflictItems,
    isSyncing: outbox.isSyncing,
    syncNow,
  };
}
