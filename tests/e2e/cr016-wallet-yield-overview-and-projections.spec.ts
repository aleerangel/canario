import { expect, type Page, test } from '@playwright/test';
import { calculateCdiProjection } from '../../src/domain/cdi';
import type {
  AccountSummaryDto,
  WalletOverviewResponseDto,
} from '../../src/domain/contracts/wallet';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockAuthenticatedSession,
} from './helpers/auth-mock';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';

const CR016_IDS = {
  opAccount: '11111111-1111-4111-8111-111111111601',
  billsPocket: '22222222-2222-4222-8222-222222222602',
  emergencyReserve: '33333333-3333-4333-8333-333333333603',
  goalPocket: '44444444-4444-4444-8444-444444444604',
  archivedPocket: '55555555-5555-4555-8555-555555555605',
} as const;

function parseBrlToCents(brlText: string): number {
  const match = brlText.match(/R\$\s*([\d.]+,\d{2})/);
  if (!match?.[1]) {
    throw new Error(`Valor monetário BRL inválido: "${brlText}"`);
  }
  const normalized = match[1].replace(/\./g, '').replace(',', '');
  return Number.parseInt(normalized, 10);
}

async function mockCommonWalletSupportRoutes(page: Page): Promise<void> {
  await page.route('**/api/v1/transactions**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        transactions: [],
        nextCursor: null,
        totalCount: 0,
        summary: {
          consolidated: { incomeCents: 0, expenseCents: 0, balanceCents: 0 },
          planned: { incomeCents: 0, expenseCents: 0, balanceCents: 0 },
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
}

function buildFullCr016Payload(): WalletOverviewResponseDto {
  const annualCdiBps = 1415; // 14,15% a.a.
  const todayIso = '2026-12-29';

  const reserveProj = calculateCdiProjection({
    currentBalanceCents: 3_000_000, // R$ 30.000,00
    annualCdiBps,
    cdiPercentBps: 10_500, // 105% CDI
    targetAmountCents: 3_600_000,
    targetDate: null, // IR 22,5%
    todayIsoDate: todayIso,
  });

  const goalProj = calculateCdiProjection({
    currentBalanceCents: 1_500_000, // R$ 15.000,00
    annualCdiBps,
    cdiPercentBps: 11_000, // 110% CDI
    targetAmountCents: 2_500_000,
    targetDate: '2029-12-29', // > 720 dias -> IR 15,0%
    todayIsoDate: todayIso,
  });

  const accounts: AccountSummaryDto[] = [
    {
      id: CR016_IDS.opAccount,
      name: 'Nubank Conta',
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
      updatedAt: '2026-12-29T10:00:00.000Z',
    },
    {
      id: CR016_IDS.billsPocket,
      name: 'Contas', // Deve ser normalizado para "Caixinha de Contas" na UI
      role: 'bills_pocket',
      initialBalanceCents: 1_000_000,
      currentBalanceCents: 1_000_000,
      reservedTotalCents: 200_000,
      freeBalanceCents: 800_000,
      cdiPercentBps: 10_000,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
      totalYieldCents: 85_420,
      averageMonthlyContributionCents: 0,
      cdiProjection: null, // CR-019: bills_pocket nunca possui projeção CDI
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-29T10:00:00.000Z',
    },
    {
      id: CR016_IDS.emergencyReserve,
      name: 'Reserva Emergência',
      role: 'emergency_reserve',
      initialBalanceCents: 3_000_000,
      currentBalanceCents: 3_000_000,
      reservedTotalCents: 0,
      freeBalanceCents: 3_000_000,
      cdiPercentBps: 10_500,
      targetAmountCents: 3_600_000,
      targetDate: null,
      targetMonths: 6,
      totalYieldCents: 312_500,
      averageMonthlyContributionCents: 150_000,
      cdiProjection: reserveProj,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-29T10:00:00.000Z',
    },
    {
      id: CR016_IDS.goalPocket,
      name: 'Viagem Japão',
      role: 'goal_pocket',
      initialBalanceCents: 1_500_000,
      currentBalanceCents: 1_500_000,
      reservedTotalCents: 0,
      freeBalanceCents: 1_500_000,
      cdiPercentBps: 11_000,
      targetAmountCents: 2_500_000,
      targetDate: '2029-12-29',
      targetMonths: null,
      totalYieldCents: 164_000,
      averageMonthlyContributionCents: 100_000,
      cdiProjection: goalProj,
      archivedAt: null,
      version: 1,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-12-29T10:00:00.000Z',
    },
  ];

  // CR-019: projeções consolidadas somam apenas emergency_reserve + goal_pocket (excluindo bills_pocket)
  const projectedNextMonthCents =
    reserveProj.projectedNextMonthYieldCents + goalProj.projectedNextMonthYieldCents;
  const projected12MonthsCents =
    reserveProj.projected12MonthsYieldCents + goalProj.projected12MonthsYieldCents;

  return {
    patrimony: {
      totalCents: 6_000_000,
      byRole: {
        operationalCents: 500_000,
        billsPocketCents: 1_000_000,
        goalPocketCents: 1_500_000,
        emergencyReserveCents: 3_000_000,
      },
      evolution: [
        {
          month: '2026-11',
          totalCents: 5_850_000,
          operationalCents: 450_000,
          billsPocketCents: 950_000,
          goalPocketCents: 1_450_000,
          emergencyReserveCents: 3_000_000,
        },
        {
          month: '2026-12',
          totalCents: 6_000_000,
          operationalCents: 500_000,
          billsPocketCents: 1_000_000,
          goalPocketCents: 1_500_000,
          emergencyReserveCents: 3_000_000,
        },
      ],
    },
    cdi: {
      annualRateBps: annualCdiBps,
      referenceDate: '2026-12-28',
      isFallback: false,
    },
    emergencyReserve: {
      totalBalanceCents: 3_000_000,
      averageMonthlyCostCents: 500_000,
      costSource: 'consolidated_average',
      coverageMonths: 6,
    },
    accounts,
    reservations: [],
    yields: {
      referenceMonth: '2026-12',
      referenceYear: 2026,
      realized: {
        monthCents: 8_950 + 28_430 + 16_220, // R$ 536,00
        yearCents: 85_420 + 312_500 + 164_000 + 42_050, // R$ 6.039,70
        byAccount: [
          {
            accountId: CR016_IDS.emergencyReserve,
            accountName: 'Reserva Emergência',
            accountRole: 'emergency_reserve',
            isArchived: false,
            monthCents: 28_430,
            yearCents: 312_500,
          },
          {
            accountId: CR016_IDS.goalPocket,
            accountName: 'Viagem Japão',
            accountRole: 'goal_pocket',
            isArchived: false,
            monthCents: 16_220,
            yearCents: 164_000,
          },
          {
            accountId: CR016_IDS.billsPocket,
            accountName: 'Contas',
            accountRole: 'bills_pocket',
            isArchived: false,
            monthCents: 8_950,
            yearCents: 85_420,
          },
          {
            accountId: CR016_IDS.archivedPocket,
            accountName: 'Meta Carro 2026',
            accountRole: 'goal_pocket',
            isArchived: true,
            monthCents: 0,
            yearCents: 42_050,
          },
        ],
      },
      projected: {
        nextMonthCents: projectedNextMonthCents,
        next12MonthsCents: projected12MonthsCents,
        eligibleAccountsCount: 2,
        eligibleBalanceCents: 4_500_000,
        byAccount: [
          {
            accountId: CR016_IDS.emergencyReserve,
            accountName: 'Reserva Emergência',
            accountRole: 'emergency_reserve',
            currentBalanceCents: 3_000_000,
            cdiPercentBps: 10_500,
            irRateBps: reserveProj.irRateBps,
            netAnnualRateBps: reserveProj.netAnnualRateBps,
            projectedNextMonthYieldCents: reserveProj.projectedNextMonthYieldCents,
            projected12MonthsYieldCents: reserveProj.projected12MonthsYieldCents,
          },
          {
            accountId: CR016_IDS.goalPocket,
            accountName: 'Viagem Japão',
            accountRole: 'goal_pocket',
            currentBalanceCents: 1_500_000,
            cdiPercentBps: 11_000,
            irRateBps: goalProj.irRateBps,
            netAnnualRateBps: goalProj.netAnnualRateBps,
            projectedNextMonthYieldCents: goalProj.projectedNextMonthYieldCents,
            projected12MonthsYieldCents: goalProj.projected12MonthsYieldCents,
          },
        ],
      },
    },
  };
}

test.describe('CR-016 — Rendimentos da carteira, projeções líquidas e rótulo Caixinha de Contas', () => {
  test('exibe realizado Mês/Ano, projeções consolidadas com paridade exata, decomposição ativa/arquivada, normalização Caixinha de Contas e WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const payload = buildFullCr016Payload();
    await mockAuthenticatedSession(page);
    await mockCommonWalletSupportRoutes(page);
    await page.route('**/api/v1/wallet**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
    });

    await page.goto('/carteira');
    await expect(page.getByRole('heading', { level: 1, name: 'Carteira' })).toBeVisible();

    // 1) Padronização do rótulo "Caixinha de Contas" na decomposição patrimonial e no card bills_pocket
    const patrimonyCard = page.getByLabel('Patrimônio consolidado', { exact: true });
    await expect(patrimonyCard).toContainText('Caixinha de Contas');
    await expect(patrimonyCard).not.toContainText('Caixinha Contas');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(billsCard.getByRole('heading', { level: 2, name: 'Caixinha de Contas' })).toBeVisible();
    // CR-019: card individual da bills_pocket mantém badge % CDI e Rendimento acumulado, sem Projeção líquida (12m)
    await expect(billsCard).toContainText('100% CDI');
    await expect(billsCard).toContainText('Rendimento acumulado');
    await expect(billsCard).toContainText('+R$ 854,20');
    await expect(billsCard).not.toContainText('Projeção líquida (12m)');

    // 2) Card "Rendimentos da carteira" — período padrão Mês
    const yieldsCard = page.getByLabel('Rendimentos da carteira', { exact: true });
    await expect(yieldsCard).toBeVisible();
    await expect(
      yieldsCard.getByRole('heading', { level: 2, name: 'Rendimentos da carteira' }),
    ).toBeVisible();

    // Zero cards aninhados (DS-COMP-004): não deve haver descendente com rounded-card dentro do card
    const nestedCardsCount = await yieldsCard.locator('[class*="rounded-card"]').count();
    expect(nestedCardsCount).toBe(0);

    // Realizado no mês (Dez/2026): R$ 536,00 e referência CDI
    await expect(yieldsCard).toContainText('Realizado em Dez/2026');
    await expect(yieldsCard).toContainText('+R$ 536,00');
    await expect(yieldsCard).toContainText('CDI 14,15% a.a. · líquido de IR');
    await expect(yieldsCard).not.toContainText('CDI em cache');

    // Projeção mensal e projeção 12 meses: paridade exata ao centavo com a soma das caixinhas elegíveis
    const expectedMonthly = payload.yields.projected.nextMonthCents;
    const expected12m = payload.yields.projected.next12MonthsCents;

    const projMonthlyText = await yieldsCard
      .locator('div', { hasText: /^Projeção mensal/ })
      .locator('strong')
      .first()
      .innerText();
    const proj12mText = await yieldsCard
      .locator('div', { hasText: /^Projeção 12 meses/ })
      .locator('strong')
      .first()
      .innerText();

    expect(parseBrlToCents(projMonthlyText)).toBe(expectedMonthly);
    expect(parseBrlToCents(proj12mText)).toBe(expected12m);

    // Decomposição por caixinha: ativa clicável, bills_pocket normalizada para "Caixinha de Contas", arquivada com badge e não clicável
    const reserveRowBtn = yieldsCard.getByRole('button', {
      name: 'Abrir ações de Reserva Emergência',
    });
    const goalRowBtn = yieldsCard.getByRole('button', {
      name: 'Abrir ações de Viagem Japão',
    });
    const billsRowBtn = yieldsCard.getByRole('button', {
      name: 'Abrir ações de Caixinha de Contas',
    });

    await expect(reserveRowBtn).toBeVisible();
    await expect(reserveRowBtn).toContainText('105% CDI');
    await expect(reserveRowBtn).toContainText('+R$ 284,30');
    await expect(reserveRowBtn).toContainText('IR 22,5%');

    await expect(goalRowBtn).toBeVisible();
    await expect(goalRowBtn).toContainText('110% CDI');
    await expect(goalRowBtn).toContainText('+R$ 162,20');
    await expect(goalRowBtn).toContainText('IR 15,0%');

    await expect(billsRowBtn).toBeVisible();
    await expect(billsRowBtn).toContainText('Caixinha de Contas');
    await expect(billsRowBtn).toContainText('100% CDI');
    await expect(billsRowBtn).toContainText('+R$ 89,50');
    await expect(billsRowBtn).toContainText('Saldo volátil · sem projeção');
    await expect(billsRowBtn).not.toContainText('IR 22,5%');
    await expect(billsRowBtn).not.toContainText('Proj.');

    // Arquivada exibida com badge "Arquivada", histórico anual no modo mês e NÃO clicável
    await expect(yieldsCard).toContainText('Meta Carro 2026');
    await expect(yieldsCard).toContainText('Arquivada');
    await expect(yieldsCard).toContainText('Ano: +R$ 420,50');
    await expect(
      yieldsCard.getByRole('button', { name: /Meta Carro 2026/ }),
    ).toHaveCount(0);

    // 3) Alternância Mês -> Ano
    const yearOption = yieldsCard.getByRole('radio', { name: 'Ano' });
    await yearOption.click();
    await expect(yieldsCard).toContainText('Realizado em 2026');
    await expect(yieldsCard).toContainText('+R$ 6.039,70');
    await expect(reserveRowBtn).toContainText('+R$ 3.125,00');
    await expect(goalRowBtn).toContainText('+R$ 1.640,00');
    await expect(billsRowBtn).toContainText('+R$ 854,20');
    await expect(yieldsCard).toContainText('+R$ 420,50');
    await expect(yieldsCard).toContainText('Histórico realizado');

    // Volta para Mês
    await yieldsCard.getByRole('radio', { name: 'Mês' }).click();
    await expect(yieldsCard).toContainText('Realizado em Dez/2026');
    await expect(yieldsCard).toContainText('+R$ 536,00');

    // 4) Alvos de toque >= 44x44px no mobile (iphone-390)
    if (testInfo.project.name === 'iphone-390') {
      const clickableRows = [reserveRowBtn, goalRowBtn, billsRowBtn];
      for (const row of clickableRows) {
        const box = await row.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.width).toBeGreaterThanOrEqual(44);
      }
    }

    // 5) Invariantes visuais e WCAG 2.1 AA
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-016 /carteira completo (${testInfo.project.name})`,
    );

    // 6) Clicar na caixinha ativa abre AccountActionsSheet com atalho "Lançar rendimento"
    await billsRowBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Lançar rendimento' })).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-016 AccountActionsSheet via Rendimentos (${testInfo.project.name})`,
    );

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('exibe estado sem realizado no mês com projeção CDI ativa (excluindo bills_pocket), flag CDI em cache, nome customizado e subtítulo anual volátil (CR-019)', async ({
    page,
  }, testInfo) => {
    const annualCdiBps = 1415;
    const goalProj = calculateCdiProjection({
      currentBalanceCents: 1_000_000, // R$ 10.000,00
      annualCdiBps,
      cdiPercentBps: 11_000, // 110% CDI
      targetAmountCents: 2_000_000,
      targetDate: null,
      todayIsoDate: '2026-12-29',
    });

    const payload: WalletOverviewResponseDto = {
      patrimony: {
        totalCents: 3_500_000,
        byRole: {
          operationalCents: 500_000,
          billsPocketCents: 2_000_000,
          goalPocketCents: 1_000_000,
          emergencyReserveCents: 0,
        },
        evolution: [],
      },
      cdi: {
        annualRateBps: annualCdiBps,
        referenceDate: '2026-12-20',
        isFallback: true,
      },
      emergencyReserve: {
        totalBalanceCents: 0,
        averageMonthlyCostCents: null,
        costSource: 'none',
        coverageMonths: null,
      },
      accounts: [
        {
          id: CR016_IDS.opAccount,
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
          updatedAt: '2026-12-29T10:00:00.000Z',
        },
        {
          id: CR016_IDS.billsPocket,
          name: 'Caixinha Moradia', // Nome customizado deve ser preservado
          role: 'bills_pocket',
          initialBalanceCents: 2_000_000, // Saldo alto: R$ 20.000,00 (NÃO deve inflar projeções)
          currentBalanceCents: 2_000_000,
          reservedTotalCents: 0,
          freeBalanceCents: 2_000_000,
          cdiPercentBps: 10_000,
          targetAmountCents: null,
          targetDate: null,
          targetMonths: null,
          totalYieldCents: 12_500, // R$ 125,00 realizados em meses anteriores do ano
          averageMonthlyContributionCents: 0,
          cdiProjection: null, // CR-019
          archivedAt: null,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-29T10:00:00.000Z',
        },
        {
          id: CR016_IDS.goalPocket,
          name: 'Viagem Japão',
          role: 'goal_pocket',
          initialBalanceCents: 1_000_000,
          currentBalanceCents: 1_000_000,
          reservedTotalCents: 0,
          freeBalanceCents: 1_000_000,
          cdiPercentBps: 11_000,
          targetAmountCents: 2_000_000,
          targetDate: null,
          targetMonths: null,
          totalYieldCents: 0,
          averageMonthlyContributionCents: 0,
          cdiProjection: goalProj,
          archivedAt: null,
          version: 1,
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-12-29T10:00:00.000Z',
        },
      ],
      reservations: [],
      yields: {
        referenceMonth: '2026-12',
        referenceYear: 2026,
        realized: {
          monthCents: 0,
          yearCents: 12_500,
          byAccount: [
            {
              accountId: CR016_IDS.billsPocket,
              accountName: 'Caixinha Moradia',
              accountRole: 'bills_pocket',
              isArchived: false,
              monthCents: 0,
              yearCents: 12_500,
            },
          ],
        },
        projected: {
          nextMonthCents: goalProj.projectedNextMonthYieldCents,
          next12MonthsCents: goalProj.projected12MonthsYieldCents,
          eligibleAccountsCount: 1,
          eligibleBalanceCents: 1_000_000,
          byAccount: [
            {
              accountId: CR016_IDS.goalPocket,
              accountName: 'Viagem Japão',
              accountRole: 'goal_pocket',
              currentBalanceCents: 1_000_000,
              cdiPercentBps: 11_000,
              irRateBps: goalProj.irRateBps,
              netAnnualRateBps: goalProj.netAnnualRateBps,
              projectedNextMonthYieldCents: goalProj.projectedNextMonthYieldCents,
              projected12MonthsYieldCents: goalProj.projected12MonthsYieldCents,
            },
          ],
        },
      },
    };

    await mockAuthenticatedSession(page);
    await mockCommonWalletSupportRoutes(page);
    await page.route('**/api/v1/wallet**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
    });

    await page.goto('/carteira');
    const yieldsCard = page.getByLabel('Rendimentos da carteira', { exact: true });
    await expect(yieldsCard).toBeVisible();

    await expect(yieldsCard).toContainText('Realizado em Dez/2026');
    await expect(yieldsCard).toContainText('R$ 0,00');
    await expect(yieldsCard).toContainText('CDI 14,15% a.a. · líquido de IR · CDI em cache');
    await expect(yieldsCard).toContainText('Nenhum rendimento registrado em Dez/2026.');

    // Projeções somam exclusivamente a goal_pocket (R$ 10.000), ignorando bills_pocket (R$ 20.000)
    const projMonthlyText = await yieldsCard
      .locator('div', { hasText: /^Projeção mensal/ })
      .locator('strong')
      .first()
      .innerText();
    const proj12mText = await yieldsCard
      .locator('div', { hasText: /^Projeção 12 meses/ })
      .locator('strong')
      .first()
      .innerText();
    expect(parseBrlToCents(projMonthlyText)).toBe(goalProj.projectedNextMonthYieldCents);
    expect(parseBrlToCents(proj12mText)).toBe(goalProj.projected12MonthsYieldCents);

    // Nome customizado preservado no card bills_pocket (sem Projeção líquida 12m) e na decomposição de Rendimentos
    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(
      billsCard.getByRole('heading', { level: 2, name: 'Caixinha Moradia' }),
    ).toBeVisible();
    await expect(billsCard).toContainText('100% CDI');
    await expect(billsCard).toContainText('Rendimento acumulado');
    await expect(billsCard).toContainText('+R$ 125,00');
    await expect(billsCard).not.toContainText('Projeção líquida (12m)');

    const customBillsRow = yieldsCard.getByRole('button', {
      name: 'Abrir ações de Caixinha Moradia',
    });
    await expect(customBillsRow).toBeVisible();
    await expect(customBillsRow).toContainText('100% CDI');
    await expect(customBillsRow).toContainText('Ano: +R$ 125,00');
    await expect(customBillsRow).toContainText('Saldo volátil');
    await expect(customBillsRow).not.toContainText('Proj.');

    // Alterna para Ano: exibe +R$ 125,00 e subtítulo "Saldo volátil · sem projeção"
    await yieldsCard.getByRole('radio', { name: 'Ano' }).click();
    await expect(yieldsCard).toContainText('Realizado em 2026');
    await expect(yieldsCard).toContainText('+R$ 125,00');
    await expect(customBillsRow).toContainText('+R$ 125,00');
    await expect(customBillsRow).toContainText('Saldo volátil · sem projeção');

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-016/CR-019 estado sem realizado no mês com bills_pocket volátil (${testInfo.project.name})`,
    );
  });

  test('exibe estado vazio acionável quando não há rendimentos no ano nem caixinhas com % CDI', async ({
    page,
  }, testInfo) => {
    const payload: WalletOverviewResponseDto = {
      patrimony: {
        totalCents: 500_000,
        byRole: {
          operationalCents: 500_000,
          billsPocketCents: 0,
          goalPocketCents: 0,
          emergencyReserveCents: 0,
        },
        evolution: [],
      },
      cdi: {
        annualRateBps: 1415,
        referenceDate: '2026-12-28',
        isFallback: false,
      },
      emergencyReserve: {
        totalBalanceCents: 0,
        averageMonthlyCostCents: null,
        costSource: 'none',
        coverageMonths: null,
      },
      accounts: [
        {
          id: CR016_IDS.opAccount,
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
          updatedAt: '2026-12-29T10:00:00.000Z',
        },
      ],
      reservations: [],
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

    await mockAuthenticatedSession(page);
    await mockCommonWalletSupportRoutes(page);
    await page.route('**/api/v1/wallet**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
    });

    await page.goto('/carteira');
    const yieldsCard = page.getByLabel('Rendimentos da carteira', { exact: true });
    await expect(yieldsCard).toBeVisible();
    await expect(yieldsCard).toContainText('Nenhuma caixinha com rendimento cadastrada.');

    const createBtn = yieldsCard.getByRole('button', { name: 'Criar caixinha' });
    await expect(createBtn).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-016 estado vazio sem caixinhas CDI (${testInfo.project.name})`,
    );

    // Aciona CTA "Criar caixinha" e confirma abertura do formulário
    await createBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
