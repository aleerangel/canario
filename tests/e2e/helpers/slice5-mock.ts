import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import type {
  CatalogItemDto,
  ClientSummaryDto,
  CommercialEvolutionPointDto,
  CommercialOverviewResponse,
  CommercialTopClientDto,
  CommercialTopItemDto,
  SaleAmortizationDto,
  SaleDto,
  SaleItemDto,
} from '../../../src/domain/contracts/commercial';
import type { AccountSummaryDto } from '../../../src/domain/contracts/wallet';
import type { TransactionDto } from '../../../src/domain/contracts/transactions';
import {
  addDaysToIsoDate,
  addMonthsToYearMonth,
  getTodayInSaoPaulo,
} from '../../../src/domain/date';
import {
  allocateReceivedAcrossSaleItems,
  calculateCommercialShareBps,
  calculatePeriodComparisonBps,
} from '../../../src/domain/commercial';
import { mockAuthenticatedSession, type MockUserProfile } from './auth-mock';

export const SLICE5_IDS = {
  accItau: '11111111-5555-4111-8111-111111111111',
  accNubank: '11111111-5555-4111-8111-111111111112',
  catService1: '22222222-5555-4222-8222-222222222221',
  catService2: '22222222-5555-4222-8222-222222222222',
  catProduct1: '22222222-5555-4222-8222-222222222223',
  clientMarina: '33333333-5555-4333-8333-333333333331',
  clientCarlos: '33333333-5555-4333-8333-333333333332',
  clientLucas: '33333333-5555-4333-8333-333333333333',
  saleCash1: '44444444-5555-4444-8444-444444444441',
  saleFiadoOpen: '44444444-5555-4444-8444-444444444442',
  saleFiadoOverdue: '44444444-5555-4444-8444-444444444443',
  salePrevMonth: '44444444-5555-4444-8444-444444444444',
  amortInitial: '55555555-5555-4555-8555-555555555551',
} as const;

export type CommercialMockScenario = 'normal' | 'empty' | 'error';

export interface RecordedSlice5Mutation {
  method: string;
  pathname: string;
  body: Record<string, unknown> | null;
  idempotencyKey: string | null;
}

export interface Slice5MockOptions {
  scenario?: CommercialMockScenario;
  user?: Partial<MockUserProfile>;
}

export interface Slice5MockController {
  getMutations: () => RecordedSlice5Mutation[];
  setScenario: (next: CommercialMockScenario) => void;
  getCurrentMonth: () => string;
  getSales: () => SaleDto[];
}

function makeUuid(prefix: string, seq: number): string {
  const padded = String(seq).padStart(12, '0');
  return `${prefix}-5555-4555-8555-${padded}`;
}

export async function assertStrictSlice5A11y(
  page: Page,
  contextLabel: string,
): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const blocking = results.violations.filter(
    (v) =>
      v.impact === 'critical' ||
      v.impact === 'serious' ||
      v.id === 'label-content-name-mismatch' ||
      v.id === 'nested-interactive',
  );

  const summary = blocking.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((node) => ({
      target: node.target,
      failureSummary: node.failureSummary,
    })),
  }));

  expect(
    summary,
    `Violações WCAG 2.1 AA / regras estritas em "${contextLabel}": ${JSON.stringify(summary, null, 2)}`,
  ).toEqual([]);
}

