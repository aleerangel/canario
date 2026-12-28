import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type {
  CreatePushSubscriptionInput,
  ListNotificationsQuery,
  NotificationAlertType,
  NotificationDto,
  NotificationPreferencesDto,
  NotificationsListResponseDto,
  PushSubscriptionDto,
  PushSubscriptionsListResponseDto,
  PushTestResponseDto,
  UpdateNotificationPreferencesInput,
} from '../../../domain/contracts/notifications';
import { AppError } from '../../../domain/errors';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../../../domain/notifications';
import type { Database } from '../../db/client';
import { executeIdempotentTransaction, type IdempotentResult } from '../../db/idempotency';
import {
  notificationPreferences,
  notifications,
  pushSubscriptions,
  type NotificationPreferencesRow,
  type NotificationRow,
  type PushSubscriptionRow,
} from '../../db/schema/index';
import { resolveVapidConfig, type ServerEnv } from '../../env';
import { sendWebPushNotification, type FetchLike } from './web-push';

function toNotificationDto(row: NotificationRow): NotificationDto {
  return {
    id: row.id,
    alertType: row.alertType as NotificationAlertType,
    dedupKey: row.dedupKey,
    title: row.title,
    body: row.body,
    targetRoute: row.targetRoute,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toNotificationPreferencesDto(
  row: NotificationPreferencesRow | undefined,
  fallbackNow: Date = new Date(),
): NotificationPreferencesDto {
  if (!row) {
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      version: 1,
      updatedAt: fallbackNow.toISOString(),
    };
  }

  return {
    upcomingExpenseEnabled: row.upcomingExpenseEnabled,
    upcomingExpenseDays: row.upcomingExpenseDays,
    invoiceAlertsEnabled: row.invoiceAlertsEnabled,
    invoiceDaysBefore: row.invoiceDaysBefore,
    fiadoAlertsEnabled: row.fiadoAlertsEnabled,
    fiadoDaysBefore: row.fiadoDaysBefore,
    overdueIncomeEnabled: row.overdueIncomeEnabled,
    pushEnabled: row.pushEnabled,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toPushSubscriptionDto(row: PushSubscriptionRow): PushSubscriptionDto {
  return {
    id: row.id,
    endpoint: row.endpoint,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
  };
}

/**
 * Leitura pura da Central de Notificacoes (zero escritas em GET — ARC-PERF-001).
 */
export async function listNotifications(
  db: Database,
  userId: string,
  query: ListNotificationsQuery,
  env: ServerEnv,
  now: Date = new Date(),
): Promise<NotificationsListResponseDto> {
  const conditions = [eq(notifications.userId, userId)];
  if (query.unreadOnly) {
    conditions.push(isNull(notifications.readAt));
  }

  const [itemsRows, unreadCountRows, prefRows, subCountRows] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(query.limit),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId)),
  ]);

  const vapid = resolveVapidConfig(env);

  return {
    unreadCount: Number(unreadCountRows[0]?.count ?? 0),
    items: itemsRows.map(toNotificationDto),
    preferences: toNotificationPreferencesDto(prefRows[0], now),
    vapidPublicKey: vapid?.publicKey ?? null,
    pushSubscriptionsCount: Number(subCountRows[0]?.count ?? 0),
  };
}

/**
 * Contagem rapida de nao lidas usando indice parcial idx_notif_unread (zero escritas).
 */
export async function getUnreadNotificationsCount(
  db: Database,
  userId: string,
): Promise<{ unreadCount: number }> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));

  return { unreadCount: Number(row?.count ?? 0) };
}

/**
 * Marca uma notificacao especifica como lida (idempotente).
 */
