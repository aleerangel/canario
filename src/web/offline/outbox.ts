import type { QueryClient } from '@tanstack/react-query';
import { errorEnvelopeSchema } from '@domain/errors';
import { generateIdempotencyKey } from '@web/lib/api-client';
import {
  idbClearOutbox,
  idbDeleteOutbox,
  idbGetAllOutbox,
  idbGetLastSyncedAt,
  idbPutOutbox,
  idbSetLastSyncedAt,
} from './idb-store';

export type OutboxMutationMethod = 'POST' | 'PATCH' | 'PUT' | 'DELETE';
export type OutboxMutationStatus = 'pending' | 'syncing' | 'conflict';

export interface OutboxConflictPayload {
  code: string;
  message: string;
  currentVersion?: number;
  expectedVersion?: number;
  serverSnapshot?: Record<string, unknown> | null;
}

export interface OutboxMutationItem {
  id: string;
  method: OutboxMutationMethod;
  url: string;
  body?: Record<string, unknown> | null;
  idempotencyKey: string;
  entityLabel: string;
  operationLabel: string;
  createdAt: string;
  status: OutboxMutationStatus;
  attempts: number;
  lastError?: string | null;
  conflictPayload?: OutboxConflictPayload | null;
  invalidateKeys?: readonly (readonly string[])[];
}

export interface OutboxStoreSnapshot {
  items: readonly OutboxMutationItem[];
  pendingCount: number;
  conflictCount: number;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  initialized: boolean;
}

export interface EnqueueOutboxInput {
  method: OutboxMutationMethod;
  url: string;
  body?: Record<string, unknown> | null;
  idempotencyKey?: string;
  entityLabel: string;
  operationLabel: string;
  invalidateKeys?: readonly (readonly string[])[];
}

export interface DrainOutboxOptions {
  fetchImpl?: typeof fetch;
  queryClient?: QueryClient;
}

export interface DrainOutboxResult {
  syncedCount: number;
  conflictCount: number;
  remainingCount: number;
}

const DEFAULT_INVALIDATE_KEYS: readonly (readonly string[])[] = [
  ['dashboard'],
  ['transactions'],
  ['wallet'],
  ['accounts'],
  ['cards'],
  ['planning'],
  ['notifications'],
];

let itemsState: OutboxMutationItem[] = [];
let isSyncingState = false;
let lastSyncedAtState: number | null = null;
let initializedState = false;
let initPromise: Promise<void> | null = null;
let drainInFlight: Promise<DrainOutboxResult> | null = null;

const listeners = new Set<() => void>();

let cachedSnapshot: OutboxStoreSnapshot = buildSnapshot();

function buildSnapshot(): OutboxStoreSnapshot {
  const pendingCount = itemsState.filter((item) => item.status !== 'conflict').length;
  const conflictCount = itemsState.filter((item) => item.status === 'conflict').length;
  return {
    items: itemsState,
    pendingCount,
    conflictCount,
    isSyncing: isSyncingState,
    lastSyncedAt: lastSyncedAtState,
    initialized: initializedState,
  };
}

function emitChange(): void {
  cachedSnapshot = buildSnapshot();
  for (const listener of listeners) {
    listener();
  }
}

function sortFifo(list: OutboxMutationItem[]): OutboxMutationItem[] {
  return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getOutboxSnapshot(): OutboxStoreSnapshot {
  return cachedSnapshot;
}

export async function initializeOutboxStore(): Promise<void> {
  if (initializedState) {
    return;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const [storedItems, storedLastSync] = await Promise.all([
      idbGetAllOutbox<OutboxMutationItem>(),
      idbGetLastSyncedAt(),
    ]);

    // Qualquer item preso em 'syncing' por fechamento abrupto volta para 'pending'
    const normalized = sortFifo(
      storedItems.map((item) =>
        item.status === 'syncing' ? { ...item, status: 'pending' as const } : item,
      ),
    );

    itemsState = normalized;
    lastSyncedAtState = storedLastSync;
    initializedState = true;
    emitChange();
  })();

  try {
    await initPromise;
  } finally {
    initPromise = null;
  }
}

export async function markLastSyncedNow(timestamp = Date.now()): Promise<void> {
  lastSyncedAtState = timestamp;
  emitChange();
  await idbSetLastSyncedAt(timestamp);
}

export function isNavigatorOffline(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
    return false;
  }
  return !navigator.onLine;
}

export function isOfflineOrNetworkError(error: unknown): boolean {
  if (isNavigatorOffline()) {
    return true;
  }
  if (error instanceof TypeError) {
    return true;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network request failed') ||
      msg.includes('load failed')
    );
  }
  return false;
}

