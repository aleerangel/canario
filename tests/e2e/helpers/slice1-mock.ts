import { expect, type Page } from '@playwright/test';
import type { CategoryDto } from '../../../src/domain/contracts/categories';
import type {
  TransactionDto,
  TransactionsSummaryDto,
} from '../../../src/domain/contracts/transactions';
import type {
  AccountSummaryDto,
  YieldDestinationInput,
} from '../../../src/domain/contracts/wallet';
import { calculateCdiProjection } from '../../../src/domain/cdi';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '../../../src/domain/date';
import {
  calculateMonthlySummary,
  isYieldProjectionEligibleRole,
} from '../../../src/domain/ledger';
import type { CardsListResponse } from '../../../src/web/lib/api-client';
import {
  mockAuthenticatedSession,
  type MockUserProfile,
} from './auth-mock';

export const SLICE1_IDS = {
  operationalAccount: '11111111-1111-4111-8111-111111111111',
  billsPocket: '22222222-2222-4222-8222-222222222222',
  emergencyReserve: '33333333-3333-4333-8333-333333333333',
  goalPocket: '44444444-4444-4444-8444-444444444444',
  catFood: '55555555-5555-4555-8555-555555555555',
  catHousing: '66666666-6666-4666-8666-666666666666',
  catSalary: '77777777-7777-4777-8777-777777777777',
  txPaidSalary: '88888888-8888-4888-8888-888888888881',
  txPaidMarket: '88888888-8888-4888-8888-888888888882',
  txOverdueRent: '88888888-8888-4888-8888-888888888883',
  txPendingEnergy: '88888888-8888-4888-8888-888888888884',
  txReservedInternet: '88888888-8888-4888-8888-888888888885',
  txPage2Item: '88888888-8888-4888-8888-888888888886',
  txPrevMonth: '88888888-8888-4888-8888-888888888887',
} as const;

export interface RecordedMutationRequest {
  method: string;
  pathname: string;
  body: Record<string, unknown> | null;
  idempotencyKey: string | null;
}

export interface Slice1MockOptions {
  user?: Partial<MockUserProfile>;
  pageSize?: number;
  transactionCreateDelayMs?: number;
  extraTransactions?: (currentMonth: string) => TransactionDto[];
  replaceTransactions?: (currentMonth: string) => TransactionDto[];
  billsPocketOverrides?: Partial<AccountSummaryDto>;
  cards?: CardsListResponse['cards'];
  summaryOverride?: TransactionsSummaryDto;
}

export interface Slice1MockController {
  getMutations: () => RecordedMutationRequest[];
  getWalletRequests: () => string[];
  getTransactionsRequests: () => string[];
  getAccounts: () => AccountSummaryDto[];
  getTransactions: () => TransactionDto[];
}

