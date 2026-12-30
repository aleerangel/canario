import { expect, type Page, test } from '@playwright/test';
import type {
  AccountSummaryDto,
  WalletOverviewResponseDto,
  WalletReservationItemDto,
} from '../../src/domain/contracts/wallet';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockAuthenticatedSession,
} from './helpers/auth-mock';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';

const CR015_IDS = {
  opAccount: '11111111-1111-4111-8111-111111111501',
  billsPocket: '22222222-2222-4222-8222-222222222502',
  otherBillsPocket: '22222222-2222-4222-8222-222222222599',
  txTv: '55555555-5555-4555-8555-555555555501',
  txCondo: '55555555-5555-4555-8555-555555555502',
  invItau: '77777777-7777-4777-8777-777777777501',
  invNubank: '77777777-7777-4777-8777-777777777502',
  resTxTv: '66666666-6666-4666-8666-666666666501',
  resTxCondo: '66666666-6666-4666-8666-666666666502',
  resInvItau: '66666666-6666-4666-8666-666666666503',
  resInvNubank: '66666666-6666-4666-8666-666666666504',
  resOtherPocket: '66666666-6666-4666-8666-666666666599',
} as const;

interface RecordedReservationCall {
  method: string;
  pathname: string;
  search: string;
  body: Record<string, unknown> | null;
  idempotencyKey: string | null;
}

function parseBrlToCents(brlText: string): number {
  const match = brlText.match(/R\$\s*([\d.]+,\d{2})/);
  if (!match?.[1]) {
    throw new Error(`Valor monetário BRL inválido: "${brlText}"`);
  }
  const normalized = match[1].replace(/\./g, '').replace(',', '');
  return Number.parseInt(normalized, 10);
}

function createInitialReservations(): WalletReservationItemDto[] {
  return [
    {
      id: CR015_IDS.resTxTv,
      billsPocketAccountId: CR015_IDS.billsPocket,
      targetType: 'transaction',
      transactionId: CR015_IDS.txTv,
      invoiceId: null,
      description: 'TV',
      dueDate: '2026-12-10',
      targetAmountCents: 3_000,
      reservedAmountCents: 3_000,
      totalReservedCents: 3_000,
      uncoveredCents: 0,
      coverageStatus: 'reserved',
      version: 1,
    },
    {
      id: CR015_IDS.resTxCondo,
      billsPocketAccountId: CR015_IDS.billsPocket,
      targetType: 'transaction',
      transactionId: CR015_IDS.txCondo,
      invoiceId: null,
      description: 'Condomínio',
      dueDate: '2026-12-12',
      targetAmountCents: 40_000,
      reservedAmountCents: 14_860,
      totalReservedCents: 14_860,
      uncoveredCents: 25_140,
      coverageStatus: 'partially_reserved',
      version: 1,
    },
    {
      id: CR015_IDS.resInvItau,
      billsPocketAccountId: CR015_IDS.billsPocket,
      targetType: 'invoice',
      transactionId: null,
      invoiceId: CR015_IDS.invItau,
      description: 'Fatura Itaú (2026-12)',
      dueDate: '2026-12-15',
      targetAmountCents: 100_000,
      reservedAmountCents: 100_000,
      totalReservedCents: 100_000,
      uncoveredCents: 0,
      coverageStatus: 'reserved',
      version: 2,
    },
    {
      id: CR015_IDS.resInvNubank,
      billsPocketAccountId: CR015_IDS.billsPocket,
      targetType: 'invoice',
      transactionId: null,
      invoiceId: CR015_IDS.invNubank,
      description: 'Fatura Nubank (2026-12)',
      dueDate: '2026-12-20',
      targetAmountCents: 50_000,
      reservedAmountCents: 20_000,
      totalReservedCents: 20_000,
      uncoveredCents: 30_000,
      coverageStatus: 'partially_reserved',
      version: 3,
    },
    {
      id: CR015_IDS.resOtherPocket,
      billsPocketAccountId: CR015_IDS.otherBillsPocket,
      targetType: 'transaction',
      transactionId: '55555555-5555-4555-8555-555555555599',
      invoiceId: null,
      description: 'Reserva de outra caixinha',
      dueDate: '2026-12-22',
      targetAmountCents: 9_000,
      reservedAmountCents: 9_000,
      totalReservedCents: 9_000,
      uncoveredCents: 0,
      coverageStatus: 'reserved',
      version: 1,
    },
  ];
}

