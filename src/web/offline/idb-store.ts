const DB_NAME = 'canario_outbox';
const DB_VERSION = 1;
const OUTBOX_STORE = 'outbox_mutations';
const QUERY_CACHE_STORE = 'query_cache';
const META_STORE = 'sync_meta';

export interface CachedQueryRecord {
  key: string;
  queryKey: readonly unknown[];
  data: unknown;
  savedAt: number;
}

interface MetaRecord {
  key: string;
  value: unknown;
}

// Fallback em memória para ambientes sem IndexedDB (ex.: jsdom ou WebView restrito)
const memoryOutbox = new Map<string, unknown>();
const memoryQueryCache = new Map<string, CachedQueryRecord>();
const memoryMeta = new Map<string, unknown>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) {
    return Promise.resolve(null);
  }
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(QUERY_CACHE_STORE)) {
          db.createObjectStore(QUERY_CACHE_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function runIdbRequest<T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = executor(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Erro ao acessar IndexedDB.'));
    } catch (error) {
      reject(error);
    }
  });
}

export async function idbGetAllOutbox<T>(): Promise<T[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(memoryOutbox.values()) as T[];
  }
  try {
    return await runIdbRequest<T[]>(db, OUTBOX_STORE, 'readonly', (store) =>
      store.getAll() as IDBRequest<T[]>,
    );
  } catch {
    return Array.from(memoryOutbox.values()) as T[];
  }
}

export async function idbPutOutbox<T extends { id: string }>(item: T): Promise<void> {
  memoryOutbox.set(item.id, item);
  const db = await openDatabase();
  if (!db) {
    return;
  }
  try {
    await runIdbRequest(db, OUTBOX_STORE, 'readwrite', (store) => store.put(item));
  } catch {
    // Tratamento defensivo de QuotaExceededError ou modo privado: mantém cópia em memória
  }
}

export async function idbDeleteOutbox(id: string): Promise<void> {
  memoryOutbox.delete(id);
  const db = await openDatabase();
  if (!db) {
    return;
  }
  try {
    await runIdbRequest(db, OUTBOX_STORE, 'readwrite', (store) => store.delete(id));
  } catch {
    // Ignora falha silenciosa de storage
  }
}

export async function idbClearOutbox(): Promise<void> {
  memoryOutbox.clear();
  const db = await openDatabase();
  if (!db) {
    return;
  }
  try {
    await runIdbRequest(db, OUTBOX_STORE, 'readwrite', (store) => store.clear());
  } catch {
    // Ignora falha silenciosa de storage
  }
}

export async function idbGetAllCachedQueries(): Promise<CachedQueryRecord[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(memoryQueryCache.values());
  }
  try {
    return await runIdbRequest<CachedQueryRecord[]>(db, QUERY_CACHE_STORE, 'readonly', (store) =>
      store.getAll() as IDBRequest<CachedQueryRecord[]>,
    );
  } catch {
    return Array.from(memoryQueryCache.values());
  }
}

export async function idbPutCachedQuery(record: CachedQueryRecord): Promise<void> {
  memoryQueryCache.set(record.key, record);
  const db = await openDatabase();
  if (!db) {
    return;
  }
  try {
    await runIdbRequest(db, QUERY_CACHE_STORE, 'readwrite', (store) => store.put(record));
  } catch {
    // QuotaExceededError: preserva app operacional sem travar UI (ADR-005)
  }
}

export async function idbClearCachedQueries(): Promise<void> {
  memoryQueryCache.clear();
  const db = await openDatabase();
  if (!db) {
    return;
  }
  try {
    await runIdbRequest(db, QUERY_CACHE_STORE, 'readwrite', (store) => store.clear());
  } catch {
    // Ignora
  }
}

export async function idbGetLastSyncedAt(): Promise<number | null> {
  const db = await openDatabase();
  if (!db) {
    const value = memoryMeta.get('lastSyncedAt');
    return typeof value === 'number' ? value : null;
  }
  try {
    const record = await runIdbRequest<MetaRecord | undefined>(
      db,
      META_STORE,
      'readonly',
      (store) => store.get('lastSyncedAt') as IDBRequest<MetaRecord | undefined>,
    );
    return typeof record?.value === 'number' ? record.value : null;
  } catch {
    const value = memoryMeta.get('lastSyncedAt');
    return typeof value === 'number' ? value : null;
  }
}

export async function idbSetLastSyncedAt(timestamp: number): Promise<void> {
  memoryMeta.set('lastSyncedAt', timestamp);
  const db = await openDatabase();
  if (!db) {
    return;
  }
  try {
    await runIdbRequest(db, META_STORE, 'readwrite', (store) =>
      store.put({ key: 'lastSyncedAt', value: timestamp } satisfies MetaRecord),
    );
  } catch {
    // Ignora QuotaExceededError
  }
}

export function resetMemoryOfflineStores(): void {
  memoryOutbox.clear();
  memoryQueryCache.clear();
  memoryMeta.clear();
  dbPromise = null;
}