export async function enqueueOutboxMutation(
  input: EnqueueOutboxInput,
): Promise<OutboxMutationItem> {
  const idempotencyKey = input.idempotencyKey ?? generateIdempotencyKey();
  const item: OutboxMutationItem = {
    id: idempotencyKey,
    method: input.method,
    url: input.url,
    body: input.body ?? null,
    idempotencyKey,
    entityLabel: input.entityLabel,
    operationLabel: input.operationLabel,
    createdAt: new Date().toISOString(),
    status: 'pending',
    attempts: 0,
    lastError: null,
    conflictPayload: null,
    invalidateKeys: input.invalidateKeys,
  };

  itemsState = sortFifo([...itemsState, item]);
  initializedState = true;
  emitChange();

  await idbPutOutbox(item);
  return item;
}

function extractConflictPayload(
  rawBody: unknown,
  fallbackMessage: string,
): OutboxConflictPayload {
  const parsed = errorEnvelopeSchema.safeParse(rawBody);
  if (parsed.success) {
    const details = parsed.data.error.details ?? {};
    const currentVersion =
      typeof details.currentVersion === 'number' ? details.currentVersion : undefined;
    const expectedVersion =
      typeof details.expectedVersion === 'number' ? details.expectedVersion : undefined;

    let serverSnapshot: Record<string, unknown> | null = null;
    if (
      details.serverSnapshot &&
      typeof details.serverSnapshot === 'object' &&
      !Array.isArray(details.serverSnapshot)
    ) {
      serverSnapshot = details.serverSnapshot as Record<string, unknown>;
    } else if (Object.keys(details).length > 0) {
      serverSnapshot = details;
    }

    return {
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      currentVersion,
      expectedVersion,
      serverSnapshot,
    };
  }

  return {
    code: 'VERSION_CONFLICT',
    message: fallbackMessage,
    serverSnapshot: null,
  };
}

function invalidateQueryKeys(
  queryClient: QueryClient | undefined,
  keys: readonly (readonly string[])[] | undefined,
): void {
  if (!queryClient) {
    return;
  }
  const targetKeys = keys && keys.length > 0 ? keys : DEFAULT_INVALIDATE_KEYS;
  for (const key of targetKeys) {
    void queryClient.invalidateQueries({ queryKey: [...key] });
  }
}

