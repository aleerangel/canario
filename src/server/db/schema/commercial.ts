import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts';
import { users } from './auth';
import { catalogItemTypeEnum, salePaymentModeEnum, saleStatusEnum } from './enums';

export const catalogItems = pgTable(
  'catalog_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    itemType: catalogItemTypeEnum('item_type').notNull(),
    defaultPriceCents: bigint('default_price_cents', { mode: 'number' }).notNull(),
    active: boolean('active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('catalog_items_default_price_non_negative', sql`${table.defaultPriceCents} >= 0`),
    check('catalog_items_version_positive', sql`${table.version} >= 1`),
    index('idx_catalog_items_user_active').on(table.userId, table.active),
  ],
);

export const clients = pgTable(
  'clients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone'),
    notes: text('notes'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('clients_version_positive', sql`${table.version} >= 1`),
    index('idx_clients_user_archived').on(table.userId, table.archivedAt),
  ],
);

export const sales = pgTable(
  'sales',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'restrict' }),
    paymentMode: salePaymentModeEnum('payment_mode').notNull(),
    status: saleStatusEnum('status').notNull(),
    saleDate: date('sale_date').notNull(),
    dueDate: date('due_date'),
    totalAmountCents: bigint('total_amount_cents', { mode: 'number' }).notNull(),
    paidAmountCents: bigint('paid_amount_cents', { mode: 'number' }).notNull().default(0),
    notes: text('notes'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('sales_total_amount_positive', sql`${table.totalAmountCents} > 0`),
    check(
      'sales_paid_within_total',
      sql`${table.paidAmountCents} >= 0 AND ${table.paidAmountCents} <= ${table.totalAmountCents}`,
    ),
    check(
      'sales_fiado_requires_due_date',
      sql`${table.paymentMode} <> 'credit_fiado' OR ${table.dueDate} IS NOT NULL`,
    ),
    check('sales_version_positive', sql`${table.version} >= 1`),
    index('idx_sales_open_fiado')
      .on(table.userId, table.dueDate)
      .where(sql`${table.status} <> 'paid'`),
    index('idx_sales_user_client').on(table.userId, table.clientId, sql`${table.saleDate} DESC`),
    index('idx_sales_user_date').on(table.userId, sql`${table.saleDate} DESC`),
  ],
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    catalogItemId: uuid('catalog_item_id').references(() => catalogItems.id, {
      onDelete: 'set null',
    }),
    itemNameSnapshot: text('item_name_snapshot').notNull(),
    itemTypeSnapshot: catalogItemTypeEnum('item_type_snapshot').notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceCents: bigint('unit_price_cents', { mode: 'number' }).notNull(),
    lineTotalCents: bigint('line_total_cents', { mode: 'number' }).notNull(),
  },
  (table) => [
    check('sale_items_quantity_positive', sql`${table.quantity} > 0`),
    check('sale_items_unit_price_non_negative', sql`${table.unitPriceCents} >= 0`),
    check('sale_items_line_total_non_negative', sql`${table.lineTotalCents} >= 0`),
    check(
      'sale_items_line_total_consistent',
      sql`${table.lineTotalCents} = (${table.quantity}::bigint * ${table.unitPriceCents})`,
    ),
    index('idx_sale_items_sale').on(table.userId, table.saleId),
  ],
);

export const saleAmortizations = pgTable(
  'sale_amortizations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    paidDate: date('paid_date').notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('sale_amortizations_amount_positive', sql`${table.amountCents} > 0`),
    index('idx_amort_paid_date').on(table.userId, sql`${table.paidDate} DESC`, table.saleId),
    index('idx_amort_sale').on(table.userId, table.saleId),
  ],
);

export type CatalogItemRow = typeof catalogItems.$inferSelect;
export type NewCatalogItemRow = typeof catalogItems.$inferInsert;
export type ClientRow = typeof clients.$inferSelect;
export type NewClientRow = typeof clients.$inferInsert;
export type SaleRow = typeof sales.$inferSelect;
export type NewSaleRow = typeof sales.$inferInsert;
export type SaleItemRow = typeof saleItems.$inferSelect;
export type NewSaleItemRow = typeof saleItems.$inferInsert;
export type SaleAmortizationRow = typeof saleAmortizations.$inferSelect;
export type NewSaleAmortizationRow = typeof saleAmortizations.$inferInsert;
