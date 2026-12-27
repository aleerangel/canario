import { sql } from 'drizzle-orm';
import { check, date, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const economicIndicators = pgTable(
  'economic_indicators',
  {
    code: text('code').primaryKey(),
    rateBps: integer('rate_bps').notNull(),
    referenceDate: date('reference_date').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('economic_indicators_rate_non_negative', sql`${table.rateBps} >= 0`)],
);

export type EconomicIndicatorRow = typeof economicIndicators.$inferSelect;
export type NewEconomicIndicatorRow = typeof economicIndicators.$inferInsert;