interface InternalClient {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export async function mockSlice5CommercialApi(
  page: Page,
  options: Slice5MockOptions = {},
): Promise<Slice5MockController> {
  await mockAuthenticatedSession(page, {
    businessModeEnabled: true,
    businessDisplayName: 'Estúdio Rangel',
    ...options.user,
  });

  const today = getTodayInSaoPaulo();
  const currentMonth = today.slice(0, 7);
  const prevMonth = addMonthsToYearMonth(currentMonth, -1);
  const nowIso = `${today}T12:00:00.000Z`;
  let scenario: CommercialMockScenario = options.scenario ?? 'normal';
  const mutations: RecordedSlice5Mutation[] = [];
  let seq = 100;

  const accounts: AccountSummaryDto[] = [
    {
      id: SLICE5_IDS.accItau,
      name: 'Itaú Conta',
      role: 'operational',
      initialBalanceCents: 300_000,
      currentBalanceCents: 420_000,
      reservedTotalCents: 0,
      freeBalanceCents: 420_000,
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
      totalYieldCents: 0,
      averageMonthlyContributionCents: 0,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.accNubank,
      name: 'Nubank Conta',
      role: 'operational',
      initialBalanceCents: 150_000,
      currentBalanceCents: 185_000,
      reservedTotalCents: 0,
      freeBalanceCents: 185_000,
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
      totalYieldCents: 0,
      averageMonthlyContributionCents: 0,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const catalogItems: CatalogItemDto[] = [
    {
      id: SLICE5_IDS.catService1,
      name: 'Consultoria Estratégica',
      itemType: 'service',
      defaultPriceCents: 45_000,
      active: true,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.catService2,
      name: 'Mentoria Individual',
      itemType: 'service',
      defaultPriceCents: 25_000,
      active: true,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.catProduct1,
      name: 'Kit Premium',
      itemType: 'product',
      defaultPriceCents: 18_000,
      active: true,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const clients: InternalClient[] = [
    {
      id: SLICE5_IDS.clientMarina,
      name: 'Marina Costa',
      phone: '(11) 98888-1111',
      notes: 'Cliente recorrente desde 2025',
      archivedAt: null,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.clientCarlos,
      name: 'Carlos Mendes',
      phone: '(11) 97777-2222',
      notes: null,
      archivedAt: null,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.clientLucas,
      name: 'Lucas Ferreira',
      phone: null,
      notes: 'Prefere atendimento à tarde',
      archivedAt: null,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const sales: SaleDto[] = [
    {
      id: SLICE5_IDS.saleCash1,
      clientId: SLICE5_IDS.clientMarina,
      clientName: 'Marina Costa',
      paymentMode: 'cash',
      status: 'paid',
      saleDate: `${currentMonth}-05`,
      dueDate: null,
      totalAmountCents: 90_000,
      paidAmountCents: 90_000,
      remainingAmountCents: 0,
      isOverdue: false,
      accountId: SLICE5_IDS.accItau,
      accountName: 'Itaú Conta',
      categoryId: null,
      notes: 'Pagamento à vista',
      items: [
        {
          id: makeUuid('66666661', 1),
          catalogItemId: SLICE5_IDS.catService1,
          itemNameSnapshot: 'Consultoria Estratégica',
          itemTypeSnapshot: 'service',
          quantity: 2,
          unitPriceCents: 45_000,
          lineTotalCents: 90_000,
        },
      ],
      amortizations: [],
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.saleFiadoOpen,
      clientId: SLICE5_IDS.clientCarlos,
      clientName: 'Carlos Mendes',
      paymentMode: 'credit_fiado',
      status: 'partially_paid',
      saleDate: `${currentMonth}-08`,
      dueDate: addDaysToIsoDate(today, 10),
      totalAmountCents: 50_000,
      paidAmountCents: 20_000,
      remainingAmountCents: 30_000,
      isOverdue: false,
      accountId: SLICE5_IDS.accItau,
      accountName: 'Itaú Conta',
      categoryId: null,
      notes: 'Sinal pago na contratação',
      items: [
        {
          id: makeUuid('66666661', 2),
          catalogItemId: SLICE5_IDS.catService2,
          itemNameSnapshot: 'Mentoria Individual',
          itemTypeSnapshot: 'service',
          quantity: 2,
          unitPriceCents: 25_000,
          lineTotalCents: 50_000,
        },
      ],
      amortizations: [
        {
          id: SLICE5_IDS.amortInitial,
          saleId: SLICE5_IDS.saleFiadoOpen,
          accountId: SLICE5_IDS.accItau,
          accountName: 'Itaú Conta',
          amountCents: 20_000,
          paidDate: `${currentMonth}-08`,
          paidAt: `${currentMonth}-08T15:00:00.000Z`,
          notes: 'Entrada inicial',
          createdAt: nowIso,
        },
      ],
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.saleFiadoOverdue,
      clientId: SLICE5_IDS.clientLucas,
      clientName: 'Lucas Ferreira',
      paymentMode: 'credit_fiado',
      status: 'pending',
      saleDate: `${currentMonth}-02`,
      dueDate: addDaysToIsoDate(today, -3),
      totalAmountCents: 36_000,
      paidAmountCents: 0,
      remainingAmountCents: 36_000,
      isOverdue: true,
      accountId: null,
      accountName: null,
      categoryId: null,
      notes: 'Vencido há 3 dias',
      items: [
        {
          id: makeUuid('66666661', 3),
          catalogItemId: SLICE5_IDS.catProduct1,
          itemNameSnapshot: 'Kit Premium',
          itemTypeSnapshot: 'product',
          quantity: 2,
          unitPriceCents: 18_000,
          lineTotalCents: 36_000,
        },
      ],
      amortizations: [],
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: SLICE5_IDS.salePrevMonth,
      clientId: SLICE5_IDS.clientMarina,
      clientName: 'Marina Costa',
      paymentMode: 'cash',
      status: 'paid',
      saleDate: `${prevMonth}-14`,
      dueDate: null,
      totalAmountCents: 80_000,
      paidAmountCents: 80_000,
      remainingAmountCents: 0,
      isOverdue: false,
      accountId: SLICE5_IDS.accItau,
      accountName: 'Itaú Conta',
      categoryId: null,
      notes: null,
      items: [
        {
          id: makeUuid('66666661', 4),
          catalogItemId: SLICE5_IDS.catService1,
          itemNameSnapshot: 'Consultoria Estratégica',
          itemTypeSnapshot: 'service',
          quantity: 2,
          unitPriceCents: 40_000,
          lineTotalCents: 80_000,
        },
      ],
      amortizations: [],
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  // Despesa comercial fixa do mês para composição do lucro líquido
  const businessExpensesByMonth: Record<string, number> = {
    [currentMonth]: 30_000,
    [prevMonth]: 25_000,
  };
  const personalIncomeByMonth: Record<string, number> = {
    [currentMonth]: 220_000,
    [prevMonth]: 220_000,
  };

  function recomputeSaleDerived(sale: SaleDto): SaleDto {
    const client = clients.find((c) => c.id === sale.clientId);
    const totalAmountCents = sale.items.reduce(
      (sum, item) => sum + item.lineTotalCents,
      0,
    );
    const paidAmountCents =
      sale.paymentMode === 'cash'
        ? totalAmountCents
        : sale.amortizations.reduce((sum, a) => sum + a.amountCents, 0);
    const remainingAmountCents = Math.max(0, totalAmountCents - paidAmountCents);
    const status: SaleDto['status'] =
      remainingAmountCents === 0
        ? 'paid'
        : paidAmountCents > 0
          ? 'partially_paid'
          : 'pending';
    const isOverdue =
      sale.paymentMode === 'credit_fiado' &&
      remainingAmountCents > 0 &&
      Boolean(sale.dueDate && sale.dueDate < today);

    return {
      ...sale,
      clientName: client?.name ?? sale.clientName,
      totalAmountCents,
      paidAmountCents,
      remainingAmountCents,
      status,
      isOverdue,
    };
  }

  function buildClientSummary(client: InternalClient): ClientSummaryDto {
    const clientSales = sales.filter((s) => s.clientId === client.id);
    let openFiadoCents = 0;
    let overdueFiadoCents = 0;
    let openFiadoCount = 0;
    let totalReceivedCents = 0;

    for (const sale of clientSales) {
      totalReceivedCents += sale.paidAmountCents;
      if (sale.remainingAmountCents > 0) {
        openFiadoCents += sale.remainingAmountCents;
        openFiadoCount += 1;
        if (sale.isOverdue) {
          overdueFiadoCents += sale.remainingAmountCents;
        }
      }
    }

    return {
      ...client,
      openFiadoCents,
      overdueFiadoCents,
      openFiadoCount,
      totalReceivedCents,
      salesCount: clientSales.length,
    };
  }

  function computeMonthRevenueDetails(targetMonth: string) {
    let cashSalesRevenueCents = 0;
    let amortizationsRevenueCents = 0;
    const saleIdsWithReceipt = new Set<string>();
    const clientMap = new Map<
      string,
      { clientId: string; clientName: string; receivedCents: number; saleIds: Set<string> }
    >();
    const itemMap = new Map<
      string,
      {
        catalogItemId: string | null;
        name: string;
        itemType: 'product' | 'service';
        receivedCents: number;
        quantitySold: number;
        saleIds: Set<string>;
      }
    >();

    for (const sale of sales) {
      let receivedInMonth = 0;
      if (sale.paymentMode === 'cash' && sale.saleDate.slice(0, 7) === targetMonth) {
        receivedInMonth += sale.totalAmountCents;
        cashSalesRevenueCents += sale.totalAmountCents;
      } else if (sale.paymentMode === 'credit_fiado') {
        for (const amort of sale.amortizations) {
          if (amort.paidDate.slice(0, 7) === targetMonth) {
            receivedInMonth += amort.amountCents;
            amortizationsRevenueCents += amort.amountCents;
          }
        }
      }

      if (receivedInMonth > 0) {
        saleIdsWithReceipt.add(sale.id);
        const existingClient = clientMap.get(sale.clientId);
        if (existingClient) {
          existingClient.receivedCents += receivedInMonth;
          existingClient.saleIds.add(sale.id);
        } else {
          clientMap.set(sale.clientId, {
            clientId: sale.clientId,
            clientName: sale.clientName,
            receivedCents: receivedInMonth,
            saleIds: new Set([sale.id]),
          });
        }

        const allocated = allocateReceivedAcrossSaleItems(
          receivedInMonth,
          sale.items.map((item) => ({
            key:
              item.catalogItemId ??
              `${item.itemTypeSnapshot}:${item.itemNameSnapshot}`,
            catalogItemId: item.catalogItemId,
            name: item.itemNameSnapshot,
            itemType: item.itemTypeSnapshot,
            quantity: item.quantity,
            lineTotalCents: item.lineTotalCents,
          })),
        );
        allocated.forEach((item) => {
          const shareCents = item.allocatedReceivedCents;
          if (shareCents <= 0) return;
          const existingItem = itemMap.get(item.key);
          if (existingItem) {
            existingItem.receivedCents += shareCents;
            existingItem.quantitySold += item.quantity;
            existingItem.saleIds.add(sale.id);
          } else {
            itemMap.set(item.key, {
              catalogItemId: item.catalogItemId,
              name: item.name,
              itemType: item.itemType,
              receivedCents: shareCents,
              quantitySold: item.quantity,
              saleIds: new Set([sale.id]),
            });
          }
        });
      }
    }

    const revenueCents = cashSalesRevenueCents + amortizationsRevenueCents;
    const expensesCents = businessExpensesByMonth[targetMonth] ?? 0;
    const netProfitCents = revenueCents - expensesCents;
    const salesCountWithReceipt = saleIdsWithReceipt.size;
    const averageTicketCents =
      salesCountWithReceipt > 0
        ? Math.round(revenueCents / salesCountWithReceipt)
        : 0;

    const topClients: CommercialTopClientDto[] = Array.from(clientMap.values())
      .sort((a, b) => b.receivedCents - a.receivedCents)
      .map((entry) => ({
        clientId: entry.clientId,
        clientName: entry.clientName,
        receivedCents: entry.receivedCents,
        salesCount: entry.saleIds.size,
        shareBps:
          revenueCents > 0
            ? Math.round((entry.receivedCents / revenueCents) * 10_000)
            : 0,
      }));

    const topItems: CommercialTopItemDto[] = Array.from(itemMap.values())
      .sort((a, b) => b.receivedCents - a.receivedCents)
      .map((entry) => ({
        catalogItemId: entry.catalogItemId,
        name: entry.name,
        itemType: entry.itemType,
        receivedCents: entry.receivedCents,
        quantitySold: entry.quantitySold,
        salesCount: entry.saleIds.size,
        shareBps:
          revenueCents > 0
            ? Math.round((entry.receivedCents / revenueCents) * 10_000)
            : 0,
      }));

    return {
      revenueCents,
      cashSalesRevenueCents,
      amortizationsRevenueCents,
      expensesCents,
      netProfitCents,
      salesCountWithReceipt,
      averageTicketCents,
      topClients,
      topItems,
    };
  }

  function buildOverviewResponse(
    targetMonth: string,
    evolutionMonths: 6 | 12,
  ): CommercialOverviewResponse {
    const previousMonth = addMonthsToYearMonth(targetMonth, -1);

    if (scenario === 'empty') {
      const evolution: CommercialEvolutionPointDto[] = [];
      for (let i = evolutionMonths - 1; i >= 0; i -= 1) {
        evolution.push({
          month: addMonthsToYearMonth(targetMonth, -i),
          revenueCents: 0,
          expensesCents: 0,
          netProfitCents: 0,
          salesCount: 0,
        });
      }
      return {
        month: targetMonth,
        previousMonth,
        summary: {
          revenueCents: 0,
          cashSalesRevenueCents: 0,
          amortizationsRevenueCents: 0,
          manualBusinessIncomeCents: 0,
          expensesCents: 0,
          netProfitCents: 0,
          commercialShareBps: null,
          totalConsolidatedIncomeCents: 0,
          averageTicketCents: 0,
          salesCountWithReceipt: 0,
          comparisonVsPrevious: {
            revenueChangeBps: null,
            netProfitChangeBps: null,
            salesCountChangeBps: null,
          },
        },
        fiadoSummary: {
          openTotalCents: 0,
          openCount: 0,
          overdueTotalCents: 0,
          overdueCount: 0,
          upcomingTotalCents: 0,
          upcomingCount: 0,
        },
        topClients: [],
        topItems: [],
        evolution,
      };
    }

    const curr = computeMonthRevenueDetails(targetMonth);
    const prev = computeMonthRevenueDetails(previousMonth);

    const totalConsolidatedIncomeCents =
      curr.revenueCents + (personalIncomeByMonth[targetMonth] ?? 0);

    let openTotalCents = 0;
    let openCount = 0;
    let overdueTotalCents = 0;
    let overdueCount = 0;
    let upcomingTotalCents = 0;
    let upcomingCount = 0;

    for (const sale of sales) {
      if (sale.remainingAmountCents > 0) {
        openTotalCents += sale.remainingAmountCents;
        openCount += 1;
        if (sale.isOverdue) {
          overdueTotalCents += sale.remainingAmountCents;
          overdueCount += 1;
        } else {
          upcomingTotalCents += sale.remainingAmountCents;
          upcomingCount += 1;
        }
      }
    }

    const evolution: CommercialEvolutionPointDto[] = [];
    for (let i = evolutionMonths - 1; i >= 0; i -= 1) {
      const m = addMonthsToYearMonth(targetMonth, -i);
      const stats = computeMonthRevenueDetails(m);
      evolution.push({
        month: m,
        revenueCents: stats.revenueCents,
        expensesCents: stats.expensesCents,
        netProfitCents: stats.netProfitCents,
        salesCount: stats.salesCountWithReceipt,
      });
    }

    return {
      month: targetMonth,
      previousMonth,
      summary: {
        revenueCents: curr.revenueCents,
        cashSalesRevenueCents: curr.cashSalesRevenueCents,
        amortizationsRevenueCents: curr.amortizationsRevenueCents,
        manualBusinessIncomeCents: 0,
        expensesCents: curr.expensesCents,
        netProfitCents: curr.netProfitCents,
        commercialShareBps: calculateCommercialShareBps(
          curr.revenueCents,
          totalConsolidatedIncomeCents,
        ),
        totalConsolidatedIncomeCents,
        averageTicketCents: curr.averageTicketCents,
        salesCountWithReceipt: curr.salesCountWithReceipt,
        comparisonVsPrevious: {
          revenueChangeBps: calculatePeriodComparisonBps(
            curr.revenueCents,
            prev.revenueCents,
          ),
          netProfitChangeBps: calculatePeriodComparisonBps(
            curr.netProfitCents,
            prev.netProfitCents,
          ),
          salesCountChangeBps: calculatePeriodComparisonBps(
            curr.salesCountWithReceipt,
            prev.salesCountWithReceipt,
          ),
        },
      },
      fiadoSummary: {
        openTotalCents,
        openCount,
        overdueTotalCents,
        overdueCount,
        upcomingTotalCents,
        upcomingCount,
      },
      topClients: curr.topClients,
      topItems: curr.topItems,
      evolution,
    };
  }

  function buildTransactionsForExtract(targetMonth: string): TransactionDto[] {
    const items: TransactionDto[] = [];
    for (const sale of sales) {
      if (sale.paymentMode === 'cash' && sale.saleDate.slice(0, 7) === targetMonth) {
        items.push({
          id: sale.id,
          kind: 'income',
          direction: 'in',
          scope: 'business',
          status: 'paid',
          description: `Venda · ${sale.clientName}`,
          amountCents: sale.totalAmountCents,
          dueDate: sale.saleDate,
          paidDate: sale.saleDate,
          paidAt: `${sale.saleDate}T15:00:00.000Z`,
          effectiveDate: sale.saleDate,
          accountId: sale.accountId,
          categoryId: null,
          creditCardId: null,
          invoiceId: null,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          recurrenceId: null,
          reservedAmountCents: 0,
          coverageStatus: 'unreserved',
          notes: sale.notes,
          version: 1,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      if (sale.paymentMode === 'credit_fiado') {
        for (const amort of sale.amortizations) {
          if (amort.paidDate.slice(0, 7) === targetMonth) {
            items.push({
              id: amort.id,
              kind: 'income',
              direction: 'in',
              scope: 'business',
              status: 'paid',
              description: `Amortização fiado · ${sale.clientName}`,
              amountCents: amort.amountCents,
              dueDate: amort.paidDate,
              paidDate: amort.paidDate,
              paidAt: amort.paidAt,
              effectiveDate: amort.paidDate,
              accountId: amort.accountId,
              categoryId: null,
              creditCardId: null,
              invoiceId: null,
              transferGroupId: null,
              installmentGroupId: null,
              installmentNumber: null,
              installmentTotal: null,
              recurrenceId: null,
              reservedAmountCents: 0,
              coverageStatus: 'unreserved',
              notes: amort.notes,
              version: 1,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
      }
    }
    return items;
  }

  // ---- Rotas auxiliares (Contas, Categorias, Cartões, Extrato) ----
  await page.route('**/api/v1/accounts', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accounts }),
    });
  });

  await page.route('**/api/v1/categories**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categories: [] }),
    });
  });

  await page.route('**/api/v1/cards**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ cards: [] }),
    });
  });

  await page.route('**/api/v1/transactions**', async (route) => {
    const reqUrl = new URL(route.request().url());
    const monthParam = reqUrl.searchParams.get('month') ?? currentMonth;
    const txItems = buildTransactionsForExtract(monthParam);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        transactions: txItems,
        nextCursor: null,
      }),
    });
  });

  // ---- Overview Comercial ----
  await page.route('**/api/v1/commercial/overview**', async (route) => {
    if (scenario === 'error') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Falha simulada ao carregar Raio-X comercial.',
          },
        }),
      });
      return;
    }

    const reqUrl = new URL(route.request().url());
    const monthParam = reqUrl.searchParams.get('month') ?? currentMonth;
    const evoParam = reqUrl.searchParams.get('evolutionMonths') === '12' ? 12 : 6;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildOverviewResponse(monthParam, evoParam)),
    });
  });

  // ---- Catálogo ----
  await page.route('**/api/v1/commercial/catalog**', async (route) => {
    const req = route.request();
    const method = req.method();
    const reqUrl = new URL(req.url());
    const pathname = reqUrl.pathname;

    if (scenario === 'error' && method === 'GET') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Falha simulada no catálogo.' },
        }),
      });
      return;
    }

    if (method === 'GET') {
      const includeInactive = reqUrl.searchParams.get('includeInactive') === 'true';
      const itemType = reqUrl.searchParams.get('itemType') ?? 'all';
      const list =
        scenario === 'empty'
          ? []
          : catalogItems.filter((item) => {
              if (!includeInactive && !item.active) return false;
              if (itemType !== 'all' && item.itemType !== itemType) return false;
              return true;
            });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: list }),
      });
      return;
    }

    const body = req.postDataJSON() as Record<string, unknown> | null;
    mutations.push({
      method,
      pathname,
      body,
      idempotencyKey: req.headers()['idempotency-key'] ?? null,
    });

    if (method === 'POST') {
      seq += 1;
      const created: CatalogItemDto = {
        id: makeUuid('22222222', seq),
        name: String(body?.name ?? ''),
        itemType: (body?.itemType as 'service' | 'product') ?? 'service',
        defaultPriceCents: Number(body?.defaultPriceCents ?? 0),
        active: body?.active !== false,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      catalogItems.unshift(created);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ item: created }),
      });
      return;
    }

    const idMatch = pathname.match(/\/catalog\/([^/]+)$/);
    const itemId = idMatch?.[1];
    const index = catalogItems.findIndex((item) => item.id === itemId);
    if (index === -1) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Item não encontrado.' } }),
      });
      return;
    }

    if (method === 'PATCH') {
      const current = catalogItems[index]!;
      const updated: CatalogItemDto = {
        ...current,
        name: body?.name !== undefined ? String(body.name) : current.name,
        itemType:
          body?.itemType !== undefined
            ? (body.itemType as 'service' | 'product')
            : current.itemType,
        defaultPriceCents:
          body?.defaultPriceCents !== undefined
            ? Number(body.defaultPriceCents)
            : current.defaultPriceCents,
        active: body?.active !== undefined ? Boolean(body.active) : current.active,
        version: current.version + 1,
        updatedAt: nowIso,
      };
      catalogItems[index] = updated;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ item: updated }),
      });
      return;
    }

    if (method === 'DELETE') {
      const current = catalogItems[index]!;
      catalogItems[index] = {
        ...current,
        active: false,
        version: current.version + 1,
        updatedAt: nowIso,
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deletedId: current.id, deactivated: true }),
      });
      return;
    }

    await route.continue();
  });

  // ---- Clientes ----
  await page.route('**/api/v1/commercial/clients**', async (route) => {
    const req = route.request();
    const method = req.method();
    const reqUrl = new URL(req.url());
    const pathname = reqUrl.pathname;

    if (scenario === 'error' && method === 'GET') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Falha simulada ao carregar clientes.' },
        }),
      });
      return;
    }

    const detailMatch = pathname.match(/\/clients\/([^/]+)$/);

    if (method === 'GET' && !detailMatch) {
      const includeArchived = reqUrl.searchParams.get('includeArchived') === 'true';
      const list =
        scenario === 'empty'
          ? []
          : clients
              .filter((c) => includeArchived || !c.archivedAt)
              .map(buildClientSummary);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ clients: list }),
      });
      return;
    }

    if (method === 'GET' && detailMatch) {
      const clientId = detailMatch[1];
      const found = clients.find((c) => c.id === clientId);
      if (!found) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Cliente não encontrado.' } }),
        });
        return;
      }
      const clientSales = sales.filter((s) => s.clientId === found.id);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          client: buildClientSummary(found),
          sales: clientSales,
        }),
      });
      return;
    }

    const body = req.postDataJSON() as Record<string, unknown> | null;
    mutations.push({
      method,
      pathname,
      body,
      idempotencyKey: req.headers()['idempotency-key'] ?? null,
    });

    if (method === 'POST') {
      seq += 1;
      const created: InternalClient = {
        id: makeUuid('33333333', seq),
        name: String(body?.name ?? ''),
        phone: body?.phone ? String(body.phone) : null,
        notes: body?.notes ? String(body.notes) : null,
        archivedAt: null,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      clients.unshift(created);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ client: buildClientSummary(created) }),
      });
      return;
    }

    if (detailMatch) {
      const clientId = detailMatch[1];
      const index = clients.findIndex((c) => c.id === clientId);
      if (index === -1) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Cliente não encontrado.' } }),
        });
        return;
      }

      if (method === 'PATCH') {
        const current = clients[index]!;
        const updated: InternalClient = {
          ...current,
          name: body?.name !== undefined ? String(body.name) : current.name,
          phone:
            body?.phone !== undefined
              ? (body.phone as string | null)
              : current.phone,
          notes:
            body?.notes !== undefined
              ? (body.notes as string | null)
              : current.notes,
          archivedAt:
            body?.archived === true
              ? nowIso
              : body?.archived === false
                ? null
                : current.archivedAt,
          version: current.version + 1,
          updatedAt: nowIso,
        };
        clients[index] = updated;
        for (let i = 0; i < sales.length; i += 1) {
          if (sales[i]!.clientId === updated.id) {
            sales[i] = { ...sales[i]!, clientName: updated.name };
          }
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ client: buildClientSummary(updated) }),
        });
        return;
      }

      if (method === 'DELETE') {
        const current = clients[index]!;
        clients[index] = {
          ...current,
          archivedAt: nowIso,
          version: current.version + 1,
          updatedAt: nowIso,
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ deletedId: current.id, archived: true }),
        });
        return;
      }
    }

    await route.continue();
  });

  // ---- Vendas e Amortizações ----
  await page.route('**/api/v1/commercial/sales**', async (route) => {
    const req = route.request();
    const method = req.method();
    const reqUrl = new URL(req.url());
    const pathname = reqUrl.pathname;

    if (scenario === 'error' && method === 'GET') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Falha simulada ao carregar vendas.' },
        }),
      });
      return;
    }

    // DELETE /api/v1/commercial/sales/:saleId/amortizations/:amortId
    const amortDeleteMatch = pathname.match(
      /\/sales\/([^/]+)\/amortizations\/([^/]+)$/,
    );
    if (amortDeleteMatch && method === 'DELETE') {
      const [, saleId, amortId] = amortDeleteMatch;
      mutations.push({
        method,
        pathname,
        body: null,
        idempotencyKey: req.headers()['idempotency-key'] ?? null,
      });

      const idx = sales.findIndex((s) => s.id === saleId);
      if (idx === -1) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Venda não encontrada.' } }),
        });
        return;
      }
      const current = sales[idx]!;
      const updated = recomputeSaleDerived({
        ...current,
        amortizations: current.amortizations.filter((a) => a.id !== amortId),
        version: current.version + 1,
        updatedAt: nowIso,
      });
      sales[idx] = updated;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          deletedAmortizationId: amortId,
          sale: updated,
        }),
      });
      return;
    }

    // POST /api/v1/commercial/sales/:saleId/amortizations
    const amortCreateMatch = pathname.match(/\/sales\/([^/]+)\/amortizations$/);
    if (amortCreateMatch && method === 'POST') {
      const saleId = amortCreateMatch[1]!;
      const body = req.postDataJSON() as Record<string, unknown>;
      mutations.push({
        method,
        pathname,
        body,
        idempotencyKey: req.headers()['idempotency-key'] ?? null,
      });

      const idx = sales.findIndex((s) => s.id === saleId);
      if (idx === -1) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Venda não encontrada.' } }),
        });
        return;
      }
      const current = sales[idx]!;
      const amountCents = Number(body.amountCents ?? 0);
      if (amountCents <= 0 || amountCents > current.remainingAmountCents) {
        await route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'AMORTIZATION_EXCEEDS_REMAINING',
              message: 'Valor da amortização excede o saldo em aberto.',
            },
          }),
        });
        return;
      }

      seq += 1;
      const accountId = String(body.accountId ?? SLICE5_IDS.accItau);
      const acc = accounts.find((a) => a.id === accountId);
      const paidDate = String(body.paidDate ?? today);
      const createdAmort: SaleAmortizationDto = {
        id: makeUuid('55555555', seq),
        saleId: current.id,
        accountId,
        accountName: acc?.name ?? 'Itaú Conta',
        amountCents,
        paidDate,
        paidAt: `${paidDate}T15:00:00.000Z`,
        notes: body.notes ? String(body.notes) : null,
        createdAt: nowIso,
      };
      const updated = recomputeSaleDerived({
        ...current,
        amortizations: [...current.amortizations, createdAmort],
        version: current.version + 1,
        updatedAt: nowIso,
      });
      sales[idx] = updated;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ sale: updated, amortization: createdAmort }),
      });
      return;
    }

    const saleIdMatch = pathname.match(/\/sales\/([^/]+)$/);

    if (method === 'GET' && !saleIdMatch) {
      const monthParam = reqUrl.searchParams.get('month');
      const statusParam = reqUrl.searchParams.get('status') ?? 'all';
      const paymentModeParam = reqUrl.searchParams.get('paymentMode') ?? 'all';
      const list =
        scenario === 'empty'
          ? []
          : sales.filter((sale) => {
              if (monthParam && sale.saleDate.slice(0, 7) !== monthParam) {
                return false;
              }
              if (statusParam === 'open' && sale.remainingAmountCents === 0) {
                return false;
              }
              if (statusParam === 'paid' && sale.status !== 'paid') {
                return false;
              }
              if (
                paymentModeParam !== 'all' &&
                sale.paymentMode !== paymentModeParam
              ) {
                return false;
              }
              return true;
            });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sales: list }),
      });
      return;
    }

    if (method === 'GET' && saleIdMatch) {
      const found = sales.find((s) => s.id === saleIdMatch[1]);
      if (!found) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Venda não encontrada.' } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sale: found }),
      });
      return;
    }

    const body = req.postDataJSON() as Record<string, unknown> | null;
    mutations.push({
      method,
      pathname,
      body,
      idempotencyKey: req.headers()['idempotency-key'] ?? null,
    });

    if (method === 'POST') {
      seq += 1;
      const clientId = String(body?.clientId ?? '');
      const client = clients.find((c) => c.id === clientId);
      const paymentMode =
        (body?.paymentMode as 'cash' | 'credit_fiado') ?? 'cash';
      const saleDate = String(body?.saleDate ?? today);
      const dueDate =
        paymentMode === 'credit_fiado'
          ? String(body?.dueDate ?? addDaysToIsoDate(today, 15))
          : null;
      const accountId = body?.accountId ? String(body.accountId) : null;
      const acc = accounts.find((a) => a.id === accountId);
      const rawItems = (body?.items as Array<Record<string, unknown>>) ?? [];
      const items: SaleItemDto[] = rawItems.map((raw) => {
        seq += 1;
        const qty = Number(raw.quantity ?? 1);
        const unitPrice = Number(raw.unitPriceCents ?? 0);
        return {
          id: makeUuid('66666666', seq),
          catalogItemId: raw.catalogItemId ? String(raw.catalogItemId) : null,
          itemNameSnapshot: String(raw.itemName ?? 'Item'),
          itemTypeSnapshot: (raw.itemType as 'service' | 'product') ?? 'service',
          quantity: qty,
          unitPriceCents: unitPrice,
          lineTotalCents: qty * unitPrice,
        };
      });

      const initialPaymentCents = Number(body?.initialPaymentCents ?? 0);
      const saleId = makeUuid('44444444', seq);
      const amortizations: SaleAmortizationDto[] = [];
      if (paymentMode === 'credit_fiado' && initialPaymentCents > 0) {
        seq += 1;
        amortizations.push({
          id: makeUuid('55555555', seq),
          saleId,
          accountId: accountId ?? SLICE5_IDS.accItau,
          accountName: acc?.name ?? 'Itaú Conta',
          amountCents: initialPaymentCents,
          paidDate: saleDate,
          paidAt: `${saleDate}T15:00:00.000Z`,
          notes: 'Entrada inicial',
          createdAt: nowIso,
        });
      }

      const created = recomputeSaleDerived({
        id: saleId,
        clientId,
        clientName: client?.name ?? 'Cliente',
        paymentMode,
        status: 'pending',
        saleDate,
        dueDate,
        totalAmountCents: 1,
        paidAmountCents: 0,
        remainingAmountCents: 0,
        isOverdue: false,
        accountId,
        accountName: acc?.name ?? null,
        categoryId: null,
        notes: body?.notes ? String(body.notes) : null,
        items,
        amortizations,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      sales.unshift(created);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ sale: created }),
      });
      return;
    }

    if (saleIdMatch && method === 'PATCH') {
      const idx = sales.findIndex((s) => s.id === saleIdMatch[1]);
      if (idx === -1) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Venda não encontrada.' } }),
        });
        return;
      }

      const current = sales[idx]!;
      let nextItems = current.items;
      if (Array.isArray(body?.items)) {
        nextItems = (body.items as Array<Record<string, unknown>>).map((raw) => {
          seq += 1;
          const qty = Number(raw.quantity ?? 1);
          const unitPrice = Number(raw.unitPriceCents ?? 0);
          return {
            id: makeUuid('66666666', seq),
            catalogItemId: raw.catalogItemId ? String(raw.catalogItemId) : null,
            itemNameSnapshot: String(raw.itemName ?? 'Item'),
            itemTypeSnapshot:
              (raw.itemType as 'service' | 'product') ?? 'service',
            quantity: qty,
            unitPriceCents: unitPrice,
            lineTotalCents: qty * unitPrice,
          };
        });
      }

      const nextTotal = nextItems.reduce((sum, i) => sum + i.lineTotalCents, 0);
      if (
        current.paymentMode === 'credit_fiado' &&
        nextTotal < current.paidAmountCents
      ) {
        await route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'SALE_TOTAL_BELOW_PAID',
              message:
                'O novo total da venda não pode ser menor que o valor já amortizado.',
            },
          }),
        });
        return;
      }

      const nextClientId = body?.clientId ? String(body.clientId) : current.clientId;
      const nextAccId =
        body?.accountId !== undefined
          ? (body.accountId as string | null)
          : current.accountId;
      const nextAcc = accounts.find((a) => a.id === nextAccId);

      const updated = recomputeSaleDerived({
        ...current,
        clientId: nextClientId,
        saleDate: body?.saleDate ? String(body.saleDate) : current.saleDate,
        dueDate:
          body?.dueDate !== undefined
            ? (body.dueDate as string | null)
            : current.dueDate,
        accountId: nextAccId,
        accountName: nextAcc?.name ?? current.accountName,
        notes:
          body?.notes !== undefined
            ? (body.notes as string | null)
            : current.notes,
        items: nextItems,
        version: current.version + 1,
        updatedAt: nowIso,
      });

      sales[idx] = updated;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sale: updated }),
      });
      return;
    }

    if (saleIdMatch && method === 'DELETE') {
      const idx = sales.findIndex((s) => s.id === saleIdMatch[1]);
      if (idx === -1) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Venda não encontrada.' } }),
        });
        return;
      }
      const removed = sales.splice(idx, 1)[0]!;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deletedId: removed.id }),
      });
      return;
    }

    await route.continue();
  });

  return {
    getMutations: () => [...mutations],
    setScenario: (next) => {
      scenario = next;
    },
    getCurrentMonth: () => currentMonth,
    getSales: () => [...sales],
  };
}
