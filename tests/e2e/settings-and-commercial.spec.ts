import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockAuthenticatedSession,
} from './helpers/auth-mock';
import { mockSlice6Api } from './helpers/slice6-mock';

test.describe('Configurações /configuracoes e Toggle Modo Comercial (REQ-002, UX-SCR-007, UX-IA-002)', () => {
  test('alterna Modo Comercial ocultando grupo Comercial sem mover as 4 abas mobile e passa axe-core', async ({
    page,
  }, testInfo) => {
    const controller = await mockAuthenticatedSession(page, {
      businessModeEnabled: true,
      businessDisplayName: 'Estúdio Rangel',
    });

    await page.goto('/configuracoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeVisible();
    await expect(page.getByText('titular@canario.test · Google OAuth')).toBeVisible();

    // Ausência de campos descartados (7 segmentos, Pix, WhatsApp)
    await expect(page.getByText(/chave pix|whatsapp|segmento/i)).toHaveCount(0);

    // Campo comercial visível enquanto modo comercial está ativo
    await expect(
      page.getByLabel('Nome de exibição comercial (opcional)'),
    ).toBeVisible();

    const isMobile = testInfo.project.name === 'iphone-390';

    // Captura posições das 4 abas mobile antes do toggle
    const tabLabels = ['Painel', 'Extrato', 'Carteira', 'Planejar'];
    const beforeTabBoxes: Record<string, { x: number; y: number; width: number }> = {};

    if (isMobile) {
      const bottomNav = page.getByRole('navigation', { name: 'Navegação inferior' });
      for (const label of tabLabels) {
        const box = await bottomNav.getByRole('button', { name: label }).boundingBox();
        expect(box).not.toBeNull();
        beforeTabBoxes[label] = { x: box!.x, y: box!.y, width: box!.width };
      }
      await expect(
        page.getByRole('button', { name: 'Abrir módulo de Vendas e Fiados' }),
      ).toBeVisible();
    } else {
      const sidebar = page.locator('aside[aria-label="Navegação principal"]');
      await expect(sidebar.getByText('Comercial')).toBeVisible();
      await expect(sidebar.getByRole('button', { name: 'Raio-X & Vendas' })).toBeVisible();
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/configuracoes inicial (${testInfo.project.name})`,
    );

    // Desativa o Modo Comercial
    const commercialSwitch = page.getByRole('switch', { name: /Modo comercial/i });
    await expect(commercialSwitch).toHaveAttribute('aria-checked', 'true');
    await commercialSwitch.click();

    await expect(commercialSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(
      page.getByLabel('Nome de exibição comercial (opcional)'),
    ).toHaveCount(0);

    // Valida PATCH /api/v1/me/preferences com Idempotency-Key
    const patches = controller.getPatchRequests();
    expect(patches.length).toBe(1);
    expect(patches[0]?.body).toEqual({ businessModeEnabled: false });
    expect(patches[0]?.idempotencyKey).toBeTruthy();

    if (isMobile) {
      // Atalho Vendas no cabeçalho desaparece
      await expect(
        page.getByRole('button', { name: 'Abrir módulo de Vendas e Fiados' }),
      ).toHaveCount(0);

      // As 4 abas inferiores mantêm exatamente a mesma posição e largura (UX-IA-002)
      const bottomNav = page.getByRole('navigation', { name: 'Navegação inferior' });
      for (const label of tabLabels) {
        const afterBox = await bottomNav
          .getByRole('button', { name: label })
          .boundingBox();
        expect(afterBox).not.toBeNull();
        expect(Math.round(afterBox!.x)).toBe(Math.round(beforeTabBoxes[label]!.x));
        expect(Math.round(afterBox!.y)).toBe(Math.round(beforeTabBoxes[label]!.y));
        expect(Math.round(afterBox!.width)).toBe(
          Math.round(beforeTabBoxes[label]!.width),
        );
      }

      // Folha "+" oculta "Nova Venda"
      await page.getByRole('button', { name: 'Nova ação rápida' }).click();
    } else {
      // Grupo Comercial desaparece da Sidebar Desktop
      const sidebar = page.locator('aside[aria-label="Navegação principal"]');
      await expect(sidebar.getByText('Comercial')).toHaveCount(0);
      await expect(
        sidebar.getByRole('button', { name: 'Raio-X & Vendas' }),
      ).toHaveCount(0);

      // Folha "+" oculta "Nova Venda"
      await page.getByRole('button', { name: 'Ação rápida' }).click();
    }

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Nova Venda/i })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('salva preferências de nome de exibição e encerra sessão redirecionando para /entrar', async ({
    page,
  }) => {
    const controller = await mockAuthenticatedSession(page, {
      name: 'Alexandre Rangel',
      businessModeEnabled: false,
    });

    await page.goto('/configuracoes');

    const nameInput = page.getByLabel('Nome de exibição');
    await nameInput.fill('Alexandre Canário');

    const saveButton = page.getByRole('button', { name: 'Salvar preferências' });
    await expect(saveButton).toBeEnabled();
    await saveButton.click();

    await expect(page.getByText('Preferências salvas com sucesso')).toBeVisible();
    expect(controller.getUser().name).toBe('Alexandre Canário');

    // Encerrar sessão
    await page.getByRole('button', { name: 'Sair da conta' }).click();
    await page.waitForURL((url) => url.pathname === '/entrar');
    expect(controller.getLogoutCount()).toBe(1);
    await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();
  });

  test('navega para /configuracoes pelo shell com contrato real { vapidPublicKey, items }, sem crash, sem erros de console e sem violações axe-core (CR-003)', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await mockSlice6Api(page, {
      user: {
        name: 'Alexandre Rangel',
        businessModeEnabled: true,
        businessDisplayName: 'Estúdio Rangel',
      },
      initialPushSubscriptions: [
        {
          id: '66666666-1001-4000-8000-000000000001',
          endpoint: 'https://web.push.apple.com/iphone-sub',
          userAgent: 'Safari iOS',
          createdAt: '2026-12-27T12:00:00.000Z',
          lastUsedAt: '2026-12-28T10:00:00.000Z',
        },
        {
          id: '66666666-1002-4000-8000-000000000002',
          endpoint: 'https://fcm.googleapis.com/fcm/send/desktop-sub',
          userAgent: 'Chrome Desktop',
          createdAt: '2026-12-27T14:00:00.000Z',
          lastUsedAt: null,
        },
      ],
    });

    await page.goto('/notificacoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Notificações' }),
    ).toBeVisible();

    const isMobile = testInfo.project.name === 'iphone-390';
    if (isMobile) {
      await page.locator('header').getByRole('button', { name: 'Configurações' }).click();
    } else {
      const sidebar = page.locator('aside[aria-label="Navegação principal"]');
      await sidebar.getByRole('button', { name: 'Abrir configurações' }).click();
    }

    await page.waitForURL((url) => url.pathname === '/configuracoes');

    // Renderização integral: Perfil, Modo Comercial, Web Push (com contagem real de items) e Sessão
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeVisible();
    await expect(page.getByText('titular@canario.test · Google OAuth')).toBeVisible();
    await expect(page.getByLabel('Nome de exibição', { exact: true })).toHaveValue(
      'Alexandre Rangel',
    );
    await expect(page.getByRole('switch', { name: /Modo comercial/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(
      page.getByLabel('Nome de exibição comercial (opcional)'),
    ).toHaveValue('Estúdio Rangel');
    await expect(
      page.getByRole('heading', { name: 'Web Push neste dispositivo' }),
    ).toBeVisible();
    await expect(
      page.getByText('Inscrito · 2 dispositivos conectados'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sair da conta' })).toBeVisible();
    await expect(page.getByText(/Something went wrong/i)).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/configuracoes via shell (${testInfo.project.name})`,
    );

    expect(pageErrors, `Exceções não tratadas na página: ${pageErrors.join(' | ')}`).toEqual(
      [],
    );
    expect(
      consoleErrors,
      `Erros no console detectados: ${consoleErrors.join(' | ')}`,
    ).toEqual([]);
  });
});
