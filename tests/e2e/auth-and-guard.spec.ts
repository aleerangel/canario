import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockUnauthenticatedSession,
} from './helpers/auth-mock';

test.describe('Autenticação /entrar e Guarda 401 (REQ-001, UX-SCR-007, NFR-PERF-002)', () => {
  test('renderiza /entrar dark-first fiel ao protótipo e sem violações axe-core', async ({
    page,
  }) => {
    await mockUnauthenticatedSession(page);
    await page.goto('/entrar');

    await expect(page.getByRole('heading', { name: 'Canário' })).toBeVisible();
    await expect(
      page.getByText('Clareza diária do seu caixa, caixinhas e cartões.'),
    ).toBeVisible();

    const googleButton = page.getByRole('button', { name: 'Continuar com Google' });
    await expect(googleButton).toBeVisible();
    await expect(googleButton).toBeEnabled();

    // Verifica cor de fundo dark-first surface.canvas (#090A0D -> rgb(9, 10, 13))
    const canvasBg = await page.evaluate(
      () => window.getComputedStyle(document.body).backgroundColor,
    );
    expect(canvasBg).toBe('rgb(9, 10, 13)');

    // Sem elementos de cadastro multi-usuário ou onboarding de 7 segmentos
    await expect(page.getByText(/criar conta|cadastr/i)).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(page, '/entrar');
  });

  test('exibe erro 403 FORBIDDEN_USER com alerta acessível e passa axe-core', async ({
    page,
  }) => {
    await mockUnauthenticatedSession(page);
    await page.goto('/entrar?error=FORBIDDEN_USER');

    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Acesso não autorizado');
    await expect(alert).toContainText('Nenhum dado foi alterado');

    await assertNoHorizontalOverflow(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(page, '/entrar?error=FORBIDDEN_USER');
  });

  test('aplica trava de duplo clique e feedback imediato Conectando… no botão Google OAuth', async ({
    page,
  }) => {
    await mockUnauthenticatedSession(page);

    let oauthRequestCount = 0;
    await page.route('**/api/v1/auth/google**', async (route) => {
      oauthRequestCount += 1;
      // HTTP 204 mantém o documento atual sem navegar para página de erro do navegador
      await route.fulfill({ status: 204, body: '' });
    });

    await page.goto('/entrar?returnTo=%2Fconfiguracoes');

    const googleButton = page.getByRole('button', { name: 'Continuar com Google' });
    await expect(googleButton).toBeEnabled();

    // Primeiro clique dispara o fluxo e trava imediatamente o botão
    await googleButton.click();

    const connectingButton = page.getByRole('button', { name: /Conectando/i });
    await expect(connectingButton).toBeDisabled();
    await expect(connectingButton).toHaveAttribute('aria-busy', 'true');

    // Tentativa de segundo clique forçado não pode disparar nova chamada OAuth
    await connectingButton.click({ force: true });
    await page.waitForTimeout(150);

    expect(oauthRequestCount).toBe(1);
  });

  test('guarda 401 redireciona rota protegida para /entrar?returnTo=... preservando destino', async ({
    page,
  }) => {
    await mockUnauthenticatedSession(page);

    await page.goto('/carteira/cartoes');

    await page.waitForURL((url) => url.pathname === '/entrar');
    const currentUrl = new URL(page.url());
    expect(currentUrl.pathname).toBe('/entrar');
    expect(currentUrl.searchParams.get('returnTo')).toBe('/carteira/cartoes');

    await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();

    // Ao clicar em Continuar com Google, a URL OAuth preserva o returnTo
    let capturedOAuthUrl: string | null = null;
    await page.route('**/api/v1/auth/google**', async (route) => {
      capturedOAuthUrl = route.request().url();
      await route.fulfill({ status: 204, body: '' });
    });

    await page.getByRole('button', { name: 'Continuar com Google' }).click();
    await expect.poll(() => capturedOAuthUrl).not.toBeNull();
    expect(capturedOAuthUrl).toContain(
      '/api/v1/auth/google?returnTo=%2Fcarteira%2Fcartoes',
    );
  });
});
