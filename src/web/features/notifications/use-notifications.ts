import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreatePushSubscriptionInput,
  NotificationsListResponseDto,
  UpdateNotificationPreferencesInput,
} from '@domain/contracts/notifications';
import {
  createPushSubscription,
  deletePushSubscriptionByEndpoint,
  fetchNotifications,
  fetchPushSubscriptions,
  fetchUnreadNotificationsCount,
  generateIdempotencyKey,
  markAllNotificationsRead,
  markNotificationRead,
  sendTestPush,
  updateNotificationPreferences,
  type FetchNotificationsParams,
} from '@web/lib/api-client';
import {
  enqueueOutboxMutation,
  isNavigatorOffline,
  isOfflineOrNetworkError,
} from '@web/offline/outbox';

export const NOTIFICATIONS_QUERY_KEYS = {
  all: ['notifications'] as const,
  list: (params: FetchNotificationsParams = {}) => ['notifications', 'list', params] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  pushSubscriptions: ['notifications', 'push-subscriptions'] as const,
};

const NOTIFICATION_INVALIDATE_KEYS = [
  ['notifications'],
  ['notifications', 'unread-count'],
] as const;

export function useNotificationsQuery(params: FetchNotificationsParams = {}) {
  return useQuery({
    queryKey: NOTIFICATIONS_QUERY_KEYS.list(params),
    queryFn: () => fetchNotifications(params),
  });
}

export function useUnreadNotificationsCountQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: NOTIFICATIONS_QUERY_KEYS.unreadCount,
    queryFn: () => fetchUnreadNotificationsCount(),
    enabled: options?.enabled ?? true,
    retry: false,
    staleTime: 30_000,
  });
}

export function usePushSubscriptionsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: NOTIFICATIONS_QUERY_KEYS.pushSubscriptions,
    queryFn: () => fetchPushSubscriptions(),
    enabled: options?.enabled ?? true,
    retry: false,
  });
}

function applyOptimisticMarkRead(
  queryClient: ReturnType<typeof useQueryClient>,
  notificationId: string,
) {
  const nowIso = new Date().toISOString();
  queryClient.setQueriesData<NotificationsListResponseDto>(
    { queryKey: NOTIFICATIONS_QUERY_KEYS.all },
    (old) => {
      if (!old || !Array.isArray(old.items)) {
        return old;
      }
      let decremented = false;
      const items = old.items.map((item) => {
        if (item.id === notificationId && item.readAt === null) {
          decremented = true;
          return { ...item, readAt: nowIso };
        }
        return item;
      });
      return {
        ...old,
        unreadCount: decremented ? Math.max(0, old.unreadCount - 1) : old.unreadCount,
        items,
      };
    },
  );
  queryClient.setQueryData<{ unreadCount: number }>(
    NOTIFICATIONS_QUERY_KEYS.unreadCount,
    (old) => (old ? { unreadCount: Math.max(0, old.unreadCount - 1) } : old),
  );
}

function applyOptimisticMarkAllRead(queryClient: ReturnType<typeof useQueryClient>) {
  const nowIso = new Date().toISOString();
  queryClient.setQueriesData<NotificationsListResponseDto>(
    { queryKey: NOTIFICATIONS_QUERY_KEYS.all },
    (old) => {
      if (!old || !Array.isArray(old.items)) {
        return old;
      }
      return {
        ...old,
        unreadCount: 0,
        items: old.items.map((item) =>
          item.readAt === null ? { ...item, readAt: nowIso } : item,
        ),
      };
    },
  );
  queryClient.setQueryData<{ unreadCount: number }>(
    NOTIFICATIONS_QUERY_KEYS.unreadCount,
    { unreadCount: 0 },
  );
}

function applyOptimisticPreferences(
  queryClient: ReturnType<typeof useQueryClient>,
  input: UpdateNotificationPreferencesInput,
) {
  queryClient.setQueriesData<NotificationsListResponseDto>(
    { queryKey: NOTIFICATIONS_QUERY_KEYS.all },
    (old) => {
      if (!old || !old.preferences) {
        return old;
      }
      const { expectedVersion: _expectedVersion, ...changes } = input;
      return {
        ...old,
        preferences: {
          ...old.preferences,
          ...changes,
        },
      };
    },
  );
}

