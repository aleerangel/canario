import { expect, test, type Page } from '@playwright/test';
import type {
  TransactionDto,
  TransactionsSummaryDto,
} from '../../src/domain/contracts/transactions';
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

const CR018_IDS = {
  operationalAccount: '11111111-1111-4111-8111-111111111801',
  billsPocket: '22222222-2222-4222-8222-222222221802',
  catHousing: '66666666-6666-4666-8666-666666661801',
  txHighValue: '88888888-8888-4888-8888-888888881801',
  txExtractPartial: '88888888-8888-4888-8888-888888881802',
  invNubank: '77777777-7777-4777-8777-777777771801',
  resInvNubank: '99999999-9999-4999-8999-999999991801',
  resTxHighValue: '99999999-9999-4999-8999-999999991802',
  resTxExtractPartial: '99999999-9999-4999-8999-999999991803',
} as const;

interface RecordedReservationCall {
  method: string;
  pathname: string;
  search: string;
  body: Record<string, unknown> | null;
  idempotencyKey: string | null;
}

function getCurrentYearMonth(): string {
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

async function mockCr018Api(page: Page) {
  await mockAuthenticatedSession(page);

  const currentMonth = getCurrentYearMonth();
  const currentYear = Number(currentMonth.slice(0, 4));
  const reservationCalls: RecordedReservationCall[] = [];

  // Caixinha de Contas:
  // - Fatura Nubank: R$ 500,00 (já reservado R$ 348,60 -> falta R$ 151,40)
  // - Aluguel Residencial: R$ 12.345,67 (100% reservado -> falta R$ 0,00)
  // - Internet Fibra Vivo (Extrato): R$ 200,00 (já reservado R$ 120,00 -> falta R$ 80,00)
  // Total reservado inicial: 34_860 + 1_234_567 + 12_000 = 1_281_427
  // Saldo total na Caixinha: 1_281_427 + 2_500 = 1_283_927 (livre inicial = R$ 25,00)
  const billsPocketBalanceCents = 1_283_927;

  let reservations: WalletReservationItemDto[] = [
    {
      id: CR018_IDS.resInvNubank,
      billsPocketAccountId: CR018_IDS.billsPocket,
      targetType: 'invoice',
      transactionId: null,
      invoiceId: CR018_IDS.invNubank,
      description: `Fatura Nubank (${currentMonth})`,
      dueDate: `${currentMonth}-15`,
      targetAmountCents: 50_000,
      reservedAmountCents: 34_860,
      totalReservedCents: 34_860,
      uncoveredCents: 15_140,
      coverageStatus: 'partially_reserved',
      version: 1,
    },
    {
      id: CR018_IDS.resTxHighValue,
      billsPocketAccountId: CR018_IDS.billsPocket,
      targetType: 'transaction',
      transactionId: CR018_IDS.txHighValue,
      invoiceId: null,
      description: 'Aluguel Residencial',
      dueDate: `${currentMonth}-20`,
      targetAmountCents: 1_234_567,
      reservedAmountCents: 1_234_567,
      totalReservedCents: 1_234_567,
      uncoveredCents: 0,
      coverageStatus: 'reserved',
      version: 1,
    },
    {
      id: CR018_IDS.resTxExtractPartial,
      billsPocketAccountId: CR018_IDS.billsPocket,
      targetType: 'transaction',
      transactionId: CR018_IDS.txExtractPartial,
      invoiceId: null,
      description: 'Internet Fibra Vivo',
      dueDate: `${currentMonth}-22`,
      targetAmountCents: 20_000,
      reservedAmountCents: 12_000,
      totalReservedCents: 12_000,
      uncoveredCents: 8_000,
      coverageStatus: 'partially_reserved',
      version: 1,
    },
  ];

  const buildWalletPayload = (): WalletOverviewResponseDto => {
    const reservedTotalCents = reservations.reduce((acc, r) => acc + r.reservedAmountCents, 0);
    const freeBalanceCents = Math.max(0, billsPocketBalanceCents - reservedTotalCents);
    const accounts: AccountSummaryDto[] = [
      {
        id: CR018_IDS.operationalAccount,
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
        id: CR018_IDS.billsPocket,
        name: 'Caixinha de Contas',
        role: 'bills_pocket',
        initialBalanceCents: billsPocketBalanceCents,
        currentBalanceCents: billsPocketBalanceCents,
        reservedTotalCents,
        freeBalanceCents,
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
        totalCents: 500_000 + billsPocketBalanceCents,
        byRole: {
          operationalCents: 500_000,
          billsPocketCents: billsPocketBalanceCents,
          goalPocketCents: 0,
          emergencyReserveCents: 0,
        },
        evolution: [
          {
            month: currentMonth,
            totalCents: 500_000 + billsPocketBalanceCents,
            operationalCents: 500_000,
            billsPocketCents: billsPocketBalanceCents,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
        ],
      },
      cdi: {
        annualRateBps: 1415,
        referenceDate: `${currentMonth}-28`,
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
        referenceMonth: currentMonth,
        referenceYear: currentYear,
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
  };

  const buildExtractTransactions = (): TransactionDto[] => {
    const resExtract = reservations.find((r) => r.transactionId === CR018_IDS.txExtractPartial);
    const reservedCents = resExtract?.reservedAmountCents ?? 0;
    const coverageStatus =
      reservedCents >= 20_000 ? 'reserved' : reservedCents > 0 ? 'partially_reserved' : 'unreserved';
    return [
      {
        id: CR018_IDS.txExtractPartial,
        kind: 'expense',
        direction: 'out',
        scope: 'personal',
        status: 'pending',
        amountCents: 20_000,
        description: 'Internet Fibra Vivo',
        notes: null,
        dueDate: `${currentMonth}-22`,
        paidDate: null,
        paidAt: null,
        effectiveDate: `${currentMonth}-22`,
        accountId: CR018_IDS.operationalAccount,
        categoryId: CR018_IDS.catHousing,
        transferGroupId: null,
        installmentGroupId: null,
        installmentNumber: null,
        installmentTotal: null,
        reservedAmountCents: reservedCents,
        coverageStatus,
        version: 1,
        createdAt: `${currentMonth}-01T10:00:00.000Z`,
        updatedAt: `${currentMonth}-01T10:00:00.000Z`,
      },
    ];
  };

  await page.route('**/api/v1/categories**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        categories: [
          {
            id: CR018_IDS.catHousing,
            name: 'Moradia',
            kind: 'expense',
            colorToken: 'accent-brand',
            icon: 'home',
            monthlyLimitCents: null,
            archivedAt: null,
            version: 1,
          },
        ],
      }),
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
      body: JSON.stringify({ notifications: [], unreadCount: 0 }),
    });
  });

  await page.route('**/api/v1/wallet**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildWalletPayload()),
    });
  });

  await page.route('**/api/v1/accounts**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accounts: buildWalletPayload().accounts }),
    });
  });

  await page.route('**/api/v1/transactions**', async (route) => {
    const transactions = buildExtractTransactions();
    const summary: TransactionsSummaryDto = {
      consolidated: { incomeCents: 0, expenseCents: 0, balanceCents: 0 },
      planned: { incomeCents: 0, expenseCents: 20_000, balanceCents: -20_000 },
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        transactions,
        nextCursor: null,
        totalCount: transactions.length,
        summary,
      }),
    });
  });

  await page.route('**/api/v1/reservations**', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const idempotencyKey = req.headers()['idempotency-key'] ?? null;
    const rawBody = req.postData();
    const body = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null;

    reservationCalls.push({
      method,
      pathname: url.pathname,
      search: url.search,
      body,
      idempotencyKey,
    });

    if (method === 'PATCH') {
      const id = url.pathname.split('/').pop() ?? '';
      const idx = reservations.findIndex((r) => r.id === id);
      if (idx === -1) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'NOT_FOUND', message: 'Reserva não encontrada.' }),
        });
        return;
      }
      const nextAmount = Number(body?.reservedAmountCents ?? 0);
      const current = reservations[idx];
      if (!current) {
        await route.fulfill({ status: 404 });
        return;
      }
      const uncoveredCents = Math.max(0, current.targetAmountCents - nextAmount);
      const updated: WalletReservationItemDto = {
        ...current,
        reservedAmountCents: nextAmount,
        totalReservedCents: nextAmount,
        uncoveredCents,
        coverageStatus: uncoveredCents === 0 ? 'reserved' : 'partially_reserved',
        version: current.version + 1,
      };
      reservations[idx] = updated;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ reservation: updated }),
      });
      return;
    }

    if (method === 'DELETE') {
      const id = url.pathname.split('/').pop() ?? '';
      reservations = reservations.filter((r) => r.id !== id);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deleted: true, id }),
      });
      return;
    }

    await route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'VALIDATION_ERROR',
        message: 'Ja existe uma reserva desta caixinha para esta despesa. Atualize a reserva existente.',
      }),
    });
  });

  return {
    currentMonth,
    getReservationCalls: () => [...reservationCalls],
  };
}

