import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { AllocationRule } from '../../../domain/planning';
import { accounts } from './accounts';
import { users } from './auth';
import { creditCards } from './cards';
import { categories } from './categories';
import {
  budgetKindEnum,
  budgetModeEnum,
  budgetScopeEnum,
  recurrenceFrequencyEnum,
  recurrenceKindEnum,
  transactionScopeEnum,
} from './enums';

export const recurrences = pgTable(
  'recurrences',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: recurrenceKindEnum('kind').notNull(),
    scope: transactionScopeEnum('scope').notNull(),
    description: text('description').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    frequency: recurrenceFrequencyEnum('frequency').notNull(),
    expectedDay: smallint('expected_day').notNull(),
    pessimisticDay: smallint('pessimistic_day'),
    startDate: date('start_date').notNull(),
    endDate: date('end_date'),
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'restrict' }),
    creditCardId: uuid('credit_card_id').references(() => creditCards.id, { onDelete: 'restrict' }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    active: boolean('active').notNull().default(true),
    allocationRules: jsonb('allocation_rules')
      .$type<AllocationRule[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('recurrences_amount_positive', sql`${table.amountCents} > 0`),
    check('recurrences_expected_day_range', sql`${table.expectedDay} BETWEEN 1 AND 31`),
    check(
      'recurrences_pessimistic_day_range',
      sql`${table.pessimisticDay} IS NULL OR (${table.pessimisticDay} BETWEEN 1 AND 31)`,
    ),
    check(
      'recurrences_end_date_after_start',
      sql`${table.endDate} IS NULL OR ${table.endDate} >= ${table.startDate}`,
    ),
    check(
      'recurrences_account_xor_card',
      sql`(${table.accountId} IS NOT NULL) <> (${table.creditCardId} IS NOT NULL)`,
    ),
    check(
      'recurrences_income_not_card',
      sql`${table.kind} = 'expense' OR ${table.creditCardId} IS NULL`,
    ),
    check('recurrences_version_positive', sql`${table.version} >= 1`),
    index('idx_recurrences_user_active').on(table.userId, table.active),
  ],
);

export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    budgetKind: budgetKindEnum('budget_kind').notNull(),
    scope: budgetScopeEnum('scope').notNull(),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'cascade' }),
    targetAccountId: uuid('target_account_id').references(() => accounts.id, {
      onDelete: 'cascade',
    }),
    mode: budgetModeEnum('mode').notNull(),
    targetValue: bigint('target_value', { mode: 'number' }).notNull(),
    active: boolean('active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('budgets_target_value_positive', sql`${table.targetValue} > 0`),
    check(
      'budgets_percent_max_10000',
      sql`${table.mode} <> 'percent_of_expected_income' OR ${table.targetValue} <= 10000`,
    ),
    check(
      'budgets_kind_target_consistency',
      sql`(${table.budgetKind} = 'expense_cap' AND ${table.targetAccountId} IS NULL) OR (${table.budgetKind} = 'savings_goal' AND ${table.categoryId} IS NULL)`,
    ),
    check('budgets_version_positive', sql`${table.version} >= 1`),
    index('idx_budgets_user_active').on(table.userId, table.active, table.budgetKind),
  ],
);

export type RecurrenceRow = typeof recurrences.$inferSelect;
export type NewRecurrenceRow = typeof recurrences.$inferInsert;
export type BudgetRow = typeof budgets.$inferSelect;
export type NewBudgetRow = typeof budgets.$inferInsert;
