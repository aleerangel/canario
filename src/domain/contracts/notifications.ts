import { z } from 'zod';

export const NOTIFICATION_ALERT_TYPES = [
  'upcoming_expense',
  'invoice_closing',
  'invoice_due',
  'fiado_upcoming',
  'fiado_overdue',
  'overdue_income',
  'push_test',
] as const;

export type NotificationAlertType = (typeof NOTIFICATION_ALERT_TYPES)[number];

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((value) => {
      if (value === undefined) return false;
      if (typeof value === 'boolean') return value;
      return value === 'true';
    }),
  limit: z.coerce
    .number()
    .int('Limite deve ser inteiro.')
    .min(1, 'Limite minimo e 1.')
    .max(100, 'Limite maximo e 100.')
    .default(50),
});

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;

export const updateNotificationPreferencesSchema = z
  .object({
    upcomingExpenseEnabled: z.boolean().optional(),
    upcomingExpenseDays: z
      .number()
      .int('Antecedencia deve ser um numero inteiro de dias.')
      .min(0, 'Antecedencia minima e 0 dias.')
      .max(30, 'Antecedencia maxima e 30 dias.')
      .optional(),
    invoiceAlertsEnabled: z.boolean().optional(),
    invoiceDaysBefore: z
      .number()
      .int('Antecedencia deve ser um numero inteiro de dias.')
      .min(0, 'Antecedencia minima e 0 dias.')
      .max(30, 'Antecedencia maxima e 30 dias.')
      .optional(),
    fiadoAlertsEnabled: z.boolean().optional(),
    fiadoDaysBefore: z
      .number()
      .int('Antecedencia deve ser um numero inteiro de dias.')
      .min(0, 'Antecedencia minima e 0 dias.')
      .max(30, 'Antecedencia maxima e 30 dias.')
      .optional(),
    overdueIncomeEnabled: z.boolean().optional(),
    pushEnabled: z.boolean().optional(),
    expectedVersion: z
      .number()
      .int('Versao esperada deve ser um inteiro positivo.')
      .positive('Versao esperada deve ser um inteiro positivo.'),
  })
  .strict();

export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

export const createPushSubscriptionSchema = z
  .object({
    endpoint: z
      .string()
      .trim()
      .url('Endpoint de Web Push deve ser uma URL valida.')
      .refine(
        (url) => url.startsWith('https://'),
        'Endpoint de Web Push deve utilizar HTTPS.',
      ),
    keys: z
      .object({
        p256dh: z.string().trim().min(16, 'Chave p256dh invalida.').max(256),
        auth: z.string().trim().min(8, 'Chave auth invalida.').max(128),
      })
      .strict(),
    userAgent: z.string().trim().max(512).nullable().optional(),
  })
  .strict();

export type CreatePushSubscriptionInput = z.infer<typeof createPushSubscriptionSchema>;

export const deletePushSubscriptionSchema = z
  .object({
    endpoint: z
      .string()
      .trim()
      .url('Endpoint de Web Push deve ser uma URL valida.'),
  })
  .strict();

export type DeletePushSubscriptionInput = z.infer<typeof deletePushSubscriptionSchema>;

export interface NotificationDto {
  id: string;
  alertType: NotificationAlertType;
  dedupKey: string;
  title: string;
  body: string;
  targetRoute: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferencesDto {
  upcomingExpenseEnabled: boolean;
  upcomingExpenseDays: number;
  invoiceAlertsEnabled: boolean;
  invoiceDaysBefore: number;
  fiadoAlertsEnabled: boolean;
  fiadoDaysBefore: number;
  overdueIncomeEnabled: boolean;
  pushEnabled: boolean;
  version: number;
  updatedAt: string;
}

export interface PushSubscriptionDto {
  id: string;
  endpoint: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PushSubscriptionsListResponseDto {
  vapidPublicKey: string | null;
  items: PushSubscriptionDto[];
}

export interface NotificationsListResponseDto {
  unreadCount: number;
  items: NotificationDto[];
  preferences: NotificationPreferencesDto;
  vapidPublicKey: string | null;
  pushSubscriptionsCount: number;
}

export interface PushTestResponseDto {
  sentCount: number;
  removedCount: number;
  failedCount: number;
}