export async function drainOutboxQueue(
  options: DrainOutboxOptions = {},
): Promise<DrainOutboxResult> {
  if (drainInFlight) {
    return drainInFlight;
  }

  drainInFlight = (async () => {
    await initializeOutboxStore();

    if (isNavigatorOffline()) {
      return {
        syncedCount: 0,
        conflictCount: itemsState.filter((i) => i.status === 'conflict').length,
        remainingCount: itemsState.length,
      };
    }

    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (typeof fetchImpl !== 'function') {
      return {
        syncedCount: 0,
        conflictCount: itemsState.filter((i) => i.status === 'conflict').length,
        remainingCount: itemsState.length,
      };
    }

    // Se já houver conflito bloqueando a cabeça da fila, não sobrescreve silenciosamente
    const ordered = sortFifo(itemsState);
    if (ordered.length === 0) {
      return { syncedCount: 0, conflictCount: 0, remainingCount: 0 };
    }

    isSyncingState = true;
    emitChange();

    let syncedCount = 0;

    try {
      for (const current of ordered) {
        if (current.status === 'conflict') {
          break;
        }
        if (isNavigatorOffline()) {
          break;
        }

        const syncingItem: OutboxMutationItem = {
          ...current,
          status: 'syncing',
          attempts: current.attempts + 1,
        };
        itemsState = itemsState.map((item) => (item.id === current.id ? syncingItem : item));
        emitChange();
        await idbPutOutbox(syncingItem);

        let response: Response;
        try {
          const headers: Record<string, string> = {
            'Idempotency-Key': current.idempotencyKey,
          };
          if (current.body !== undefined && current.body !== null) {
            headers['Content-Type'] = 'application/json';
          }

          response = await fetchImpl(current.url, {
            method: current.method,
            credentials: 'include',
            headers,
            body:
              current.body !== undefined && current.body !== null
                ? JSON.stringify(current.body)
                : undefined,
          });
        } catch {
          // Perda de rede durante drenagem: volta para pending e interrompe FIFO
          const reverted: OutboxMutationItem = {
            ...syncingItem,
            status: 'pending',
            lastError: 'Sem conexão para sincronizar agora.',
          };
          itemsState = itemsState.map((item) => (item.id === current.id ? reverted : item));
          emitChange();
          await idbPutOutbox(reverted);
          break;
        }

        if (response.ok) {
          itemsState = itemsState.filter((item) => item.id !== current.id);
          await idbDeleteOutbox(current.id);
          syncedCount += 1;
          lastSyncedAtState = Date.now();
          await idbSetLastSyncedAt(lastSyncedAtState);
          invalidateQueryKeys(options.queryClient, current.invalidateKeys);
          emitChange();
          continue;
        }

        let errorBody: unknown = null;
        try {
          errorBody = await response.json();
        } catch {
          errorBody = null;
        }

        if (response.status === 409) {
          const conflictPayload = extractConflictPayload(
            errorBody,
            'Este registro foi alterado em outro dispositivo antes da sincronização.',
          );
          const conflictedItem: OutboxMutationItem = {
            ...syncingItem,
            status: 'conflict',
            lastError: conflictPayload.message,
            conflictPayload,
          };
          itemsState = itemsState.map((item) =>
            item.id === current.id ? conflictedItem : item,
          );
          await idbPutOutbox(conflictedItem);
          emitChange();
          // Interrompe FIFO ao detectar conflito (ADR-005)
          break;
        }

        if (response.status >= 500 || response.status === 408 || response.status === 429) {
          const retryableItem: OutboxMutationItem = {
            ...syncingItem,
            status: 'pending',
            lastError: 'Servidor temporariamente indisponível. Tentaremos novamente.',
          };
          itemsState = itemsState.map((item) =>
            item.id === current.id ? retryableItem : item,
          );
          await idbPutOutbox(retryableItem);
          emitChange();
          break;
        }

        // Outros erros 4xx (ex.: 404/422): pausa como conflito acionável para decisão explícita
        const parsed4xx = extractConflictPayload(
          errorBody,
          'Não foi possível aplicar esta alteração salva offline.',
        );
        const blockedItem: OutboxMutationItem = {
          ...syncingItem,
          status: 'conflict',
          lastError: parsed4xx.message,
          conflictPayload: parsed4xx,
        };
        itemsState = itemsState.map((item) => (item.id === current.id ? blockedItem : item));
        await idbPutOutbox(blockedItem);
        emitChange();
        break;
      }
    } finally {
      isSyncingState = false;
      emitChange();
    }

    return {
      syncedCount,
      conflictCount: itemsState.filter((i) => i.status === 'conflict').length,
      remainingCount: itemsState.length,
    };
  })();

  try {
    return await drainInFlight;
  } finally {
    drainInFlight = null;
  }
}

export async function resolveConflictKeepServer(
  itemId: string,
  options: DrainOutboxOptions = {},
): Promise<DrainOutboxResult> {
  const target = itemsState.find((item) => item.id === itemId);
  itemsState = itemsState.filter((item) => item.id !== itemId);
  await idbDeleteOutbox(itemId);
  invalidateQueryKeys(options.queryClient, target?.invalidateKeys);
  emitChange();

  return drainOutboxQueue(options);
}

export async function resolveConflictReapply(
  itemId: string,
  options: DrainOutboxOptions = {},
): Promise<DrainOutboxResult> {
  const target = itemsState.find((item) => item.id === itemId);
  if (!target) {
    return {
      syncedCount: 0,
      conflictCount: itemsState.filter((i) => i.status === 'conflict').length,
      remainingCount: itemsState.length,
    };
  }

  const nextVersion = target.conflictPayload?.currentVersion;
  const nextBody =
    target.body && typeof nextVersion === 'number'
      ? { ...target.body, expectedVersion: nextVersion }
      : target.body;

  const newKey = generateIdempotencyKey();
  const updated: OutboxMutationItem = {
    ...target,
    id: newKey,
    idempotencyKey: newKey,
    body: nextBody,
    status: 'pending',
    lastError: null,
    conflictPayload: null,
  };

  itemsState = sortFifo([
    ...itemsState.filter((item) => item.id !== itemId),
    updated,
  ]);
  await idbDeleteOutbox(itemId);
  await idbPutOutbox(updated);
  emitChange();

  return drainOutboxQueue(options);
}

export async function clearOutboxStore(): Promise<void> {
  itemsState = [];
  isSyncingState = false;
  lastSyncedAtState = null;
  initializedState = false;
  initPromise = null;
  drainInFlight = null;
  await idbClearOutbox();
  emitChange();
}