function getCurrentYearMonthSaoPaulo(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '12';
  return `${year}-${month}`;
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yearStr, monthStr] = ym.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1 + deltaMonths, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function createInitialAccounts(): AccountSummaryDto[] {
  return [
    {
      id: SLICE1_IDS.operationalAccount,
      name: 'Itaú Conta',
      role: 'operational',
      initialBalanceCents: 550_000,
      currentBalanceCents: 550_000,
      reservedTotalCents: 0,
      freeBalanceCents: 550_000,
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
      id: SLICE1_IDS.billsPocket,
      name: 'Caixinha de Contas',
      role: 'bills_pocket',
      initialBalanceCents: 500_000,
      currentBalanceCents: 500_000,
      reservedTotalCents: 350_000,
      freeBalanceCents: 150_000,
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
      id: SLICE1_IDS.emergencyReserve,
      name: 'Reserva de Emergência',
      role: 'emergency_reserve',
      initialBalanceCents: 1_900_000,
      currentBalanceCents: 2_000_000,
      reservedTotalCents: 0,
      freeBalanceCents: 2_000_000,
      cdiPercentBps: 10000,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: 6,
      totalYieldCents: 100_000,
      averageMonthlyContributionCents: 100_000,
      cdiProjection: {
        annualCdiBps: 1415,
        cdiPercentBps: 10000,
        irRateBps: 1500,
        netAnnualRateBps: 1203,
        projectedNextMonthYieldCents: 19_000,
        projected12MonthsYieldCents: 240_600,
        progressBps: null,
        requiredMonthlyContributionCents: null,
      },
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: SLICE1_IDS.goalPocket,
      name: 'Viagem Japão',
      role: 'goal_pocket',
      initialBalanceCents: 1_750_000,
      currentBalanceCents: 1_800_000,
      reservedTotalCents: 0,
      freeBalanceCents: 1_800_000,
      cdiPercentBps: 10500,
      targetAmountCents: 3_600_000,
      targetDate: '2027-12-27',
      targetMonths: null,
      totalYieldCents: 50_000,
      averageMonthlyContributionCents: 80_000,
      cdiProjection: {
        annualCdiBps: 1415,
        cdiPercentBps: 10500,
        irRateBps: 1750,
        netAnnualRateBps: 1226,
        projectedNextMonthYieldCents: 17_500,
        projected12MonthsYieldCents: 220_680,
        progressBps: 5000,
        requiredMonthlyContributionCents: 130_000,
      },
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];
}

function createInitialCategories(): CategoryDto[] {
  return [
    {
      id: SLICE1_IDS.catFood,
      name: 'Alimentação',
      type: 'expense',
      scope: 'personal',
      colorToken: null,
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    },
    {
      id: SLICE1_IDS.catHousing,
      name: 'Moradia',
      type: 'expense',
      scope: 'personal',
      colorToken: null,
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    },
    {
      id: SLICE1_IDS.catSalary,
      name: 'Receita Projetos',
      type: 'income',
      scope: 'business',
      colorToken: null,
      icon: null,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    },
  ];
}

function createInitialTransactions(currentMonth: string): TransactionDto[] {
  const prevMonth = shiftYearMonth(currentMonth, -1);
  const todayIso = getTodayInSaoPaulo();
  const overdueDueDate = addDaysToIsoDate(todayIso, -5);
  const pendingDueDate = addDaysToIsoDate(todayIso, 1);
  const reservedDueDate = addDaysToIsoDate(todayIso, 2);
  return [
    {
      id: SLICE1_IDS.txPaidSalary,
      kind: 'income',
      direction: 'in',
      scope: 'business',
      status: 'paid',
      amountCents: 850_000,
      description: 'Honorários Estúdio Rangel',
      notes: null,
      dueDate: `${currentMonth}-05`,
      paidDate: `${currentMonth}-05`,
      paidAt: `${currentMonth}-05T14:00:00.000Z`,
      effectiveDate: `${currentMonth}-05`,
      accountId: SLICE1_IDS.operationalAccount,
      categoryId: SLICE1_IDS.catSalary,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: `${currentMonth}-05T14:00:00.000Z`,
      updatedAt: `${currentMonth}-05T14:00:00.000Z`,
    },
    {
      id: SLICE1_IDS.txPaidMarket,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'paid',
      amountCents: 34_280,
      description: 'Supermercado Pão de Açúcar',
      notes: null,
      dueDate: `${currentMonth}-15`,
      paidDate: `${currentMonth}-15`,
      paidAt: `${currentMonth}-15T15:00:00.000Z`,
      effectiveDate: `${currentMonth}-15`,
      accountId: SLICE1_IDS.operationalAccount,
      categoryId: SLICE1_IDS.catFood,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: `${currentMonth}-15T15:00:00.000Z`,
      updatedAt: `${currentMonth}-15T15:00:00.000Z`,
    },
    {
      id: SLICE1_IDS.txOverdueRent,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 185_000,
      description: 'Aluguel Apartamento',
      notes: null,
      dueDate: overdueDueDate,
      paidDate: null,
      paidAt: null,
      effectiveDate: `${currentMonth}-01`,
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
    {
      id: SLICE1_IDS.txPendingEnergy,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 24_890,
      description: 'Energia Elétrica Enel',
      notes: null,
      dueDate: pendingDueDate,
      paidDate: null,
      paidAt: null,
      effectiveDate: `${currentMonth}-28`,
      accountId: SLICE1_IDS.operationalAccount,
      categoryId: SLICE1_IDS.catHousing,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: `${currentMonth}-02T10:00:00.000Z`,
      updatedAt: `${currentMonth}-02T10:00:00.000Z`,
    },
    {
      id: SLICE1_IDS.txReservedInternet,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'pending',
      amountCents: 14_990,
      description: 'Internet Fibra Vivo',
      notes: null,
      dueDate: reservedDueDate,
      paidDate: null,
      paidAt: null,
      effectiveDate: `${currentMonth}-28`,
      accountId: SLICE1_IDS.operationalAccount,
      categoryId: SLICE1_IDS.catHousing,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 14_990,
      coverageStatus: 'reserved',
      version: 1,
      createdAt: `${currentMonth}-03T10:00:00.000Z`,
      updatedAt: `${currentMonth}-03T10:00:00.000Z`,
    },
    {
      id: SLICE1_IDS.txPage2Item,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'paid',
      amountCents: 6_500,
      description: 'Padaria Artesanal',
      notes: null,
      dueDate: `${currentMonth}-02`,
      paidDate: `${currentMonth}-02`,
      paidAt: `${currentMonth}-02T09:00:00.000Z`,
      effectiveDate: `${currentMonth}-02`,
      accountId: SLICE1_IDS.operationalAccount,
      categoryId: SLICE1_IDS.catFood,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: `${currentMonth}-02T09:00:00.000Z`,
      updatedAt: `${currentMonth}-02T09:00:00.000Z`,
    },
    {
      id: SLICE1_IDS.txPrevMonth,
      kind: 'expense',
      direction: 'out',
      scope: 'personal',
      status: 'paid',
      amountCents: 19_800,
      description: 'Farmácia Mês Anterior',
      notes: null,
      dueDate: `${prevMonth}-18`,
      paidDate: `${prevMonth}-18`,
      paidAt: `${prevMonth}-18T11:00:00.000Z`,
      effectiveDate: `${prevMonth}-18`,
      accountId: SLICE1_IDS.operationalAccount,
      categoryId: SLICE1_IDS.catFood,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: `${prevMonth}-18T11:00:00.000Z`,
      updatedAt: `${prevMonth}-18T11:00:00.000Z`,
    },
  ];
}

export async function mockSlice1Api(
  page: Page,
  options: Slice1MockOptions = {},
): Promise<Slice1MockController> {
  await mockAuthenticatedSession(page, {
    businessModeEnabled: true,
    ...options.user,
  });

  const currentMonth = getCurrentYearMonthSaoPaulo();
  const annualCdiBps = 1415;
  const referenceDate = '2026-12-27';

  function computeProjection(acc: AccountSummaryDto): AccountSummaryDto['cdiProjection'] {
    if (!isYieldProjectionEligibleRole(acc.role) || acc.cdiPercentBps === null) {
      return null;
    }
    return calculateCdiProjection({
      currentBalanceCents: acc.currentBalanceCents,
      annualCdiBps,
      cdiPercentBps: acc.cdiPercentBps,
      targetAmountCents: acc.targetAmountCents,
      targetDate: acc.targetDate,
      todayIsoDate: referenceDate,
    });
  }

  let accounts = createInitialAccounts().map((acc) => {
    if (acc.id === SLICE1_IDS.billsPocket && options.billsPocketOverrides) {
      const merged: AccountSummaryDto = { ...acc, ...options.billsPocketOverrides };
      return {
        ...merged,
        cdiProjection:
          options.billsPocketOverrides.cdiProjection !== undefined
            ? options.billsPocketOverrides.cdiProjection
            : computeProjection(merged),
      };
    }
    return acc;
  });
  let cards: CardsListResponse['cards'] = (options.cards ?? []).map((card) => ({
    ...card,
    currentInvoice: { ...card.currentInvoice },
  }));
  const categories = createInitialCategories();
  let transactions = options.replaceTransactions
    ? options.replaceTransactions(currentMonth)
    : [
        ...createInitialTransactions(currentMonth),
        ...(options.extraTransactions ? options.extraTransactions(currentMonth) : []),
      ];
  const mutations: RecordedMutationRequest[] = [];
  const walletRequests: string[] = [];
  const transactionsRequests: string[] = [];

  const pageSize = options.pageSize ?? 50;
  const txCreateDelayMs = options.transactionCreateDelayMs ?? 0;

  function buildWalletOverview(months: 6 | 12) {
    const active = accounts.filter((a) => a.archivedAt === null);
    const byRole = {
      operationalCents: active
        .filter((a) => a.role === 'operational')
        .reduce((s, a) => s + a.currentBalanceCents, 0),
      billsPocketCents: active
        .filter((a) => a.role === 'bills_pocket')
        .reduce((s, a) => s + a.currentBalanceCents, 0),
      goalPocketCents: active
        .filter((a) => a.role === 'goal_pocket')
        .reduce((s, a) => s + a.currentBalanceCents, 0),
      emergencyReserveCents: active
        .filter((a) => a.role === 'emergency_reserve')
        .reduce((s, a) => s + a.currentBalanceCents, 0),
    };
    const totalCents =
      byRole.operationalCents +
      byRole.billsPocketCents +
      byRole.goalPocketCents +
      byRole.emergencyReserveCents;

    const evolution = Array.from({ length: months }, (_, index) => {
      const offset = index - (months - 1);
      const month = shiftYearMonth(currentMonth, offset);
      const stepDelta = offset * 110_000;
      const pointTotal = Math.max(100_000, totalCents + stepDelta);
      return {
        month,
        totalCents: pointTotal,
        operationalCents: byRole.operationalCents,
        billsPocketCents: byRole.billsPocketCents,
        goalPocketCents: byRole.goalPocketCents,
        emergencyReserveCents: byRole.emergencyReserveCents,
      };
    });

    const emergencyTotal = byRole.emergencyReserveCents;
    const avgCost = 400_000;

    return {
      patrimony: {
        totalCents,
        byRole,
        evolution,
      },
      cdi: {
        annualRateBps: 1415,
        referenceDate: '2026-12-27',
        isFallback: false,
      },
      emergencyReserve: {
        totalBalanceCents: emergencyTotal,
        averageMonthlyCostCents: avgCost,
        costSource: 'consolidated_average',
        coverageMonths: Number((emergencyTotal / avgCost).toFixed(1)),
      },
      accounts,
    };
  }

  await page.route('**/api/v1/wallet**', async (route) => {
    const url = new URL(route.request().url());
    walletRequests.push(url.search);
    const months = url.searchParams.get('evolutionMonths') === '12' ? 12 : 6;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildWalletOverview(months)),
    });
  });

  await page.route('**/api/v1/categories**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categories }),
    });
  });

  await page.route('**/api/v1/accounts/*/reconcile', async (route) => {
    const url = new URL(route.request().url());
    const id = url.pathname.split('/')[4] ?? '';
    const body = route.request().postDataJSON() as {
      bankBalanceCents: number;
      confirm: boolean;
    };
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    mutations.push({
      method: route.request().method(),
      pathname: url.pathname,
      body,
      idempotencyKey,
    });

    const account = accounts.find((a) => a.id === id);
    if (!account) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Conta não encontrada.', stateMutated: false },
        }),
      });
      return;
    }

    const pendingTransactions = transactions
      .filter((t) => t.accountId === id && t.status === 'pending')
      .map((t) => ({
        id: t.id,
        description: t.description,
        dueDate: t.dueDate,
        amountCents: t.amountCents,
        direction: t.direction,
      }));

    if (!body.confirm) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          reconciled: false,
          diffCents: body.bankBalanceCents - account.currentBalanceCents,
          pendingTransactions,
        }),
      });
      return;
    }

    const diffCents = body.bankBalanceCents - account.currentBalanceCents;
    accounts = accounts.map((a) =>
      a.id === id
        ? {
            ...a,
            currentBalanceCents: body.bankBalanceCents,
            freeBalanceCents: body.bankBalanceCents - a.reservedTotalCents,
            version: a.version + 1,
          }
        : a,
    );

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reconciled: true,
        diffCents,
        pendingTransactions,
        account: accounts.find((a) => a.id === id),
      }),
    });
  });

  await page.route('**/api/v1/cards**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/cards') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ cards }),
      });
      return;
    }
    await route.fallback();
  });

  await page.route('**/api/v1/accounts/*', async (route) => {
    const url = new URL(route.request().url());
    const segments = url.pathname.split('/');
    if (route.request().method() !== 'PATCH' || segments.length !== 5) {
      await route.fallback();
      return;
    }
    const id = segments[4] ?? '';
    const body = route.request().postDataJSON() as Record<string, unknown>;
    mutations.push({
      method: 'PATCH',
      pathname: url.pathname,
      body,
      idempotencyKey: route.request().headers()['idempotency-key'] ?? null,
    });

    const existing = accounts.find((a) => a.id === id);
    if (!existing) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Conta não encontrada.', stateMutated: false },
        }),
      });
      return;
    }

    const updatedBase: AccountSummaryDto = {
      ...existing,
      name: typeof body.name === 'string' ? body.name : existing.name,
      cdiPercentBps:
        'cdiPercentBps' in body
          ? typeof body.cdiPercentBps === 'number'
            ? body.cdiPercentBps
            : null
          : existing.cdiPercentBps,
      targetAmountCents:
        existing.role === 'goal_pocket' && 'targetAmountCents' in body
          ? typeof body.targetAmountCents === 'number'
            ? body.targetAmountCents
            : null
          : existing.targetAmountCents,
      targetDate:
        existing.role === 'goal_pocket' && 'targetDate' in body
          ? typeof body.targetDate === 'string'
            ? body.targetDate
            : null
          : existing.targetDate,
      targetMonths:
        existing.role === 'emergency_reserve' && 'targetMonths' in body
          ? typeof body.targetMonths === 'number'
            ? body.targetMonths
            : null
          : existing.targetMonths,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };
    const updated: AccountSummaryDto = {
      ...updatedBase,
      cdiProjection: computeProjection(updatedBase),
    };
    accounts = accounts.map((a) => (a.id === id ? updated : a));

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ account: updated }),
    });
  });

  await page.route('**/api/v1/accounts/*/yield', async (route) => {
    const url = new URL(route.request().url());
    const id = url.pathname.split('/')[4] ?? '';
    const body = route.request().postDataJSON() as {
      mode: 'yield_amount' | 'bank_balance';
      valueCents: number;
      date?: string;
      destination?: YieldDestinationInput;
    };
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    mutations.push({
      method: route.request().method(),
      pathname: url.pathname,
      body,
      idempotencyKey,
    });

    const account = accounts.find((a) => a.id === id);
    if (!account) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Conta não encontrada.', stateMutated: false },
        }),
      });
      return;
    }

    const delta =
      body.mode === 'bank_balance'
        ? body.valueCents - account.currentBalanceCents
        : body.valueCents;

    if (delta < 0) {
      await route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'YIELD_BALANCE_BELOW_CURRENT',
            message:
              'O saldo informado é menor que o saldo atual da caixinha. Para redução de saldo, registre um resgate ou ajuste de saldo.',
            stateMutated: false,
          },
        }),
      });
      return;
    }

    if (delta === 0) {
      await route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'VALIDATION_ERROR',
            message:
              'O saldo informado é igual ao saldo atual da caixinha. Nenhum rendimento a registrar.',
            stateMutated: false,
          },
        }),
      });
      return;
    }

    const destination = body.destination ?? { type: 'keep_in_pocket' as const };
    const previousBalanceCents = account.currentBalanceCents;
    const today = body.date ?? getTodayInSaoPaulo();
    const nowIso = new Date().toISOString();
    const yieldTx: TransactionDto = {
      id: crypto.randomUUID(),
      kind: 'yield',
      direction: 'in',
      scope: 'personal',
      status: 'paid',
      amountCents: delta,
      description: `Rendimento — ${account.name}`,
      notes: null,
      dueDate: today,
      paidDate: today,
      paidAt: nowIso,
      effectiveDate: today,
      accountId: account.id,
      categoryId: null,
      transferGroupId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      reservedAmountCents: 0,
      coverageStatus: 'unreserved',
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (destination.type === 'transfer') {
      const destAcc = accounts.find(
        (a) => a.id === destination.destinationAccountId && a.archivedAt === null,
      );
      if (!destAcc || destAcc.id === account.id) {
        await route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Conta de destino inválida.',
              stateMutated: false,
            },
          }),
        });
        return;
      }

      const transferGroupId = crypto.randomUUID();
      accounts = accounts.map((a) => {
        if (a.id === account.id) {
          const updated: AccountSummaryDto = {
            ...a,
            totalYieldCents: a.totalYieldCents + delta,
            version: a.version + 1,
          };
          return { ...updated, cdiProjection: computeProjection(updated) };
        }
        if (a.id === destAcc.id) {
          const updated: AccountSummaryDto = {
            ...a,
            currentBalanceCents: a.currentBalanceCents + delta,
            freeBalanceCents: a.freeBalanceCents + delta,
            version: a.version + 1,
          };
          return { ...updated, cdiProjection: computeProjection(updated) };
        }
        return a;
      });

      const updatedPocket = accounts.find((a) => a.id === account.id)!;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          accountId: account.id,
          previousBalanceCents,
          yieldCents: delta,
          newBalanceCents: previousBalanceCents,
          transaction: yieldTx,
          destinationType: 'transfer',
          pocketFreeBalanceCents: updatedPocket.freeBalanceCents,
          transfer: {
            transferGroupId,
            destinationAccountId: destAcc.id,
            outTransaction: { ...yieldTx, id: crypto.randomUUID(), kind: 'transfer', direction: 'out', transferGroupId },
            inTransaction: { ...yieldTx, id: crypto.randomUUID(), kind: 'transfer', direction: 'in', accountId: destAcc.id, transferGroupId },
          },
          reservation: null,
        }),
      });
      return;
    }

    if (destination.type === 'apply_reservation') {
      let appliedCents = 0;
      let remainderCents = delta;
      let targetCoverageStatus: 'unreserved' | 'partially_reserved' | 'reserved' = 'reserved';
      let targetReservedTotalCents = 0;

      if (destination.transactionId) {
        const targetTx = transactions.find((t) => t.id === destination.transactionId);
        const uncovered = targetTx ? Math.max(0, targetTx.amountCents - targetTx.reservedAmountCents) : 0;
        if (!targetTx || uncovered <= 0) {
          await route.fulfill({
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'VALIDATION_ERROR',
                message: 'A despesa selecionada já está 100% reservada ou quitada.',
                stateMutated: false,
              },
            }),
          });
          return;
        }
        appliedCents = Math.min(delta, uncovered);
        remainderCents = delta - appliedCents;
        targetReservedTotalCents = targetTx.reservedAmountCents + appliedCents;
        targetCoverageStatus =
          targetReservedTotalCents >= targetTx.amountCents ? 'reserved' : 'partially_reserved';

        transactions = transactions.map((t) =>
          t.id === targetTx.id
            ? {
                ...t,
                reservedAmountCents: targetReservedTotalCents,
                coverageStatus: targetCoverageStatus,
                version: t.version + 1,
              }
            : t,
        );
      } else if (destination.invoiceId) {
        const targetCard = cards.find((c) => c.currentInvoice.id === destination.invoiceId);
        const uncovered = targetCard ? targetCard.currentInvoice.uncoveredCents : 0;
        if (!targetCard || uncovered <= 0) {
          await route.fulfill({
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'VALIDATION_ERROR',
                message: 'A fatura selecionada já está 100% reservada ou quitada.',
                stateMutated: false,
              },
            }),
          });
          return;
        }
        appliedCents = Math.min(delta, uncovered);
        remainderCents = delta - appliedCents;
        targetReservedTotalCents = targetCard.currentInvoice.reservedCents + appliedCents;
        const nextUncovered = Math.max(0, targetCard.currentInvoice.remainingCents - targetReservedTotalCents);
        targetCoverageStatus = nextUncovered === 0 ? 'reserved' : 'partially_reserved';

        cards = cards.map((c) =>
          c.id === targetCard.id
            ? {
                ...c,
                currentInvoice: {
                  ...c.currentInvoice,
                  reservedCents: targetReservedTotalCents,
                  uncoveredCents: nextUncovered,
                  coverageStatus: targetCoverageStatus,
                },
              }
            : c,
        );
      }

      accounts = accounts.map((a) => {
        if (a.id !== account.id) return a;
        const updated: AccountSummaryDto = {
          ...a,
          currentBalanceCents: a.currentBalanceCents + delta,
          reservedTotalCents: a.reservedTotalCents + appliedCents,
          freeBalanceCents: a.freeBalanceCents + remainderCents,
          totalYieldCents: a.totalYieldCents + delta,
          version: a.version + 1,
        };
        return { ...updated, cdiProjection: computeProjection(updated) };
      });

      const updatedPocket = accounts.find((a) => a.id === account.id)!;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          accountId: account.id,
          previousBalanceCents,
          yieldCents: delta,
          newBalanceCents: updatedPocket.currentBalanceCents,
          transaction: yieldTx,
          destinationType: 'apply_reservation',
          pocketFreeBalanceCents: updatedPocket.freeBalanceCents,
          transfer: null,
          reservation: {
            reservation: {
              id: crypto.randomUUID(),
              billsPocketAccountId: account.id,
              transactionId: destination.transactionId ?? null,
              invoiceId: destination.invoiceId ?? null,
              reservedAmountCents: targetReservedTotalCents,
              version: 1,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            appliedCents,
            unallocatedRemainderCents: remainderCents,
            targetCoverageStatus,
            targetReservedTotalCents,
          },
        }),
      });
      return;
    }

    accounts = accounts.map((a) => {
      if (a.id !== id) return a;
      const updated: AccountSummaryDto = {
        ...a,
        currentBalanceCents: a.currentBalanceCents + delta,
        freeBalanceCents: a.freeBalanceCents + delta,
        totalYieldCents: a.totalYieldCents + delta,
        version: a.version + 1,
      };
      return { ...updated, cdiProjection: computeProjection(updated) };
    });

    const updatedAccount = accounts.find((a) => a.id === id)!;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        accountId: account.id,
        previousBalanceCents,
        yieldCents: delta,
        newBalanceCents: updatedAccount.currentBalanceCents,
        transaction: yieldTx,
        destinationType: 'keep_in_pocket',
        pocketFreeBalanceCents:
          account.role === 'bills_pocket' ? updatedAccount.freeBalanceCents : null,
        transfer: null,
        reservation: null,
      }),
    });
  });

  await page.route('**/api/v1/accounts', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accounts }),
      });
      return;
    }

    const body = route.request().postDataJSON() as Record<string, unknown>;
    mutations.push({
      method,
      pathname: '/api/v1/accounts',
      body,
      idempotencyKey: route.request().headers()['idempotency-key'] ?? null,
    });

    const createdBase: AccountSummaryDto = {
      id: crypto.randomUUID(),
      name: String(body.name ?? 'Nova Conta'),
      role: (body.role as AccountSummaryDto['role']) ?? 'operational',
      initialBalanceCents: Number(body.initialBalanceCents ?? 0),
      currentBalanceCents: Number(body.initialBalanceCents ?? 0),
      reservedTotalCents: 0,
      freeBalanceCents: Number(body.initialBalanceCents ?? 0),
      cdiPercentBps: typeof body.cdiPercentBps === 'number' ? body.cdiPercentBps : null,
      targetAmountCents:
        typeof body.targetAmountCents === 'number' ? body.targetAmountCents : null,
      targetDate: typeof body.targetDate === 'string' ? body.targetDate : null,
      targetMonths: typeof body.targetMonths === 'number' ? body.targetMonths : null,
      totalYieldCents: 0,
      averageMonthlyContributionCents: 0,
      cdiProjection: null,
      archivedAt: null,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const created: AccountSummaryDto = {
      ...createdBase,
      cdiProjection: computeProjection(createdBase),
    };
    accounts = [...accounts, created];

    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ account: created }),
    });
  });

  await page.route('**/api/v1/transfers', async (route) => {
    const body = route.request().postDataJSON() as {
      sourceAccountId: string;
      destinationAccountId: string;
      amountCents: number;
      date: string;
    };
    mutations.push({
      method: route.request().method(),
      pathname: '/api/v1/transfers',
      body,
      idempotencyKey: route.request().headers()['idempotency-key'] ?? null,
    });

    const source = accounts.find((a) => a.id === body.sourceAccountId);
    const dest = accounts.find((a) => a.id === body.destinationAccountId);
    if (!source || !dest) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Conta não encontrada.', stateMutated: false },
        }),
      });
      return;
    }

    if (source.role === 'bills_pocket' && body.amountCents > source.freeBalanceCents) {
      await route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
            message: 'Saldo livre insuficiente na Caixinha de Contas.',
            stateMutated: false,
          },
        }),
      });
      return;
    }

    accounts = accounts.map((a) => {
      if (a.id === source.id) {
        return {
          ...a,
          currentBalanceCents: a.currentBalanceCents - body.amountCents,
          freeBalanceCents: a.freeBalanceCents - body.amountCents,
          version: a.version + 1,
        };
      }
      if (a.id === dest.id) {
        return {
          ...a,
          currentBalanceCents: a.currentBalanceCents + body.amountCents,
          freeBalanceCents: a.freeBalanceCents + body.amountCents,
          version: a.version + 1,
        };
      }
      return a;
    });

    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        transferGroupId: crypto.randomUUID(),
        sourceAccount: accounts.find((a) => a.id === source.id),
        destinationAccount: accounts.find((a) => a.id === dest.id),
      }),
    });
  });

  await page.route('**/api/v1/transactions/batch', async (route) => {
    const body = route.request().postDataJSON() as {
      action: 'reserve' | 'settle';
      transactionIds: string[];
      billsPocketAccountId?: string;
      paidDate?: string;
    };
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    mutations.push({
      method: route.request().method(),
      pathname: '/api/v1/transactions/batch',
      body,
      idempotencyKey,
    });

    const idSet = new Set(body.transactionIds);
    if (body.action === 'reserve') {
      let newlyReserved = 0;
      transactions = transactions.map((tx) => {
        if (!idSet.has(tx.id)) return tx;
        const delta = Math.max(0, tx.amountCents - tx.reservedAmountCents);
        newlyReserved += delta;
        return {
          ...tx,
          reservedAmountCents: tx.amountCents,
          coverageStatus: 'reserved',
          version: tx.version + 1,
        };
      });
      accounts = accounts.map((acc) =>
        acc.id === body.billsPocketAccountId
          ? {
              ...acc,
              reservedTotalCents: acc.reservedTotalCents + newlyReserved,
              freeBalanceCents: acc.freeBalanceCents - newlyReserved,
              version: acc.version + 1,
            }
          : acc,
      );
    } else {
      const paidDate = body.paidDate ?? `${currentMonth}-27`;
      transactions = transactions.map((tx) => {
        if (!idSet.has(tx.id)) return tx;
        return {
          ...tx,
          status: 'paid',
          paidDate,
          paidAt: `${paidDate}T15:00:00.000Z`,
          effectiveDate: paidDate,
          reservedAmountCents: 0,
          coverageStatus: 'unreserved',
          version: tx.version + 1,
        };
      });
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        action: body.action,
        processedCount: body.transactionIds.length,
      }),
    });
  });

  await page.route('**/api/v1/transactions**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (method === 'GET' && url.pathname === '/api/v1/transactions') {
      transactionsRequests.push(url.search);
      const month = url.searchParams.get('month');
      const scope = url.searchParams.get('scope');
      const status = url.searchParams.get('status');
      const accountId = url.searchParams.get('accountId');
      const categoryId = url.searchParams.get('categoryId');
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      const cursor = url.searchParams.get('cursor');

      let filtered = [...transactions].sort((a, b) => {
        if (a.effectiveDate !== b.effectiveDate) {
          return b.effectiveDate.localeCompare(a.effectiveDate);
        }
        return b.id.localeCompare(a.id);
      });

      if (month) {
        filtered = filtered.filter((tx) => tx.effectiveDate.startsWith(month));
      }
      if (scope && scope !== 'all') {
        filtered = filtered.filter((tx) => tx.scope === scope);
      }
      if (status && status !== 'all') {
        filtered = filtered.filter((tx) => tx.status === status);
      }
      if (accountId) {
        filtered = filtered.filter((tx) => tx.accountId === accountId);
      }
      if (categoryId) {
        filtered = filtered.filter((tx) => tx.categoryId === categoryId);
      }
      if (q) {
        filtered = filtered.filter((tx) => tx.description.toLowerCase().includes(q));
      }

      const isItemized = Boolean(categoryId || q);
      const computedSummary = calculateMonthlySummary(filtered, month ?? currentMonth, {
        excludeCreditCardItems: !isItemized,
      });
      const summary: TransactionsSummaryDto = options.summaryOverride ?? {
        consolidated: {
          incomeCents: computedSummary.consolidated.incomeCents,
          expenseCents: computedSummary.consolidated.expenseCents,
          balanceCents: computedSummary.consolidated.balanceCents,
        },
        planned: {
          incomeCents: computedSummary.planned.incomeCents,
          expenseCents: computedSummary.planned.expenseCents,
          balanceCents: computedSummary.planned.balanceCents,
        },
      };

      let startIndex = 0;
      if (cursor) {
        const [, cursorId] = cursor.split('|');
        const idx = filtered.findIndex((tx) => tx.id === cursorId);
        startIndex = idx >= 0 ? idx + 1 : filtered.length;
      }

      const slice = filtered.slice(startIndex, startIndex + pageSize);
      const hasMore = startIndex + pageSize < filtered.length;
      const last = slice[slice.length - 1];
      const nextCursor = hasMore && last ? `${last.effectiveDate}|${last.id}` : null;

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          transactions: slice,
          nextCursor,
          totalCount: filtered.length,
          summary,
        }),
      });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/v1/transactions') {
      if (txCreateDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, txCreateDelayMs));
      }

      const body = route.request().postDataJSON() as {
        kind: 'income' | 'expense' | 'refund';
        scope: 'personal' | 'business';
        status: 'paid' | 'pending';
        amountCents: number;
        description: string;
        notes?: string | null;
        dueDate: string;
        paidDate?: string;
        accountId: string;
        categoryId?: string | null;
      };
      const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
      mutations.push({
        method,
        pathname: url.pathname,
        body,
        idempotencyKey,
      });

      const created: TransactionDto = {
        id: crypto.randomUUID(),
        kind: body.kind,
        direction: body.kind === 'expense' ? 'out' : 'in',
        scope: body.scope,
        status: body.status,
        amountCents: body.amountCents,
        description: body.description,
        notes: body.notes ?? null,
        dueDate: body.dueDate,
        paidDate: body.status === 'paid' ? (body.paidDate ?? body.dueDate) : null,
        paidAt: body.status === 'paid' ? new Date().toISOString() : null,
        effectiveDate: body.status === 'paid' ? (body.paidDate ?? body.dueDate) : body.dueDate,
        accountId: body.accountId,
        categoryId: body.categoryId ?? null,
        transferGroupId: null,
        installmentGroupId: null,
        installmentNumber: null,
        installmentTotal: null,
        reservedAmountCents: 0,
        coverageStatus: 'unreserved',
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      transactions = [created, ...transactions];

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ transactions: [created] }),
      });
      return;
    }

    await route.fallback();
  });

  return {
    getMutations: () => mutations,
    getWalletRequests: () => walletRequests,
    getTransactionsRequests: () => transactionsRequests,
    getAccounts: () => accounts,
    getTransactions: () => transactions,
  };
}

export async function assertNoMonetaryEllipsis(page: Page): Promise<void> {
  const offenders = await page.evaluate(() => {
    const violations: Array<{ text: string; textOverflow: string; fontVariantNumeric: string }> = [];
    const elements = document.querySelectorAll('body *');
    for (const element of elements) {
      if (!(element instanceof HTMLElement)) {
        continue;
      }
      const style = window.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') {
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        continue;
      }
      const hasDirectText = Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').includes('R$'),
      );
      const isMoneyClass = element.classList.contains('money-value');
      if (!hasDirectText && !isMoneyClass) {
        continue;
      }
      if (style.textOverflow === 'ellipsis') {
        violations.push({
          text: (element.textContent ?? '').trim().slice(0, 40),
          textOverflow: style.textOverflow,
          fontVariantNumeric: style.fontVariantNumeric,
        });
      }
    }
    return violations;
  });

  expect(
    offenders,
    `Valores monetários com text-overflow: ellipsis detectados: ${JSON.stringify(offenders)}`,
  ).toEqual([]);
}
