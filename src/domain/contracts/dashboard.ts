import { z } from 'zod';
import { isoDateSchema, yearMonthSchema } from '../date';
import { COVERAGE_STATUSES, TRANSACTION_DIRECTIONS, TRANSACTION_SCOPES } from '../ledger';
import {
  basisPointsSchema,
  MAX_SAFE_CENTS,
  MIN_SAFE_CENTS,
  nonNegativeCentsSchema,
  positiveCentsSchema,
} from '../money';
import { cardVisualThemeSchema } from './cards';
import { expectedVersionSchema } from './wallet';

const signedCentsSchema = z
  .number()
  .int('Valor deve ser inteiro em centavos.')
  .min(MIN_SAFE_CENTS, 'Valor abaixo do limite seguro.')
  .max(MAX_SAFE_CENTS, 'Valor excede o limite seguro.');

export const dashboardScopeSchema = z.enum(['all', 'personal', 'business']);
export type DashboardScope = z.infer<typeof dashboardScopeSchema>;

export const dashboardQuerySchema = z
  .object({
    month: yearMonthSchema.optional(),
    scope: dashboardScopeSchema.default('all'),
    evolutionMonths: z
      .enum(['6', '12'])
      .default('6')
      .transform((value): 6 | 12 => (value === '12' ? 12 : 6)),
  })
  .strict();

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

export const todayPendingItemSchema = z.object({
  id: z.string().uuid(),
  itemType: z.enum(['transaction', 'invoice']).optional(),
  invoiceId: z.string().uuid().nullable().optional(),
  kind: z.enum(['income', 'expense', 'refund']),
  direction: z.enum(TRANSACTION_DIRECTIONS),
  scope: z.enum(TRANSACTION_SCOPES),
  description: z.string().min(1),
  amountCents: positiveCentsSchema,
  dueDate: isoDateSchema,
  isOverdue: z.boolean(),
  accountId: z.string().uuid().nullable(),
  accountName: z.string().min(1).nullable(),
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().min(1).nullable(),
  reservedCents: nonNegativeCentsSchema,
  uncoveredCents: nonNegativeCentsSchema,
  coverageStatus: z.enum(COVERAGE_STATUSES),
  version: expectedVersionSchema,
});

export type TodayPendingItemDto = z.infer<typeof todayPendingItemSchema>;

export const todayPendingCardSchema = z.object({
  count: z.number().int().min(0),
  overdueCount: z.number().int().min(0),
  items: z.array(todayPendingItemSchema),
});

export type TodayPendingCardDto = z.infer<typeof todayPendingCardSchema>;

export const freeToSpendCurvePointSchema = z.object({
  date: isoDateSchema,
  balanceCents: signedCentsSchema,
});

export const freeToSpendSchema = z.object({
  freeCents: nonNegativeCentsSchema,
  deficitCents: nonNegativeCentsSchema,
  bottleneckDate: isoDateSchema.optional(),
  bottleneckLabel: z.string().min(1).optional(),
  operationalTotalCents: signedCentsSchema,
  upcomingUncoveredCents: nonNegativeCentsSchema,
  curve60d: z.array(freeToSpendCurvePointSchema),
});

export type FreeToSpendDto = z.infer<typeof freeToSpendSchema>;

export const walletCardSummarySchema = z.object({
  cardId: z.string().uuid(),
  name: z.string().min(1),
  visualTheme: cardVisualThemeSchema.nullable(),
  resolvedVisualTheme: cardVisualThemeSchema,
  invoiceId: z.string().uuid().nullable().optional(),
  billingMonth: yearMonthSchema.optional(),
  currentInvoiceCents: nonNegativeCentsSchema,
  closingDate: isoDateSchema,
  dueDate: isoDateSchema,
  usedLimitCents: nonNegativeCentsSchema.optional(),
  availableLimitCents: signedCentsSchema,
  limitCents: nonNegativeCentsSchema,
  invoiceStatus: z.enum(['open', 'closed', 'partially_paid', 'paid']),
  reservedCents: nonNegativeCentsSchema.optional(),
  uncoveredCents: nonNegativeCentsSchema.optional(),
  coverageStatus: z.enum(COVERAGE_STATUSES).optional(),
});