async function mockCr015WalletApi(page: Page) {
  await mockAuthenticatedSession(page);

  let reservations = createInitialReservations();
  const reservationCalls: RecordedReservationCall[] = [];
  const billsPocketBalanceCents = 300_000; // R$ 3.000,00

  function buildWalletPayload(): WalletOverviewResponseDto {
    const pocketReservedCents = reservations
      .filter((r) => r.billsPocketAccountId === CR015_IDS.billsPocket)
      .reduce((sum, r) => sum + r.reservedAmountCents, 0);

    const accounts: AccountSummaryDto[] = [
      {
        id: CR015_IDS.opAccount,
        name: 'Itaú Conta',
        role: 'operational',
        initialBalanceCents: 500_000,
        currentBalanceCents: 500_000,
        reservedTotalCents: 0,
        freeBalanceCents: 500_000,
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
        id: CR015_IDS.billsPocket,
        name: 'Caixinha de Contas',
        role: 'bills_pocket',
        initialBalanceCents: billsPocketBalanceCents,
        currentBalanceCents: billsPocketBalanceCents,
        reservedTotalCents: pocketReservedCents,
        freeBalanceCents: billsPocketBalanceCents - pocketReservedCents,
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

    return {
      patrimony: {
        totalCents: 800_000,
        byRole: {
          operationalCents: 500_000,
          billsPocketCents: billsPocketBalanceCents,
          goalPocketCents: 0,
          emergencyReserveCents: 0,
        },
        evolution: [
          {
            month: '2026-07',
            totalCents: 750_000,
            operationalCents: 450_000,
            billsPocketCents: 300_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
          {
            month: '2026-08',
            totalCents: 760_000,
            operationalCents: 460_000,
            billsPocketCents: 300_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
          {
            month: '2026-09',
            totalCents: 770_000,
            operationalCents: 470_000,
            billsPocketCents: 300_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
          {
            month: '2026-10',
            totalCents: 780_000,
            operationalCents: 480_000,
            billsPocketCents: 300_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
          {
            month: '2026-11',
            totalCents: 790_000,
            operationalCents: 490_000,
            billsPocketCents: 300_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
          {
            month: '2026-12',
            totalCents: 800_000,
            operationalCents: 500_000,
            billsPocketCents: 300_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
        ],
      },
      cdi: {
        annualRateBps: 1415,
        referenceDate: '2026-12-27',
        isFallback: false,
      },
      emergencyReserve: {
        totalBalanceCents: 0,
        averageMonthlyCostCents: null,
        costSource: 'none',
        coverageMonths: null,
      },
      accounts,
      reservations,
      yields: {
        referenceMonth: '2026-12',
        referenceYear: 2026,
        realized: {
          monthCents: 0,
          yearCents: 0,
          byAccount: [],
        },
        projected: {
          nextMonthCents: 0,
          next12MonthsCents: 0,
          eligibleAccountsCount: 0,
          eligibleBalanceCents: 0,
          byAccount: [],
        },
      },
    };
  }

  await page.route('**/api/v1/wallet**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildWalletPayload()),
    });
  });

  // Simula GET /api/v1/transactions retornando apenas TV (provar que /carteira nao depende mais do limit=50)
  await page.route('**/api/v1/transactions**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        transactions: [
          {
            id: CR015_IDS.txTv,
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            status: 'pending',
            amountCents: 3_000,
            description: 'TV',
            notes: null,
            dueDate: '2026-12-10',
            paidDate: null,
            paidAt: null,
            effectiveDate: '2026-12-10',
            accountId: CR015_IDS.opAccount,
            categoryId: null,
            transferGroupId: null,
            installmentGroupId: null,
            installmentNumber: null,
            installmentTotal: null,
            reservedAmountCents: 3_000,
            coverageStatus: 'reserved',
            version: 1,
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-01T10:00:00.000Z',
          },
        ],
        nextCursor: null,
        totalCount: 1,
        summary: {
          consolidated: { incomeCents: 0, expenseCents: 0, balanceCents: 0 },
          planned: { incomeCents: 0, expenseCents: 3_000, balanceCents: -3_000 },
        },
      }),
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

  await page.route('**/api/v1/notifications**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ unreadCount: 0, notifications: [] }),
    });
  });

  await page.route('**/api/v1/reservations/*', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const id = url.pathname.split('/').pop() ?? '';
    const idempotencyKey = req.headers()['idempotency-key'] ?? null;

    if (method === 'PATCH') {
      const body = req.postDataJSON() as {
        reservedAmountCents: number;
        expectedVersion: number;
      };
      reservationCalls.push({
        method,
        pathname: url.pathname,
        search: url.search,
        body,
        idempotencyKey,
      });

      const current = reservations.find((r) => r.id === id);
      if (!current) {
        await route.fulfill({ status: 404, body: JSON.stringify({ error: { code: 'NOT_FOUND' } }) });
        return;
      }

      const nextReserved = body.reservedAmountCents;
      const nextUncovered = Math.max(0, current.targetAmountCents - nextReserved);
      const nextStatus =
        nextUncovered === 0
          ? 'reserved'
          : nextReserved > 0
            ? 'partially_reserved'
            : 'unreserved';
      const nextVersion = current.version + 1;

      reservations = reservations.map((r) =>
        r.id === id
          ? {
              ...r,
              reservedAmountCents: nextReserved,
              totalReservedCents: nextReserved,
              uncoveredCents: nextUncovered,
              coverageStatus: nextStatus,
              version: nextVersion,
            }
          : r,
      );

      const totalPocketReserved = reservations
        .filter((r) => r.billsPocketAccountId === CR015_IDS.billsPocket)
        .reduce((sum, r) => sum + r.reservedAmountCents, 0);

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          reservation: {
            id: current.id,
            billsPocketAccountId: current.billsPocketAccountId,
            transactionId: current.transactionId,
            invoiceId: current.invoiceId,
            reservedAmountCents: nextReserved,
            version: nextVersion,
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-29T12:00:00.000Z',
          },
          transactionCoverageStatus: nextStatus,
          transactionReservedTotalCents: nextReserved,
          pocketFreeBalanceCents: billsPocketBalanceCents - totalPocketReserved,
        }),
      });
      return;
    }

    if (method === 'DELETE') {
      reservationCalls.push({
        method,
        pathname: url.pathname,
        search: url.search,
        body: null,
        idempotencyKey,
      });

      reservations = reservations.filter((r) => r.id !== id);
      const totalPocketReserved = reservations
        .filter((r) => r.billsPocketAccountId === CR015_IDS.billsPocket)
        .reduce((sum, r) => sum + r.reservedAmountCents, 0);

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          deleted: true,
          pocketFreeBalanceCents: billsPocketBalanceCents - totalPocketReserved,
        }),
      });
      return;
    }

    await route.fallback();
  });

  return {
    getReservationCalls: () => reservationCalls,
  };
}

