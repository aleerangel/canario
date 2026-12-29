import { expect, type Locator, type Page, test } from '@playwright/test';
import type { InvoiceDetailResponseDto } from '../../src/domain/contracts/cards';
import type { DashboardResponseDto } from '../../src/domain/contracts/dashboard';
import type { ListTransactionsResponseDto } from '../../src/domain/contracts/transactions';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '../../src/domain/date';
import type { CardsListResponse } from '../../src/web/lib/api-client';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import {
  assertNoMonetaryEllipsis,
  mockSlice1Api,
  SLICE1_IDS,
} from './helpers/slice1-mock';
import { mockSlice2DashboardApi, SLICE2_IDS } from './helpers/slice2-mock';
import {
  assertStrictSlice3A11y,
  mockSlice3CardsApi,
  SLICE3_IDS,
} from './helpers/slice3-mock';

const CR009_IDS = {
  cardNubank: '91111111-1111-4111-8111-111111111101',
  cardItau: '91111111-1111-4111-8111-111111111102',
  cardC6: '91111111-1111-4111-8111-111111111103',
  invNubank: '92222222-2222-4222-8222-222222222201',
  invItau: '92222222-2222-4222-8222-222222222202',
  invC6: '92222222-2222-4222-8222-222222222203',
  txPartialStress: '93333333-3333-4333-8333-333333333301',
  txPartialOverdue: '93333333-3333-4333-8333-333333333302',
  txReserved: '93333333-3333-4333-8333-333333333303',
  txUnreserved: '93333333-3333-4333-8333-333333333304',
  txRadarPartialExpense: '93333333-3333-4333-8333-333333333305',
  txTodayPartial: '93333333-3333-4333-8333-333333333306',
  txTodayOverduePartial: '93333333-3333-4333-8333-333333333307',
  txTodayReserved: '93333333-3333-4333-8333-333333333308',
  txTodayUnreserved: '93333333-3333-4333-8333-333333333309',
} as const;

async function assertNoHorizontalBoxCollision(
  first: Locator,
  second: Locator,
  label: string,
): Promise<void> {
  const a = await first.boundingBox();
  const b = await second.boundingBox();
  expect(a, `Bounding box ausente para primeiro elemento (${label})`).not.toBeNull();
  expect(b, `Bounding box ausente para segundo elemento (${label})`).not.toBeNull();

  const verticalOverlap = a!.y < b!.y + b!.height - 1 && b!.y < a!.y + a!.height - 1;
  if (verticalOverlap) {
    const horizontalOverlap = a!.x < b!.x + b!.width - 1 && b!.x < a!.x + a!.width - 1;
    expect(
      horizontalOverlap,
      `Colisão horizontal detectada em "${label}": A=${JSON.stringify(a)} vs B=${JSON.stringify(b)}`,
    ).toBe(false);
  }
}

async function assertVisualAndA11yInvariants(
  page: Page,
  contextLabel: string,
  strictA11y = false,
): Promise<void> {
  await assertNoHorizontalOverflow(page);
  await assertMinFontSize12px(page);
  await assertNoMonetaryEllipsis(page);
  await assertNoInternalSpecCodes(page);
  if (strictA11y) {
    await assertStrictSlice3A11y(page, contextLabel);
  } else {
    await assertNoCriticalOrSeriousA11yViolations(page, contextLabel);
  }
}

