import { sql } from 'drizzle-orm';
import {
  deriveInvoiceStatus,
  isCardVisualTheme,
  resolveCardVisualTheme,
  resolveInvoiceCycleForPurchaseDate,
  sortWalletCardsByNextDue,
  type CardVisualTheme,
} from '../../../domain/cards';
import type {
  CategoryBreakdownItemDto,
  DashboardEvolutionPointDto,
  DashboardQuery,
  DashboardResponseDto,
  RadarItemDto,
  TodayPendingItemDto,
  WalletCardSummaryDto,
} from '../../../domain/contracts/dashboard';
import {
  addDaysToIsoDate,
  getMonthBounds,
  getTodayInSaoPaulo,
  getYearMonthFromIsoDate,
  listRecentYearMonths,
} from '../../../domain/date';
import {
  calculateCoverageStatus,
  type TransactionDirection,
  type TransactionScope,
} from '../../../domain/ledger';
import {
  calculateFreeToSpend,
  FREE_TO_SPEND_HORIZON_DAYS,
  type PendingExpenseFlowItem,
  type PendingIncomeFlowItem,
} from '../../../domain/liquidity';
import { aggregateSavingsGoalsProgress, type BudgetMode } from '../../../domain/planning';
import type { Database } from '../../db/client';

interface PendingHorizonRow {
  id: string;
  kind: 'income' | 'expense' | 'refund';
  direction: TransactionDirection;
  scope: TransactionScope;
  description: string;
  amountCents: number;
  dueDate: string;
  pessimisticDueDate: string | null;
  accountId: string | null;
  accountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  reservedCents: number;
  isFiado: boolean;
  version: number;
}

interface PaidEvolutionRow {
  month: string;
  incomeCents: number;
  expenseCents: number;
}

interface MonthPendingSummaryRow {
  incomeCents: number;
  expenseCents: number;
}

interface CategoryBreakdownRow {
  bucket: 'income' | 'expense';
  categoryId: string | null;
  name: string;
  colorToken: string | null;
  consolidatedCents: number;
  pendingCents: number;
}

interface OpenInvoiceRow {
  id: string;
  creditCardId: string;
  cardName: string;
  billingMonth: string;
  closingDate: string;
  dueDate: string;
  netTotalCents: number;
  paidTotalCents: number;
  remainingCents: number;
  reservedCents: number;
  version: number;
}

interface ActiveCardRow {
  id: string;
  name: string;
  limitCents: number;
  closingDay: number;
  dueDay: number;
  visualTheme: string | null;
}

interface ActiveSavingsGoalRow {
  mode: BudgetMode;
  targetValue: number;
  targetAccountId: string | null;
}

interface MonthSavingsContributionRow {
  accountId: string;
  netContributionCents: number;
}