export async function markNotificationAsRead(
  db: Database,
  params: {
    userId: string;
    notificationId: string;
    idempotencyKey: string;
    now?: Date;
  },
): Promise<IdempotentResult<{ notification: NotificationDto }>> {
  const now = params.now ?? new Date();

  return executeIdempotentTransaction(
    db,
    {
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      operationType: 'notification.mark_read',
      now,
    },
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(notifications)
        .where(
          and(eq(notifications.id, params.notificationId), eq(notifications.userId, params.userId)),
        )
        .limit(1);

      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Notificacao nao encontrada. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { id: ['Notificacao nao encontrada.'] } },
        });
      }

      if (existing.readAt) {
        return {
          status: 200,
          body: { notification: toNotificationDto(existing) },
        };
      }

      const [updated] = await tx
        .update(notifications)
        .set({ readAt: now })
        .where(
          and(eq(notifications.id, params.notificationId), eq(notifications.userId, params.userId)),
        )
        .returning();

      return {
        status: 200,
        body: { notification: toNotificationDto(updated!) },
      };
    },
  );
}

/**
 * Marca todas as notificacoes nao lidas do usuario como lidas (idempotente).
 */
export async function markAllNotificationsAsRead(
  db: Database,
  params: {
    userId: string;
    idempotencyKey: string;
    now?: Date;
  },
): Promise<IdempotentResult<{ markedCount: number }>> {
  const now = params.now ?? new Date();

  return executeIdempotentTransaction(
    db,
    {
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      operationType: 'notification.mark_all_read',
      now,
    },
    async (tx) => {
      const updated = await tx
        .update(notifications)
        .set({ readAt: now })
        .where(and(eq(notifications.userId, params.userId), isNull(notifications.readAt)))
        .returning({ id: notifications.id });

      return {
        status: 200,
        body: { markedCount: updated.length },
      };
    },
  );
}

/**
 * Atualiza preferencias de notificacao com lock otimista (expectedVersion -> 409 VERSION_CONFLICT).
 */
export async function updateNotificationPreferences(
  db: Database,
  params: {
    userId: string;
    input: UpdateNotificationPreferencesInput;
    idempotencyKey: string;
    now?: Date;
  },
): Promise<IdempotentResult<{ preferences: NotificationPreferencesDto }>> {
  const now = params.now ?? new Date();

  return executeIdempotentTransaction(
    db,
    {
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      operationType: 'notification.preferences.update',
      now,
    },
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, params.userId))
        .for('update');

      if (!existing) {
        if (params.input.expectedVersion !== 1) {
          throw new AppError({
            code: 'VERSION_CONFLICT',
            message:
              'As preferencias de notificacao foram alteradas por outra acao. Atualize antes de salvar.',
            stateMutated: false,
            details: {
              expectedVersion: params.input.expectedVersion,
              currentVersion: 1,
              serverSnapshot: toNotificationPreferencesDto(undefined, now),
            },
          });
        }

        const [created] = await tx
          .insert(notificationPreferences)
          .values({
            userId: params.userId,
            upcomingExpenseEnabled:
              params.input.upcomingExpenseEnabled ??
              DEFAULT_NOTIFICATION_PREFERENCES.upcomingExpenseEnabled,
            upcomingExpenseDays:
              params.input.upcomingExpenseDays ??
              DEFAULT_NOTIFICATION_PREFERENCES.upcomingExpenseDays,
            invoiceAlertsEnabled:
              params.input.invoiceAlertsEnabled ??
              DEFAULT_NOTIFICATION_PREFERENCES.invoiceAlertsEnabled,
            invoiceDaysBefore:
              params.input.invoiceDaysBefore ?? DEFAULT_NOTIFICATION_PREFERENCES.invoiceDaysBefore,
            fiadoAlertsEnabled:
              params.input.fiadoAlertsEnabled ??
              DEFAULT_NOTIFICATION_PREFERENCES.fiadoAlertsEnabled,
            fiadoDaysBefore:
              params.input.fiadoDaysBefore ?? DEFAULT_NOTIFICATION_PREFERENCES.fiadoDaysBefore,
            overdueIncomeEnabled:
              params.input.overdueIncomeEnabled ??
              DEFAULT_NOTIFICATION_PREFERENCES.overdueIncomeEnabled,
            pushEnabled: params.input.pushEnabled ?? DEFAULT_NOTIFICATION_PREFERENCES.pushEnabled,
            version: 2,
            updatedAt: now,
          })
          .returning();

        return {
          status: 200,
          body: { preferences: toNotificationPreferencesDto(created, now) },
        };
      }

      if (existing.version !== params.input.expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'As preferencias de notificacao foram alteradas por outra acao. Atualize antes de salvar.',
          stateMutated: false,
          details: {
            expectedVersion: params.input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toNotificationPreferencesDto(existing, now),
          },
        });
      }

      const [updated] = await tx
        .update(notificationPreferences)
        .set({
          upcomingExpenseEnabled:
            params.input.upcomingExpenseEnabled ?? existing.upcomingExpenseEnabled,
          upcomingExpenseDays: params.input.upcomingExpenseDays ?? existing.upcomingExpenseDays,
          invoiceAlertsEnabled: params.input.invoiceAlertsEnabled ?? existing.invoiceAlertsEnabled,
          invoiceDaysBefore: params.input.invoiceDaysBefore ?? existing.invoiceDaysBefore,
          fiadoAlertsEnabled: params.input.fiadoAlertsEnabled ?? existing.fiadoAlertsEnabled,
          fiadoDaysBefore: params.input.fiadoDaysBefore ?? existing.fiadoDaysBefore,
          overdueIncomeEnabled: params.input.overdueIncomeEnabled ?? existing.overdueIncomeEnabled,
          pushEnabled: params.input.pushEnabled ?? existing.pushEnabled,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(eq(notificationPreferences.userId, params.userId))
        .returning();

      return {
        status: 200,
        body: { preferences: toNotificationPreferencesDto(updated, now) },
      };
    },
  );
}

