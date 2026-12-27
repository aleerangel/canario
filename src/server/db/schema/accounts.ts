import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { accountRoleEnum } from './enums';

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    role: accountRoleEnum('role').notNull(),
    initialBalanceCents: bigint('initial_balance_cents', { mode: 'number' })
      .notNull()
      .default(0),
    cdiPercentBps: integer('cdi_percent_bps'),
    targetAmountCents: bigint('target_amount_cents', { mode: 'number' }),
    targetDate: date('target_date'),
    targetMonths: smallint('target_months'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_accounts_user_role').on(table.userId, table.role),
    check(
      'accounts_cdi_percent_bps_non_negative',
      sql`${table.cdiPercentBps} IS NULL OR ${table.cdiPercentBps} >= 0`,
    ),
    check(
      'accounts_target_amount_positive',
      sql`${table.targetAmountCents} IS NULL OR ${table.targetAmountCents} > 0`,
    ),
    check(
      'accounts_target_months_positive',
      sql`${table.targetMonths} IS NULL OR ${table.targetMonths} > 0`,
    ),
    check('accounts_version_positive', sql`${table.version} >= 1`),
  ],
);

export type AccountRow = typeof accounts.$inferSelect;
export type NewAccountRow = typeof accounts.$inferInsert;