test.describe('CR-015 — Listagem completa de reservas ativas na Caixinha de Contas (/carteira)', () => {
  test('exibe paridade exata entre Reservado e a soma das pendências/faturas (100% e parciais), badges, ícones e WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    await mockCr015WalletApi(page);
    await page.goto('/carteira');

    await expect(page.getByRole('heading', { level: 1, name: 'Carteira' })).toBeVisible();

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(billsCard).toBeVisible();

    // Cabeçalho da Caixinha: Saldo R$ 3.000,00 | Reservado R$ 1.378,60 | Livre R$ 1.621,40
    await expect(billsCard).toContainText('R$ 3.000,00');
    await expect(billsCard).toContainText('R$ 1.378,60');
    await expect(billsCard).toContainText('R$ 1.621,40');

    // Lista PENDÊNCIAS RESERVADAS deve conter os 4 itens desta caixinha e excluir item de outra caixinha
    const rowTv = billsCard.getByRole('button', { name: 'Ajustar reserva de TV' });
    const rowCondo = billsCard.getByRole('button', { name: 'Ajustar reserva de Condomínio' });
    const rowInvItau = billsCard.getByRole('button', {
      name: 'Ajustar reserva de Fatura Itaú (2026-12)',
    });
    const rowInvNubank = billsCard.getByRole('button', {
      name: 'Ajustar reserva de Fatura Nubank (2026-12)',
    });

    await expect(rowTv).toBeVisible();
    await expect(rowCondo).toBeVisible();
    await expect(rowInvItau).toBeVisible();
    await expect(rowInvNubank).toBeVisible();
    await expect(billsCard.getByText('Reserva de outra caixinha')).toHaveCount(0);

    // Paridade matemática exata: Σ(valor reservado dos itens listados) === Reservado do cabeçalho (R$ 1.378,60)
    const reservationButtons = billsCard.getByRole('button', { name: /^Ajustar reserva de / });
    await expect(reservationButtons).toHaveCount(4);

    let sumListedReservedCents = 0;
    const count = await reservationButtons.count();
    for (let i = 0; i < count; i += 1) {
      const text = await reservationButtons.nth(i).innerText();
      const pairMatch = text.match(/(R\$\s*[\d.]+,\d{2})\s+de\s+(R\$\s*[\d.]+,\d{2})/);
      expect(pairMatch, `Formato "R$ X de R$ Y" ausente em "${text}"`).not.toBeNull();
      sumListedReservedCents += parseBrlToCents(pairMatch![1]!);
    }
    expect(sumListedReservedCents).toBe(137_860);

    // Badges semânticos e texto "Falta R$ Z" apenas nas parciais
    await expect(rowTv).toContainText('Reservada');
    await expect(rowTv).toContainText('R$ 30,00 de R$ 30,00');
    await expect(rowTv).not.toContainText('Falta');

    await expect(rowCondo).toContainText('37% reservada');
    await expect(rowCondo).toContainText('R$ 148,60 de R$ 400,00');
    await expect(rowCondo).toContainText('Falta R$ 251,40');

    await expect(rowInvItau).toContainText('Reservada');
    await expect(rowInvItau).toContainText('R$ 1.000,00 de R$ 1.000,00');
    await expect(rowInvItau).not.toContainText('Falta');

    await expect(rowInvNubank).toContainText('40% reservada');
    await expect(rowInvNubank).toContainText('R$ 200,00 de R$ 500,00');
    await expect(rowInvNubank).toContainText('Falta R$ 300,00');

    // Indicador visual de fatura (CreditCardIcon dentro do botão da linha apenas para faturas)
    await expect(rowTv.locator('svg')).toHaveCount(0);
    await expect(rowCondo.locator('svg')).toHaveCount(0);
    await expect(rowInvItau.locator('svg')).toHaveCount(1);
    await expect(rowInvNubank.locator('svg')).toHaveCount(1);

    // Zero nested-interactive dentro das linhas de reserva
    const nestedCount = await reservationButtons.locator('button, a, input, select').count();
    expect(nestedCount).toBe(0);

    // Alvos de toque >= 44x44px no mobile (390px)
    if (testInfo.project.name === 'iphone-390') {
      for (let i = 0; i < count; i += 1) {
        const box = await reservationButtons.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.width).toBeGreaterThanOrEqual(44);
      }
    }

    // Invariantes visuais e WCAG 2.1 AA
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-015 /carteira (${testInfo.project.name})`,
    );
  });

  test('abre ReservationSheet em modo Ajustar reserva com botão Desreservar, reduz (PATCH) e desreserva (DELETE) despesa e fatura', async ({
    page,
  }, testInfo) => {
    const controller = await mockCr015WalletApi(page);
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(billsCard).toBeVisible();

    // 1) Despesa parcialmente reservada (Condomínio): reduzir via PATCH
    await billsCard.getByRole('button', { name: 'Ajustar reserva de Condomínio' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Ajustar reserva' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Desreservar' })).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-015 ReservationSheet despesa (${testInfo.project.name})`,
    );

    await dialog.getByRole('radio', { name: 'Definir total' }).click();
    const expenseInput = dialog.getByLabel('Valor reservado para esta conta');
    await expenseInput.click();
    await expenseInput.fill('10000'); // R$ 100,00
    await dialog.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(dialog).toBeHidden();

    // Verifica PATCH /api/v1/reservations/:id com expectedVersion e Idempotency-Key
    const callsAfterPatchTx = controller.getReservationCalls();
    expect(callsAfterPatchTx).toHaveLength(1);
    expect(callsAfterPatchTx[0]).toMatchObject({
      method: 'PATCH',
      pathname: `/api/v1/reservations/${CR015_IDS.resTxCondo}`,
      body: { reservedAmountCents: 10_000, expectedVersion: 1 },
    });
    expect(callsAfterPatchTx[0]?.idempotencyKey).toBeTruthy();

    // Cabeçalho e linha atualizados: 1378,60 - 48,60 = 1330,00; Condomínio = 25% reservada, Falta R$ 300,00
    await expect(billsCard).toContainText('R$ 1.330,00');
    const rowCondo = billsCard.getByRole('button', { name: 'Ajustar reserva de Condomínio' });
    await expect(rowCondo).toContainText('25% reservada');
    await expect(rowCondo).toContainText('R$ 100,00 de R$ 400,00');
    await expect(rowCondo).toContainText('Falta R$ 300,00');

    // 2) Desreservar despesa (Condomínio) via DELETE
    await rowCondo.click();
    await expect(dialog.getByRole('heading', { name: 'Ajustar reserva' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Desreservar' }).click();
    await dialog.getByRole('button', { name: 'Remover reserva' }).click();
    await expect(dialog).toBeHidden();

    const callsAfterDeleteTx = controller.getReservationCalls();
    expect(callsAfterDeleteTx).toHaveLength(2);
    expect(callsAfterDeleteTx[1]).toMatchObject({
      method: 'DELETE',
      pathname: `/api/v1/reservations/${CR015_IDS.resTxCondo}`,
      search: '?expectedVersion=2',
    });
    expect(callsAfterDeleteTx[1]?.idempotencyKey).toBeTruthy();

    await expect(rowCondo).toHaveCount(0);
    await expect(billsCard).toContainText('R$ 1.230,00');

    // 3) Fatura parcialmente reservada (Fatura Nubank): reduzir via PATCH
    const rowInvNubank = billsCard.getByRole('button', {
      name: 'Ajustar reserva de Fatura Nubank (2026-12)',
    });
    await rowInvNubank.click();
    await expect(dialog.getByRole('heading', { name: 'Ajustar reserva' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Desreservar' })).toBeVisible();

    await dialog.getByRole('radio', { name: 'Definir total' }).click();
    const invoiceInput = dialog.getByLabel('Valor reservado para esta fatura');
    await invoiceInput.click();
    await invoiceInput.fill('15000'); // R$ 150,00
    await dialog.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(dialog).toBeHidden();

    const callsAfterPatchInv = controller.getReservationCalls();
    expect(callsAfterPatchInv).toHaveLength(3);
    expect(callsAfterPatchInv[2]).toMatchObject({
      method: 'PATCH',
      pathname: `/api/v1/reservations/${CR015_IDS.resInvNubank}`,
      body: { reservedAmountCents: 15_000, expectedVersion: 3 },
    });
    expect(callsAfterPatchInv[2]?.idempotencyKey).toBeTruthy();

    await expect(billsCard).toContainText('R$ 1.180,00');
    await expect(rowInvNubank).toContainText('30% reservada');
    await expect(rowInvNubank).toContainText('R$ 150,00 de R$ 500,00');
    await expect(rowInvNubank).toContainText('Falta R$ 350,00');

    // 4) Desreservar fatura (Fatura Nubank) via DELETE
    await rowInvNubank.click();
    await dialog.getByRole('button', { name: 'Desreservar' }).click();
    await dialog.getByRole('button', { name: 'Remover reserva' }).click();
    await expect(dialog).toBeHidden();

    const callsAfterDeleteInv = controller.getReservationCalls();
    expect(callsAfterDeleteInv).toHaveLength(4);
    expect(callsAfterDeleteInv[3]).toMatchObject({
      method: 'DELETE',
      pathname: `/api/v1/reservations/${CR015_IDS.resInvNubank}`,
      search: '?expectedVersion=4',
    });
    expect(callsAfterDeleteInv[3]?.idempotencyKey).toBeTruthy();

    await expect(rowInvNubank).toHaveCount(0);
    // Restam apenas TV (R$ 30,00) + Fatura Itaú (R$ 1.000,00) = R$ 1.030,00
    await expect(billsCard).toContainText('R$ 1.030,00');
    await expect(billsCard.getByRole('button', { name: /^Ajustar reserva de / })).toHaveCount(2);

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-015 pós-mutações (${testInfo.project.name})`,
    );
  });
});