/**
 * Lista assinaturas Web Push do usuario autenticado + chave publica VAPID (leitura pura).
 */
export async function listPushSubscriptions(
  db: Database,
  userId: string,
  env: ServerEnv,
): Promise<PushSubscriptionsListResponseDto> {
  const rows = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
    .orderBy(desc(pushSubscriptions.createdAt));

  const vapid = resolveVapidConfig(env);
  return {
    vapidPublicKey: vapid?.publicKey ?? null,
    items: rows.map(toPushSubscriptionDto),
  };
}

/**
 * Cadastra ou atualiza assinatura Web Push do dispositivo e habilita push_enabled (idempotente).
 */
export async function upsertPushSubscription(
  db: Database,
  params: {
    userId: string;
    input: CreatePushSubscriptionInput;
    idempotencyKey: string;
    now?: Date;
  },
): Promise<IdempotentResult<{ subscription: PushSubscriptionDto }>> {
  const now = params.now ?? new Date();

  return executeIdempotentTransaction(
    db,
    {
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      operationType: 'push.subscription.upsert',
      now,
    },
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, params.input.endpoint))
        .limit(1);

      let saved: PushSubscriptionRow;
      if (existing) {
        if (existing.userId !== params.userId) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message: 'Este endpoint de notificacao pertence a outra conta.',
            stateMutated: false,
          });
        }

        const [updated] = await tx
          .update(pushSubscriptions)
          .set({
            p256dh: params.input.keys.p256dh,
            auth: params.input.keys.auth,
            userAgent: params.input.userAgent ?? existing.userAgent,
            lastUsedAt: now,
          })
          .where(
            and(eq(pushSubscriptions.id, existing.id), eq(pushSubscriptions.userId, params.userId)),
          )
          .returning();
        saved = updated!;
      } else {
        const [inserted] = await tx
          .insert(pushSubscriptions)
          .values({
            userId: params.userId,
            endpoint: params.input.endpoint,
            p256dh: params.input.keys.p256dh,
            auth: params.input.keys.auth,
            userAgent: params.input.userAgent ?? null,
            createdAt: now,
            lastUsedAt: now,
          })
          .returning();
        saved = inserted!;
      }

      // Garante push_enabled = true nas preferencias do titular
      await tx
        .insert(notificationPreferences)
        .values({
          userId: params.userId,
          ...DEFAULT_NOTIFICATION_PREFERENCES,
          pushEnabled: true,
          version: 1,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: notificationPreferences.userId,
          set: {
            pushEnabled: true,
            version: sql`${notificationPreferences.version} + 1`,
            updatedAt: now,
          },
        });

      return {
        status: existing ? 200 : 201,
        body: { subscription: toPushSubscriptionDto(saved) },
      };
    },
  );
}

