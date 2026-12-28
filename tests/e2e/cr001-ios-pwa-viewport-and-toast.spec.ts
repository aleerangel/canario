import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockAuthenticatedSession,
} from './helpers/auth-mock';
import { mockSlice1Api } from './helpers/slice1-mock';
import { mockSlice2DashboardApi } from './helpers/slice2-mock';

test.describe('CR-001 — Aproveitamento vertical iPhone PWA e legibilidade de Toast sob Safe Area', () => {
  test('1 e 5) Toast respeita --safe-area-top=59px em iOS PWA (y >= 67px) e preserva canto superior direito no Desktop (right: 20px)', async ({
    page,
  }, testInfo) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });
    await page.goto('/configuracoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeVisible();

    const isMobile = testInfo.project.name === 'iphone-390';

    if (isMobile) {
      // Simula iPhone Face ID / Dynamic Island em modo PWA standalone
      await page.addStyleTag({
        content: ':root { --safe-area-top: 59px; --safe-area-bottom: 34px; }',
      });
    }

    // Dispara Toast real alternando o Modo Comercial
    const commercialSwitch = page.getByRole('switch', { name: /Modo comercial/i });
    await commercialSwitch.click();

    const toast = page.getByRole('status').filter({ hasText: 'Modo comercial desativado' });
    await expect(toast).toBeVisible();

    const toastBox = await toast.boundingBox();
    expect(toastBox, 'Toast deve possuir boundingBox visível').not.toBeNull();

    const closeBtn = toast.getByRole('button', { name: 'Fechar aviso' });
    await expect(closeBtn).toBeVisible();
    const closeBox = await closeBtn.boundingBox();
    expect(closeBox, 'Botão Fechar aviso deve possuir boundingBox').not.toBeNull();

    if (isMobile) {
      // Critério 1 (CR-001 Seção 5): boundingBox.y >= 67px (59px safe-area-top + 12px = 71px)
      expect(toastBox!.y).toBeGreaterThanOrEqual(67);
      expect(toastBox!.x).toBeGreaterThanOrEqual(0);
      expect(toastBox!.x + toastBox!.width).toBeLessThanOrEqual(390);
      expect(closeBox!.y).toBeGreaterThanOrEqual(67);
      expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(390);
    } else {
      // Critério 5 (CR-001 Seção 5): Desktop 1920x1080 preserva sidebar 232px e toast em right: 20px, top: 20px
      const sidebar = page.locator('aside[aria-label="Navegação principal"]');
      await expect(sidebar).toBeVisible();
      const sidebarBox = await sidebar.boundingBox();
      expect(sidebarBox).not.toBeNull();
      expect(Math.round(sidebarBox!.width)).toBe(232);

      const rightOffset = 1920 - (toastBox!.x + toastBox!.width);
      expect(Math.abs(rightOffset - 20)).toBeLessThanOrEqual(2);
      expect(Math.abs(toastBox!.y - 20)).toBeLessThanOrEqual(2);
      expect(Math.round(toastBox!.width)).toBe(360);
    }

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `Toast CR-001 (${testInfo.project.name})`,
    );

    // Botão Fechar aviso 100% clicável e fecha o toast
    await closeBtn.click();
    await expect(toast).toBeHidden();
  });

  test('2 e 5) Cabeçalho em linha única no /painel com modo comercial ativo sem quebra nem overflow', async ({
    page,
  }, testInfo) => {
    await mockSlice2DashboardApi(page, { scenario: 'healthy' });
    await page.goto('/painel');

    const monthPicker = page.getByRole('group', { name: 'Seletor de mês' });
    await expect(monthPicker).toBeVisible();

    const globalHeader = page.locator('header').first();
    await expect(globalHeader).toBeVisible();

    // MonthPicker projetado dentro do slot esquerdo do cabeçalho global
    const projectedMonthPicker = globalHeader
      .locator('[data-slot="app-shell-header-left"]')
      .getByRole('group', { name: 'Seletor de mês' });
    await expect(projectedMonthPicker).toBeVisible();

    const monthPickerBox = await projectedMonthPicker.boundingBox();
    expect(monthPickerBox).not.toBeNull();
    const monthCenterY = monthPickerBox!.y + monthPickerBox!.height / 2;

    const bellBtn = globalHeader.getByRole('button', { name: /Notificações/i });
    await expect(bellBtn).toBeVisible();
    const bellBox = await bellBtn.boundingBox();
    expect(bellBox).not.toBeNull();
    const bellCenterY = bellBox!.y + bellBox!.height / 2;

    // Mesmo centro vertical com tolerância <= 4px (Mobile e Desktop)
    expect(Math.abs(monthCenterY - bellCenterY)).toBeLessThanOrEqual(4);

    const isMobile = testInfo.project.name === 'iphone-390';

    if (isMobile) {
      const vendasBtn = globalHeader.getByRole('button', {
        name: 'Abrir módulo de Vendas e Fiados',
      });
      const settingsBtn = globalHeader.getByRole('button', { name: 'Configurações' });
      await expect(vendasBtn).toBeVisible();
      await expect(settingsBtn).toBeVisible();

      const vendasBox = await vendasBtn.boundingBox();
      const settingsBox = await settingsBtn.boundingBox();
      expect(vendasBox).not.toBeNull();
      expect(settingsBox).not.toBeNull();

      const vendasCenterY = vendasBox!.y + vendasBox!.height / 2;
      const settingsCenterY = settingsBox!.y + settingsBox!.height / 2;

      expect(Math.abs(monthCenterY - vendasCenterY)).toBeLessThanOrEqual(4);
      expect(Math.abs(monthCenterY - settingsCenterY)).toBeLessThanOrEqual(4);

      // Sem sobreposição horizontal entre MonthPicker e Vendas
      expect(monthPickerBox!.x + monthPickerBox!.width).toBeLessThanOrEqual(vendasBox!.x);

      // scrollWidth <= 390
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(390);

      // Navega para mês anterior fechado (pílula Retrospectiva) e garante que não estoura 390px
      await projectedMonthPicker.getByRole('button', { name: 'Mês anterior' }).click();
      await expect(page.getByRole('button', { name: /Retrospectiva/i })).toBeVisible();
      const scrollWidthPastMonth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(scrollWidthPastMonth).toBeLessThanOrEqual(390);
    } else {
      const sidebar = page.locator('aside[aria-label="Navegação principal"]');
      await expect(sidebar).toBeVisible();
      expect(Math.round((await sidebar.boundingBox())!.width)).toBe(232);
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel cabeçalho unificado (${testInfo.project.name})`,
    );
  });

  test('3) Demais telas autenticadas projetam h1 no cabeçalho global sem linha vazia acima e sem overflow', async ({
    page,
  }, testInfo) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });

    const routes: Array<{ path: string; heading: string }> = [
      { path: '/extrato', heading: 'Extrato' },
      { path: '/carteira', heading: 'Carteira' },
      { path: '/planejar', heading: 'Planejar' },
      { path: '/notificacoes', heading: 'Notificações' },
      { path: '/configuracoes', heading: 'Configurações' },
    ];

    const isMobile = testInfo.project.name === 'iphone-390';

    for (const route of routes) {
      await page.goto(route.path);

      const globalHeader = page.locator('header').first();
      const projectedHeading = globalHeader
        .locator('[data-slot="app-shell-header-left"]')
        .getByRole('heading', { level: 1, name: route.heading });
      await expect(projectedHeading).toBeVisible();

      // Nenhum h1 duplicado dentro de <main>
      await expect(page.locator('main h1')).toHaveCount(0);

      const headingBox = await projectedHeading.boundingBox();
      const bellBox = await globalHeader
        .getByRole('button', { name: /Notificações/i })
        .boundingBox();
      expect(headingBox).not.toBeNull();
      expect(bellBox).not.toBeNull();

      // Título e controles globais ocupam a mesma linha horizontal (tolerância <= 4px)
      const headingCenterY = headingBox!.y + headingBox!.height / 2;
      const bellCenterY = bellBox!.y + bellBox!.height / 2;
      expect(
        Math.abs(headingCenterY - bellCenterY),
        `Alinhamento vertical desalinhado em ${route.path}`,
      ).toBeLessThanOrEqual(4);

      if (isMobile) {
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(
          scrollWidth,
          `Overflow horizontal detectado em ${route.path}: ${scrollWidth}px`,
        ).toBeLessThanOrEqual(390);
      }

      await assertNoHorizontalOverflow(page);
      await assertMinFontSize12px(page);
      await assertNoInternalSpecCodes(page);
      await assertNoCriticalOrSeriousA11yViolations(
        page,
        `${route.path} CR-001 (${testInfo.project.name})`,
      );
    }
  });

  test('4) Barra inferior mobile com --safe-area-bottom=34px tem altura <= 80px, 5 botões acessíveis e zero colisão com BatchActionBar', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'iphone-390',
      'Critério específico de barra inferior mobile em 390×844.',
    );

    await mockSlice1Api(page, { pageSize: 10 });
    await page.goto('/extrato');
    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();

    // Simula Home Indicator de iPhone com Face ID (--safe-area-bottom: 34px)
    await page.addStyleTag({
      content: ':root { --safe-area-top: 59px; --safe-area-bottom: 34px; }',
    });

    const bottomNav = page.getByRole('navigation', { name: 'Navegação inferior' });
    await expect(bottomNav).toBeVisible();

    const bottomNavBox = await bottomNav.boundingBox();
    expect(bottomNavBox).not.toBeNull();

    // Critério 4 (CR-001 Seção 5): altura total <= 80px com --safe-area-bottom=34px
    expect(bottomNavBox!.height).toBeLessThanOrEqual(80);

    // 5 botões acessíveis (4 abas + FAB central) com área de toque >= 44px
    for (const label of ['Painel', 'Extrato', 'Carteira', 'Planejar']) {
      const btn = bottomNav.getByRole('button', { name: label });
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    const fab = bottomNav.getByRole('button', { name: 'Nova ação rápida' });
    await expect(fab).toBeVisible();
    const fabBox = await fab.boundingBox();
    expect(fabBox).not.toBeNull();
    expect(fabBox!.width).toBeGreaterThanOrEqual(44);
    expect(fabBox!.height).toBeGreaterThanOrEqual(44);

    // Ativa seleção múltipla no /extrato para exibir BatchActionBar
    await page.getByRole('button', { name: 'Selecionar' }).click();
    const firstCheckbox = page.getByRole('checkbox').first();
    await expect(firstCheckbox).toBeVisible();
    await firstCheckbox.click();

    const batchBar = page.getByRole('region', { name: 'Ações em lote' });
    await expect(batchBar).toBeVisible();

    const batchBox = await batchBar.boundingBox();
    expect(batchBox).not.toBeNull();

    // BatchActionBar posicionada acima da barra inferior sem sobreposição
    expect(batchBox!.y + batchBox!.height).toBeLessThanOrEqual(bottomNavBox!.y);

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/extrato com BatchActionBar e safe-area-bottom=34px (${testInfo.project.name})`,
    );
  });
});
