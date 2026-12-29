import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import {
  buildInvoiceCycleDates,
  calculateInvoiceFinancials,
  isCardVisualTheme,
  resolveCardVisualTheme,
  type CardVisualTheme,
  type InvoicePaymentType,
} from '../../../src/domain/cards';
import type {
  CreditCardSummaryDto,
  InvoiceDetailResponseDto,
  InvoicePaymentDto,
  InvoiceSummaryDto,
} from '../../../src/domain/contracts/cards';
import type { CategoryDto } from '../../../src/domain/contracts/categories';
import type {
  DashboardResponseDto,
  WalletCardSummaryDto,
} from '../../../src/domain/contracts/dashboard';
import type { TransactionDto } from '../../../src/domain/contracts/transactions';
import type {
  AccountSummaryDto,
  ReservationDto,
} from '../../../src/domain/contracts/wallet';
import {
  addDaysToIsoDate,
  addMonthsToYearMonth,
  getTodayInSaoPaulo,
} from '../../../src/domain/date';
import { splitInstallmentsCents } from '../../../src/domain/ledger';
import { mockAuthenticatedSession, type MockUserProfile } from './auth-mock';

export const SLICE3_IDS = {
  operationalAccount: '11111111-3333-4111-8111-111111111111',
  billsPocket: '22222222-3333-4222-8222-222222222222',
  catFood: '33333333-3333-4333-8333-333333333331',
  catElectronics: '33333333-3333-4333-8333-333333333332',
  catHealth: '33333333-3333-4333-8333-333333333333',
  cardNubank: '66666666-3333-4666-8666-666666666661',
  cardItauBlack: '66666666-3333-4666-8666-666666666662',
  cardInter: '66666666-3333-4666-8666-666666666663',
  invNubankCurrent: '77777777-3333-4777-8777-777777777771',
  invItauCurrent: '77777777-3333-4777-8777-777777777772',
  invInterCurrent: '77777777-3333-4777-8777-777777777773',
  txSupermercado: '88888888-3333-4888-8888-888888888881',
  txFarmacia: '88888888-3333-4888-8888-888888888882',
  txRestaurante: '88888888-3333-4888-8888-888888888883',
  txAssinaturaItau: '88888888-3333-4888-8888-888888888884',
} as const;

export type CardsMockScenario = 'normal' | 'empty' | 'error';

export interface RecordedSlice3Mutation {
  method: string;
  pathname: string;
  body: Record<string, unknown> | null;
  idempotencyKey: string | null;
}

export interface Slice3MockOptions {
  scenario?: CardsMockScenario;
  user?: Partial<MockUserProfile>;
  paymentDelayMs?: number;
}

export interface Slice3MockController {
  getMutations: () => RecordedSlice3Mutation[];
  setScenario: (next: CardsMockScenario) => void;
  getCurrentMonth: () => string;
}

