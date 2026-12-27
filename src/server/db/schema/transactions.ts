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
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts';
import { users } from './auth';
import { creditCardInvoices, creditCards, invoicePayments } from './cards';
import { categories } from './categories';
import { saleAmortizations, sales } from './commercial';
import {
  transactionDirectionEnum,
  transactionKindEnum,
  transactionScopeEnum,
  transactionStatusEnum,
} from './enums';
import { recurrences } from './planning';

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: transactionKindEnum('kind').notNull(),
    direction: transactionDirectionEnum('direction').notNull(),
    scope: transactionScopeEnum('scope').notNull(),
    status: transactionStatusEnum('status').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    description: text('description').notNull(),
    notes: text('notes'),
    dueDate: date('due_date').notNull(),
    pessimisticDueDate: date('pessimistic_due_date'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    paidDate: date('paid_date'),
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'restrict' }),
    creditCardId: uuid('credit_card_id').references(() => creditCards.id, { onDelete: 'restrict' }),
    invoiceId: uuid('invoice_id').references(() => creditCardInvoices.id, { onDelete: 'restrict' }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    transferGroupId: uuid('transfer_group_id'),
    installmentGroupId: uuid('installment_group_id'),
    installmentNumber: smallint('installment_number'),
    installmentTotal: smallint('installment_total'),
    recurrenceId: uuid('recurrence_id').references(() => recurrences.id, { onDelete: 'set null' }),
    recurrenceOccurrenceDate: date('recurrence_occurrence_date'),
    saleId: uuid('sale_id').references(() => sales.id, { onDelete: 'cascade' }),
    saleAmortizationId: uuid('sale_amortization_id').references(() => saleAmortizations.id, {
      onDelete: 'cascade',
    }),
    invoicePaymentId: uuid('invoice_payment_id').references(
      (): AnyPgColumn => invoicePayments.id,
      { onDelete: 'set null' },
    ),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('transactions_amount_positive', sql`${table.amountCents} > 0`),
    check(
      'transactions_paid_consistency',
      sql`(${table.status} = 'paid') = (${table.paidAt} IS NOT NULL AND ${table.paidDate} IS NOT NULL)`,
    ),
    check(
      'transactions_transfer_group_required',
      sql`${table.kind} <> 'transfer' OR ${table.transferGroupId} IS NOT NULL`,
    ),
    check(
      'transactions_account_or_card_required',
      sql`${table.accountId} IS NOT NULL OR ${table.creditCardId} IS NOT NULL`,
    ),
    check('transactions_version_positive', sql`${table.version} >= 1`),
    uniqueIndex('uq_tx_recurrence_occurrence')
      .on(table.recurrenceId, table.recurrenceOccurrenceDate)
      .where(sql`${table.recurrenceId} IS NOT NULL`),
    index('idx_tx_paid_month')
      .on(table.userId, sql`${table.paidDate} DESC`, table.scope, table.kind)
      .where(sql`${table.status} = 'paid'`),
    index('idx_tx_pending_due')
      .on(table.userId, table.dueDate)
      .where(sql`${table.status} = 'pending'`),
    index('idx_tx_account_paid')
      .on(table.userId, table.accountId, table.direction)
      .where(sql`${table.status} = 'paid' AND ${table.accountId} IS NOT NULL`),
    index('idx_tx_invoice')
      .on(table.userId, table.invoiceId)
      .where(sql`${table.invoiceId} IS NOT NULL`),
    index('idx_tx_extract_cursor').on(
      table.userId,
      sql`COALESCE(${table.paidDate}, ${table.dueDate}) DESC`,
      sql`${table.id} DESC`,
    ),
    index('idx_tx_transfer_group')
      .on(table.userId, table.transferGroupId)
      .where(sql`${table.transferGroupId} IS NOT NULL`),
    index('idx_tx_sale')
      .on(table.userId, table.saleId)
      .where(sql`${table.saleId} IS NOT NULL`),
  ],
);

export type TransactionRow = typeof transactions.$inferSelect;
export type NewTransactionRow = typeof transactions.$inferInsert;
