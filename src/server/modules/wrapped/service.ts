import { sql } from 'drizzle-orm';
import {
  calculateCommercialShareBps,
  calculatePeriodComparisonBps,
} from '../../../domain/commercial';
import type {
  WrappedCommercialDto,
  WrappedLargestExpenseDto,
  WrappedPocketContributionDto,
  WrappedQuery,
  WrappedResponseDto,
  WrappedTopCategoryDto,
} from '../../../domain/contracts/wrapped';
import {
  addMonthsToYearMonth,
  getMonthBounds,
  getTodayInSaoPaulo,
  getYearMonthFromIsoDate,
} from '../../../domain/date';
import type { Database } from '../../db/client';

interface MonthTotalsRow {
  incomeCents: number;
  expenseCents: number;
}

interface TopCategoryRow {
  categoryId: string | null;
  name: string;
  colorToken: string | null;
  amountCents: number;
}

interface LargestExpenseRow {
  transactionId: string;
  description: string;
  amountCents: number;
  paidDate: string;
  categoryName: string | null;
  scope: 'personal' | 'business';
}

interface PocketRow {
  accountId: string;
  name: string;
  role: 'goal_pocket' | 'emergency_reserve';
  transfersNetCents: number;
  yieldCents: number;
}

interface CommercialSummaryRow {
  revenueCents: number;
  expensesCents: number;
  salesCount: number;
}

interface TopClientRow {
  clientId: string;
  name: string;
  receivedCents: number;
  salesCount: number;
}

interface WrappedCteRow {
  current_totals: MonthTotalsRow | null;
  previous_totals: MonthTotalsRow | null;
  top_categories: TopCategoryRow[] | null;
  largest_expense: LargestExpenseRow | null;
  pockets: PocketRow[] | null;
}

interface WrappedCommercialCteRow {
  summary: CommercialSummaryRow | null;
  top_client: TopClientRow | null;
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)) {
    return result.rows as T[];
  }
  return [];
}

/**
 * Retrospectiva Mensal Wrapped (MOD-006, REQ-013).
 * Leitura pura (zero escritas) via CTEs SQL alinhadas ao Dashboard e ao Raio-X Comercial.
 */