export type WalletCardSummaryDto = z.infer<typeof walletCardSummarySchema>;

export const savingsGoalProgressSchema = z.object({
  targetCents: positiveCentsSchema,
  achievedCents: nonNegativeCentsSchema,
  percentBps: basisPointsSchema,
});

export const monthlySummarySchema = z.object({
  consolidated: z.object({
    incomeCents: nonNegativeCentsSchema,
    expenseCents: signedCentsSchema,
    balanceCents: signedCentsSchema,
    savingsRateBps: z.number().int().nullable(),
  }),
  planned: z.object({
    incomeCents: nonNegativeCentsSchema,
    expenseCents: signedCentsSchema,
    balanceCents: signedCentsSchema,
  }),
  savingsGoalProgress: savingsGoalProgressSchema.optional(),
});

export type MonthlySummaryDto = z.infer<typeof monthlySummarySchema>;

export const categoryBudgetAlertSchema = z.object({
  status: z.enum(['warning', 'exceeded']),
  percentBps: basisPointsSchema,
});

export const categoryBreakdownItemSchema = z.object({
  categoryId: z.string().uuid().nullable(),
  name: z.string().min(1),
  colorToken: z.string().min(1).nullable(),
  consolidatedCents: signedCentsSchema,
  plannedTotalCents: signedCentsSchema,
  shareBps: basisPointsSchema,
  budgetAlert: categoryBudgetAlertSchema.optional(),
});

export type CategoryBreakdownItemDto = z.infer<typeof categoryBreakdownItemSchema>;

export const categoriesBreakdownSchema = z.object({
  expenses: z.array(categoryBreakdownItemSchema),
  incomes: z.array(categoryBreakdownItemSchema),
});

export type CategoriesBreakdownDto = z.infer<typeof categoriesBreakdownSchema>;

export const dashboardEvolutionPointSchema = z.object({
  month: yearMonthSchema,
  incomeCents: nonNegativeCentsSchema,
  expenseCents: signedCentsSchema,
  balanceCents: signedCentsSchema,
});

export type DashboardEvolutionPointDto = z.infer<typeof dashboardEvolutionPointSchema>;

export const radarItemSchema = z.object({
  id: z.string().uuid(),
  itemType: z.enum(['transaction', 'invoice']).optional(),
  invoiceId: z.string().uuid().nullable().optional(),
  kind: z.literal('expense'),
  scope: z.enum(TRANSACTION_SCOPES),
  description: z.string().min(1),
  amountCents: positiveCentsSchema,
  dueDate: isoDateSchema,
  isOverdue: z.boolean(),
  accountId: z.string().uuid().nullable(),
  accountName: z.string().min(1).nullable(),
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().min(1).nullable(),
  coverageStatus: z.enum(COVERAGE_STATUSES),
  reservedCents: nonNegativeCentsSchema,
  uncoveredCents: nonNegativeCentsSchema,
  version: expectedVersionSchema,
});

export type RadarItemDto = z.infer<typeof radarItemSchema>;

export const dashboardResponseSchema = z.object({
  month: yearMonthSchema,
  scope: dashboardScopeSchema,
  evolutionMonths: z.union([z.literal(6), z.literal(12)]),
  referenceDate: isoDateSchema,
  todayPendingCard: todayPendingCardSchema,
  freeToSpend: freeToSpendSchema,
  walletCards: z.array(walletCardSummarySchema),
  monthlySummary: monthlySummarySchema,
  categoriesBreakdown: categoriesBreakdownSchema,
  evolution: z.array(dashboardEvolutionPointSchema),
  radar: z.array(radarItemSchema),
});

export type DashboardResponseDto = z.infer<typeof dashboardResponseSchema>;