test.describe('CR-018 — ReservationSheet (Falta reservar, modo incremental Adicionar e paridade nas 4 superfícies)', () => {
  test('exibe Falta reservar sem truncamento, valida limites inline, soma no modo Adicionar (+ Livre / Completar) e respeita item 100% reservado com valor elevado', async ({
    page,
  }, testInfo) => {
    const controller = await mockCr018Api(page);
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(billsCard).toBeVisible();

    // 1. Abre fatura parcialmente reservada: R$ 500,00 | Já reservado R$ 348,60 | Falta R$ 151,40 | Livre R$ 25,00
    const rowNubank = billsCard.getByRole('button', {
      name: `Ajustar reserva de Fatura Nubank (${controller.currentMonth})`,
    });
    await rowNubank.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Ajustar reserva' })).toBeVisible();
    await expect(dialog).toContainText('Já reservado');
    await expect(dialog).toContainText('R$ 348,60');
    await expect(dialog).toContainText('Falta reservar');
    await expect(dialog).toContainText('R$ 151,40');
    await expect(dialog).toContainText('Livre na Caixinha');
    await expect(dialog).toContainText('R$ 25,00');

    // Abre em modo Adicionar com MoneyInput em R$ 0,00
    const addTab = dialog.getByRole('radio', { name: 'Adicionar' });
    const totalTab = dialog.getByRole('radio', { name: 'Definir total' });
    await expect(addTab).toHaveAttribute('aria-checked', 'true');
    await expect(totalTab).toHaveAttribute('aria-checked', 'false');

    const addInput = dialog.getByLabel('Valor a adicionar à reserva');
    await expect(addInput).toHaveValue('0,00');

    // Validação inline: R$ 0,00 bloqueado sem disparar requisição
    await dialog.getByRole('button', { name: 'Adicionar à reserva' }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      'Informe um valor maior que R$ 0,00 para adicionar à reserva, ou alterne para Definir total.',
    );
    expect(controller.getReservationCalls()).toHaveLength(0);

    // Validação inline: valor maior que Falta reservar (R$ 151,40)
    await addInput.click();
    await addInput.fill('20000');
    await dialog.getByRole('button', { name: 'Adicionar à reserva' }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      'O valor a adicionar ultrapassa o que falta reservar (R$ 151,40).',
    );
    expect(controller.getReservationCalls()).toHaveLength(0);

    // Validação inline: valor maior que Livre na Caixinha (R$ 25,00)
    await addInput.click();
    await addInput.fill('5000');
    await dialog.getByRole('button', { name: 'Adicionar à reserva' }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      'Saldo livre insuficiente na Caixinha de Contas (livre: R$ 25,00).',
    );
    expect(controller.getReservationCalls()).toHaveLength(0);

    // Atalho + Livre (R$ 25,00) preenche R$ 25,00 e exibe pré-visualização explícita
    await dialog.getByRole('button', { name: '+ Livre (R$ 25,00)' }).click();
    await expect(addInput).toHaveValue('25,00');
    await expect(dialog).toContainText('Novo total reservado:');
    await expect(dialog).toContainText('R$ 373,60');
    await expect(dialog).toContainText('Faltará R$ 126,40');

    // Invariantes visuais e A11y com o sheet aberto em modo Adicionar + pré-visualização
    const summaryMoneyCheck = await dialog.evaluate((dialogEl) => {
      const els = Array.from(dialogEl.querySelectorAll('.money-value'));
      return els.map((el) => {
        const style = window.getComputedStyle(el);
        return {
          text: el.textContent?.trim() ?? '',
          fontVariantNumeric: style.fontVariantNumeric,
          overflowsX: el.scrollWidth > el.clientWidth + 1,
        };
      });
    });
    expect(summaryMoneyCheck.length).toBeGreaterThanOrEqual(5);
    for (const item of summaryMoneyCheck) {
      expect(item.fontVariantNumeric, `tabular-nums em "${item.text}"`).toContain('tabular-nums');
      expect(item.overflowsX, `overflow em "${item.text}"`).toBe(false);
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-018 ReservationSheet modo Adicionar (${testInfo.project.name})`,
    );

    // Confirma adição incremental -> envia PATCH com 37_360 (34_860 + 2_500)
    await dialog.getByRole('button', { name: 'Adicionar à reserva' }).click();
    await expect(dialog).toBeHidden();

    const callsAfterAdd = controller.getReservationCalls();
    expect(callsAfterAdd).toHaveLength(1);
    expect(callsAfterAdd[0]).toMatchObject({
      method: 'PATCH',
      pathname: `/api/v1/reservations/${CR018_IDS.resInvNubank}`,
      body: { reservedAmountCents: 37_360, expectedVersion: 1 },
    });
    expect(callsAfterAdd[0]?.idempotencyKey).toBeTruthy();

    await expect(rowNubank).toContainText('R$ 373,60 de R$ 500,00');
    await expect(rowNubank).toContainText('Falta R$ 126,40');

    // 2. Item 100% reservado com valor elevado (>= R$ 10.000,00): Aluguel Residencial R$ 12.345,67
    const rowHighValue = billsCard.getByRole('button', {
      name: 'Ajustar reserva de Aluguel Residencial',
    });
    await rowHighValue.click();
    await expect(dialog.getByRole('heading', { name: 'Ajustar reserva' })).toBeVisible();
    await expect(dialog).toContainText('R$ 12.345,67');
    await expect(dialog).toContainText('Falta reservar');
    await expect(dialog).toContainText('R$ 0,00');

    // Sem aba Adicionar em item 100% reservado
    await expect(dialog.getByRole('radio', { name: 'Adicionar' })).toHaveCount(0);
    await expect(dialog.getByLabel('Valor reservado para esta conta')).toHaveValue('12.345,67');

    // Zero truncamento e zero overflow com valor >= R$ 10.000,00 em 390px e 1920px
    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-018 ReservationSheet 100% reservado alto valor (${testInfo.project.name})`,
    );

    // Desreserva item 100% reservado para liberar saldo livre na Caixinha (fluxo seguro em 2 passos)
    await dialog.getByRole('button', { name: 'Desreservar' }).click();
    await expect(dialog).toContainText('Reserva será removida');
    await dialog.getByRole('button', { name: 'Remover reserva' }).click();
    await expect(dialog).toBeHidden();

    const callsAfterDelete = controller.getReservationCalls();
    expect(callsAfterDelete).toHaveLength(2);
    expect(callsAfterDelete[1]).toMatchObject({
      method: 'DELETE',
      pathname: `/api/v1/reservations/${CR018_IDS.resTxHighValue}`,
      search: '?expectedVersion=1',
    });

    // 3. Reabre Fatura Nubank (agora com Livre = R$ 12.345,67 >= Falta R$ 126,40) -> atalho Completar
    await rowNubank.click();
    await expect(dialog.getByRole('radio', { name: 'Adicionar' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await dialog.getByRole('button', { name: 'Completar (R$ 126,40)' }).click();
    await expect(dialog).toContainText('Novo total reservado:');
    await expect(dialog).toContainText('R$ 500,00');
    await expect(dialog).toContainText('100% reservada');

    await dialog.getByRole('button', { name: 'Adicionar à reserva' }).click();
    await expect(dialog).toBeHidden();

    const callsAfterComplete = controller.getReservationCalls();
    expect(callsAfterComplete).toHaveLength(3);
    expect(callsAfterComplete[2]).toMatchObject({
      method: 'PATCH',
      pathname: `/api/v1/reservations/${CR018_IDS.resInvNubank}`,
      body: { reservedAmountCents: 50_000, expectedVersion: 2 },
    });
  });

  test('garante paridade no /extrato ao abrir Ajustar reserva de despesa parcialmente reservada (resolve ID/version, PATCH incremental e DELETE sem POST duplicado)', async ({
    page,
  }, testInfo) => {
    const controller = await mockCr018Api(page);
    await page.goto('/extrato');

    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();
    await page.getByText('Internet Fibra Vivo', { exact: true }).click();

    // Abre TransactionSheet e aciona Ajustar reserva
    const txDialog = page.getByRole('dialog');
    await expect(txDialog).toBeVisible();
    await txDialog.getByRole('button', { name: 'Ajustar reserva' }).click();

    const reserveDialog = page.getByRole('dialog');
    await expect(reserveDialog.getByRole('heading', { name: 'Ajustar reserva' })).toBeVisible();
    await expect(reserveDialog).toContainText('Já reservado');
    await expect(reserveDialog).toContainText('R$ 120,00');
    await expect(reserveDialog).toContainText('Falta reservar');
    await expect(reserveDialog).toContainText('R$ 80,00');
    await expect(reserveDialog).toContainText('Livre na Caixinha');
    await expect(reserveDialog).toContainText('R$ 25,00');

    // Aguarda lookup de reservationId/version concluir e exibe botão Desreservar
    await expect(reserveDialog.getByRole('button', { name: 'Desreservar' })).toBeVisible();

    // Excesso de saldo livre exibe atalho para gerenciar reservas na Caixinha de Contas
    const addInput = reserveDialog.getByLabel('Valor a adicionar à reserva');
    await addInput.click();
    await addInput.fill('5000');
    await reserveDialog.getByRole('button', { name: 'Adicionar à reserva' }).click();
    await expect(reserveDialog.getByRole('alert')).toContainText(
      'Saldo livre insuficiente na Caixinha de Contas (livre: R$ 25,00).',
    );
    await expect(
      reserveDialog.getByRole('button', { name: 'Gerenciar reservas na Caixinha de Contas' }),
    ).toBeVisible();

    // Usa + Livre (R$ 25,00) e confirma PATCH (sem disparar POST duplicado)
    await reserveDialog.getByRole('button', { name: '+ Livre (R$ 25,00)' }).click();
    await expect(reserveDialog).toContainText('R$ 145,00');
    await expect(reserveDialog).toContainText('Faltará R$ 55,00');

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-018 /extrato ReservationSheet (${testInfo.project.name})`,
    );

    await reserveDialog.getByRole('button', { name: 'Adicionar à reserva' }).click();
    await expect(reserveDialog).toBeHidden();

    const callsAfterPatch = controller.getReservationCalls();
    expect(callsAfterPatch).toHaveLength(1);
    expect(callsAfterPatch[0]).toMatchObject({
      method: 'PATCH',
      pathname: `/api/v1/reservations/${CR018_IDS.resTxExtractPartial}`,
      body: { reservedAmountCents: 14_500, expectedVersion: 1 },
    });

    // Reabre no /extrato e remove reserva via DELETE
    await page.getByText('Internet Fibra Vivo', { exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ajustar reserva' }).click();

    const deleteDialog = page.getByRole('dialog');
    await expect(deleteDialog.getByRole('button', { name: 'Desreservar' })).toBeVisible();
    await deleteDialog.getByRole('button', { name: 'Desreservar' }).click();
    await deleteDialog.getByRole('button', { name: 'Remover reserva' }).click();
    await expect(deleteDialog).toBeHidden();

    const callsAfterDelete = controller.getReservationCalls();
    expect(callsAfterDelete).toHaveLength(2);
    expect(callsAfterDelete[1]).toMatchObject({
      method: 'DELETE',
      pathname: `/api/v1/reservations/${CR018_IDS.resTxExtractPartial}`,
      search: '?expectedVersion=2',
    });
  });
});