export async function getMonthlyWrapped(
  db: Database,
  params: {
    userId: string;
    businessModeEnabled: boolean;
    query: WrappedQuery;
    now?: Date;
  },
): Promise<WrappedResponseDto> {
  const now = params.now ?? new Date();
  const todayIsoDate = getTodayInSaoPaulo(now);
  const month = params.query.month ?? getYearMonthFromIsoDate(todayIsoDate);
  const previousMonth = addMonthsToYearMonth(month, -1);

  const { startDate, endDate } = getMonthBounds(month);
  const { startDate: prevStartDate, endDate: prevEndDate } = getMonthBounds(previousMonth);

  const coreResult = await db.execute(sql`
    WITH
    current_totals AS (
      SELECT
        COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'income'), 0)::bigint AS "incomeCents",
        GREATEST(
          0,
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'expense'), 0) -
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'refund'), 0)
        )::bigint AS "expenseCents"
      FROM transactions t
      WHERE t.user_id = ${params.userId}
        AND t.status = 'paid'
        AND t.credit_card_id IS NULL
        AND t.paid_date >= ${startDate}::date
        AND t.paid_date <= ${endDate}::date
        AND t.kind IN ('income', 'expense', 'refund')
    ),
    previous_totals AS (
      SELECT
        COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'income'), 0)::bigint AS "incomeCents",
        GREATEST(
          0,
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'expense'), 0) -
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'refund'), 0)
        )::bigint AS "expenseCents"
      FROM transactions t
      WHERE t.user_id = ${params.userId}
        AND t.status = 'paid'
        AND t.credit_card_id IS NULL
        AND t.paid_date >= ${prevStartDate}::date
        AND t.paid_date <= ${prevEndDate}::date
        AND t.kind IN ('income', 'expense', 'refund')
    ),
    category_nets AS (
      SELECT
        t.category_id AS "categoryId",
        COALESCE(c.name, 'Sem categoria') AS "name",
        c.color_token AS "colorToken",
        GREATEST(
          0,
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'expense'), 0) -
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.kind = 'refund'), 0)
        )::bigint AS "amountCents"
      FROM transactions t
      LEFT JOIN categories c
        ON c.id = t.category_id
       AND c.user_id = ${params.userId}
      WHERE t.user_id = ${params.userId}
        AND t.status = 'paid'
        AND t.paid_date >= ${startDate}::date
        AND t.paid_date <= ${endDate}::date
        AND t.kind IN ('expense', 'refund')
      GROUP BY t.category_id, c.name, c.color_token
    ),
    top_categories AS (
      SELECT
        "categoryId",
        "name",
        "colorToken",
        "amountCents"
      FROM category_nets
      WHERE "amountCents" > 0
      ORDER BY "amountCents" DESC, "name" ASC
      LIMIT 3
    ),
    largest_expense AS (
      SELECT
        t.id AS "transactionId",
        t.description AS "description",
        t.amount_cents::bigint AS "amountCents",
        to_char(t.paid_date, 'YYYY-MM-DD') AS "paidDate",
        c.name AS "categoryName",
        t.scope AS "scope"
      FROM transactions t
      LEFT JOIN categories c
        ON c.id = t.category_id
       AND c.user_id = ${params.userId}
      WHERE t.user_id = ${params.userId}
        AND t.status = 'paid'
        AND t.kind = 'expense'
        AND t.paid_date >= ${startDate}::date
        AND t.paid_date <= ${endDate}::date
      ORDER BY t.amount_cents DESC, t.paid_date DESC, t.id DESC
      LIMIT 1
    ),
    pockets AS (
      SELECT
        a.id AS "accountId",
        a.name AS "name",
        a.role AS "role",
        COALESCE(SUM(
          CASE
            WHEN t.kind = 'transfer' AND t.direction = 'in' THEN t.amount_cents
            WHEN t.kind = 'transfer' AND t.direction = 'out' THEN -t.amount_cents
            ELSE 0
          END
        ), 0)::bigint AS "transfersNetCents",
        COALESCE(SUM(
          CASE
            WHEN t.kind = 'yield' AND t.direction = 'in' THEN t.amount_cents
            ELSE 0
          END
        ), 0)::bigint AS "yieldCents"
      FROM accounts a
      INNER JOIN transactions t
        ON t.account_id = a.id
       AND t.user_id = ${params.userId}
       AND t.status = 'paid'
       AND t.paid_date >= ${startDate}::date
       AND t.paid_date <= ${endDate}::date
       AND t.kind IN ('transfer', 'yield')
      WHERE a.user_id = ${params.userId}
        AND a.role IN ('goal_pocket', 'emergency_reserve')
      GROUP BY a.id, a.name, a.role
      ORDER BY a.name ASC
    )
    SELECT
      (SELECT row_to_json(current_totals) FROM current_totals) AS current_totals,
      (SELECT row_to_json(previous_totals) FROM previous_totals) AS previous_totals,
      COALESCE((SELECT json_agg(top_categories) FROM top_categories), '[]'::json) AS top_categories,
      (SELECT row_to_json(largest_expense) FROM largest_expense) AS largest_expense,
      COALESCE((SELECT json_agg(pockets) FROM pockets), '[]'::json) AS pockets
  `);

  const coreRow = extractRows<WrappedCteRow>(coreResult)[0];
  const incomeCents = Number(coreRow?.current_totals?.incomeCents ?? 0);
  const expenseCents = Number(coreRow?.current_totals?.expenseCents ?? 0);
  const balanceCents = incomeCents - expenseCents;
  const savingsRateBps =
    incomeCents > 0 ? Math.round((balanceCents / incomeCents) * 10_000) : null;

  const previousIncomeCents = Number(coreRow?.previous_totals?.incomeCents ?? 0);
  const previousExpenseCents = Number(coreRow?.previous_totals?.expenseCents ?? 0);
  const previousBalanceCents = previousIncomeCents - previousExpenseCents;

  const topExpenseCategories: WrappedTopCategoryDto[] = (coreRow?.top_categories ?? []).map(
    (row) => {
      const amountCents = Number(row.amountCents);
      const shareBps = expenseCents > 0 ? Math.round((amountCents / expenseCents) * 10_000) : 0;
      return {
        categoryId: row.categoryId,
        name: row.name,
        colorToken: row.colorToken,
        amountCents,
        shareBps,
      };
    },
  );

  const largestExpense: WrappedLargestExpenseDto | null = coreRow?.largest_expense
    ? {
        transactionId: coreRow.largest_expense.transactionId,
        description: coreRow.largest_expense.description,
        amountCents: Number(coreRow.largest_expense.amountCents),
        paidDate: coreRow.largest_expense.paidDate,
        categoryName: coreRow.largest_expense.categoryName,
        scope: coreRow.largest_expense.scope,
      }
    : null;

  const byPocket: WrappedPocketContributionDto[] = (coreRow?.pockets ?? []).map((row) => {
    const transfersNetCents = Number(row.transfersNetCents);
    const yieldCents = Number(row.yieldCents);
    return {
      accountId: row.accountId,
      name: row.name,
      role: row.role,
      transfersNetCents,
      yieldCents,
      savedCents: transfersNetCents + yieldCents,
    };
  });

  const transfersNetCents = byPocket.reduce((sum, item) => sum + item.transfersNetCents, 0);
  const yieldCents = byPocket.reduce((sum, item) => sum + item.yieldCents, 0);
  const totalSavedCents = transfersNetCents + yieldCents;

  let commercial: WrappedCommercialDto | null = null;
  if (params.businessModeEnabled) {
    const commercialResult = await db.execute(sql`
      WITH
      summary AS (
        SELECT
          COALESCE(SUM(t.amount_cents) FILTER (
            WHERE t.scope = 'business' AND t.kind = 'income'
          ), 0)::bigint AS "revenueCents",
          GREATEST(
            0,
            COALESCE(SUM(t.amount_cents) FILTER (WHERE t.scope = 'business' AND t.kind = 'expense'), 0) -
            COALESCE(SUM(t.amount_cents) FILTER (WHERE t.scope = 'business' AND t.kind = 'refund'), 0)
          )::bigint AS "expensesCents",
          COUNT(DISTINCT t.sale_id) FILTER (
            WHERE t.scope = 'business' AND t.kind = 'income' AND t.sale_id IS NOT NULL
          )::int AS "salesCount"
        FROM transactions t
        WHERE t.user_id = ${params.userId}
          AND t.status = 'paid'
          AND t.paid_date >= ${startDate}::date
          AND t.paid_date <= ${endDate}::date
          AND t.kind IN ('income', 'expense', 'refund')
      ),
      top_client AS (
        SELECT
          c.id AS "clientId",
          c.name AS "name",
          COALESCE(SUM(t.amount_cents), 0)::bigint AS "receivedCents",
          COUNT(DISTINCT t.sale_id)::int AS "salesCount"
        FROM transactions t
        INNER JOIN sales s
          ON s.id = t.sale_id
         AND s.user_id = ${params.userId}
        INNER JOIN clients c
          ON c.id = s.client_id
         AND c.user_id = ${params.userId}
        WHERE t.user_id = ${params.userId}
          AND t.status = 'paid'
          AND t.scope = 'business'
          AND t.kind = 'income'
          AND t.sale_id IS NOT NULL
          AND t.paid_date >= ${startDate}::date
          AND t.paid_date <= ${endDate}::date
        GROUP BY c.id, c.name
        ORDER BY "receivedCents" DESC, c.name ASC
        LIMIT 1
      )
      SELECT
        (SELECT row_to_json(summary) FROM summary) AS summary,
        (SELECT row_to_json(top_client) FROM top_client) AS top_client
    `);

    const commercialRow = extractRows<WrappedCommercialCteRow>(commercialResult)[0];
    const revenueCents = Number(commercialRow?.summary?.revenueCents ?? 0);
    const commercialExpensesCents = Number(commercialRow?.summary?.expensesCents ?? 0);
    const salesCount = Number(commercialRow?.summary?.salesCount ?? 0);

    commercial = {
      revenueCents,
      expensesCents: commercialExpensesCents,
      netProfitCents: revenueCents - commercialExpensesCents,
      commercialShareBps: calculateCommercialShareBps(revenueCents, incomeCents),
      salesCount,
      topClient: commercialRow?.top_client
        ? {
            clientId: commercialRow.top_client.clientId,
            name: commercialRow.top_client.name,
            receivedCents: Number(commercialRow.top_client.receivedCents),
            salesCount: Number(commercialRow.top_client.salesCount),
          }
        : null,
    };
  }

  const hasData =
    incomeCents > 0 ||
    expenseCents > 0 ||
    byPocket.length > 0 ||
    (commercial !== null && (commercial.revenueCents > 0 || commercial.expensesCents > 0));

  return {
    month,
    previousMonth,
    hasData,
    summary: {
      incomeCents,
      expenseCents,
      balanceCents,
      savingsRateBps,
      previousIncomeCents,
      previousExpenseCents,
      previousBalanceCents,
      incomeChangeBps: calculatePeriodComparisonBps(incomeCents, previousIncomeCents),
      expenseChangeBps: calculatePeriodComparisonBps(expenseCents, previousExpenseCents),
    },
    topExpenseCategories,
    largestExpense,
    pocketsSaved: {
      totalSavedCents,
      transfersNetCents,
      yieldCents,
      byPocket,
    },
    commercial,
    generatedAt: now.toISOString(),
  };
}
