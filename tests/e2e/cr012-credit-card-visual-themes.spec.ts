import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  CARD_VISUAL_THEMES,
  CARD_VISUAL_THEME_LABELS,
  type CardVisualTheme,
  type InvoiceStatus,
} from '../../src/domain/cards';
import type {
  CreditCardSummaryDto,
  InvoiceDetailResponseDto,
} from '../../src/domain/contracts/cards';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '../../src/domain/date';
import {
  assertMinFontSize12px,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockAuthenticatedSession,
} from './helpers/auth-mock';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';
import {
  assertStrictSlice3A11y,
  mockSlice3CardsApi,
  SLICE3_IDS,
} from './helpers/slice3-mock';

const THEME_FIXTURES: ReadonlyArray<{
  theme: CardVisualTheme;
  name: string;
  invoiceStatus: InvoiceStatus;
  coverageStatus: 'partially_reserved' | 'reserved';
  availableLimitCents: number;
  currentInvoiceCents: number;
  reservedCents: number;
}> = [
  {
    theme: 'obsidian',
    name: 'C6 Carbon',
    invoiceStatus: 'open',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -12_500,
    currentInvoiceCents: 312_500,
    reservedCents: 120_000,
  },
  {
    theme: 'purple',
    name: 'Nubank Ultravioleta',
    invoiceStatus: 'closed',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -8_400,
    currentInvoiceCents: 208_400,
    reservedCents: 90_000,
  },
  {
    theme: 'orange',
    name: 'Itaú Uniclass',
    invoiceStatus: 'partially_paid',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -5_000,
    currentInvoiceCents: 185_000,
    reservedCents: 75_000,
  },
  {
    theme: 'red',
    name: 'Bradesco Infinite',
    invoiceStatus: 'open',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -15_000,
    currentInvoiceCents: 215_000,
    reservedCents: 60_000,
  },
  {
    theme: 'blue',
    name: 'Mercado Pago',
    invoiceStatus: 'closed',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -3_200,
    currentInvoiceCents: 143_200,
    reservedCents: 40_000,
  },
  {
    theme: 'navy',
    name: 'Itaú Personnalité',
    invoiceStatus: 'open',
    coverageStatus: 'reserved',
    availableLimitCents: -22_000,
    currentInvoiceCents: 422_000,
    reservedCents: 422_000,
  },
  {
    theme: 'green',
    name: 'PicPay Black',
    invoiceStatus: 'partially_paid',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -9_900,
    currentInvoiceCents: 169_900,
    reservedCents: 80_000,
  },
  {
    theme: 'teal',
    name: 'Neon Plus',
    invoiceStatus: 'open',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -4_500,
    currentInvoiceCents: 104_500,
    reservedCents: 50_000,
  },
  {
    theme: 'gold',
    name: 'Banco do Brasil Ourocard',
    invoiceStatus: 'closed',
    coverageStatus: 'partially_reserved',
    availableLimitCents: -18_000,
    currentInvoiceCents: 318_000,
    reservedCents: 150_000,
  },
  {
    theme: 'graphite',
    name: 'Credicard Platinum',
    invoiceStatus: 'paid',
    coverageStatus: 'reserved',
    availableLimitCents: -1_500,
    currentInvoiceCents: 98_500,
    reservedCents: 98_500,
  },
];

function makeThemeCardUuid(prefix: string, index: number): string {
  return `${prefix}-1212-4212-8212-${String(index + 1).padStart(12, '0')}`;
}