interface InternalCardState {
  id: string;
  name: string;
  limitCents: number;
  closingDay: number;
  dueDay: number;
  defaultAccountId: string | null;
  visualTheme: CardVisualTheme | null;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface InternalInvoiceState {
  id: string;
  creditCardId: string;
  billingMonth: string;
  closingDate: string;
  dueDate: string;
  version: number;
}

function makeUuid(prefix: string, seq: number): string {
  const padded = String(seq).padStart(12, '0');
  return `${prefix}-3333-4333-8333-${padded}`;
}

export async function assertStrictSlice3A11y(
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

export async function mockSlice3CardsApi(
  page: Page,
  options: Slice3MockOptions = {},
): Promise<Slice3MockController> {
  await mockAuthenticatedSession(page, {
    businessModeEnabled: true,
    ...options.user,
  });

  const referenceDate = getTodayInSaoPaulo();
  const currentMonth = referenceDate.slice(0, 7);
  let scenario: CardsMockScenario = options.scenario ?? 'normal';
  const mutations: RecordedSlice3Mutation[] = [];
  let seq = 100;

  const accounts: AccountSummaryDto[] = [
    {
      id: SLICE3_IDS.operationalAccount,
      name: 'Itaú Conta',
      role: 'operational',
      initialBalanceCents: 800_000,
      currentBalanceCents: 800_000,
      reservedTotalCents: 0,
      freeBalanceCents: 800_000,
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
      totalYieldCents: 0,
      averageMonthlyContributionCents: 0,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.billsPocket,
      name: 'Caixinha de Contas',
      role: 'bills_pocket',
      initialBalanceCents: 400_000,
      currentBalanceCents: 400_000,
      reservedTotalCents: 0,
      freeBalanceCents: 400_000,
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
      totalYieldCents: 0,
      averageMonthlyContributionCents: 0,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  const categories: CategoryDto[] = [
    {
      id: SLICE3_IDS.catFood,
      name: 'Alimentação',
      type: 'expense',
      scope: 'personal',
      colorToken: 'neutral',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.catElectronics,
      name: 'Eletrônicos',
      type: 'expense',
      scope: 'personal',
      colorToken: 'neutral',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.catHealth,
      name: 'Saúde',
      type: 'expense',
      scope: 'personal',
      colorToken: 'neutral',
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  // 3 cartões ordenados por próximo vencimento (BR-013):
  // 1. Nubank Ultravioleta (vence dia 5) -> em destaque na base da pilha
  // 2. Itaú Black (vence dia 12) -> recolhido acima
  // 3. Inter Gold (vence dia 20) -> recolhido acima
  const cards: InternalCardState[] = [
    {
      id: SLICE3_IDS.cardNubank,
      name: 'Nubank Ultravioleta',
      limitCents: 1_000_000,
      closingDay: 28,
      dueDay: 5,
      defaultAccountId: SLICE3_IDS.operationalAccount,
      visualTheme: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.cardItauBlack,
      name: 'Itaú Black',
      limitCents: 1_500_000,
      closingDay: 5,
      dueDay: 12,
      defaultAccountId: SLICE3_IDS.operationalAccount,
      visualTheme: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.cardInter,
      name: 'Inter Gold',
      limitCents: 500_000,
      closingDay: 13,
      dueDay: 20,
      defaultAccountId: SLICE3_IDS.operationalAccount,
      visualTheme: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  const nubankDates = buildInvoiceCycleDates(currentMonth, 28, 5);
  const itauDates = buildInvoiceCycleDates(currentMonth, 5, 12);
  const interDates = buildInvoiceCycleDates(currentMonth, 13, 20);

  const invoices: InternalInvoiceState[] = [
    {
      id: SLICE3_IDS.invNubankCurrent,
      creditCardId: SLICE3_IDS.cardNubank,
      billingMonth: currentMonth,
      closingDate: nubankDates.closingDate,
      dueDate: nubankDates.dueDate,
      version: 1,
    },
    {
      id: SLICE3_IDS.invItauCurrent,
      creditCardId: SLICE3_IDS.cardItauBlack,
      billingMonth: currentMonth,
      closingDate: itauDates.closingDate,
      dueDate: itauDates.dueDate,
      version: 1,
    },
    {
      id: SLICE3_IDS.invInterCurrent,
      creditCardId: SLICE3_IDS.cardInter,
      billingMonth: currentMonth,
      closingDate: interDates.closingDate,
      dueDate: interDates.dueDate,
      version: 1,
    },
  ];

  // Itens da fatura atual do Nubank: R$ 500,00 (300 + 120 + 80)
  const invoiceItems: TransactionDto[] = [
    {
      id: SLICE3_IDS.txSupermercado,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 30_000,
      description: 'Supermercado Central',
      notes: null,
      dueDate: `${currentMonth}-02`,
      paidDate: null,
      paidAt: null,
      effectiveDate: `${currentMonth}-02`,
      accountId: null,
      creditCardId: SLICE3_IDS.cardNubank,
      invoiceId: SLICE3_IDS.invNubankCurrent,
      invoicePaymentId: null,
      categoryId: SLICE3_IDS.catFood,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: '2026-12-02T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.txFarmacia,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 12_000,
      description: 'Farmácia Vida',
      notes: null,
      dueDate: `${currentMonth}-03`,
      paidDate: null,
      paidAt: null,
      effectiveDate: `${currentMonth}-03`,
      accountId: null,
      creditCardId: SLICE3_IDS.cardNubank,
      invoiceId: SLICE3_IDS.invNubankCurrent,
      invoicePaymentId: null,
      categoryId: SLICE3_IDS.catHealth,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: '2026-12-03T10:00:00.000Z',
      updatedAt: '2026-12-03T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.txRestaurante,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 8_000,
      description: 'Restaurante Sabor',
      notes: null,
      dueDate: `${currentMonth}-04`,
      paidDate: null,
      paidAt: null,
      effectiveDate: `${currentMonth}-04`,
      accountId: null,
      creditCardId: SLICE3_IDS.cardNubank,
      invoiceId: SLICE3_IDS.invNubankCurrent,
      invoicePaymentId: null,
      categoryId: SLICE3_IDS.catFood,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: '2026-12-04T10:00:00.000Z',
      updatedAt: '2026-12-04T10:00:00.000Z',
    },
    {
      id: SLICE3_IDS.txAssinaturaItau,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 24_000,
      description: 'Assinatura Cloud',
      notes: null,
      dueDate: `${currentMonth}-06`,
      paidDate: null,
      paidAt: null,
      effectiveDate: `${currentMonth}-06`,
      accountId: null,
      creditCardId: SLICE3_IDS.cardItauBlack,
      invoiceId: SLICE3_IDS.invItauCurrent,
      invoicePaymentId: null,
      categoryId: SLICE3_IDS.catElectronics,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: '2026-12-06T10:00:00.000Z',
      updatedAt: '2026-12-06T10:00:00.000Z',
    },
  ];

  const invoicePayments: InvoicePaymentDto[] = [];
  const reservations: ReservationDto[] = [];

  function findOrCreateInvoice(cardId: string, billingMonth: string): InternalInvoiceState {
    const existing = invoices.find(
      (inv) => inv.creditCardId === cardId && inv.billingMonth === billingMonth,
    );
    if (existing) {
      return existing;
    }
    const card = cards.find((c) => c.id === cardId);
    const dates = buildInvoiceCycleDates(
      billingMonth,
      card?.closingDay ?? 25,
      card?.dueDay ?? 5,
    );
    seq += 1;
    const created: InternalInvoiceState = {
      id: makeUuid('77777777', seq),
      creditCardId: cardId,
      billingMonth,
      closingDate: dates.closingDate,
      dueDate: dates.dueDate,
      version: 1,
    };
    invoices.push(created);
    return created;
  }

  function buildInvoiceSummaryDto(inv: InternalInvoiceState): InvoiceSummaryDto {
    const items = invoiceItems
      .filter((item) => item.invoiceId === inv.id)
      .filter((item): item is TransactionDto & { kind: 'expense' | 'refund' } =>
        item.kind === 'expense' || item.kind === 'refund',
      );
    const payments = invoicePayments.filter((p) => p.invoiceId === inv.id);
    const reservedCents = reservations
      .filter((r) => r.invoiceId === inv.id)
      .reduce((sum, r) => sum + r.reservedAmountCents, 0);

    const computed = calculateInvoiceFinancials({
      items,
      payments,
      reservedCents,
      closingDate: inv.closingDate,
      todayIsoDate: referenceDate,
    });

    return {
      id: inv.id,
      creditCardId: inv.creditCardId,
      billingMonth: inv.billingMonth,
      closingDate: inv.closingDate,
      dueDate: inv.dueDate,
      status: computed.status,
      grossExpensesCents: computed.grossExpensesCents,
      refundsCents: computed.refundsCents,
      netTotalCents: computed.netTotalCents,
      paidTotalCents: computed.paidTotalCents,
      remainingCents: computed.remainingCents,
      reservedCents: computed.reservedCents,
      uncoveredCents: computed.uncoveredCents,
      coverageStatus: computed.coverageStatus,
      version: inv.version,
    };
  }

  function buildCardSummaryDto(card: InternalCardState): CreditCardSummaryDto {
    const cardInvoices = invoices.filter((inv) => inv.creditCardId === card.id);
    const summaries = cardInvoices.map(buildInvoiceSummaryDto);
    const usedLimitCents = summaries.reduce((sum, s) => sum + s.remainingCents, 0);
    const currentInv =
      summaries.find((s) => s.billingMonth === currentMonth) ??
      buildInvoiceSummaryDto(findOrCreateInvoice(card.id, currentMonth));

    return {
      id: card.id,
      name: card.name,
      limitCents: card.limitCents,
      usedLimitCents,
      availableLimitCents: card.limitCents - usedLimitCents,
      closingDay: card.closingDay,
      dueDay: card.dueDay,
      defaultAccountId: card.defaultAccountId,
      visualTheme: card.visualTheme,
      resolvedVisualTheme: resolveCardVisualTheme(card.name, card.visualTheme),
      archivedAt: card.archivedAt,
      openInvoicesCount: summaries.filter((s) => s.remainingCents > 0).length,
      currentInvoice: currentInv,
      version: card.version,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
    };
  }

  function getOrderedCardSummaries(): CreditCardSummaryDto[] {
    if (scenario === 'empty') {
      return [];
    }
    return cards
      .filter((c) => c.archivedAt === null)
      .map(buildCardSummaryDto)
      .sort((a, b) => a.currentInvoice.dueDate.localeCompare(b.currentInvoice.dueDate));
  }

  function syncBillsPocketBalances() {
    const pocket = accounts.find((a) => a.id === SLICE3_IDS.billsPocket);
    if (!pocket) return;
    const totalReserved = reservations
      .filter((r) => r.billsPocketAccountId === pocket.id)
      .reduce((sum, r) => sum + r.reservedAmountCents, 0);
    pocket.reservedTotalCents = totalReserved;
    pocket.freeBalanceCents = Math.max(0, pocket.currentBalanceCents - totalReserved);
  }

  function buildDashboardPayload(): DashboardResponseDto {
    const orderedCards = getOrderedCardSummaries();
    const walletCards: WalletCardSummaryDto[] = orderedCards.map((card) => ({
      cardId: card.id,
      name: card.name,
      visualTheme: card.visualTheme,
      resolvedVisualTheme: card.resolvedVisualTheme,
      currentInvoiceCents: card.currentInvoice.remainingCents,
      closingDate: card.currentInvoice.closingDate,
      dueDate: card.currentInvoice.dueDate,
      usedLimitCents: card.usedLimitCents,
      availableLimitCents: card.availableLimitCents,
      limitCents: card.limitCents,
      invoiceStatus: card.currentInvoice.status,
      reservedCents: card.currentInvoice.reservedCents,
      coverageStatus: card.currentInvoice.coverageStatus,
    }));

    const firstCard = orderedCards[0];

    return {
      month: currentMonth,
      scope: 'all',
      evolutionMonths: 6,
      referenceDate,
      todayPendingCard: {
        count: 0,
        overdueCount: 0,
        items: [],
      },
      freeToSpend: {
        freeCents: 620_000,
        deficitCents: 0,
        bottleneckDate: addDaysToIsoDate(referenceDate, 10),
        operationalTotalCents: 800_000,
        upcomingUncoveredCents: 180_000,
        curve60d: [
          { date: referenceDate, balanceCents: 800_000 },
          { date: addDaysToIsoDate(referenceDate, 10), balanceCents: 620_000 },
          { date: addDaysToIsoDate(referenceDate, 60), balanceCents: 750_000 },
        ],
      },
      monthlySummary: {
        consolidated: {
          incomeCents: 900_000,
          expenseCents: 350_000,
          balanceCents: 550_000,
          savingsRateBps: 6111,
        },
        planned: {
          incomeCents: 900_000,
          expenseCents: 400_000,
          balanceCents: 500_000,
        },
      },
      categoriesBreakdown: {
        expenses: [
          {
            categoryId: SLICE3_IDS.catFood,
            name: 'Alimentação',
            colorToken: 'neutral',
            consolidatedCents: 200_000,
            plannedTotalCents: 230_000,
            shareBps: 5750,
          },
        ],
        incomes: [],
      },
      evolution: [
        {
          month: addMonthsToYearMonth(currentMonth, -5),
          incomeCents: 800_000,
          expenseCents: 420_000,
          balanceCents: 380_000,
        },
        {
          month: addMonthsToYearMonth(currentMonth, -4),
          incomeCents: 820_000,
          expenseCents: 410_000,
          balanceCents: 410_000,
        },
        {
          month: addMonthsToYearMonth(currentMonth, -3),
          incomeCents: 840_000,
          expenseCents: 390_000,
          balanceCents: 450_000,
        },
        {
          month: addMonthsToYearMonth(currentMonth, -2),
          incomeCents: 860_000,
          expenseCents: 400_000,
          balanceCents: 460_000,
        },
        {
          month: addMonthsToYearMonth(currentMonth, -1),
          incomeCents: 880_000,
          expenseCents: 370_000,
          balanceCents: 510_000,
        },
        {
          month: currentMonth,
          incomeCents: 900_000,
          expenseCents: 350_000,
          balanceCents: 550_000,
        },
      ],
      walletCards,
      radar: firstCard
        ? [
            {
              id: firstCard.currentInvoice.id ?? SLICE3_IDS.invNubankCurrent,
              itemType: 'invoice',
              kind: 'expense',
              scope: 'personal',
              description: `Fatura ${firstCard.name}`,
              amountCents: firstCard.currentInvoice.remainingCents,
              dueDate: firstCard.currentInvoice.dueDate,
              isOverdue: false,
              accountId: firstCard.defaultAccountId,
              accountName: firstCard.name,
              categoryId: null,
              categoryName: null,
              coverageStatus: firstCard.currentInvoice.coverageStatus,
              reservedCents: firstCard.currentInvoice.reservedCents,
              uncoveredCents: firstCard.currentInvoice.uncoveredCents,
              version: firstCard.currentInvoice.version ?? 1,
            },
          ]
        : [],
    };
  }

  // ---- Rotas Mockadas ----

  await page.route('**/api/v1/accounts', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    syncBillsPocketBalances();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accounts }),
    });
  });

  await page.route('**/api/v1/categories', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categories }),
    });
  });

  await page.route('**/api/v1/dashboard*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildDashboardPayload()),
    });
  });

  await page.route('**/api/v1/cards', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      if (scenario === 'error') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Falha temporária ao carregar cartões.',
              stateMutated: false,
            },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ cards: getOrderedCardSummaries() }),
      });
      return;
    }

    if (method === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
      mutations.push({ method, pathname: '/api/v1/cards', body, idempotencyKey });

      seq += 1;
      const newCard: InternalCardState = {
        id: makeUuid('66666666', seq),
        name: String(body.name ?? 'Novo Cartão'),
        limitCents: Number(body.limitCents ?? 0),
        closingDay: Number(body.closingDay ?? 25),
        dueDay: Number(body.dueDay ?? 5),
        defaultAccountId:
          typeof body.defaultAccountId === 'string' ? body.defaultAccountId : null,
        visualTheme: isCardVisualTheme(body.visualTheme) ? body.visualTheme : null,
        archivedAt: null,
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      cards.push(newCard);
      findOrCreateInvoice(newCard.id, currentMonth);
      if (scenario === 'empty') {
        scenario = 'normal';
      }

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ card: buildCardSummaryDto(newCard) }),
      });
      return;
    }

    await route.fallback();
  });

  await page.route('**/api/v1/cards/*/invoices*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    const url = new URL(route.request().url());
    const match = url.pathname.match(/\/api\/v1\/cards\/([^/]+)\/invoices$/);
    const cardId = match?.[1] ?? '';
    const monthFilter = url.searchParams.get('month');

    const cardInvs = invoices
      .filter((inv) => inv.creditCardId === cardId)
      .filter((inv) => (!monthFilter ? true : inv.billingMonth === monthFilter))
      .map(buildInvoiceSummaryDto);

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ invoices: cardInvs }),
    });
  });

  await page.route('**/api/v1/cards/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/invoices')) {
      await route.fallback();
      return;
    }
    const method = route.request().method();
    const match = url.pathname.match(/\/api\/v1\/cards\/([^/]+)$/);
    const cardId = match?.[1] ?? '';
    const card = cards.find((c) => c.id === cardId);

    if (!card) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Cartão não encontrado.', stateMutated: false },
        }),
      });
      return;
    }

    if (method === 'PATCH') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
      mutations.push({ method, pathname: url.pathname, body, idempotencyKey });

      if (typeof body.name === 'string') card.name = body.name;
      if (typeof body.limitCents === 'number') card.limitCents = body.limitCents;
      if (typeof body.closingDay === 'number') card.closingDay = body.closingDay;
      if (typeof body.dueDay === 'number') card.dueDay = body.dueDay;
      if (typeof body.defaultAccountId === 'string' || body.defaultAccountId === null) {
        card.defaultAccountId = body.defaultAccountId;
      }
      if (body.visualTheme === null || isCardVisualTheme(body.visualTheme)) {
        card.visualTheme = body.visualTheme;
      }
      card.version += 1;
      card.updatedAt = new Date().toISOString();

      // BR-008: alterar closingDay/dueDay preserva 100% das faturas e compras já persistidas!
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ card: buildCardSummaryDto(card) }),
      });
      return;
    }

    if (method === 'DELETE') {
      const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
      mutations.push({ method, pathname: url.pathname, body: null, idempotencyKey });
      card.archivedAt = new Date().toISOString();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ archived: true }),
      });
      return;
    }

    await route.fallback();
  });

  await page.route('**/api/v1/invoices/*/payments', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    if (options.paymentDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, options.paymentDelayMs));
    }

    const url = new URL(route.request().url());
    const match = url.pathname.match(/\/api\/v1\/invoices\/([^/]+)\/payments$/);
    const invoiceId = match?.[1] ?? '';
    const inv = invoices.find((i) => i.id === invoiceId);
    const body = route.request().postDataJSON() as {
      paymentType: InvoicePaymentType;
      accountId?: string;
      amountCents?: number;
      itemIds?: string[];
      paidDate?: string;
    };
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    mutations.push({
      method: 'POST',
      pathname: url.pathname,
      body: body as unknown as Record<string, unknown>,
      idempotencyKey,
    });

    if (!inv) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Fatura não encontrada.', stateMutated: false },
        }),
      });
      return;
    }

    const summaryBefore = buildInvoiceSummaryDto(inv);
    let paidCents = 0;

    if (body.paymentType === 'full') {
      paidCents = summaryBefore.remainingCents;
    } else if (body.paymentType === 'generic_partial') {
      paidCents = body.amountCents ?? 0;
    } else if (body.paymentType === 'specific_items') {
      const ids = new Set(body.itemIds ?? []);
      paidCents = invoiceItems
        .filter((item) => item.invoiceId === inv.id && ids.has(item.id) && !item.invoicePaymentId)
        .reduce((sum, item) => sum + item.amountCents, 0);
    }

    seq += 1;
    const paymentId = makeUuid('99999999', seq);
    const payerAccount =
      accounts.find((a) => a.id === body.accountId) ??
      accounts.find((a) => a.role === 'operational')!;

    const paymentRecord: InvoicePaymentDto = {
      id: paymentId,
      invoiceId: inv.id,
      accountId: payerAccount.id,
      accountName: payerAccount.name,
      transactionId: makeUuid('aaaaaaaa', seq),
      paymentType: body.paymentType,
      amountCents: paidCents,
      paidDate: body.paidDate ?? referenceDate,
      paidAt: new Date().toISOString(),
    };
    invoicePayments.push(paymentRecord);

    if (body.paymentType === 'specific_items') {
      const ids = new Set(body.itemIds ?? []);
      for (const item of invoiceItems) {
        if (item.invoiceId === inv.id && ids.has(item.id)) {
          item.invoicePaymentId = paymentId;
        }
      }
    } else if (body.paymentType === 'full') {
      for (const item of invoiceItems) {
        if (item.invoiceId === inv.id && item.kind === 'expense' && !item.invoicePaymentId) {
          item.invoicePaymentId = paymentId;
        }
      }
    }

    payerAccount.currentBalanceCents -= paidCents;
    inv.version += 1;

    // Se fatura zerou, libera ou consome reserva (BR-004)
    const summaryAfter = buildInvoiceSummaryDto(inv);
    if (summaryAfter.remainingCents === 0) {
      for (let i = reservations.length - 1; i >= 0; i -= 1) {
        if (reservations[i]?.invoiceId === inv.id) {
          reservations.splice(i, 1);
        }
      }
    }
    syncBillsPocketBalances();

    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        payment: paymentRecord,
        invoice: buildInvoiceSummaryDto(inv),
      }),
    });
  });

  await page.route('**/api/v1/invoices/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/payments')) {
      await route.fallback();
      return;
    }
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }

    const match = url.pathname.match(/\/api\/v1\/invoices\/([^/]+)$/);
    const invoiceId = match?.[1] ?? '';
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Fatura não encontrada.', stateMutated: false },
        }),
      });
      return;
    }

    const card = cards.find((c) => c.id === inv.creditCardId)!;
    const cardSummary = buildCardSummaryDto(card);
    const invSummary = buildInvoiceSummaryDto(inv);

    const payload: InvoiceDetailResponseDto = {
      invoice: {
        ...invSummary,
        id: inv.id,
        version: inv.version,
      },
      card: {
        id: card.id,
        name: card.name,
        limitCents: card.limitCents,
        usedLimitCents: cardSummary.usedLimitCents,
        availableLimitCents: cardSummary.availableLimitCents,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        defaultAccountId: card.defaultAccountId,
        visualTheme: card.visualTheme,
        resolvedVisualTheme: cardSummary.resolvedVisualTheme,
      },
      items: invoiceItems.filter((item) => item.invoiceId === inv.id),
      payments: invoicePayments.filter((p) => p.invoiceId === inv.id),
      reservations: reservations.filter((r) => r.invoiceId === inv.id),
    };

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  await page.route('**/api/v1/transactions', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    const body = route.request().postDataJSON() as {
      kind: 'expense' | 'refund';
      scope: 'personal' | 'business';
      amountCents: number;
      description: string;
      dueDate: string;
      creditCardId?: string;
      categoryId?: string | null;
      installmentTotal?: number;
      notes?: string | null;
    };
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    mutations.push({
      method: 'POST',
      pathname: '/api/v1/transactions',
      body: body as unknown as Record<string, unknown>,
      idempotencyKey,
    });

    const cardId = body.creditCardId ?? SLICE3_IDS.cardNubank;
    const totalInstallments =
      body.kind === 'expense' && body.installmentTotal && body.installmentTotal > 1
        ? body.installmentTotal
        : 1;
    const parts = splitInstallmentsCents(body.amountCents, totalInstallments);
    seq += 1;
    const groupId = totalInstallments > 1 ? makeUuid('bbbbbbbb', seq) : null;
    const createdTxs: TransactionDto[] = [];

    for (let i = 0; i < parts.length; i += 1) {
      seq += 1;
      const targetMonth = addMonthsToYearMonth(currentMonth, i);
      const targetInv = findOrCreateInvoice(cardId, targetMonth);
      targetInv.version += 1;

      const tx: TransactionDto = {
        id: makeUuid('88888888', seq),
        kind: body.kind,
        direction: body.kind === 'refund' ? 'in' : 'out',
        scope: body.scope ?? 'personal',
        status: 'pending',
        amountCents: parts[i] ?? body.amountCents,
        description: body.description,
        notes: body.notes ?? null,
        dueDate: body.dueDate ?? referenceDate,
        paidDate: null,
        paidAt: null,
        effectiveDate: body.dueDate ?? referenceDate,
        accountId: null,
        creditCardId: cardId,
        invoiceId: targetInv.id,
        invoicePaymentId: null,
        categoryId: body.categoryId ?? null,
        transferGroupId: null,
        installmentGroupId: groupId,
        installmentNumber: totalInstallments > 1 ? i + 1 : null,
        installmentTotal: totalInstallments > 1 ? totalInstallments : null,
        reservedAmountCents: 0,
        coverageStatus: 'unreserved',
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      invoiceItems.push(tx);
      createdTxs.push(tx);
    }

    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        transaction: createdTxs[0],
        transactions: createdTxs,
      }),
    });
  });

  await page.route('**/api/v1/reservations', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    const body = route.request().postDataJSON() as {
      billsPocketAccountId: string;
      invoiceId?: string | null;
      transactionId?: string | null;
      reservedAmountCents: number;
    };
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    mutations.push({
      method: 'POST',
      pathname: '/api/v1/reservations',
      body: body as unknown as Record<string, unknown>,
      idempotencyKey,
    });

    seq += 1;
    const reservation: ReservationDto = {
      id: makeUuid('cccccccc', seq),
      billsPocketAccountId: body.billsPocketAccountId,
      transactionId: body.transactionId ?? null,
      invoiceId: body.invoiceId ?? null,
      reservedAmountCents: body.reservedAmountCents,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    reservations.push(reservation);
    syncBillsPocketBalances();

    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ reservation }),
    });
  });

  await page.route('**/api/v1/reservations/*', async (route) => {
    const method = route.request().method();
    const url = new URL(route.request().url());
    const match = url.pathname.match(/\/api\/v1\/reservations\/([^/]+)$/);
    const reservationId = match?.[1] ?? '';
    const idx = reservations.findIndex((r) => r.id === reservationId);
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;

    if (method === 'PATCH' && idx >= 0) {
      const body = route.request().postDataJSON() as { reservedAmountCents: number };
      mutations.push({ method, pathname: url.pathname, body, idempotencyKey });
      reservations[idx] = {
        ...reservations[idx]!,
        reservedAmountCents: body.reservedAmountCents,
        version: reservations[idx]!.version + 1,
        updatedAt: new Date().toISOString(),
      };
      syncBillsPocketBalances();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ reservation: reservations[idx] }),
      });
      return;
    }

    if (method === 'DELETE' && idx >= 0) {
      mutations.push({ method, pathname: url.pathname, body: null, idempotencyKey });
      reservations.splice(idx, 1);
      syncBillsPocketBalances();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deleted: true }),
      });
      return;
    }

    await route.fallback();
  });

  return {
    getMutations: () => mutations,
    setScenario: (next) => {
      scenario = next;
    },
    getCurrentMonth: () => currentMonth,
  };
}
