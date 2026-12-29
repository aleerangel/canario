import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import { assertNoMonetaryEllipsis, mockSlice1Api } from './helpers/slice1-mock';

test.describe('CR-017 — Hierarquia visual em /carteira (Rendimentos abaixo de Patrimônio e cards individuais por caixinha)', () => {
  test('posiciona Rendimentos da carteira imediatamente abaixo de Patrimônio total e acima de Contas operacionais, com caixinhas em cards individuais', async ({
    page,
  }, testInfo) => {
    await mockSlice1Api(page);
    await page.goto('/carteira');

    await expect(page.getByRole('heading', { level: 1, name: 'Carteira' })).toBeVisible();

    const patrimonyCard = page.getByLabel('Patrimônio consolidado');
    const yieldsCard = page.getByLabel('Rendimentos da carteira');
    const operationalCard = page.getByLabel('Contas operacionais');
    const pocketsSection = page.getByRole('region', {
      name: 'Reserva de emergência e caixinhas de meta',
    });

    await expect(patrimonyCard).toBeVisible();
    await expect(yieldsCard).toBeVisible();
    await expect(operationalCard).toBeVisible();
    await expect(pocketsSection).toBeVisible();

    // 1. Ordem estrita no DOM e mesma coluna (irmãos consecutivos)
    const domOrder = await page.evaluate(() => {
      const patrimony = document.querySelector('[aria-label="Patrimônio consolidado"]');
      const yields = document.querySelector('[aria-label="Rendimentos da carteira"]');
      const operational = document.querySelector('[aria-label="Contas operacionais"]');

      if (!patrimony || !yields || !operational) {
        return null;
      }

      const patrimonyBeforeYields = Boolean(
        patrimony.compareDocumentPosition(yields) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      const yieldsBeforeOperational = Boolean(
        yields.compareDocumentPosition(operational) & Node.DOCUMENT_POSITION_FOLLOWING,
      );

      return {
        patrimonyBeforeYields,
        yieldsBeforeOperational,
        yieldsIsNextSiblingOfPatrimony: patrimony.nextElementSibling === yields,
        operationalIsNextSiblingOfYields: yields.nextElementSibling === operational,
        sameColumnParent:
          patrimony.parentElement === yields.parentElement &&
          yields.parentElement === operational.parentElement,
      };
    });

    expect(domOrder).toEqual({
      patrimonyBeforeYields: true,
      yieldsBeforeOperational: true,
      yieldsIsNextSiblingOfPatrimony: true,
      operationalIsNextSiblingOfYields: true,
      sameColumnParent: true,
    });

    // 2. Posicionamento visual (boundingBox) em 390x844 e 1920x1080
    const patrimonyBox = await patrimonyCard.boundingBox();
    const yieldsBox = await yieldsCard.boundingBox();
    const operationalBox = await operationalCard.boundingBox();
    const pocketsBox = await pocketsSection.boundingBox();

    expect(patrimonyBox).not.toBeNull();
    expect(yieldsBox).not.toBeNull();
    expect(operationalBox).not.toBeNull();
    expect(pocketsBox).not.toBeNull();

    if (!patrimonyBox || !yieldsBox || !operationalBox || !pocketsBox) {
      throw new Error('Bounding boxes dos cards principais de /carteira não encontrados');
    }

    // Rendimentos da carteira imediatamente abaixo de Patrimônio e acima de Contas operacionais
    expect(yieldsBox.y).toBeGreaterThanOrEqual(patrimonyBox.y + patrimonyBox.height);
    expect(operationalBox.y).toBeGreaterThanOrEqual(yieldsBox.y + yieldsBox.height);

    // Mesma coluna (alinhamento X e largura idênticos)
    expect(Math.abs(yieldsBox.x - patrimonyBox.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(yieldsBox.width - patrimonyBox.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(operationalBox.x - yieldsBox.x)).toBeLessThanOrEqual(2);

    // No Desktop (1920x1080), Reserva & Metas ocupa a coluna direita
    if (testInfo.project.name === 'desktop-1920') {
      expect(pocketsBox.x).toBeGreaterThanOrEqual(patrimonyBox.x + patrimonyBox.width);
    }

    // 3. Reserva & Metas: cabeçalho de seção + 1 Card individual por caixinha (zero cards aninhados DS-COMP-004)
    await expect(
      pocketsSection.getByRole('heading', { level: 2, name: 'Reserva & Metas' }),
    ).toBeVisible();
    await expect(pocketsSection).toContainText('CDI 14,15% a.a.');

    const pocketsStructure = await pocketsSection.evaluate((sectionEl) => {
      const sectionIsCard = sectionEl.classList.contains('rounded-card');
      const hasDivideY = Boolean(sectionEl.querySelector('.divide-y'));
      const cards = Array.from(sectionEl.querySelectorAll('.rounded-card'));
      const nestedCardsCount = cards.filter((card) =>
        Boolean(card.querySelector('.rounded-card')),
      ).length;

      const cardDetails = cards.map((card) => {
        const kpiBlock = card.querySelector('.bg-surface-subtle.rounded-control');
        const kpiHasBorderTop = kpiBlock?.classList.contains('border-t') ?? false;
        const rect = card.getBoundingClientRect();
        const actionBtn = card.querySelector('button');
        const btnHeight = actionBtn ? actionBtn.getBoundingClientRect().height : 0;

        return {
          text: card.textContent ?? '',
          hasSubtleKpiBlock: Boolean(kpiBlock),
          kpiHasBorderTop,
          top: rect.top,
          bottom: rect.bottom,
          btnHeight,
        };
      });

      return {
        tagName: sectionEl.tagName.toLowerCase(),
        sectionIsCard,
        hasDivideY,
        cardsCount: cards.length,
        nestedCardsCount,
        cardDetails,
      };
    });

    expect(pocketsStructure.tagName).toBe('section');
    expect(pocketsStructure.sectionIsCard).toBe(false);
    expect(pocketsStructure.hasDivideY).toBe(false);
    expect(pocketsStructure.cardsCount).toBe(2);
    expect(pocketsStructure.nestedCardsCount).toBe(0);

    const [firstPocket, secondPocket] = pocketsStructure.cardDetails;
    expect(firstPocket?.text).toContain('Reserva de Emergência');
    expect(secondPocket?.text).toContain('Viagem Japão');
    expect(firstPocket?.hasSubtleKpiBlock).toBe(true);
    expect(secondPocket?.hasSubtleKpiBlock).toBe(true);
    expect(firstPocket?.kpiHasBorderTop).toBe(false);
    expect(secondPocket?.kpiHasBorderTop).toBe(false);

    // Espaçamento visível (space-y-3 = 12px) separando cada caixinha individual
    expect((secondPocket?.top ?? 0) - (firstPocket?.bottom ?? 0)).toBeGreaterThanOrEqual(10);

    // Alvo de toque >= 44px em cada caixinha (DS-A11Y-001)
    expect(firstPocket?.btnHeight ?? 0).toBeGreaterThanOrEqual(44);
    expect(secondPocket?.btnHeight ?? 0).toBeGreaterThanOrEqual(44);

    // Interação preservada: clicar na caixinha abre a folha de ações
    await pocketsSection.getByRole('button', { name: /Viagem Japão/i }).click();
    const pocketDialog = page.getByRole('dialog');
    await expect(pocketDialog).toBeVisible();
    await expect(pocketDialog).toContainText('Lançar rendimento');
    await page.keyboard.press('Escape');
    await expect(pocketDialog).toBeHidden();

    // 4. Integridade tipográfica monetária (DS-TOK-006), layout e acessibilidade WCAG 2.1 AA
    const moneyIntegrity = await pocketsSection.evaluate((sectionEl) => {
      const moneyEls = Array.from(sectionEl.querySelectorAll('.money-value'));
      return moneyEls.map((el) => {
        const style = window.getComputedStyle(el);
        return {
          text: el.textContent?.trim() ?? '',
          whiteSpace: style.whiteSpace,
          fontVariantNumeric: style.fontVariantNumeric,
          overflowsX: el.scrollWidth > el.clientWidth + 1,
        };
      });
    });

    expect(moneyIntegrity.length).toBeGreaterThanOrEqual(10);
    for (const item of moneyIntegrity) {
      expect(item.whiteSpace, `white-space em "${item.text}"`).toBe('nowrap');
      expect(item.fontVariantNumeric, `tabular-nums em "${item.text}"`).toContain('tabular-nums');
      expect(item.overflowsX, `overflow em "${item.text}"`).toBe(false);
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-017 /carteira (${testInfo.project.name})`,
    );
  });

  test('mantém estado vazio de Reserva & Metas em 1 Card único sob o cabeçalho da seção sem cards aninhados', async ({
    page,
  }, testInfo) => {
    await mockSlice1Api(page);

    // Sobrescreve GET /api/v1/wallet sem caixinhas de reserva/meta mantendo conta operacional e património
    await page.route('**/api/v1/wallet**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          cdi: {
            annualRateBps: 1415,
            referenceDate: '2026-12-29',
            isFallback: false,
          },
          patrimony: {
            totalBalanceCents: 550_000,
            operationalCents: 550_000,
            billsPocketCents: 0,
            emergencyReserveCents: 0,
            goalPocketsCents: 0,
            monthlyDeltaCents: 50_000,
            monthlyDeltaBps: 1000,
          },
          evolution: [
            { yearMonth: '2026-07', totalBalanceCents: 400_000 },
            { yearMonth: '2026-08', totalBalanceCents: 430_000 },
            { yearMonth: '2026-09', totalBalanceCents: 460_000 },
            { yearMonth: '2026-10', totalBalanceCents: 490_000 },
            { yearMonth: '2026-11', totalBalanceCents: 500_000 },
            { yearMonth: '2026-12', totalBalanceCents: 550_000 },
          ],
          accounts: [
            {
              id: '11111111-1111-4111-8111-111111111701',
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
          ],
          reservations: [],
          emergencyCoverage: null,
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
        }),
      });
    });

    await page.goto('/carteira');
    await expect(page.getByRole('heading', { level: 1, name: 'Carteira' })).toBeVisible();

    const pocketsSection = page.getByRole('region', {
      name: 'Reserva de emergência e caixinhas de meta',
    });
    await expect(pocketsSection).toBeVisible();
    await expect(pocketsSection).toContainText('Reserva & Metas');
    await expect(pocketsSection.getByRole('button', { name: 'Criar caixinha' })).toBeVisible();

    const emptyCardsCount = await pocketsSection.locator('.rounded-card').count();
    const nestedCardsCount = await pocketsSection.locator('.rounded-card .rounded-card').count();

    expect(emptyCardsCount).toBe(1);
    expect(nestedCardsCount).toBe(0);

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-017 /carteira empty pockets (${testInfo.project.name})`,
    );
  });
});
