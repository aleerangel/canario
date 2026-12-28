import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockAuthenticatedSession,
} from './helpers/auth-mock';

const CANONICAL_AUTHENTICATED_ROUTES: Array<{ path: string; heading: string }> = [
  { path: '/painel', heading: 'Painel' },
  { path: '/extrato', heading: 'Extrato' },
  { path: '/carteira', heading: 'Carteira' },
  { path: '/carteira/cartoes', heading: 'Cartões' },
  { path: '/planejar', heading: 'Planejar' },
  { path: '/comercial', heading: 'Comercial' },
  { path: '/comercial/vendas', heading: 'Vendas & Fiados' },
  { path: '/comercial/clientes', heading: 'Clientes' },
  { path: '/comercial/catalogo', heading: 'Catálogo' },
  { path: '/retrospectiva', heading: 'Retrospectiva' },
  { path: '/notificacoes', heading: 'Notificações' },
  { path: '/configuracoes', heading: 'Configurações' },
];

test.describe('Navegação Canônica (UX-IA-001) e AppShell Responsivo (UX-IA-002)', () => {
  test('renderiza AppShell adequado ao viewport, sem scroll horizontal e com alvos de toque válidos', async ({
    page,
  }, testInfo) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });
    await page.goto('/painel');

    await expect(page.getByRole('heading', { level: 1, name: 'Painel' })).toBeVisible();

    const isMobile = testInfo.project.name === 'iphone-390';

    if (isMobile) {
      // Barra inferior mobile visível com 4 abas + FAB central "+"
      const bottomNav = page.getByRole('navigation', { name: 'Navegação inferior' });
      await expect(bottomNav).toBeVisible();

      const tabLabels = ['Painel', 'Extrato', 'Carteira', 'Planejar'];
      for (const label of tabLabels) {
        const tab = bottomNav.getByRole('button', { name: label });
        await expect(tab).toBeVisible();
        const box = await tab.boundingBox();
        expect(box, `Aba mobile "${label}" deve ter boundingBox`).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }

      const fab = bottomNav.getByRole('button', { name: 'Nova ação rápida' });
      await expect(fab).toBeVisible();
      const fabBox = await fab.boundingBox();
      expect(fabBox).not.toBeNull();
      expect(fabBox!.width).toBeGreaterThanOrEqual(44);
      expect(fabBox!.height).toBeGreaterThanOrEqual(44);

      // Sidebar desktop oculta no mobile
      await expect(page.locator('aside[aria-label="Navegação principal"]')).toBeHidden();

      // Cabeçalho mobile compacto (CR-001 / DS-COMP-003): pílula Vendas >= 36px na mesma linha do MonthPicker
      const vendasBtn = page.getByRole('button', { name: 'Abrir módulo de Vendas e Fiados' });
      await expect(vendasBtn).toBeVisible();
      expect((await vendasBtn.boundingBox())!.height).toBeGreaterThanOrEqual(36);
    } else {
      // Sidebar desktop visível (232px) com grupos Finanças e Comercial e rodapé de perfil
      const sidebar = page.locator('aside[aria-label="Navegação principal"]');
      await expect(sidebar).toBeVisible();
      const sidebarBox = await sidebar.boundingBox();
      expect(sidebarBox).not.toBeNull();
      expect(Math.round(sidebarBox!.width)).toBe(232);
      expect(Math.round(sidebarBox!.height)).toBe(1080);
      // Sidebar compacta sem rolagem interna (UX-IA-002)
      const sidebarScrollOverflow = await sidebar.evaluate(
        (el) => el.scrollHeight > el.clientHeight,
      );
      expect(sidebarScrollOverflow).toBe(false);

      await expect(sidebar.getByText('Finanças')).toBeVisible();
      await expect(sidebar.getByText('Comercial')).toBeVisible();
      await expect(sidebar.getByRole('button', { name: 'Raio-X & Vendas' })).toBeVisible();

      // Barra inferior mobile oculta no desktop
      await expect(
        page.getByRole('navigation', { name: 'Navegação inferior' }),
      ).toBeHidden();
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(page, `/painel (${testInfo.project.name})`);
  });

  test('navega por todas as 12 rotas canônicas autenticadas com URL real e zero scroll horizontal', async ({
    page,
  }) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });

    // Verifica redirecionamento de / para /painel
    await page.goto('/');
    await page.waitForURL((url) => url.pathname === '/painel');

    for (const route of CANONICAL_AUTHENTICATED_ROUTES) {
      await page.goto(route.path);
      await expect(page).toHaveURL(new RegExp(`${route.path}$`));
      await expect(
        page.getByRole('heading', { level: 1, name: route.heading }),
      ).toBeVisible();

      await assertNoHorizontalOverflow(page);
      await assertMinFontSize12px(page);
      await assertNoInternalSpecCodes(page);
    }
  });

  test('abre folha de Ações Rápidas (+) com 4 ações e fecha com Escape sem efeitos colaterais', async ({
    page,
  }, testInfo) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });
    await page.goto('/painel');

    const isMobile = testInfo.project.name === 'iphone-390';
    if (isMobile) {
      await page.getByRole('button', { name: 'Nova ação rápida' }).click();
    } else {
      await page.getByRole('button', { name: 'Ação rápida' }).click();
    }

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Despesa/i })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Entrada/i })).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: /Transferência \/ Caixinha/i }),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Nova Venda/i })).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `QuickActionSheet (${testInfo.project.name})`,
    );

    // Cancelamento seguro via Escape (DS-COMP-007 / NFR-UX-001)
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/painel$/);
  });

  test('CR-004: FAB central BrandMark B1 elevado + badge "+" e abas mobile em negrito sem regressão no desktop', async ({
    page,
  }, testInfo) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });
    await page.goto('/painel');
    await expect(page.getByRole('heading', { level: 1, name: 'Painel' })).toBeVisible();

    const isMobile = testInfo.project.name === 'iphone-390';

    if (isMobile) {
      const bottomNav = page.getByRole('navigation', { name: 'Navegação inferior' });
      await expect(bottomNav).toBeVisible();
      const navBox = await bottomNav.boundingBox();
      expect(navBox).not.toBeNull();

      // 1. FAB central elevado 52x52px squircle com anel gradiente, BrandMark crop="fab" e badge "+"
      const fab = bottomNav.getByRole('button', { name: 'Nova ação rápida' });
      await expect(fab).toBeVisible();
      const fabBox = await fab.boundingBox();
      expect(fabBox).not.toBeNull();
      expect(Math.round(fabBox!.width)).toBe(52);
      expect(Math.round(fabBox!.height)).toBe(52);
      // Elevado acima da borda superior da barra inferior (-mt-3.5)
      expect(fabBox!.y).toBeLessThan(navBox!.y);

      const fabStyles = await fab.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return {
          borderRadius: style.borderRadius,
          backgroundImage: style.backgroundImage,
          boxShadow: style.boxShadow,
        };
      });
      expect(fabStyles.borderRadius).toBe('16px');
      expect(fabStyles.backgroundImage).toContain('linear-gradient');
      expect(fabStyles.boxShadow).not.toBe('none');

      const brandMark = fab.locator('svg[viewBox="72 96 368 340"]');
      await expect(brandMark).toBeVisible();
      await expect(brandMark).toHaveAttribute('aria-hidden', 'true');

      const badge = fab.locator('span[aria-hidden="true"]');
      await expect(badge).toBeVisible();
      const badgeBox = await badge.boundingBox();
      expect(badgeBox).not.toBeNull();
      expect(Math.round(badgeBox!.width)).toBe(18);
      expect(Math.round(badgeBox!.height)).toBe(18);
      // Centralizado horizontalmente no FAB e sem corte fora do viewport/safe-area
      const fabCenterX = fabBox!.x + fabBox!.width / 2;
      const badgeCenterX = badgeBox!.x + badgeBox!.width / 2;
      expect(Math.abs(fabCenterX - badgeCenterX)).toBeLessThanOrEqual(1.5);
      const viewportHeight = page.viewportSize()!.height;
      expect(badgeBox!.y + badgeBox!.height).toBeLessThanOrEqual(viewportHeight);

      // 2. Abas inferiores mobile em negrito + contraste + ícones reforçados + alvo >= 44px
      const assertTabVisualState = async (label: string, active: boolean) => {
        const tab = bottomNav.getByRole('button', { name: label });
        await expect(tab).toBeVisible();
        const box = await tab.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);

        if (active) {
          await expect(tab).toHaveAttribute('aria-current', 'page');
        } else {
          await expect(tab).not.toHaveAttribute('aria-current', 'page');
        }

        const icon = tab.locator('svg');
        await expect(icon).toHaveAttribute('width', '20');
        await expect(icon).toHaveAttribute('height', '20');
        await expect(icon).toHaveAttribute('stroke-width', active ? '2.5' : '2.3');

        const computed = await tab.evaluate((el) => {
          const style = window.getComputedStyle(el);
          return {
            fontSize: Number.parseFloat(style.fontSize),
            fontWeight: Number.parseInt(style.fontWeight, 10),
            color: style.color,
          };
        });
        expect(computed.fontSize).toBe(12);
        expect(computed.fontWeight).toBe(active ? 800 : 700);
        // text-accent-interactive (#4C8DFF) vs text-text-secondary (#B2B7C4)
        expect(computed.color).toBe(active ? 'rgb(76, 141, 255)' : 'rgb(178, 183, 196)');
      };

      await assertTabVisualState('Painel', true);
      await assertTabVisualState('Extrato', false);
      await assertTabVisualState('Carteira', false);
      await assertTabVisualState('Planejar', false);

      // Folga inferior em <main> (pb-24 = 96px) maior que a projeção vertical total do FAB elevado
      const mainPaddingBottom = await page.locator('main').evaluate((el) => {
        return Number.parseFloat(window.getComputedStyle(el).paddingBottom);
      });
      const fabEffectiveHeightFromBottom = viewportHeight - fabBox!.y;
      expect(mainPaddingBottom).toBeGreaterThanOrEqual(96);
      expect(mainPaddingBottom).toBeGreaterThan(fabEffectiveHeightFromBottom);

      // Alternar aba para Extrato e validar atualização do estado ativo/inativo
      await bottomNav.getByRole('button', { name: 'Extrato' }).click();
      await expect(page).toHaveURL(/\/extrato$/);
      await assertTabVisualState('Painel', false);
      await assertTabVisualState('Extrato', true);

      // Toque no FAB central abre QuickActionSheet e fecha com Escape
      await fab.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    } else {
      // Desktop 1920x1080: Sidebar intacta com BrandMark padrão (0 0 512 512) e barra mobile oculta
      const sidebar = page.locator('aside[aria-label="Navegação principal"]');
      await expect(sidebar).toBeVisible();
      const sidebarBrandMark = sidebar.locator('svg[viewBox="0 0 512 512"]');
      await expect(sidebarBrandMark).toBeVisible();
      await expect(
        page.getByRole('navigation', { name: 'Navegação inferior' }),
      ).toBeHidden();
      await expect(page.getByRole('button', { name: 'Ação rápida' })).toBeVisible();
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-004 bottom nav & shell (${testInfo.project.name})`,
    );
  });
});
