import { expect, test } from '@playwright/test';
import {
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  mockAuthenticatedSession,
  mockUnauthenticatedSession,
} from './helpers/auth-mock';

test.describe('Modo Offline (OfflineStatusBanner) e Acessibilidade WCAG 2.1 AA (UX-SCR-000, NFR-PLAT-002)', () => {
  test('exibe OfflineStatusBanner em /painel ao perder conexão e oculta ao reconectar', async ({
    context,
    page,
  }, testInfo) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });
    await page.goto('/painel');
    await expect(page.getByRole('heading', { level: 1, name: 'Painel' })).toBeVisible();

    // Simula perda de conexão real no contexto do navegador
    await context.setOffline(true);

    const offlineBanner = page.getByRole('status').filter({ hasText: /Offline/i });
    await expect(offlineBanner).toHaveCount(1);
    await expect(offlineBanner).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel offline (${testInfo.project.name})`,
    );

    // Reconexão limpa o banner offline
    await context.setOffline(false);
    await expect(page.getByRole('status').filter({ hasText: /Offline/i })).toHaveCount(0);
  });

  test('desabilita mutações em /configuracoes e login em /entrar durante estado offline', async ({
    context,
    page,
  }, testInfo) => {
    await mockAuthenticatedSession(page, { businessModeEnabled: true });
    await page.goto('/configuracoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeVisible();

    await context.setOffline(true);

    const offlineBanners = page.getByRole('status').filter({ hasText: /Offline/i });
    await expect(offlineBanners).toHaveCount(1);
    await expect(offlineBanners).toBeVisible();

    await expect(page.getByRole('switch', { name: /Modo comercial/i })).toBeDisabled();
    await expect(page.getByLabel('Nome de exibição', { exact: true })).toBeDisabled();
    await expect(
      page.getByLabel('Nome de exibição comercial (opcional)', { exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Sair da conta' })).toBeDisabled();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/configuracoes offline (${testInfo.project.name})`,
    );

    await context.setOffline(false);
    await expect(page.getByRole('switch', { name: /Modo comercial/i })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Sair da conta' })).toBeEnabled();
  });

  test('exibe OfflineStatusBanner e desabilita botão Google em /entrar quando offline', async ({
    context,
    page,
  }, testInfo) => {
    await mockUnauthenticatedSession(page);
    await page.goto('/entrar');
    await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeEnabled();

    await context.setOffline(true);

    const offlineBanner = page.getByRole('status').filter({ hasText: /Offline/i });
    await expect(offlineBanner).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Continuar com Google' }),
    ).toBeDisabled();
    await expect(
      page.getByText('A entrada via Google OAuth requer conexão com a internet.'),
    ).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/entrar offline (${testInfo.project.name})`,
    );

    await context.setOffline(false);
    await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeEnabled();
  });
});