interface DashboardCteQueryRow {
  operational_total_cents: number | string;
  pending_horizon: PendingHorizonRow[] | null;
  open_invoices: OpenInvoiceRow[] | null;
  active_cards: ActiveCardRow[] | null;
  paid_evolution: PaidEvolutionRow[] | null;
  month_pending_summary: MonthPendingSummaryRow | null;
  category_breakdown: CategoryBreakdownRow[] | null;
  active_savings_goals: ActiveSavingsGoalRow[] | null;
  month_savings_contributions: MonthSavingsContributionRow[] | null;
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

function buildCategoryBreakdownItems(
  rows: readonly CategoryBreakdownRow[],
): CategoryBreakdownItemDto[] {
  const prepared = rows
    .map((row) => {
      const consolidatedCents = Number(row.consolidatedCents);
      const pendingCents = Number(row.pendingCents);
      const plannedTotalCents = consolidatedCents + pendingCents;
      return {
        categoryId: row.categoryId,
        name: row.name,
        colorToken: row.colorToken,
        consolidatedCents,
        plannedTotalCents,
      };
    })
    .filter((item) => item.consolidatedCents !== 0 || item.plannedTotalCents !== 0)
    .sort((a, b) => {
      if (b.plannedTotalCents !== a.plannedTotalCents) {
        return b.plannedTotalCents - a.plannedTotalCents;
      }
      if (b.consolidatedCents !== a.consolidatedCents) {
        return b.consolidatedCents - a.consolidatedCents;
      }
      return a.name.localeCompare(b.name, 'pt-BR');
    });

  const totalConsolidatedPositive = prepared.reduce(
    (acc, item) => acc + Math.max(0, item.consolidatedCents),
    0,
  );
  const totalPlannedPositive = prepared.reduce(
    (acc, item) => acc + Math.max(0, item.plannedTotalCents),
    0,
  );

  return prepared.map((item) => {
    let shareBps = 0;
    if (totalConsolidatedPositive > 0) {
      shareBps = Math.round(
        (Math.max(0, item.consolidatedCents) / totalConsolidatedPositive) * 10_000,
      );
    } else if (totalPlannedPositive > 0) {
      shareBps = Math.round(
        (Math.max(0, item.plannedTotalCents) / totalPlannedPositive) * 10_000,
      );
    }

    return {
      categoryId: item.categoryId,
      name: item.name,
      colorToken: item.colorToken,
      consolidatedCents: item.consolidatedCents,
      plannedTotalCents: item.plannedTotalCents,
      shareBps,
    };
  });
}

export async function getDashboardOverview(
  db: Database,
  userId: string,
  query: DashboardQuery,
  referenceNow: Date = new Date(),
): Promise<DashboardResponseDto> {
  const todayIsoDate = getTodayInSaoPaulo(referenceNow);
  const targetMonth = query.month ?? getYearMonthFromIsoDate(todayIsoDate);
  const scope = query.scope;
  const evolutionMonths = query.evolutionMonths;

  const horizonEndDate = addDaysToIsoDate(todayIsoDate, FREE_TO_SPEND_HORIZON_DAYS);
  const recentMonths = listRecentYearMonths(targetMonth, evolutionMonths);
  const evolutionStartDate = getMonthBounds(recentMonths[0]!).startDate;
  const { startDate: monthStartDate, endDate: monthEndDate } = getMonthBounds(targetMonth);

  const scopeFilterSql =
    scope === 'all' ? sql`TRUE` : sql`t.scope = ${scope}::transaction_scope`;
  const includeSavingsGoalsSql = scope === 'business' ? sql`FALSE` : sql`TRUE`;

  // Query consolidada somente-leitura com CTEs SQL sobre indices SARGable (DB-IDX-001, ARC-PERF-001).
  const rawResult = await db.execute(sql`
    WITH operational_balance AS (
      SELECT
        COALESCE(SUM(a.initial_balance_cents + COALESCE(m.net_cents, 0)), 0)::bigint AS total_cents
      FROM accounts a
      LEFT JOIN (
        SELECT
          t.account_id,
          SUM(CASE WHEN t.direction = 'in' THEN t.amount_cents ELSE -t.amount_cents END)::bigint AS net_cents
        FROM transactions t
        WHERE t.user_id = ${userId}::uuid
          AND t.status = 'paid'
          AND t.account_id IS NOT NULL
        GROUP BY t.account_id
      ) m ON m.account_id = a.id
      WHERE a.user_id = ${userId}::uuid
        AND a.role = 'operational'
        AND a.archived_at IS NULL
    ),
    tx_reservations AS (
      SELECT
        er.transaction_id,
        COALESCE(SUM(er.reserved_amount_cents), 0)::bigint AS reserved_cents
      FROM expense_reservations er
      WHERE er.user_id = ${userId}::uuid
        AND er.transaction_id IS NOT NULL
      GROUP BY er.transaction_id
    ),
    pending_horizon AS (
      SELECT
        t.id,
        t.kind::text AS kind,
        t.direction::text AS direction,
        t.scope::text AS scope,
        t.description,
        t.amount_cents AS "amountCents",
        to_char(t.due_date, 'YYYY-MM-DD') AS "dueDate",
        CASE
          WHEN t.pessimistic_due_date IS NOT NULL
          THEN to_char(t.pessimistic_due_date, 'YYYY-MM-DD')
          ELSE NULL
        END AS "pessimisticDueDate",
        t.account_id AS "accountId",
        a.name AS "accountName",
        t.category_id AS "categoryId",
        c.name AS "categoryName",
        COALESCE(r.reserved_cents, 0)::bigint AS "reservedCents",
        (t.sale_id IS NOT NULL) AS "isFiado",
        t.version
      FROM transactions t
      LEFT JOIN tx_reservations r ON r.transaction_id = t.id
      LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = ${userId}::uuid
      LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = ${userId}::uuid
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'pending'
        AND t.credit_card_id IS NULL
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.due_date <= ${horizonEndDate}::date
      ORDER BY t.due_date ASC, t.id ASC
    ),
    invoice_items_agg AS (
      SELECT
        t.invoice_id,
        COALESCE(
          SUM(
            CASE
              WHEN t.kind = 'expense' THEN t.amount_cents
              WHEN t.kind = 'refund' THEN -t.amount_cents
              ELSE 0
            END
          ),
          0
        )::bigint AS net_cents
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.invoice_id IS NOT NULL
        AND t.kind IN ('expense', 'refund')
      GROUP BY t.invoice_id
    ),
    invoice_payments_agg AS (
      SELECT
        ip.invoice_id,
        COALESCE(SUM(ip.amount_cents), 0)::bigint AS paid_cents
      FROM invoice_payments ip
      WHERE ip.user_id = ${userId}::uuid
      GROUP BY ip.invoice_id
    ),
    invoice_reservations_agg AS (
      SELECT
        er.invoice_id,
        COALESCE(SUM(er.reserved_amount_cents), 0)::bigint AS reserved_cents
      FROM expense_reservations er
      WHERE er.user_id = ${userId}::uuid
        AND er.invoice_id IS NOT NULL
      GROUP BY er.invoice_id
    ),
    open_invoices AS (
      SELECT
        i.id,
        i.credit_card_id AS "creditCardId",
        cc.name AS "cardName",
        i.billing_month AS "billingMonth",
        to_char(i.closing_date, 'YYYY-MM-DD') AS "closingDate",
        to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate",
        GREATEST(0, COALESCE(it.net_cents, 0))::bigint AS "netTotalCents",
        COALESCE(pm.paid_cents, 0)::bigint AS "paidTotalCents",
        GREATEST(0, GREATEST(0, COALESCE(it.net_cents, 0)) - COALESCE(pm.paid_cents, 0))::bigint AS "remainingCents",
        COALESCE(ir.reserved_cents, 0)::bigint AS "reservedCents",
        i.version
      FROM credit_card_invoices i
      INNER JOIN credit_cards cc ON cc.id = i.credit_card_id AND cc.user_id = ${userId}::uuid
      LEFT JOIN invoice_items_agg it ON it.invoice_id = i.id
      LEFT JOIN invoice_payments_agg pm ON pm.invoice_id = i.id
      LEFT JOIN invoice_reservations_agg ir ON ir.invoice_id = i.id
      WHERE i.user_id = ${userId}::uuid
        AND GREATEST(0, GREATEST(0, COALESCE(it.net_cents, 0)) - COALESCE(pm.paid_cents, 0)) > 0
      ORDER BY i.due_date ASC, i.id ASC
    ),
    active_cards AS (
      SELECT
        cc.id,
        cc.name,
        cc.limit_cents AS "limitCents",
        cc.closing_day AS "closingDay",
        cc.due_day AS "dueDay",
        cc.visual_theme AS "visualTheme"
      FROM credit_cards cc
      WHERE cc.user_id = ${userId}::uuid
        AND cc.archived_at IS NULL
      ORDER BY cc.name ASC
    ),
    paid_evolution AS (
      SELECT
        to_char(t.paid_date, 'YYYY-MM') AS month,
        COALESCE(SUM(CASE WHEN t.kind = 'income' THEN t.amount_cents ELSE 0 END), 0)::bigint AS "incomeCents",
        COALESCE(
          SUM(
            CASE
              WHEN t.kind = 'expense' THEN t.amount_cents
              WHEN t.kind = 'refund' THEN -t.amount_cents
              ELSE 0
            END
          ),
          0
        )::bigint AS "expenseCents"
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.credit_card_id IS NULL
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.paid_date >= ${evolutionStartDate}::date
        AND t.paid_date <= ${monthEndDate}::date
        AND ${scopeFilterSql}
      GROUP BY to_char(t.paid_date, 'YYYY-MM')
    ),
    month_pending_summary AS (
      SELECT
        COALESCE(SUM(CASE WHEN t.kind = 'income' THEN t.amount_cents ELSE 0 END), 0)::bigint AS "incomeCents",
        COALESCE(
          SUM(
            CASE
              WHEN t.kind = 'expense' THEN t.amount_cents
              WHEN t.kind = 'refund' THEN -t.amount_cents
              ELSE 0
            END
          ),
          0
        )::bigint AS "expenseCents"
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'pending'
        AND t.credit_card_id IS NULL
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.due_date >= ${monthStartDate}::date
        AND t.due_date <= ${monthEndDate}::date
        AND ${scopeFilterSql}
    ),
    category_month_paid AS (
      SELECT
        CASE WHEN t.kind = 'income' THEN 'income' ELSE 'expense' END AS bucket,
        t.category_id,
        COALESCE(
          SUM(
            CASE
              WHEN t.kind = 'refund' THEN -t.amount_cents
              ELSE t.amount_cents
            END
          ),
          0
        )::bigint AS consolidated_cents,
        0::bigint AS pending_cents
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.paid_date >= ${monthStartDate}::date
        AND t.paid_date <= ${monthEndDate}::date
        AND NOT EXISTS (
          SELECT 1 FROM invoice_payments ip
          WHERE ip.transaction_id = t.id AND ip.user_id = ${userId}::uuid
        )
        AND ${scopeFilterSql}
      GROUP BY bucket, t.category_id
    ),
    category_month_pending AS (
      SELECT
        CASE WHEN t.kind = 'income' THEN 'income' ELSE 'expense' END AS bucket,
        t.category_id,
        0::bigint AS consolidated_cents,
        COALESCE(
          SUM(
            CASE
              WHEN t.kind = 'refund' THEN -t.amount_cents
              ELSE t.amount_cents
            END
          ),
          0
        )::bigint AS pending_cents
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'pending'
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.due_date >= ${monthStartDate}::date
        AND t.due_date <= ${monthEndDate}::date
        AND ${scopeFilterSql}
      GROUP BY bucket, t.category_id
    ),
    category_breakdown AS (
      SELECT
        agg.bucket,
        agg.category_id AS "categoryId",
        COALESCE(c.name, 'Sem categoria') AS name,
        c.color_token AS "colorToken",
        SUM(agg.consolidated_cents)::bigint AS "consolidatedCents",
        SUM(agg.pending_cents)::bigint AS "pendingCents"
      FROM (
        SELECT * FROM category_month_paid
        UNION ALL
        SELECT * FROM category_month_pending
      ) agg
      LEFT JOIN categories c ON c.id = agg.category_id AND c.user_id = ${userId}::uuid
      GROUP BY agg.bucket, agg.category_id, c.name, c.color_token
    ),
    active_savings_goals AS (
      SELECT
        b.mode::text AS mode,
        b.target_value::bigint AS "targetValue",
        b.target_account_id::text AS "targetAccountId"
      FROM budgets b
      WHERE ${includeSavingsGoalsSql}
        AND b.user_id = ${userId}::uuid
        AND b.active = TRUE
        AND b.budget_kind = 'savings_goal'
        AND b.scope IN ('all', 'personal')
    ),
    month_savings_contributions AS (
      SELECT
        t.account_id::text AS "accountId",
        COALESCE(
          SUM(CASE WHEN t.direction = 'in' THEN t.amount_cents ELSE -t.amount_cents END),
          0
        )::bigint AS "netContributionCents"
      FROM transactions t
      INNER JOIN accounts a ON a.id = t.account_id AND a.user_id = ${userId}::uuid
      WHERE ${includeSavingsGoalsSql}
        AND t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.paid_date >= ${monthStartDate}::date
        AND t.paid_date <= ${monthEndDate}::date
        AND a.role IN ('goal_pocket', 'emergency_reserve')
        AND t.kind NOT IN ('yield', 'balance_adjustment')
      GROUP BY t.account_id
    )
    SELECT
      (SELECT total_cents FROM operational_balance) AS operational_total_cents,
      COALESCE((SELECT json_agg(row_to_json(ph)) FROM pending_horizon ph), '[]'::json) AS pending_horizon,
      COALESCE((SELECT json_agg(row_to_json(oi)) FROM open_invoices oi), '[]'::json) AS open_invoices,
      COALESCE((SELECT json_agg(row_to_json(ac)) FROM active_cards ac), '[]'::json) AS active_cards,
      COALESCE((SELECT json_agg(row_to_json(pe)) FROM paid_evolution pe), '[]'::json) AS paid_evolution,
      (SELECT row_to_json(mps) FROM month_pending_summary mps) AS month_pending_summary,
      COALESCE((SELECT json_agg(row_to_json(cb)) FROM category_breakdown cb), '[]'::json) AS category_breakdown,
      COALESCE((SELECT json_agg(row_to_json(asg)) FROM active_savings_goals asg), '[]'::json) AS active_savings_goals,
      COALESCE((SELECT json_agg(row_to_json(msc)) FROM month_savings_contributions msc), '[]'::json) AS month_savings_contributions
  `);

  const row = extractRows<DashboardCteQueryRow>(rawResult)[0];

  const operationalTotalCents = Number(row?.operational_total_cents ?? 0);
  const pendingHorizonRows = row?.pending_horizon ?? [];
  const openInvoiceRows = row?.open_invoices ?? [];
  const activeCardRows = row?.active_cards ?? [];
  const paidEvolutionRows = row?.paid_evolution ?? [];
  const monthPendingSummary = row?.month_pending_summary ?? { incomeCents: 0, expenseCents: 0 };
  const categoryBreakdownRows = row?.category_breakdown ?? [];
  const activeSavingsGoalRows = row?.active_savings_goals ?? [];
  const monthSavingsContributionRows = row?.month_savings_contributions ?? [];

  // 1. Blocos globais (ignoram scope): todayPendingCard, freeToSpend, walletCards
  const todayPendingItems: TodayPendingItemDto[] = [];
  const liquidityExpenses: PendingExpenseFlowItem[] = [];
  const liquidityIncomes: PendingIncomeFlowItem[] = [];
  const radarItems: RadarItemDto[] = [];

  for (const item of pendingHorizonRows) {
    const amountCents = Number(item.amountCents);
    const reservedCents = Number(item.reservedCents);
    const uncoveredCents = Math.max(0, amountCents - reservedCents);
    const coverageStatus = calculateCoverageStatus(amountCents, reservedCents);
    const overdue = item.dueDate < todayIsoDate;

    if (item.dueDate <= todayIsoDate) {
      todayPendingItems.push({
        id: item.id,
        kind: item.kind,
        direction: item.direction,
        scope: item.scope,
        description: item.description,
        amountCents,
        dueDate: item.dueDate,
        isOverdue: overdue,
        accountId: item.accountId,
        accountName: item.accountName,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        reservedCents,
        uncoveredCents,
        coverageStatus,
        version: Number(item.version),
      });
    }

    if (item.kind === 'expense') {
      liquidityExpenses.push({
        id: item.id,
        label: item.description,
        dueDate: item.dueDate,
        amountCents,
        reservedCents,
      });

      if (scope === 'all' || item.scope === scope) {
        radarItems.push({
          id: item.id,
          kind: 'expense',
          scope: item.scope,
          description: item.description,
          amountCents,
          dueDate: item.dueDate,
          isOverdue: overdue,
          accountId: item.accountId,
          accountName: item.accountName,
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          coverageStatus,
          reservedCents,
          uncoveredCents,
          version: Number(item.version),
        });
      }
    } else if (item.kind === 'income') {
      liquidityIncomes.push({
        id: item.id,
        label: item.description,
        dueDate: item.dueDate,
        pessimisticDueDate: item.pessimisticDueDate,
        amountCents,
        isFiado: Boolean(item.isFiado),
      });
    }
  }

  // Integracao de faturas em aberto no Card do Dia (REQ-016), Livre para Gastar (BR-005), Radar e Previsto
  let monthOpenInvoicesExpenseCents = 0;
  const openInvoicesByCard = new Map<string, OpenInvoiceRow[]>();

  for (const inv of openInvoiceRows) {
    const remainingCents = Number(inv.remainingCents);
    if (remainingCents <= 0) continue;

    const list = openInvoicesByCard.get(inv.creditCardId) ?? [];
    list.push(inv);
    openInvoicesByCard.set(inv.creditCardId, list);

    const reservedCents = Math.min(Number(inv.reservedCents), remainingCents);
    const uncoveredCents = Math.max(0, remainingCents - reservedCents);
    const coverageStatus = calculateCoverageStatus(remainingCents, reservedCents);
    const overdue = inv.dueDate < todayIsoDate;
    const label = `Fatura ${inv.cardName} (${inv.billingMonth})`;

    if (inv.dueDate >= monthStartDate && inv.dueDate <= monthEndDate && scope !== 'business') {
      monthOpenInvoicesExpenseCents += remainingCents;
    }

    if (inv.dueDate <= horizonEndDate) {
      liquidityExpenses.push({
        id: inv.id,
        label,
        dueDate: inv.dueDate,
        amountCents: remainingCents,
        reservedCents,
      });

      if (inv.dueDate <= todayIsoDate) {
        todayPendingItems.push({
          id: inv.id,
          itemType: 'invoice',
          invoiceId: inv.id,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          description: label,
          amountCents: remainingCents,
          dueDate: inv.dueDate,
          isOverdue: overdue,
          accountId: null,
          accountName: inv.cardName,
          categoryId: null,
          categoryName: 'Cartao de credito',
          reservedCents,
          uncoveredCents,
          coverageStatus,
          version: Number(inv.version),
        });
      }

      if (scope === 'all' || scope === 'personal') {
        radarItems.push({
          id: inv.id,
          itemType: 'invoice',
          invoiceId: inv.id,
          kind: 'expense',
          scope: 'personal',
          description: label,
          amountCents: remainingCents,
          dueDate: inv.dueDate,
          isOverdue: overdue,
          accountId: null,
          accountName: inv.cardName,
          categoryId: null,
          categoryName: 'Cartao de credito',
          coverageStatus,
          reservedCents,
          uncoveredCents,
          version: Number(inv.version),
        });
      }
    }
  }

  todayPendingItems.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
  radarItems.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));

  // Wallet de Cartoes ordenada pelo proximo vencimento (BR-013)
  const walletCardsUnsorted: WalletCardSummaryDto[] = activeCardRows.map((card) => {
    const visualTheme: CardVisualTheme | null = isCardVisualTheme(card.visualTheme)
      ? card.visualTheme
      : null;
    const resolvedVisualTheme = resolveCardVisualTheme(card.name, visualTheme);
    const cardOpenInvoices = openInvoicesByCard.get(card.id) ?? [];
    const usedLimitCents = cardOpenInvoices.reduce(
      (sum, inv) => sum + Number(inv.remainingCents),
      0,
    );
    const limitCents = Number(card.limitCents);
    const availableLimitCents = limitCents - usedLimitCents;

    const nextInv = cardOpenInvoices[0];
    if (nextInv) {
      const currentInvoiceCents = Number(nextInv.remainingCents);
      const reservedCents = Math.min(Number(nextInv.reservedCents), currentInvoiceCents);
      const uncoveredCents = Math.max(0, currentInvoiceCents - reservedCents);
      const invoiceStatus = deriveInvoiceStatus({
        netTotalCents: Number(nextInv.netTotalCents),
        paidTotalCents: Number(nextInv.paidTotalCents),
        closingDate: nextInv.closingDate,
        todayIsoDate,
        hasItems: true,
      });

      return {
        cardId: card.id,
        name: card.name,
        visualTheme,
        resolvedVisualTheme,
        invoiceId: nextInv.id,
        billingMonth: nextInv.billingMonth,
        currentInvoiceCents,
        closingDate: nextInv.closingDate,
        dueDate: nextInv.dueDate,
        usedLimitCents,
        availableLimitCents,
        limitCents,
        invoiceStatus,
        reservedCents,
        uncoveredCents,
        coverageStatus: calculateCoverageStatus(currentInvoiceCents, reservedCents),
      };
    }

    const cycle = resolveInvoiceCycleForPurchaseDate(
      todayIsoDate,
      Number(card.closingDay),
      Number(card.dueDay),
    );
    return {
      cardId: card.id,
      name: card.name,
      visualTheme,
      resolvedVisualTheme,
      invoiceId: null,
      billingMonth: cycle.billingMonth,
      currentInvoiceCents: 0,
      closingDate: cycle.closingDate,
      dueDate: cycle.dueDate,
      usedLimitCents,
      availableLimitCents,
      limitCents,
      invoiceStatus: 'open',
      reservedCents: 0,
      uncoveredCents: 0,
      coverageStatus: 'unreserved',
    };
  });

  const walletCards = sortWalletCardsByNextDue(walletCardsUnsorted);

  const overdueCount = todayPendingItems.filter((item) => item.isOverdue).length;

  const freeToSpend = calculateFreeToSpend({
    operationalTotalCents,
    todayIsoDate,
    horizonDays: FREE_TO_SPEND_HORIZON_DAYS,
    pendingExpenses: liquidityExpenses,
    pendingIncomes: liquidityIncomes,
  });

  // 2. Evolucao mensal (6 ou 12 meses) e Resumo Mensal (filtrados por scope)
  const paidByMonth = new Map<string, { incomeCents: number; expenseCents: number }>();
  for (const ev of paidEvolutionRows) {
    paidByMonth.set(ev.month, {
      incomeCents: Number(ev.incomeCents),
      expenseCents: Number(ev.expenseCents),
    });
  }

  const evolution: DashboardEvolutionPointDto[] = recentMonths.map((monthKey) => {
    const bucket = paidByMonth.get(monthKey);
    const incomeCents = bucket?.incomeCents ?? 0;
    const expenseCents = bucket?.expenseCents ?? 0;
    return {
      month: monthKey,
      incomeCents,
      expenseCents,
      balanceCents: incomeCents - expenseCents,
    };
  });

  const targetMonthPaid = paidByMonth.get(targetMonth) ?? { incomeCents: 0, expenseCents: 0 };
  const consolidatedIncomeCents = targetMonthPaid.incomeCents;
  const consolidatedExpenseCents = targetMonthPaid.expenseCents;
  const consolidatedBalanceCents = consolidatedIncomeCents - consolidatedExpenseCents;
  const savingsRateBps =
    consolidatedIncomeCents > 0
      ? Math.round((consolidatedBalanceCents / consolidatedIncomeCents) * 10_000)
      : null;

  const plannedIncomeCents = consolidatedIncomeCents + Number(monthPendingSummary.incomeCents);
  const plannedExpenseCents =
    consolidatedExpenseCents +
    Number(monthPendingSummary.expenseCents) +
    monthOpenInvoicesExpenseCents;
  const plannedBalanceCents = plannedIncomeCents - plannedExpenseCents;

  // 2.1. Progresso consolidado das Metas de Dinheiro Guardado ativas (BR-010, CR-020)
  let savingsGoalProgress: DashboardResponseDto['monthlySummary']['savingsGoalProgress'];
  if (scope !== 'business' && activeSavingsGoalRows.length > 0) {
    const savingsByAccountId = new Map<string, number>();
    let savingsTotalCents = 0;
    for (const contribution of monthSavingsContributionRows) {
      const net = Math.max(0, Number(contribution.netContributionCents));
      savingsByAccountId.set(contribution.accountId, net);
      savingsTotalCents += net;
    }

    savingsGoalProgress = aggregateSavingsGoalsProgress({
      goals: activeSavingsGoalRows.map((goal) => ({
        mode: goal.mode,
        targetValue: Number(goal.targetValue),
        targetAccountId: goal.targetAccountId,
      })),
      expectedIncomeCents: plannedIncomeCents,
      savingsTotalCents,
      savingsByAccountId,
    });
  }

  // 3. Categorias (Despesas e Entradas) filtradas por scope
  const expenseCategoryRows = categoryBreakdownRows.filter((item) => item.bucket === 'expense');
  const incomeCategoryRows = categoryBreakdownRows.filter((item) => item.bucket === 'income');

  return {
    month: targetMonth,
    scope,
    evolutionMonths,
    referenceDate: todayIsoDate,
    todayPendingCard: {
      count: todayPendingItems.length,
      overdueCount,
      items: todayPendingItems,
    },
    freeToSpend,
    walletCards,
    monthlySummary: {
      consolidated: {
        incomeCents: consolidatedIncomeCents,
        expenseCents: consolidatedExpenseCents,
        balanceCents: consolidatedBalanceCents,
        savingsRateBps,
      },
      planned: {
        incomeCents: plannedIncomeCents,
        expenseCents: plannedExpenseCents,
        balanceCents: plannedBalanceCents,
      },
      ...(savingsGoalProgress ? { savingsGoalProgress } : {}),
    },
    categoriesBreakdown: {
      expenses: buildCategoryBreakdownItems(expenseCategoryRows),
      incomes: buildCategoryBreakdownItems(incomeCategoryRows),
    },
    evolution,
    radar: radarItems,
  };
}