test.describe('CR-012 — Temas Visuais Dark-First da Wallet e Personalização Manual', () => {
  test('renderiza e audita WCAG 2.1 AA (axe-core, contraste >= 4.5:1) em todos os 10 temas com badges e alertas semânticos', async ({
    page,
  }, testInfo) => {
    const todayIso = getTodayInSaoPaulo();
    const currentMonth = todayIso.slice(0, 7);

    await mockAuthenticatedSession(page);

    const cards: CreditCardSummaryDto[] = THEME_FIXTURES.map((fixture, index) => {
      const cardId = makeThemeCardUuid('c1111111', index);
      const invoiceId = makeThemeCardUuid('d2222222', index);
      const limitCents = fixture.currentInvoiceCents + fixture.availableLimitCents;
      const uncoveredCents = Math.max(0, fixture.currentInvoiceCents - fixture.reservedCents);

      return {
        id: cardId,
        name: fixture.name,
        limitCents,
        usedLimitCents: fixture.currentInvoiceCents,
        availableLimitCents: fixture.availableLimitCents,
        closingDay: 5 + index,
        dueDay: 10 + index,
        defaultAccountId: SLICE3_IDS.operationalAccount,
        visualTheme: fixture.theme,
        resolvedVisualTheme: fixture.theme,
        archivedAt: null,
        openInvoicesCount: 1,
        version: 1,
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        currentInvoice: {
          id: invoiceId,
          creditCardId: cardId,
          billingMonth: currentMonth,
          closingDate: addDaysToIsoDate(todayIso, -2),
          dueDate: addDaysToIsoDate(todayIso, index + 2),
          status: fixture.invoiceStatus,
          grossExpensesCents: fixture.currentInvoiceCents,
          refundsCents: 0,
          netTotalCents: fixture.currentInvoiceCents,
          paidTotalCents: 0,
          remainingCents: fixture.currentInvoiceCents,
          reservedCents: fixture.reservedCents,
          uncoveredCents,
          coverageStatus: fixture.coverageStatus,
          version: 1,
        },
      };
    });

    const invoiceDetailById = new Map<string, InvoiceDetailResponseDto>();
    for (const card of cards) {
      const invId = card.currentInvoice.id!;
      invoiceDetailById.set(invId, {
        invoice: {
          ...card.currentInvoice,
          id: invId,
          version: 1,
        },
        card: {
          id: card.id,
          name: card.name,
          limitCents: card.limitCents,
          usedLimitCents: card.usedLimitCents,
          availableLimitCents: card.availableLimitCents,
          closingDay: card.closingDay,
          dueDay: card.dueDay,
          defaultAccountId: card.defaultAccountId,
          visualTheme: card.visualTheme,
          resolvedVisualTheme: card.resolvedVisualTheme,
        },
        items: [],
        payments: [],
        reservations: [],
      });
    }

    await page.route('**/api/v1/accounts*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accounts: [
            {
              id: SLICE3_IDS.operationalAccount,
              name: 'Conta Principal',
              type: 'checking',
              role: 'operational',
              scope: 'personal',
              openingBalanceCents: 1_000_000,
              currentBalanceCents: 1_000_000,
              reservedTotalCents: 0,
              freeBalanceCents: 1_000_000,
              archivedAt: null,
              version: 1,
              createdAt: '2026-01-01T10:00:00.000Z',
              updatedAt: '2026-12-01T10:00:00.000Z',
            },
            {
              id: SLICE3_IDS.billsPocket,
              name: 'Bolso de Contas',
              type: 'checking',
              role: 'bills_pocket',
              scope: 'personal',
              openingBalanceCents: 1_500_000,
              currentBalanceCents: 1_500_000,
              reservedTotalCents: 1_165_500,
              freeBalanceCents: 334_500,
              archivedAt: null,
              version: 1,
              createdAt: '2026-01-01T10:00:00.000Z',
              updatedAt: '2026-12-01T10:00:00.000Z',
            },
          ],
        }),
      });
    });

    await page.route('**/api/v1/categories*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ categories: [] }),
      });
    });

    await page.route('**/api/v1/cards/*/invoices*', async (route) => {
      const url = new URL(route.request().url());
      const match = url.pathname.match(/\/api\/v1\/cards\/([^/]+)\/invoices$/);
      const card = cards.find((item) => item.id === match?.[1]);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ invoices: card ? [card.currentInvoice] : [] }),
      });
    });

    await page.route('**/api/v1/cards', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ cards }),
      });
    });

    await page.route('**/api/v1/invoices/*', async (route) => {
      const url = new URL(route.request().url());
      const match = url.pathname.match(/\/api\/v1\/invoices\/([^/]+)$/);
      const detail = match?.[1] ? invoiceDetailById.get(match[1]) : undefined;
      await route.fulfill({
        status: detail ? 200 : 404,
        contentType: 'application/json',
        body: JSON.stringify(detail ?? { error: { code: 'NOT_FOUND', message: 'Fatura não encontrada.' } }),
      });
    });

    await page.goto('/carteira/cartoes');
    await expect(page.getByRole('heading', { level: 1, name: 'Cartões' })).toBeVisible();

    const wallet = page.getByRole('region', { name: 'Wallet de cartões de crédito' });
    await expect(wallet.locator('button[data-card-id]')).toHaveCount(CARD_VISUAL_THEMES.length);

    for (const card of cards) {
      const cardBtn = wallet.locator(`button[data-card-id="${card.id}"]`);
      await expect(cardBtn).toHaveAttribute('data-card-theme', card.resolvedVisualTheme);

      await cardBtn.click();
      await expect(cardBtn).toHaveAttribute('data-active', 'true');

      // Verifica que o estilo do tema vem do tokens.css (gradiente + borda)
      const bgImage = await cardBtn.evaluate((el) => window.getComputedStyle(el).backgroundImage);
      expect(bgImage, `Tema ${card.resolvedVisualTheme} deve aplicar gradientes do tokens.css`).toContain(
        'gradient(',
      );

      // Verifica alertas semânticos com pílula escura dedicada
      const alertPills = cardBtn.locator('.card-theme-alert-pill');
      if (card.currentInvoice.coverageStatus === 'partially_reserved') {
        await expect(cardBtn).toContainText('Falta reservar');
        expect(await alertPills.count()).toBe(2); // "Falta reservar" + limite disponível negativo
      } else {
        await expect(cardBtn).toContainText('Reservada');
        expect(await alertPills.count()).toBe(1); // limite disponível negativo
      }

      // Auditoria axe-core WCAG 2.1 AA (incluindo color-contrast >= 4.5:1) sobre a Wallet com este tema ativo
      const results = await new AxeBuilder({ page })
        .include('[aria-label="Wallet de cartões de crédito"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();

      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(
        seriousOrCritical,
        `Tema "${card.resolvedVisualTheme}" (${testInfo.project.name}) não pode ter violações serious/critical de WCAG 2.1 AA: ${JSON.stringify(
          seriousOrCritical.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.map((n) => ({ html: n.html, summary: n.failureSummary })),
          })),
          null,
          2,
        )}`,
      ).toEqual([]);
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
  });

  test('CardFormSheet: pré-visualização ao vivo, override preservado ao renomear, retorno ao Automático, zero prosa didática, radiogroup e alvos >= 44px', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice3CardsApi(page);
    await page.goto('/carteira/cartoes');

    await expect(page.getByRole('heading', { level: 1, name: 'Cartões' })).toBeVisible();

    await page.getByRole('button', { name: 'Cartão' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Novo cartão de crédito')).toBeVisible();

    // Ausência estrita de prosa didática (CR-012 Seção 5.4 / DS-PRIN-001)
    const sheetText = await dialog.innerText();
    expect(sheetText).not.toMatch(/detec[çc][ãa]o autom[áa]tica pelo nome/i);
    expect(sheetText).not.toMatch(/detectado pelo nome/i);
    expect(sheetText).not.toMatch(/escolha manual/i);
    expect(sheetText).not.toMatch(/personaliza[çc][ãa]o manual livre/i);

    // Acessibilidade radiogroup / radio
    const radioGroup = dialog.getByRole('radiogroup', { name: 'Aparência' });
    await expect(radioGroup).toBeVisible();
    await expect(radioGroup.getByRole('radio')).toHaveCount(1 + CARD_VISUAL_THEMES.length);

    const autoRadio = radioGroup.getByRole('radio', { name: 'Automático' });
    await expect(autoRadio).toHaveAttribute('aria-checked', 'true');
    await expect(autoRadio).toHaveAttribute('tabindex', '0');

    const preview = dialog.getByTestId('card-theme-preview');
    await expect(preview).toHaveAttribute('data-card-theme', 'obsidian');
    await expect(preview).toContainText('Obsidiana');

    // Pré-visualização ao vivo ao digitar o nome do cartão
    const nameInput = dialog.getByLabel('Nome do cartão');
    await nameInput.fill('Mercado Pago');
    await expect(preview).toHaveAttribute('data-card-theme', 'blue');
    await expect(preview).toContainText('Azul');

    await nameInput.fill('Nubank');
    await expect(preview).toHaveAttribute('data-card-theme', 'purple');
    await expect(preview).toContainText('Roxo');

    await nameInput.fill('Itaú Personnalité');
    await expect(preview).toHaveAttribute('data-card-theme', 'navy');
    await expect(preview).toContainText('Marinho');

    // Navegação por teclado no radiogroup (ArrowRight, End, Home)
    await autoRadio.focus();
    await page.keyboard.press('ArrowRight');
    const obsidianRadio = radioGroup.getByRole('radio', { name: CARD_VISUAL_THEME_LABELS.obsidian });
    await expect(obsidianRadio).toBeFocused();
    await expect(obsidianRadio).toHaveAttribute('aria-checked', 'true');

    await page.keyboard.press('End');
    const graphiteRadio = radioGroup.getByRole('radio', { name: CARD_VISUAL_THEME_LABELS.graphite });
    await expect(graphiteRadio).toBeFocused();
    await expect(graphiteRadio).toHaveAttribute('aria-checked', 'true');
    await expect(preview).toHaveAttribute('data-card-theme', 'graphite');

    await page.keyboard.press('Home');
    await expect(autoRadio).toBeFocused();
    await expect(autoRadio).toHaveAttribute('aria-checked', 'true');
    await expect(preview).toHaveAttribute('data-card-theme', 'navy');

    // Override manual de tema preservado ao renomear
    const greenRadio = radioGroup.getByRole('radio', { name: CARD_VISUAL_THEME_LABELS.green });
    await greenRadio.click();
    await expect(greenRadio).toHaveAttribute('aria-checked', 'true');
    await expect(autoRadio).toHaveAttribute('aria-checked', 'false');
    await expect(preview).toHaveAttribute('data-card-theme', 'green');

    await nameInput.fill('Nubank Personalizado');
    await expect(preview).toHaveAttribute('data-card-theme', 'green');
    await expect(greenRadio).toHaveAttribute('aria-checked', 'true');

    // Alvos de toque >= 44x44px no mobile para Automático e todos os 10 swatches
    if (testInfo.project.name === 'iphone-390') {
      const autoBox = await autoRadio.boundingBox();
      expect(autoBox).not.toBeNull();
      expect(autoBox!.width).toBeGreaterThanOrEqual(44);
      expect(autoBox!.height).toBeGreaterThanOrEqual(44);

      for (const theme of CARD_VISUAL_THEMES) {
        const swatch = radioGroup.getByRole('radio', {
          name: CARD_VISUAL_THEME_LABELS[theme],
        });
        const box = await swatch.boundingBox();
        expect(box, `Swatch "${theme}" deve estar visível`).not.toBeNull();
        expect(box!.width, `Largura do swatch "${theme}" >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.height, `Altura do swatch "${theme}" >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }

    // Auditoria WCAG 2.1 AA do CardFormSheet aberto
    await assertStrictSlice3A11y(page, `CardFormSheet CR-012 (${testInfo.project.name})`);
    await assertNoHorizontalOverflow(page);

    // Salva criação com override manual ("green")
    await dialog.getByLabel('Limite total').fill('800000');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(dialog).toBeHidden();

    const createCall = controller
      .getMutations()
      .find((m) => m.method === 'POST' && m.pathname === '/api/v1/cards');
    expect(createCall?.body?.visualTheme).toBe('green');

    const wallet = page.getByRole('region', { name: 'Wallet de cartões de crédito' });
    const createdCardBtn = wallet.locator('button[data-card-id]', {
      hasText: 'Nubank Personalizado',
    });
    await expect(createdCardBtn).toBeVisible();
    await expect(createdCardBtn).toHaveAttribute('data-card-theme', 'green');

    // Abre edição do cartão recém-criado e retorna ao modo Automático
    await createdCardBtn.click();
    await page.getByRole('button', { name: 'Configurar' }).click();
    await expect(dialog).toBeVisible();

    const editRadioGroup = dialog.getByRole('radiogroup', { name: 'Aparência' });
    await expect(
      editRadioGroup.getByRole('radio', { name: CARD_VISUAL_THEME_LABELS.green }),
    ).toHaveAttribute('aria-checked', 'true');
    await expect(dialog.getByTestId('card-theme-preview')).toHaveAttribute(
      'data-card-theme',
      'green',
    );

    await editRadioGroup.getByRole('radio', { name: 'Automático' }).click();
    await expect(
      editRadioGroup.getByRole('radio', { name: 'Automático' }),
    ).toHaveAttribute('aria-checked', 'true');
    await expect(dialog.getByTestId('card-theme-preview')).toHaveAttribute(
      'data-card-theme',
      'purple',
    );

    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(dialog).toBeHidden();

    const patchCall = controller
      .getMutations()
      .find((m) => m.method === 'PATCH' && m.pathname.startsWith('/api/v1/cards/'));
    expect(patchCall?.body?.visualTheme).toBeNull();
    await expect(createdCardBtn).toHaveAttribute('data-card-theme', 'purple');
  });

  test('mantém paridade visual dos temas na Wallet entre /carteira/cartoes e /painel sem overflow ou truncamento monetário', async ({
    page,
  }, testInfo) => {
    await mockSlice3CardsApi(page);
    await page.goto('/carteira/cartoes');

    const cardsWallet = page.getByRole('region', { name: 'Wallet de cartões de crédito' });
    await expect(cardsWallet.locator('button[data-card-id]')).toHaveCount(3);

    // Temas inferidos automaticamente antes da personalização
    await expect(
      cardsWallet.locator(`button[data-card-id="${SLICE3_IDS.cardNubank}"]`),
    ).toHaveAttribute('data-card-theme', 'purple');
    await expect(
      cardsWallet.locator(`button[data-card-id="${SLICE3_IDS.cardItauBlack}"]`),
    ).toHaveAttribute('data-card-theme', 'orange');
    await expect(
      cardsWallet.locator(`button[data-card-id="${SLICE3_IDS.cardInter}"]`),
    ).toHaveAttribute('data-card-theme', 'orange');

    // Personaliza o Itaú Black para Marinho (navy)
    await cardsWallet.locator(`button[data-card-id="${SLICE3_IDS.cardItauBlack}"]`).click();
    await page.getByRole('button', { name: 'Configurar' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole('radiogroup', { name: 'Aparência' })
      .getByRole('radio', { name: CARD_VISUAL_THEME_LABELS.navy })
      .click();
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(dialog).toBeHidden();

    await expect(
      cardsWallet.locator(`button[data-card-id="${SLICE3_IDS.cardItauBlack}"]`),
    ).toHaveAttribute('data-card-theme', 'navy');

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);

    // Navega para /painel e valida paridade exata de temas na Wallet
    await page.goto('/painel');
    await expect(page.getByRole('heading', { level: 1, name: /Painel/i })).toBeVisible();

    const dashboardWallet = page.getByRole('region', { name: /Wallet de cartões/i });
    await expect(dashboardWallet).toBeVisible();
    await expect(dashboardWallet.locator('button[data-card-id]')).toHaveCount(3);

    await expect(
      dashboardWallet.locator(`button[data-card-id="${SLICE3_IDS.cardNubank}"]`),
    ).toHaveAttribute('data-card-theme', 'purple');
    await expect(
      dashboardWallet.locator(`button[data-card-id="${SLICE3_IDS.cardItauBlack}"]`),
    ).toHaveAttribute('data-card-theme', 'navy');
    await expect(
      dashboardWallet.locator(`button[data-card-id="${SLICE3_IDS.cardInter}"]`),
    ).toHaveAttribute('data-card-theme', 'orange');

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice3A11y(page, `/painel Wallet CR-012 (${testInfo.project.name})`);
  });
});