test.describe('CR-009 — Visibilidade de valores já reservados e faltantes em reservas parciais', () => {
  test('/painel: Radar, TodayPendingCard e Wallet de Cartões exibem {pct}% reservada, Reservado e Falta sem truncamento (stress R$ 12.345,67)', async ({
    page,
  }, testInfo) => {
    const todayIso = getTodayInSaoPaulo();
    const currentMonth = todayIso.slice(0, 7);

    await mockSlice2DashboardApi(page, { scenario: 'healthy' });

    const dashboardPayload: DashboardResponseDto = {
      month: currentMonth,
      scope: 'all',
      evolutionMonths: 6,
      referenceDate: todayIso,
      freeToSpend: {
        freeCents: 445_450,
        deficitCents: 0,
        operationalTotalCents: 650_000,
        upcomingUncoveredCents: 204_550,
        bottleneckDate: addDaysToIsoDate(todayIso, 10),
        curve60d: [
          { date: todayIso, balanceCents: 650_000 },
          { date: addDaysToIsoDate(todayIso, 10), balanceCents: 445_450 },
          { date: addDaysToIsoDate(todayIso, 60), balanceCents: 520_000 },
        ],
      },
      todayPendingCard: {
        count: 4,
        overdueCount: 1,
        items: [
          {
            id: CR009_IDS.txTodayPartial,
            itemType: 'transaction',
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            description: 'Aluguel Cobertura Mensal',
            dueDate: todayIso,
            isOverdue: false,
            amountCents: 1_234_567,
            reservedCents: 432_100,
            uncoveredCents: 802_467,
            coverageStatus: 'partially_reserved',
            accountId: SLICE2_IDS.operationalAccount,
            accountName: 'Itaú Conta',
            categoryId: SLICE2_IDS.catHousing,
            categoryName: 'Moradia',
            version: 1,
          },
          {
            id: CR009_IDS.txTodayOverduePartial,
            itemType: 'transaction',
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            description: 'Condomínio Atrasado',
            dueDate: addDaysToIsoDate(todayIso, -2),
            isOverdue: true,
            amountCents: 120_000,
            reservedCents: 30_000,
            uncoveredCents: 90_000,
            coverageStatus: 'partially_reserved',
            accountId: SLICE2_IDS.operationalAccount,
            accountName: 'Itaú Conta',
            categoryId: SLICE2_IDS.catHousing,
            categoryName: 'Moradia',
            version: 1,
          },
          {
            id: CR009_IDS.txTodayReserved,
            itemType: 'transaction',
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            description: 'Internet Fibra',
            dueDate: todayIso,
            isOverdue: false,
            amountCents: 15_000,
            reservedCents: 15_000,
            uncoveredCents: 0,
            coverageStatus: 'reserved',
            accountId: SLICE2_IDS.operationalAccount,
            accountName: 'Itaú Conta',
            categoryId: SLICE2_IDS.catServices,
            categoryName: 'Serviços',
            version: 1,
          },
          {
            id: CR009_IDS.txTodayUnreserved,
            itemType: 'transaction',
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            description: 'Academia Mensal',
            dueDate: todayIso,
            isOverdue: false,
            amountCents: 22_000,
            reservedCents: 0,
            uncoveredCents: 22_000,
            coverageStatus: 'unreserved',
            accountId: SLICE2_IDS.operationalAccount,
            accountName: 'Itaú Conta',
            categoryId: SLICE2_IDS.catServices,
            categoryName: 'Serviços',
            version: 1,
          },
        ],
      },
      monthlySummary: {
        consolidated: {
          incomeCents: 1_800_000,
          expenseCents: 920_000,
          balanceCents: 880_000,
          savingsRateBps: 4889,
        },
        planned: {
          incomeCents: 1_800_000,
          expenseCents: 1_200_000,
          balanceCents: 600_000,
        },
      },
      walletCards: [
        {
          cardId: CR009_IDS.cardNubank,
          name: 'Nubank Ultravioleta',
          visualTheme: null,
          resolvedVisualTheme: 'purple',
          invoiceId: CR009_IDS.invNubank,
          billingMonth: currentMonth,
          closingDate: addDaysToIsoDate(todayIso, -3),
          dueDate: addDaysToIsoDate(todayIso, 5),
          currentInvoiceCents: 1_234_567,
          usedLimitCents: 1_234_567,
          availableLimitCents: 1_265_433,
          limitCents: 2_500_000,
          invoiceStatus: 'open',
          reservedCents: 333_333,
          uncoveredCents: 901_234,
          coverageStatus: 'partially_reserved',
        },
        {
          cardId: CR009_IDS.cardItau,
          name: 'Itaú Black',
          visualTheme: null,
          resolvedVisualTheme: 'orange',
          invoiceId: CR009_IDS.invItau,
          billingMonth: currentMonth,
          closingDate: addDaysToIsoDate(todayIso, 4),
          dueDate: addDaysToIsoDate(todayIso, 12),
          currentInvoiceCents: 240_000,
          usedLimitCents: 240_000,
          availableLimitCents: 1_260_000,
          limitCents: 1_500_000,
          invoiceStatus: 'open',
          reservedCents: 240_000,
          uncoveredCents: 0,
          coverageStatus: 'reserved',
        },
        {
          cardId: CR009_IDS.cardC6,
          name: 'C6 Carbon',
          visualTheme: null,
          resolvedVisualTheme: 'obsidian',
          invoiceId: CR009_IDS.invC6,
          billingMonth: currentMonth,
          closingDate: addDaysToIsoDate(todayIso, 10),
          dueDate: addDaysToIsoDate(todayIso, 18),
          currentInvoiceCents: 85_000,
          usedLimitCents: 85_000,
          availableLimitCents: 915_000,
          limitCents: 1_000_000,
          invoiceStatus: 'open',
          reservedCents: 0,
          uncoveredCents: 85_000,
          coverageStatus: 'unreserved',
        },
      ],
      categoriesBreakdown: {
        expenses: [
          {
            categoryId: SLICE2_IDS.catHousing,
            name: 'Moradia',
            colorToken: 'blue',
            consolidatedCents: 920_000,
            plannedTotalCents: 1_200_000,
            shareBps: 10_000,
          },
        ],
        incomes: [
          {
            categoryId: SLICE2_IDS.catSalary,
            name: 'Receita Projetos',
            colorToken: 'emerald',
            consolidatedCents: 1_800_000,
            plannedTotalCents: 1_800_000,
            shareBps: 10_000,
          },
        ],
      },
      evolution: [
        {
          month: currentMonth,
          incomeCents: 1_800_000,
          expenseCents: 920_000,
          balanceCents: 880_000,
        },
      ],
      radar: [
        {
          id: CR009_IDS.invNubank,
          itemType: 'invoice',
          invoiceId: CR009_IDS.invNubank,
          kind: 'expense',
          description: 'Fatura Nubank Ultravioleta',
          dueDate: addDaysToIsoDate(todayIso, 5),
          isOverdue: false,
          amountCents: 1_234_567,
          reservedCents: 333_333,
          uncoveredCents: 901_234,
          coverageStatus: 'partially_reserved',
          scope: 'personal',
          accountId: null,
          accountName: 'Nubank Ultravioleta',
          categoryId: null,
          categoryName: null,
          version: 1,
        },
        {
          id: CR009_IDS.txRadarPartialExpense,
          itemType: 'transaction',
          invoiceId: null,
          kind: 'expense',
          description: 'Seguro Residencial Anual',
          dueDate: addDaysToIsoDate(todayIso, 8),
          isOverdue: false,
          amountCents: 489_050,
          reservedCents: 146_715,
          uncoveredCents: 342_335,
          coverageStatus: 'partially_reserved',
          scope: 'personal',
          accountId: SLICE2_IDS.operationalAccount,
          accountName: 'Itaú Conta',
          categoryId: SLICE2_IDS.catHousing,
          categoryName: 'Moradia',
          version: 1,
        },
        {
          id: CR009_IDS.txReserved,
          itemType: 'transaction',
          invoiceId: null,
          kind: 'expense',
          description: 'Internet Fibra Óptica',
          dueDate: addDaysToIsoDate(todayIso, 11),
          isOverdue: false,
          amountCents: 15_000,
          reservedCents: 15_000,
          uncoveredCents: 0,
          coverageStatus: 'reserved',
          scope: 'personal',
          accountId: SLICE2_IDS.operationalAccount,
          accountName: 'Itaú Conta',
          categoryId: SLICE2_IDS.catServices,
          categoryName: 'Serviços',
          version: 1,
        },
        {
          id: CR009_IDS.txUnreserved,
          itemType: 'transaction',
          invoiceId: null,
          kind: 'expense',
          description: 'Energia Elétrica',
          dueDate: addDaysToIsoDate(todayIso, 14),
          isOverdue: false,
          amountCents: 32_000,
          reservedCents: 0,
          uncoveredCents: 32_000,
          coverageStatus: 'unreserved',
          scope: 'personal',
          accountId: SLICE2_IDS.operationalAccount,
          accountName: 'Itaú Conta',
          categoryId: SLICE2_IDS.catServices,
          categoryName: 'Serviços',
          version: 1,
        },
      ],
    };

    await page.route('**/api/v1/dashboard*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(dashboardPayload),
      });
    });

    await page.goto('/painel');
    await expect(page.getByRole('heading', { level: 1, name: 'Painel' })).toBeVisible();

    // 1. Card de Pendências (TodayPendingCard)
    const pendingCard = page.getByLabel('Pendências de hoje e atrasadas');
    await expect(pendingCard).toBeVisible();
    await expect(pendingCard).toContainText('Aluguel Cobertura Mensal');
    await expect(pendingCard).toContainText('35% reservada');
    await expect(pendingCard).toContainText('Reservado R$ 4.321,00');
    await expect(pendingCard).toContainText('Falta R$ 8.024,67');

    await expect(pendingCard).toContainText('Condomínio Atrasado');
    await expect(pendingCard).toContainText('Atrasada');
    await expect(pendingCard).toContainText('25% reservada');
    await expect(pendingCard).toContainText('Reservado R$ 300,00');
    await expect(pendingCard).toContainText('Falta R$ 900,00');

    // Itens reserved e unreserved não exibem "Falta R$ 0,00"
    await expect(pendingCard).not.toContainText('Falta R$ 0,00');

    // 2. Wallet de Cartões no /painel
    const walletSection = page.getByLabel('Wallet de cartões de crédito');
    await expect(walletSection).toBeVisible();
    const activeCardBtn = walletSection.locator('button[data-active="true"]');
    await expect(activeCardBtn).toContainText('Nubank Ultravioleta');
    await expect(activeCardBtn).toContainText('27% reservada');
    await expect(activeCardBtn).toContainText('Reservado R$ 3.333,33');
    await expect(activeCardBtn).toContainText('Falta reservar R$ 9.012,34');
    await expect(activeCardBtn).not.toContainText('Reserva parcial');

    // Ausência de colisão horizontal entre Reservado e Falta reservar no cartão ativo
    await assertNoHorizontalBoxCollision(
      activeCardBtn.getByText('Reservado R$ 3.333,33'),
      activeCardBtn.getByText('Falta reservar R$ 9.012,34'),
      `Wallet /painel (${testInfo.project.name})`,
    );

    // 3. Radar de Vencimentos (fatura + despesa comum parcialmente reservadas + reserved + unreserved)
    const radarSection = page.getByLabel('Radar de próximos vencimentos');
    await expect(radarSection).toBeVisible();
    await expect(radarSection).toContainText('Fatura Nubank Ultravioleta');
    await expect(radarSection).toContainText('27% reservada');
    await expect(radarSection).toContainText('R$ 12.345,67');
    await expect(radarSection).toContainText('Reservado R$ 3.333,33');
    await expect(radarSection).toContainText('Falta R$ 9.012,34');

    await expect(radarSection).toContainText('Seguro Residencial Anual');
    await expect(radarSection).toContainText('30% reservada');
    await expect(radarSection).toContainText('R$ 4.890,50');
    await expect(radarSection).toContainText('Reservado R$ 1.467,15');
    await expect(radarSection).toContainText('Falta R$ 3.423,35');

    await expect(radarSection).toContainText('Internet Fibra Óptica');
    await expect(radarSection).toContainText('Energia Elétrica');
    await expect(radarSection).not.toContainText('Falta R$ 0,00');

    // Valida layout em 2 faixas no Radar: badge 27% reservada não colide com R$ 12.345,67
    const radarInvoiceBadge = radarSection.getByText('27% reservada');
    const radarInvoiceAmount = radarSection.getByText('R$ 12.345,67');
    await assertNoHorizontalBoxCollision(
      radarInvoiceBadge,
      radarInvoiceAmount,
      `Radar fatura badge vs valor (${testInfo.project.name})`,
    );

    // Invariantes visuais + WCAG 2.1 AA com o cartão parcialmente reservado ativo
    await assertVisualAndA11yInvariants(
      page,
      `/painel CR-009 parcialmente reservado (${testInfo.project.name})`,
    );

    // Troca para cartão 100% reservado e cartão descoberto na Wallet para verificar ausência de ruído
    await walletSection.locator(`button[data-card-id="${CR009_IDS.cardItau}"]`).click();
    const itauActive = walletSection.locator('button[data-active="true"]');
    await expect(itauActive).toContainText('Itaú Black');
    await expect(itauActive).toContainText('Reservada');
    await expect(itauActive).not.toContainText('Falta reservar');
    await expect(itauActive).not.toContainText('Falta R$ 0,00');

    await walletSection.locator(`button[data-card-id="${CR009_IDS.cardC6}"]`).click();
    const c6Active = walletSection.locator('button[data-active="true"]');
    await expect(c6Active).toContainText('C6 Carbon');
    await expect(c6Active).not.toContainText('Falta reservar');
    await expect(c6Active).not.toContainText('Falta R$ 0,00');
  });

  test('/carteira/cartoes: Wallet e Resumo da Fatura exibem métricas completas de cobertura parcial sem sobreposição (stress R$ 12.345,67)', async ({
    page,
  }, testInfo) => {
    const todayIso = getTodayInSaoPaulo();
    const currentMonth = todayIso.slice(0, 7);

    await mockSlice3CardsApi(page);

    const nubankInvoiceSummary = {
      id: CR009_IDS.invNubank,
      creditCardId: CR009_IDS.cardNubank,
      billingMonth: currentMonth,
      closingDate: addDaysToIsoDate(todayIso, -3),
      dueDate: addDaysToIsoDate(todayIso, 5),
      status: 'partially_paid' as const,
      grossExpensesCents: 1_434_567,
      refundsCents: 0,
      netTotalCents: 1_434_567,
      paidTotalCents: 200_000,
      remainingCents: 1_234_567,
      reservedCents: 333_333,
      uncoveredCents: 901_234,
      coverageStatus: 'partially_reserved' as const,
      version: 1,
    };

    const itauInvoiceSummary = {
      id: CR009_IDS.invItau,
      creditCardId: CR009_IDS.cardItau,
      billingMonth: currentMonth,
      closingDate: addDaysToIsoDate(todayIso, 4),
      dueDate: addDaysToIsoDate(todayIso, 12),
      status: 'open' as const,
      grossExpensesCents: 240_000,
      refundsCents: 0,
      netTotalCents: 240_000,
      paidTotalCents: 0,
      remainingCents: 240_000,
      reservedCents: 240_000,
      uncoveredCents: 0,
      coverageStatus: 'reserved' as const,
      version: 1,
    };

    const c6InvoiceSummary = {
      id: CR009_IDS.invC6,
      creditCardId: CR009_IDS.cardC6,
      billingMonth: currentMonth,
      closingDate: addDaysToIsoDate(todayIso, 10),
      dueDate: addDaysToIsoDate(todayIso, 18),
      status: 'open' as const,
      grossExpensesCents: 85_000,
      refundsCents: 0,
      netTotalCents: 85_000,
      paidTotalCents: 0,
      remainingCents: 85_000,
      reservedCents: 0,
      uncoveredCents: 85_000,
      coverageStatus: 'unreserved' as const,
      version: 1,
    };

    const cardsListPayload: CardsListResponse = {
      cards: [
        {
          id: CR009_IDS.cardNubank,
          name: 'Nubank Ultravioleta',
          limitCents: 2_500_000,
          usedLimitCents: 1_234_567,
          availableLimitCents: 1_265_433,
          closingDay: 25,
          dueDay: 5,
          defaultAccountId: SLICE3_IDS.operationalAccount,
          visualTheme: null,
          resolvedVisualTheme: 'purple',
          archivedAt: null,
          openInvoicesCount: 1,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
          currentInvoice: nubankInvoiceSummary,
        },
        {
          id: CR009_IDS.cardItau,
          name: 'Itaú Black',
          limitCents: 1_500_000,
          usedLimitCents: 240_000,
          availableLimitCents: 1_260_000,
          closingDay: 1,
          dueDay: 12,
          defaultAccountId: SLICE3_IDS.operationalAccount,
          visualTheme: null,
          resolvedVisualTheme: 'orange',
          archivedAt: null,
          openInvoicesCount: 1,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
          currentInvoice: itauInvoiceSummary,
        },
        {
          id: CR009_IDS.cardC6,
          name: 'C6 Carbon',
          limitCents: 1_000_000,
          usedLimitCents: 85_000,
          availableLimitCents: 915_000,
          closingDay: 8,
          dueDay: 18,
          defaultAccountId: SLICE3_IDS.operationalAccount,
          visualTheme: null,
          resolvedVisualTheme: 'obsidian',
          archivedAt: null,
          openInvoicesCount: 1,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
          currentInvoice: c6InvoiceSummary,
        },
      ],
    };

    const invoiceDetailsById: Record<string, InvoiceDetailResponseDto> = {
      [CR009_IDS.invNubank]: {
        card: {
          id: CR009_IDS.cardNubank,
          name: 'Nubank Ultravioleta',
          limitCents: 2_500_000,
          usedLimitCents: 1_234_567,
          availableLimitCents: 1_265_433,
          closingDay: 25,
          dueDay: 5,
          defaultAccountId: SLICE3_IDS.operationalAccount,
          visualTheme: null,
          resolvedVisualTheme: 'purple',
        },
        invoice: nubankInvoiceSummary,
        items: [],
        payments: [],
        reservations: [],
      },
      [CR009_IDS.invItau]: {
        card: {
          id: CR009_IDS.cardItau,
          name: 'Itaú Black',
          limitCents: 1_500_000,
          usedLimitCents: 240_000,
          availableLimitCents: 1_260_000,
          closingDay: 1,
          dueDay: 12,
          defaultAccountId: SLICE3_IDS.operationalAccount,
          visualTheme: null,
          resolvedVisualTheme: 'orange',
        },
        invoice: itauInvoiceSummary,
        items: [],
        payments: [],
        reservations: [],
      },
      [CR009_IDS.invC6]: {
        card: {
          id: CR009_IDS.cardC6,
          name: 'C6 Carbon',
          limitCents: 1_000_000,
          usedLimitCents: 85_000,
          availableLimitCents: 915_000,
          closingDay: 8,
          dueDay: 18,
          defaultAccountId: SLICE3_IDS.operationalAccount,
          visualTheme: null,
          resolvedVisualTheme: 'obsidian',
        },
        invoice: c6InvoiceSummary,
        items: [],
        payments: [],
        reservations: [],
      },
    };

    await page.route('**/api/v1/cards*', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/v1/cards' && route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(cardsListPayload),
        });
        return;
      }
      await route.fallback();
    });

    await page.route('**/api/v1/invoices/*', async (route) => {
      const url = new URL(route.request().url());
      const parts = url.pathname.split('/');
      const invoiceId = parts[parts.length - 1] ?? '';
      const detail = invoiceDetailsById[invoiceId];
      if (detail && route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(detail),
        });
        return;
      }
      await route.fallback();
    });

    await page.goto('/carteira/cartoes');
    await expect(page.getByRole('heading', { level: 1, name: 'Cartões' })).toBeVisible();

    // 1. Wallet de Cartões em /carteira/cartoes
    const wallet = page.getByRole('region', { name: 'Wallet de cartões de crédito' });
    const activeCardBtn = wallet.locator('button[data-active="true"]');
    await expect(activeCardBtn).toContainText('Nubank Ultravioleta');
    await expect(activeCardBtn).toContainText('27% reservada');
    await expect(activeCardBtn).toContainText('Reservado R$ 3.333,33');
    await expect(activeCardBtn).toContainText('Falta reservar R$ 9.012,34');
    await expect(activeCardBtn).not.toContainText('Reserva parcial');

    // 2. Resumo da Fatura
    const summary = page.getByLabel('Resumo da fatura');
    await expect(summary).toBeVisible();
    await expect(summary.getByRole('heading', { level: 2 })).toContainText('Nubank Ultravioleta');
    await expect(summary.getByRole('heading', { level: 2 })).toContainText('27% reservada');
    await expect(summary).toContainText('Restante a pagar');
    await expect(summary).toContainText('R$ 12.345,67');
    await expect(summary).toContainText('Total da fatura');
    await expect(summary).toContainText('R$ 14.345,67');
    await expect(summary).toContainText('Já pago');
    await expect(summary).toContainText('R$ 2.000,00');
    await expect(summary).toContainText('Reservado na caixinha');
    await expect(summary).toContainText('R$ 3.333,33');
    await expect(summary).toContainText('Falta reservar');
    await expect(summary).toContainText('R$ 9.012,34');

    // Verifica ausência de colisão horizontal nos KPIs e nas métricas de cobertura parcial
    await assertNoHorizontalBoxCollision(
      summary.getByText('R$ 14.345,67'),
      summary.getByText('R$ 2.000,00'),
      `Resumo Fatura Total vs Já pago (${testInfo.project.name})`,
    );
    await assertNoHorizontalBoxCollision(
      summary.getByText('R$ 3.333,33'),
      summary.getByText('R$ 9.012,34'),
      `Resumo Fatura Reservado vs Falta reservar (${testInfo.project.name})`,
    );

    // No mobile (390px), "Restante a pagar" ocupa col-span-2 acima de "Total da fatura" e "Já pago"
    if (testInfo.project.name === 'iphone-390') {
      const remainingBox = await summary.getByText('R$ 12.345,67').boundingBox();
      const totalBox = await summary.getByText('R$ 14.345,67').boundingBox();
      expect(remainingBox).not.toBeNull();
      expect(totalBox).not.toBeNull();
      expect(totalBox!.y).toBeGreaterThan(remainingBox!.y);
    }

    // Invariantes visuais + WCAG 2.1 AA estrita
    await assertVisualAndA11yInvariants(
      page,
      `/carteira/cartoes CR-009 (${testInfo.project.name})`,
      true,
    );

    // Troca para cartão reserved (Itaú Black) e unreserved (C6 Carbon): ausência de ruído
    await wallet.locator(`button[data-card-id="${CR009_IDS.cardItau}"]`).click();
    await expect(summary.getByRole('heading', { level: 2 })).toContainText('Itaú Black');
    await expect(summary.getByRole('heading', { level: 2 })).toContainText('Reservada');
    await expect(summary).not.toContainText('Reservado na caixinha');
    await expect(summary).not.toContainText('Falta reservar');
    await expect(summary).not.toContainText('Falta R$ 0,00');

    await wallet.locator(`button[data-card-id="${CR009_IDS.cardC6}"]`).click();
    await expect(summary.getByRole('heading', { level: 2 })).toContainText('C6 Carbon');
    await expect(summary).not.toContainText('Reservado na caixinha');
    await expect(summary).not.toContainText('Falta reservar');
    await expect(summary).not.toContainText('Falta R$ 0,00');
  });

  test('/extrato: pendência parcialmente reservada exibe badge warning {pct}% reservada em frente ao nome + Reservado e Falta (stress R$ 12.345,67)', async ({
    page,
  }, testInfo) => {
    const todayIso = getTodayInSaoPaulo();
    const currentMonth = todayIso.slice(0, 7);

    await mockSlice1Api(page);

    const transactionsPayload: ListTransactionsResponseDto = {
      transactions: [
        {
          id: CR009_IDS.txPartialStress,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          status: 'pending',
          amountCents: 1_234_567,
          description: 'Imposto Trimestral Alto',
          notes: null,
          dueDate: addDaysToIsoDate(todayIso, 3),
          paidDate: null,
          paidAt: null,
          effectiveDate: addDaysToIsoDate(todayIso, 3),
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catHousing,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 489_050,
          coverageStatus: 'partially_reserved',
          version: 1,
          createdAt: `${currentMonth}-01T10:00:00.000Z`,
          updatedAt: `${currentMonth}-01T10:00:00.000Z`,
        },
        {
          id: CR009_IDS.txPartialOverdue,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          status: 'pending',
          amountCents: 250_000,
          description: 'IPTU Parcela Única',
          notes: null,
          dueDate: addDaysToIsoDate(todayIso, -4),
          paidDate: null,
          paidAt: null,
          effectiveDate: addDaysToIsoDate(todayIso, -4),
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catHousing,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 50_000,
          coverageStatus: 'partially_reserved',
          version: 1,
          createdAt: `${currentMonth}-01T10:00:00.000Z`,
          updatedAt: `${currentMonth}-01T10:00:00.000Z`,
        },
        {
          id: CR009_IDS.txReserved,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          status: 'pending',
          amountCents: 15_000,
          description: 'Internet Fibra',
          notes: null,
          dueDate: addDaysToIsoDate(todayIso, 2),
          paidDate: null,
          paidAt: null,
          effectiveDate: addDaysToIsoDate(todayIso, 2),
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catHousing,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 15_000,
          coverageStatus: 'reserved',
          version: 1,
          createdAt: `${currentMonth}-01T10:00:00.000Z`,
          updatedAt: `${currentMonth}-01T10:00:00.000Z`,
        },
        {
          id: CR009_IDS.txUnreserved,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          status: 'pending',
          amountCents: 32_000,
          description: 'Energia Elétrica',
          notes: null,
          dueDate: addDaysToIsoDate(todayIso, 5),
          paidDate: null,
          paidAt: null,
          effectiveDate: addDaysToIsoDate(todayIso, 5),
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catHousing,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 0,
          coverageStatus: 'unreserved',
          version: 1,
          createdAt: `${currentMonth}-01T10:00:00.000Z`,
          updatedAt: `${currentMonth}-01T10:00:00.000Z`,
        },
      ],
      nextCursor: null,
      totalCount: 4,
      summary: {
        consolidated: {
          incomeCents: 0,
          expenseCents: 0,
          balanceCents: 0,
        },
        planned: {
          incomeCents: 0,
          expenseCents: 1_531_567,
          balanceCents: -1_531_567,
        },
      },
    };

    await page.route('**/api/v1/transactions*', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(transactionsPayload),
        });
        return;
      }
      await route.fallback();
    });

    await page.goto('/extrato');
    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();

    const mainContent = page.locator('main');
    await expect(mainContent).toContainText('Imposto Trimestral Alto');
    await expect(mainContent).toContainText('40% reservada');
    await expect(mainContent).toContainText('R$ 12.345,67');
    await expect(mainContent).toContainText('Reservado R$ 4.890,50');
    await expect(mainContent).toContainText('Falta R$ 7.455,17');

    // Pendência atrasada e parcialmente reservada exibe Atrasada + 20% reservada + Reservado + Falta
    await expect(mainContent).toContainText('IPTU Parcela Única');
    await expect(mainContent).toContainText('Atrasada');
    await expect(mainContent).toContainText('20% reservada');
    await expect(mainContent).toContainText('Reservado R$ 500,00');
    await expect(mainContent).toContainText('Falta R$ 2.000,00');

    // Ausência de ruído em itens reserved e unreserved
    await expect(mainContent).toContainText('Internet Fibra');
    await expect(mainContent).toContainText('Energia Elétrica');
    await expect(mainContent).not.toContainText('Falta R$ 0,00');

    // Verifica que o badge 40% reservada usa variante warning (não info) e não colide com R$ 12.345,67
    const partialBadge = mainContent.getByText('40% reservada');
    await expect(partialBadge).toHaveClass(/text-semantic-warning/);
    await assertNoHorizontalBoxCollision(
      partialBadge,
      mainContent.getByText(/R\$ 12\.345,67/).first(),
      `/extrato badge vs valor (${testInfo.project.name})`,
    );

    // Invariantes visuais + WCAG 2.1 AA
    await assertVisualAndA11yInvariants(page, `/extrato CR-009 (${testInfo.project.name})`);
  });

  test('/carteira: bloco Pendências reservadas exibe {pct}% reservada (warning) e Falta R$ Y sem ruído em 100% reservadas (stress R$ 12.345,67)', async ({
    page,
  }, testInfo) => {
    const todayIso = getTodayInSaoPaulo();
    const currentMonth = todayIso.slice(0, 7);

    await mockSlice1Api(page);

    const pendingBillsPayload: ListTransactionsResponseDto = {
      transactions: [
        {
          id: CR009_IDS.txPartialStress,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          status: 'pending',
          amountCents: 1_234_567,
          description: 'Aluguel Cobertura Mensal',
          notes: null,
          dueDate: addDaysToIsoDate(todayIso, 4),
          paidDate: null,
          paidAt: null,
          effectiveDate: addDaysToIsoDate(todayIso, 4),
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catHousing,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 432_100,
          coverageStatus: 'partially_reserved',
          version: 1,
          createdAt: `${currentMonth}-01T10:00:00.000Z`,
          updatedAt: `${currentMonth}-01T10:00:00.000Z`,
        },
        {
          id: CR009_IDS.txReserved,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          status: 'pending',
          amountCents: 15_000,
          description: 'Internet Fibra',
          notes: null,
          dueDate: addDaysToIsoDate(todayIso, 7),
          paidDate: null,
          paidAt: null,
          effectiveDate: addDaysToIsoDate(todayIso, 7),
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catHousing,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 15_000,
          coverageStatus: 'reserved',
          version: 1,
          createdAt: `${currentMonth}-01T10:00:00.000Z`,
          updatedAt: `${currentMonth}-01T10:00:00.000Z`,
        },
      ],
      nextCursor: null,
      totalCount: 2,
      summary: {
        consolidated: {
          incomeCents: 0,
          expenseCents: 0,
          balanceCents: 0,
        },
        planned: {
          incomeCents: 0,
          expenseCents: 1_249_567,
          balanceCents: -1_249_567,
        },
      },
    };

    await page.route('**/api/v1/transactions*', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(pendingBillsPayload),
        });
        return;
      }
      await route.fallback();
    });

    await page.goto('/carteira');
    await expect(page.getByRole('heading', { level: 1, name: 'Carteira' })).toBeVisible();

    const billsSection = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(billsSection).toBeVisible();

    // Item parcialmente reservado
    await expect(billsSection).toContainText('Aluguel Cobertura Mensal');
    const partialBadge = billsSection.getByText('35% reservada');
    await expect(partialBadge).toBeVisible();
    await expect(partialBadge).toHaveClass(/text-semantic-warning/);
    await expect(billsSection).toContainText('R$ 4.321,00 de R$ 12.345,67');
    await expect(billsSection).toContainText('Falta R$ 8.024,67');

    // Item 100% reservado: exibe "Reservada" sem "Falta R$ 0,00"
    await expect(billsSection).toContainText('Internet Fibra');
    await expect(billsSection).toContainText('Reservada');
    await expect(billsSection).not.toContainText('Falta R$ 0,00');

    // Invariantes visuais + WCAG 2.1 AA
    await assertVisualAndA11yInvariants(page, `/carteira CR-009 (${testInfo.project.name})`);
  });
});
