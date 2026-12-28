import { sql } from 'drizzle-orm';
import {
  allocateReceivedAcrossSaleItems,
  calculateAverageTicketCents,
  calculateCommercialShareBps,
  calculatePeriodComparisonBps,
  type CatalogItemType,
} from '../../../domain/commercial';
import type {
  CommercialEvolutionPointDto,
  CommercialOverviewQuery,
  CommercialOverviewResponse,
  CommercialTopClientDto,
  CommercialTopItemDto,
} from '../../../domain/contracts/commercial';
import {
  addMonthsToYearMonth,
  getMonthBounds,
  getTodayInSaoPaulo,
  getYearMonthFromIsoDate,
  listRecentYearMonths,
} from '../../../domain/date';
import type { Database } from '../../db/client';

interface MonthCashSummaryRow {
  cashSalesRevenueCents: number;
  amortizationsRevenueCents: number;
  manualBusinessIncomeCents: number;
  expensesCents: number;
  totalConsolidatedIncomeCents: number;
  salesCountWithReceipt: number;
}

interface PrevMonthSummaryRow {
  revenueCents: number;
  expensesCents: number;
  salesCountWithReceipt: number;
}

interface FiadoSummaryRow {
  openTotalCents: number;
  openCount: number;
  overdueTotalCents: number;
  overdueCount: number;
}

interface TopClientRow {
  clientId: string;
  clientName: string;
  receivedCents: number;
  salesCount: number;
}

interface PeriodSaleItemRow {
  saleId: string;
  receivedCents: number;
  catalogItemId: string | null;
  itemNameSnapshot: string;
  itemTypeSnapshot: CatalogItemType;
  quantity: number;
  lineTotalCents: number;
}

interface EvolutionRow {
  month: string;
  revenueCents: number;
  expensesCents: number;
  salesCount: number;
}

