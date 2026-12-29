import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts';
import { users } from './auth';
import { invoicePaymentTypeEnum, invoiceStatusEnum } from './enums';
import { transactions } from './transactions';

export const creditCards = pgTable(
  'credit_cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    limitCents: bigint('limit_cents', { mode: 'number' }).notNull(),
    closingDay: smallint('closing_day').notNull(),
    dueDay: smallint('due_day').notNull(),
    defaultAccountId: uuid('default_account_id').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    visualTheme: text('visual_theme'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('credit_cards_limit_non_negative', sql`${table.limitCents} >= 0`),
    check('credit_cards_closing_day_range', sql`${table.closingDay} >= 1 AND ${table.closingDay} <= 31`),
    check('credit_cards_due_day_range', sql`${table.dueDay} >= 1 AND ${table.dueDay} <= 31`),
    check(
      'credit_cards_visual_theme_valid',
      sql`${table.visualTheme} IS NULL OR ${table.visualTheme} IN ('obsidian', 'purple', 'orange', 'red', 'blue', 'navy', 'green', 'teal', 'gold', 'graphite')`,
    ),
    check('credit_cards_version_positive', sql`${table.version} >= 1`),
    index('idx_credit_cards_user').on(table.userId),
  ],
);

export const creditCardInvoices = pgTable(
  'credit_card_invoices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    creditCardId: uuid('credit_card_id')
      .notNull()
      .references(() => creditCards.id, { onDelete: 'cascade' }),
    billingMonth: char('billing_month', { length: 7 }).notNull(),
    closingDate: date('closing_date').notNull(),
    dueDate: date('due_date').notNull(),
    status: invoiceStatusEnum('status').notNull().default('open'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_invoices_card_month').on(table.creditCardId, table.billingMonth),
    index('idx_invoices_user_due').on(table.userId, table.dueDate),
    index('idx_invoices_user_card').on(table.userId, table.creditCardId),
    check('credit_card_invoices_version_positive', sql`${table.version} >= 1`),
  ],
);

export const invoicePayments = pgTable(
  'invoice_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => creditCardInvoices.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    transactionId: uuid('transaction_id')
      .notNull()
      .references((): AnyPgColumn => transactions.id, { onDelete: 'cascade' }),
    paymentType: invoicePaymentTypeEnum('payment_type').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    paidDate: date('paid_date').notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check('invoice_payments_amount_positive', sql`${table.amountCents} > 0`),
    uniqueIndex('uq_invoice_payments_tx').on(table.transactionId),
    index('idx_invoice_payments_invoice').on(table.userId, table.invoiceId),
  ],
);

export type CreditCardRow = typeof creditCards.$inferSelect;
export type NewCreditCardRow = typeof creditCards.$inferInsert;
export type CreditCardInvoiceRow = typeof creditCardInvoices.$inferSelect;
export type NewCreditCardInvoiceRow = typeof creditCardInvoices.$inferInsert;
export type InvoicePaymentRow = typeof invoicePayments.$inferSelect;
export type NewInvoicePaymentRow = typeof invoicePayments.$inferInsert;