export function useMarkNotificationReadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      title,
      idempotencyKey,
    }: {
      id: string;
      title?: string;
      idempotencyKey?: string;
    }) => {
      const key = idempotencyKey ?? generateIdempotencyKey();
      const enqueue = async () => {
        await enqueueOutboxMutation({
          method: 'PATCH',
          url: `/api/v1/notifications/${id}/read`,
          idempotencyKey: key,
          entityLabel: title ?? 'Notificação',
          operationLabel: 'Marcar notificação como lida',
          invalidateKeys: NOTIFICATION_INVALIDATE_KEYS,
        });
        applyOptimisticMarkRead(queryClient, id);
        return { queuedOffline: true as const };
      };

      if (isNavigatorOffline()) {
        return enqueue();
      }
      try {
        const result = await markNotificationRead(id, { idempotencyKey: key });
        return { ...result, queuedOffline: false as const };
      } catch (error) {
        if (isOfflineOrNetworkError(error)) {
          return enqueue();
        }
        throw error;
      }
    },
    onSuccess: (result, variables) => {
      if (result.queuedOffline) {
        return;
      }
      applyOptimisticMarkRead(queryClient, variables.id);
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEYS.all });
    },
  });
}

export function useMarkAllNotificationsReadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (options?: { idempotencyKey?: string }) => {
      const key = options?.idempotencyKey ?? generateIdempotencyKey();
      const enqueue = async () => {
        await enqueueOutboxMutation({
          method: 'POST',
          url: '/api/v1/notifications/read-all',
          idempotencyKey: key,
          entityLabel: 'Central de Notificações',
          operationLabel: 'Marcar todas como lidas',
          invalidateKeys: NOTIFICATION_INVALIDATE_KEYS,
        });
        applyOptimisticMarkAllRead(queryClient);
        return { queuedOffline: true as const, markedCount: 0, unreadCount: 0 };
      };

      if (isNavigatorOffline()) {
        return enqueue();
      }
      try {
        const result = await markAllNotificationsRead({ idempotencyKey: key });
        return { ...result, queuedOffline: false as const };
      } catch (error) {
        if (isOfflineOrNetworkError(error)) {
          return enqueue();
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      if (result.queuedOffline) {
        return;
      }
      applyOptimisticMarkAllRead(queryClient);
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEYS.all });
    },
  });
}

export function useUpdateNotificationPreferencesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      input,
      idempotencyKey,
    }: {
      input: UpdateNotificationPreferencesInput;
      idempotencyKey?: string;
    }) => {
      const key = idempotencyKey ?? generateIdempotencyKey();
      const enqueue = async () => {
        await enqueueOutboxMutation({
          method: 'PUT',
          url: '/api/v1/notifications/preferences',
          body: input as unknown as Record<string, unknown>,
          idempotencyKey: key,
          entityLabel: 'Preferências de alertas',
          operationLabel: 'Atualizar preferências de notificação',
          invalidateKeys: NOTIFICATION_INVALIDATE_KEYS,
        });
        applyOptimisticPreferences(queryClient, input);
        return { queuedOffline: true as const, preferences: null };
      };

      if (isNavigatorOffline()) {
        return enqueue();
      }
      try {
        const result = await updateNotificationPreferences(input, { idempotencyKey: key });
        return { ...result, queuedOffline: false as const };
      } catch (error) {
        if (isOfflineOrNetworkError(error)) {
          return enqueue();
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      if (result.queuedOffline) {
        return;
      }
      if (result.preferences) {
        queryClient.setQueriesData<NotificationsListResponseDto>(
          { queryKey: NOTIFICATIONS_QUERY_KEYS.all },
          (old) =>
            old
              ? {
                  ...old,
                  preferences: result.preferences,
                }
              : old,
        );
      }
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEYS.all });
    },
  });
}

export function useCreatePushSubscriptionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePushSubscriptionInput) => createPushSubscription(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEYS.all });
      void queryClient.invalidateQueries({
        queryKey: NOTIFICATIONS_QUERY_KEYS.pushSubscriptions,
      });
    },
  });
}

export function useDeletePushSubscriptionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (endpoint: string) => deletePushSubscriptionByEndpoint(endpoint),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEYS.all });
      void queryClient.invalidateQueries({
        queryKey: NOTIFICATIONS_QUERY_KEYS.pushSubscriptions,
      });
    },
  });
}

export function useSendTestPushMutation() {
  return useMutation({
    mutationFn: () => sendTestPush(),
  });
}
