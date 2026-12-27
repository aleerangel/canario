import { useEffect, useState } from 'react';

export interface NetworkStatus {
  isOnline: boolean;
  lastSyncMinutesAgo: number | null;
  queuedCount: number;
}

function readNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
    return true;
  }
  return navigator.onLine;
}

export function useNetworkStatus(initialQueuedCount = 0): NetworkStatus {
  const [isOnline, setIsOnline] = useState<boolean>(readNavigatorOnline);
  const [lastOnlineAt, setLastOnlineAt] = useState<number>(() => Date.now());
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    function handleOnline() {
      const timestamp = Date.now();
      setIsOnline(true);
      setLastOnlineAt(timestamp);
      setNow(timestamp);
    }

    function handleOffline() {
      setIsOnline(false);
      setNow(Date.now());
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isOnline || typeof window === 'undefined') {
      return;
    }

    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [isOnline]);

  const lastSyncMinutesAgo = isOnline
    ? 0
    : Math.max(0, Math.floor((now - lastOnlineAt) / 60_000));

  return {
    isOnline,
    lastSyncMinutesAgo,
    queuedCount: initialQueuedCount,
  };
}