/**
 * Remove assinatura Web Push por endpoint ou id (isolado por user_id, idempotente).
 */
export async function deletePushSubscription(
  db: Database,
  params: {
    userId: string;
    endpoint?: string;
    subscriptionId?: string;
    idempotencyKey: string;
    now?: Date;
  },
): Promise<IdempotentResult<{ deleted: boolean }>> {
  const now = params.now ?? new Date();

  return executeIdempotentTransaction(
    db,
    {
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      operationType: 'push.subscription.delete',
      now,
    },
    async (tx) => {
      const conditions = [eq(pushSubscriptions.userId, params.userId)];
      if (params.subscriptionId) {
        conditions.push(eq(pushSubscriptions.id, params.subscriptionId));
      } else if (params.endpoint) {
        conditions.push(eq(pushSubscriptions.endpoint, params.endpoint));
      } else {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Informe o endpoint ou identificador da assinatura a remover.',
          stateMutated: false,
        });
      }

      const deletedRows = await tx
        .delete(pushSubscriptions)
        .where(and(...conditions))
        .returning({ id: pushSubscriptions.id });

      return {
        status: 200,
        body: { deleted: deletedRows.length > 0 },
      };
    },
  );
}

/**
 * Dispara notificacao Web Push de teste para os dispositivos inscritos do titular.
 * Remove automaticamente assinaturas que responderem 404/410 Gone (ADR-006).
 */
export async function sendTestPushNotification(
  db: Database,
  params: {
    userId: string;
    env: ServerEnv;
    idempotencyKey: string;
    now?: Date;
    fetchImpl?: FetchLike;
  },
): Promise<IdempotentResult<PushTestResponseDto>> {
  const now = params.now ?? new Date();
  const vapid = resolveVapidConfig(params.env);

  if (!vapid) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Chaves VAPID nao configuradas no servidor para envio de Web Push.',
      stateMutated: false,
    });
  }

  return executeIdempotentTransaction(
    db,
    {
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      operationType: 'push.test',
      now,
    },
    async (tx) => {
      const subs = await tx
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, params.userId));

      let sentCount = 0;
      let removedCount = 0;
      let failedCount = 0;

      for (const sub of subs) {
        const result = await sendWebPushNotification({
          subscription: {
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
          payload: {
            title: 'Canario — Notificacoes ativas',
            body: 'Este dispositivo esta pronto para receber alertas de vencimentos e faturas.',
            targetRoute: '/notificacoes',
            alertType: 'push_test',
            tag: `canario-test-${now.getTime()}`,
          },
          vapid,
          now,
          fetchImpl: params.fetchImpl,
        });

        if (result.ok) {
          sentCount += 1;
          await tx
            .update(pushSubscriptions)
            .set({ lastUsedAt: now })
            .where(and(eq(pushSubscriptions.id, sub.id), eq(pushSubscriptions.userId, params.userId)));
        } else if (result.gone) {
          removedCount += 1;
          await tx
            .delete(pushSubscriptions)
            .where(and(eq(pushSubscriptions.id, sub.id), eq(pushSubscriptions.userId, params.userId)));
        } else {
          failedCount += 1;
        }
      }

      return {
        status: 200,
        body: { sentCount, removedCount, failedCount },
      };
    },
  );
}
