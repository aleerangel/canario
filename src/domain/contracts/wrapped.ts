import { z } from 'zod';
import { yearMonthSchema } from '../date';

export const wrappedQuerySchema = z.object({
  month: yearMonthSchema.optional(),
});

export type WrappedQuery = z.infer<typeof wrappedQuerySchema>;

export interface WrappedTopCategoryDto {
  categoryId: string | null;
  name: string;
  colorToken: string | null;
  amountCents: number;
  shareBps: number;
}

export interface WrappedLargestExpenseDto {
  transactionId: string;
  description: string;
  amountCents: number;
  paidDate: string;
  categoryName: string | null;
  scope: 'personal' | 'business';
}

export interface WrappedPocketContributionDto {
  accountId: string;
  name: string;
  role: 'goal_pocket' | 'emergency_reserve';
  savedCents: number;
  transfersNetCents: number;
  yieldCents: number;
}

export interface WrappedCommercialTopClientDto {
  clientId: string;
  name: string;
  receivedCents: number;
  salesCount: number;
}

export interface WrappedCommercialDto {
  revenueCents: number;
  expensesCents: number;
  netProfitCents: number;
  commercialShareBps: number | null;
  salesCount: number;
  topClient: WrappedCommercialTopClientDto | null;
}

export interface WrappedResponseDto {
  month: string;
  previousMonth: string;
  hasData: boolean;
  summary: {
    incomeCents: number;
    expenseCents: number;
    balanceCents: number;
    savingsRateBps: number | null;
    previousIncomeCents: number;
    previousExpenseCents: number;
    previousBalanceCents: number;
    incomeChangeBps: number | null;
    expenseChangeBps: number | null;
  };
  topExpenseCategories: WrappedTopCategoryDto[];
  largestExpense: WrappedLargestExpenseDto | null;
  pocketsSaved: {
    totalSavedCents: number;
    transfersNetCents: number;
    yieldCents: number;
    byPocket: WrappedPocketContributionDto[];
  };
  commercial: WrappedCommercialDto | null;
  generatedAt: string;
}
