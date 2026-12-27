import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts';
import { users } from './auth';
import { creditCardInvoices } from './cards';
import { transactions } from './transactions';

export const expenseReservations = pgTable(
  'expense_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    billsPocketAccountId: uuid('bills_pocket_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    transactionId: uuid('transaction_id').references(() => transactions.id, {
      onDelete: 'cascade',
    }),
    invoiceId: uuid('invoice_id').references(() => creditCardInvoices.id, {
      onDelete: 'cascade',
    }),
    reservedAmountCents: bigint('reserved_amount_cents', { mode: 'number' }).notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('expense_reservations_amount_positive', sql`${table.reservedAmountCents} > 0`),
    check(
      'expense_reservations_target_xor',
      sql`(${table.transactionId} IS NOT NULL) <> (${table.invoiceId} IS NOT NULL)`,
    ),
    check('expense_reservations_version_positive', sql`${table.version} >= 1`),
    uniqueIndex('uq_res_pocket_tx').on(table.billsPocketAccountId, table.transactionId),
    uniqueIndex('uq_res_pocket_invoice').on(table.billsPocketAccountId, table.invoiceId),
    index('idx_res_pocket').on(table.userId, table.billsPocketAccountId),
    index('idx_res_invoice')
      .on(table.userId, table.invoiceId)
      .where(sql`${table.invoiceId} IS NOT NULL`),
  ],
);

export type ExpenseReservationRow = typeof expenseReservations.$inferSelect;
export type NewExpenseReservationRow = typeof expenseReservations.$inferInsert;
