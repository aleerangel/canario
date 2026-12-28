import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    upcomingExpenseEnabled: boolean('upcoming_expense_enabled').notNull().default(true),
    upcomingExpenseDays: smallint('upcoming_expense_days').notNull().default(3),
    invoiceAlertsEnabled: boolean('invoice_alerts_enabled').notNull().default(true),
    invoiceDaysBefore: smallint('invoice_days_before').notNull().default(3),
    fiadoAlertsEnabled: boolean('fiado_alerts_enabled').notNull().default(true),
    fiadoDaysBefore: smallint('fiado_days_before').notNull().default(3),
    overdueIncomeEnabled: boolean('overdue_income_enabled').notNull().default(true),
    pushEnabled: boolean('push_enabled').notNull().default(false),
    version: integer('version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'notif_pref_upcoming_days_range',
      sql`${table.upcomingExpenseDays} >= 0 AND ${table.upcomingExpenseDays} <= 30`,
    ),
    check(
      'notif_pref_invoice_days_range',
      sql`${table.invoiceDaysBefore} >= 0 AND ${table.invoiceDaysBefore} <= 30`,
    ),
    check(
      'notif_pref_fiado_days_range',
      sql`${table.fiadoDaysBefore} >= 0 AND ${table.fiadoDaysBefore} <= 30`,
    ),
    check('notif_pref_version_positive', sql`${table.version} >= 1`),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    alertType: text('alert_type').notNull(),
    dedupKey: text('dedup_key').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    targetRoute: text('target_route').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_notifications_user_dedup').on(table.userId, table.dedupKey),
    index('idx_notif_unread')
      .on(table.userId, table.createdAt.desc())
      .where(sql`${table.readAt} IS NULL`),
  ],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (table) => [index('idx_push_subscriptions_user').on(table.userId)],
);

export type NotificationPreferencesRow = typeof notificationPreferences.$inferSelect;
export type NewNotificationPreferencesRow = typeof notificationPreferences.$inferInsert;
export type NotificationRow = typeof notifications.$inferSelect;
export type NewNotificationRow = typeof notifications.$inferInsert;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type NewPushSubscriptionRow = typeof pushSubscriptions.$inferInsert;