interface OverviewCteRow {
  month_summary: MonthCashSummaryRow | null;
  prev_summary: PrevMonthSummaryRow | null;
  fiado_summary: FiadoSummaryRow | null;
  top_clients: TopClientRow[] | null;
  period_sale_items: PeriodSaleItemRow[] | null;
  evolution: EvolutionRow[] | null;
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
 * Raio-X Comercial em regime de caixa (BR-006, BR-013, REQ-013).
 * Leitura pura (zero escritas) via CTEs SQL unicas no Postgres.
 */
export async function getCommercialOverview(
  db: Database,
  userId: string,
  query: CommercialOverviewQuery,
  now = new Date(),
): Promise<CommercialOverviewResponse> {
  const todayIsoDate = getTodayInSaoPaulo(now);
  const month = query.month ?? getYearMonthFromIsoDate(todayIsoDate);
  const previousMonth = addMonthsToYearMonth(month, -1);
  const evolutionMonthsList = listRecentYearMonths(month, query.evolutionMonths);

  const { startDate, endDate } = getMonthBounds(month);
  const { startDate: prevStartDate, endDate: prevEndDate } = getMonthBounds(previousMonth);
  const { startDate: evolutionStartDate } = getMonthBounds(evolutionMonthsList[0]!);

  const rawResult = await db.execute(sql`
    WITH
    month_summary AS (
      SELECT
        COALESCE(SUM(t.amount_cents) FILTER (
          WHERE t.scope = 'business'
            AND t.kind = 'income'
            AND t.sale_id IS NOT NULL
            AND t.sale_amortization_id IS NULL
        ), 0)::bigint AS "cashSalesRevenueCents",
        COALESCE(SUM(t.amount_cents) FILTER (
          WHERE t.scope = 'business'
            AND t.kind = 'income'
            AND t.sale_amortization_id IS NOT NULL
        ), 0)::bigint AS "amortizationsRevenueCents",
        COALESCE(SUM(t.amount_cents) FILTER (
          WHERE t.scope = 'business'
            AND t.kind = 'income'
            AND t.sale_id IS NULL
        ), 0)::bigint AS "manualBusinessIncomeCents",
        COALESCE(SUM(
          CASE
            WHEN t.scope = 'business' AND t.kind = 'expense' THEN t.amount_cents
            WHEN t.scope = 'business' AND t.kind = 'refund' THEN -t.amount_cents
            ELSE 0
          END
        ), 0)::bigint AS "expensesCents",
        COALESCE(SUM(t.amount_cents) FILTER (
          WHERE t.kind = 'income'
        ), 0)::bigint AS "totalConsolidatedIncomeCents",
        COUNT(DISTINCT t.sale_id) FILTER (
          WHERE t.scope = 'business'
            AND t.kind = 'income'
            AND t.sale_id IS NOT NULL
        )::integer AS "salesCountWithReceipt"
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.paid_date >= ${startDate}::date
        AND t.paid_date <= ${endDate}::date
    ),
    prev_summary AS (
      SELECT
        COALESCE(SUM(t.amount_cents) FILTER (
          WHERE t.kind = 'income'
        ), 0)::bigint AS "revenueCents",
        COALESCE(SUM(
          CASE
            WHEN t.kind = 'expense' THEN t.amount_cents
            WHEN t.kind = 'refund' THEN -t.amount_cents
            ELSE 0
          END
        ), 0)::bigint AS "expensesCents",
        COUNT(DISTINCT t.sale_id) FILTER (
          WHERE t.kind = 'income' AND t.sale_id IS NOT NULL
        )::integer AS "salesCountWithReceipt"
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.scope = 'business'
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.paid_date >= ${prevStartDate}::date
        AND t.paid_date <= ${prevEndDate}::date
    ),
    fiado_summary AS (
      SELECT
        COALESCE(SUM(s.total_amount_cents - s.paid_amount_cents), 0)::bigint AS "openTotalCents",
        COUNT(*)::integer AS "openCount",
        COALESCE(SUM(s.total_amount_cents - s.paid_amount_cents) FILTER (
          WHERE s.due_date IS NOT NULL AND s.due_date < ${todayIsoDate}::date
        ), 0)::bigint AS "overdueTotalCents",
        COUNT(*) FILTER (
          WHERE s.due_date IS NOT NULL AND s.due_date < ${todayIsoDate}::date
        )::integer AS "overdueCount"
      FROM sales s
      WHERE s.user_id = ${userId}::uuid
        AND s.status <> 'paid'
    ),
    period_sale_receipts AS (
      SELECT
        t.sale_id,
        SUM(t.amount_cents)::bigint AS received_cents
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.scope = 'business'
        AND t.kind = 'income'
        AND t.sale_id IS NOT NULL
        AND t.paid_date >= ${startDate}::date
        AND t.paid_date <= ${endDate}::date
      GROUP BY t.sale_id
    ),
    top_clients AS (
      SELECT
        c.id AS "clientId",
        c.name AS "clientName",
        SUM(psr.received_cents)::bigint AS "receivedCents",
        COUNT(DISTINCT s.id)::integer AS "salesCount"
      FROM period_sale_receipts psr
      INNER JOIN sales s ON s.id = psr.sale_id AND s.user_id = ${userId}::uuid
      INNER JOIN clients c ON c.id = s.client_id AND c.user_id = ${userId}::uuid
      GROUP BY c.id, c.name
      ORDER BY SUM(psr.received_cents) DESC, c.name ASC
      LIMIT 10
    ),
    period_sale_items AS (
      SELECT
        si.sale_id AS "saleId",
        psr.received_cents AS "receivedCents",
        si.catalog_item_id AS "catalogItemId",
        si.item_name_snapshot AS "itemNameSnapshot",
        si.item_type_snapshot::text AS "itemTypeSnapshot",
        si.quantity,
        si.line_total_cents AS "lineTotalCents"
      FROM period_sale_receipts psr
      INNER JOIN sale_items si ON si.sale_id = psr.sale_id AND si.user_id = ${userId}::uuid
      ORDER BY si.sale_id ASC, si.id ASC
    ),
    evolution AS (
      SELECT
        to_char(t.paid_date, 'YYYY-MM') AS month,
        COALESCE(SUM(t.amount_cents) FILTER (
          WHERE t.kind = 'income'
        ), 0)::bigint AS "revenueCents",
        COALESCE(SUM(
          CASE
            WHEN t.kind = 'expense' THEN t.amount_cents
            WHEN t.kind = 'refund' THEN -t.amount_cents
            ELSE 0
          END
        ), 0)::bigint AS "expensesCents",
        COUNT(DISTINCT t.sale_id) FILTER (
          WHERE t.kind = 'income' AND t.sale_id IS NOT NULL
        )::integer AS "salesCount"
      FROM transactions t
      WHERE t.user_id = ${userId}::uuid
        AND t.status = 'paid'
        AND t.scope = 'business'
        AND t.kind IN ('income', 'expense', 'refund')
        AND t.paid_date >= ${evolutionStartDate}::date
        AND t.paid_date <= ${endDate}::date
      GROUP BY to_char(t.paid_date, 'YYYY-MM')
      ORDER BY to_char(t.paid_date, 'YYYY-MM') ASC
    )
    SELECT
      (SELECT row_to_json(ms) FROM month_summary ms) AS month_summary,
      (SELECT row_to_json(ps) FROM prev_summary ps) AS prev_summary,
      (SELECT row_to_json(fs) FROM fiado_summary fs) AS fiado_summary,
      (SELECT COALESCE(json_agg(tc), '[]'::json) FROM top_clients tc) AS top_clients,
      (SELECT COALESCE(json_agg(psi), '[]'::json) FROM period_sale_items psi) AS period_sale_items,
      (SELECT COALESCE(json_agg(ev), '[]'::json) FROM evolution ev) AS evolution
  `);

  const row = extractRows<OverviewCteRow>(rawResult)[0];

  const ms = row?.month_summary;
  const cashSalesRevenueCents = Number(ms?.cashSalesRevenueCents ?? 0);
  const amortizationsRevenueCents = Number(ms?.amortizationsRevenueCents ?? 0);
  const manualBusinessIncomeCents = Number(ms?.manualBusinessIncomeCents ?? 0);
  const salesRevenueCents = cashSalesRevenueCents + amortizationsRevenueCents;
  const revenueCents = salesRevenueCents + manualBusinessIncomeCents;
  const expensesCents = Number(ms?.expensesCents ?? 0);
  const netProfitCents = revenueCents - expensesCents;
  const totalConsolidatedIncomeCents = Number(ms?.totalConsolidatedIncomeCents ?? 0);
  const salesCountWithReceipt = Number(ms?.salesCountWithReceipt ?? 0);

  const ps = row?.prev_summary;
  const prevRevenueCents = Number(ps?.revenueCents ?? 0);
  const prevExpensesCents = Number(ps?.expensesCents ?? 0);
  const prevNetProfitCents = prevRevenueCents - prevExpensesCents;
  const prevSalesCount = Number(ps?.salesCountWithReceipt ?? 0);

  const fs = row?.fiado_summary;
  const openTotalCents = Number(fs?.openTotalCents ?? 0);
  const openCount = Number(fs?.openCount ?? 0);
  const overdueTotalCents = Number(fs?.overdueTotalCents ?? 0);
  const overdueCount = Number(fs?.overdueCount ?? 0);

  const topClients: CommercialTopClientDto[] = (row?.top_clients ?? []).map((client) => {
    const receivedCents = Number(client.receivedCents);
    return {
      clientId: client.clientId,
      clientName: client.clientName,
      receivedCents,
      salesCount: Number(client.salesCount),
      shareBps:
        salesRevenueCents > 0 ? Math.round((receivedCents / salesRevenueCents) * 10_000) : 0,
    };
  });

  // Rateio proporcional por item nas vendas recebidas no periodo (BR-006)
  const itemsBySaleId = new Map<
    string,
    { receivedCents: number; items: PeriodSaleItemRow[] }
  >();
  for (const itemRow of row?.period_sale_items ?? []) {
    const existing = itemsBySaleId.get(itemRow.saleId);
    if (existing) {
      existing.items.push(itemRow);
    } else {
      itemsBySaleId.set(itemRow.saleId, {
        receivedCents: Number(itemRow.receivedCents),
        items: [itemRow],
      });
    }
  }

  const aggregatedItems = new Map<
    string,
    {
      catalogItemId: string | null;
      name: string;
      itemType: CatalogItemType;
      receivedCents: number;
      quantitySold: number;
      saleIds: Set<string>;
    }
  >();

  for (const [saleId, entry] of itemsBySaleId.entries()) {
    const allocated = allocateReceivedAcrossSaleItems(
      entry.receivedCents,
      entry.items.map((item, idx) => ({
        key: `${saleId}:${idx}`,
        catalogItemId: item.catalogItemId,
        name: item.itemNameSnapshot,
        itemType: item.itemTypeSnapshot,
        quantity: Number(item.quantity),
        lineTotalCents: Number(item.lineTotalCents),
      })),
    );

    for (const alloc of allocated) {
      const groupKey = alloc.catalogItemId
        ? `catalog:${alloc.catalogItemId}`
        : `custom:${alloc.itemType}:${alloc.name.toLowerCase()}`;
      const bucket = aggregatedItems.get(groupKey);
      if (bucket) {
        bucket.receivedCents += alloc.allocatedReceivedCents;
        bucket.quantitySold += alloc.quantity;
        bucket.saleIds.add(saleId);
      } else {
        aggregatedItems.set(groupKey, {
          catalogItemId: alloc.catalogItemId,
          name: alloc.name,
          itemType: alloc.itemType,
          receivedCents: alloc.allocatedReceivedCents,
          quantitySold: alloc.quantity,
          saleIds: new Set([saleId]),
        });
      }
    }
  }

  const topItems: CommercialTopItemDto[] = Array.from(aggregatedItems.values())
    .sort((a, b) => {
      if (b.receivedCents !== a.receivedCents) {
        return b.receivedCents - a.receivedCents;
      }
      return a.name.localeCompare(b.name, 'pt-BR');
    })
    .slice(0, 10)
    .map((item) => ({
      catalogItemId: item.catalogItemId,
      name: item.name,
      itemType: item.itemType,
      receivedCents: item.receivedCents,
      quantitySold: item.quantitySold,
      salesCount: item.saleIds.size,
      shareBps:
        salesRevenueCents > 0 ? Math.round((item.receivedCents / salesRevenueCents) * 10_000) : 0,
    }));

  const evolutionByMonth = new Map<string, EvolutionRow>();
  for (const ev of row?.evolution ?? []) {
    evolutionByMonth.set(ev.month, ev);
  }

  const evolution: CommercialEvolutionPointDto[] = evolutionMonthsList.map((ym) => {
    const point = evolutionByMonth.get(ym);
    const pointRevenue = Number(point?.revenueCents ?? 0);
    const pointExpenses = Number(point?.expensesCents ?? 0);
    return {
      month: ym,
      revenueCents: pointRevenue,
      expensesCents: pointExpenses,
      netProfitCents: pointRevenue - pointExpenses,
      salesCount: Number(point?.salesCount ?? 0),
    };
  });

  return {
    month,
    previousMonth,
    summary: {
      revenueCents,
      cashSalesRevenueCents,
      amortizationsRevenueCents,
      manualBusinessIncomeCents,
      expensesCents,
      netProfitCents,
      commercialShareBps: calculateCommercialShareBps(revenueCents, totalConsolidatedIncomeCents),
      totalConsolidatedIncomeCents,
      averageTicketCents: calculateAverageTicketCents(salesRevenueCents, salesCountWithReceipt),
      salesCountWithReceipt,
      comparisonVsPrevious: {
        revenueChangeBps: calculatePeriodComparisonBps(revenueCents, prevRevenueCents),
        netProfitChangeBps: calculatePeriodComparisonBps(netProfitCents, prevNetProfitCents),
        salesCountChangeBps: calculatePeriodComparisonBps(salesCountWithReceipt, prevSalesCount),
      },
    },
    fiadoSummary: {
      openTotalCents,
      openCount,
      overdueTotalCents,
      overdueCount,
      upcomingTotalCents: Math.max(0, openTotalCents - overdueTotalCents),
      upcomingCount: Math.max(0, openCount - overdueCount),
    },
    topClients,
    topItems,
    evolution,
  };
}
