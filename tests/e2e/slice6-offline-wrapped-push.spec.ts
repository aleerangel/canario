import { inflateSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockUnauthenticatedSession,
} from './helpers/auth-mock';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';
import {
  assertMobileTouchTargets44px,
  mockSlice6Api,
  SLICE6_IDS,
} from './helpers/slice6-mock';

test.describe('Fatia 6 — Retrospectiva Wrapped (/retrospectiva — REQ-013, UX-SCR-006)', () => {
  test('navega nos 4 cards do deck por clique, barra segmentada e teclado, valida seletor mensal, fidelidade visual e WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'iphone-390';
    await mockSlice6Api(page, {
      user: { businessModeEnabled: true },
    });

    await page.goto('/retrospectiva');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Retrospectiva' }),
    ).toBeVisible();

    // Barra de progresso segmentada com 4 tabs (modo comercial ativo)
    const tablist = page.getByRole('tablist', { name: 'Cartões da retrospectiva' });
    await expect(tablist).toBeVisible();
    const tabs = tablist.getByRole('tab');
    await expect(tabs).toHaveCount(4);
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');

    // Slide 1: Resumo do mês
    const article = page.locator('article');
    await expect(article).toContainText('42,9%');
    await expect(article).toContainText('R$ 16.100,00');
    await expect(article).toContainText('R$ 9.200,00');
    await expect(article).toContainText('+ R$ 6.900,00');
    await expect(article).toContainText('1 / 4');
    await expect(
      page.getByRole('button', { name: 'Anterior', exact: true }),
    ).toBeDisabled();

    // Auditorias visuais e acessibilidade no Slide 1
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    if (isMobile) {
      await assertMobileTouchTargets44px(page);
    }
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/retrospectiva slide 1 (${testInfo.project.name})`,
    );

    // Avança para Slide 2 por clique em "Próximo"
    await page.getByRole('button', { name: 'Próximo', exact: true }).click();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(article).toContainText('Top categorias');
    await expect(article).toContainText('1. Moradia');
    await expect(article).toContainText('R$ 3.770,00');
    await expect(article).toContainText('Maior gasto único');
    await expect(article).toContainText('Aluguel Apartamento');
    await expect(article).toContainText('R$ 1.850,00');
    await expect(article).toContainText('2 / 4');
    await assertNoMonetaryEllipsis(page);

    // Avança para Slide 3 via teclado (ArrowRight)
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
    await expect(article).toContainText('Patrimônio & Caixinhas');
    await expect(article).toContainText('+ R$ 2.250,00');
    await expect(article).toContainText('Reserva de Emergência');
    await expect(article).toContainText('3 / 4');

    // Avança para Slide 4 via teclado (ArrowRight) — Destaque Comercial
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
    await expect(article).toContainText('Destaque Comercial');
    await expect(article).toContainText('R$ 4.120,00');
    await expect(article).toContainText('R$ 2.710,00');
    await expect(article).toContainText('João Silva');
    await expect(article).toContainText('R$ 1.350,00');
    await expect(article).toContainText('4 / 4');
    await expect(page.getByRole('button', { name: 'Concluir' })).toBeVisible();
    await assertNoMonetaryEllipsis(page);
    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/retrospectiva slide 4 (${testInfo.project.name})`,
    );

    // Volta para Slide 3 via teclado (ArrowLeft)
    await page.keyboard.press('ArrowLeft');
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
    await expect(article).toContainText('3 / 4');

    // Salta direto para Slide 1 clicando na 1ª barra segmentada
    await tabs.nth(0).click();
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await expect(article).toContainText('1 / 4');

    // Seletor mensal: mês anterior sem dados exibe estado vazio (UX-SCR-000)
    await page.getByRole('button', { name: 'Mês anterior' }).click();
    await expect(
      page.getByRole('heading', { name: 'Sem movimentações neste mês' }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Próximo mês restaura o deck
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await expect(article).toContainText('42,9%');
  });

  test('oculta slide comercial quando Modo Comercial está desativado (3 slides)', async ({
    page,
  }) => {
    await mockSlice6Api(page, {
      user: { businessModeEnabled: false },
    });

    await page.goto('/retrospectiva');
    const tabs = page.getByRole('tablist', { name: 'Cartões da retrospectiva' }).getByRole('tab');
    await expect(tabs).toHaveCount(3);

    await tabs.nth(2).click();
    await expect(page.locator('article')).toContainText('Patrimônio & Caixinhas');
    await expect(page.getByRole('button', { name: 'Concluir' })).toBeVisible();
  });
});

test.describe('Fatia 6 — Central de Notificações e Web Push (/notificacoes e /configuracoes — REQ-014, UX-SCR-007, ADR-006)', () => {
  test('lista alertas, marca individualmente e todas como lidas, persiste preferências e valida seção Web Push em /notificacoes e /configuracoes', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'iphone-390';
    const controller = await mockSlice6Api(page);

    await page.goto('/notificacoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Notificações' }),
    ).toBeVisible();

    // Badge de não lidas inicial: 2 novas
    await expect(page.getByText('2 novas')).toBeVisible();
    const list = page.getByRole('list', { name: 'Lista de notificações' });
    await expect(list.getByText('Aluguel Apartamento atrasado')).toBeVisible();
    await expect(list.getByText('Fatura Nubank Ultravioleta fechada')).toBeVisible();
    await expect(list.getByText('Fiado de Marina Costa vencido')).toBeVisible();

    // Auditorias visuais e WCAG 2.1 AA na aba Alertas
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    if (isMobile) {
      await assertMobileTouchTargets44px(page);
    }
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/notificacoes aba Alertas (${testInfo.project.name})`,
    );

    // Marca a primeira notificação individualmente como lida
    const markReadButtons = page.getByRole('button', { name: 'Marcar lida' });
    await expect(markReadButtons).toHaveCount(2);
    await markReadButtons.first().click();

    await expect(page.getByText('1 nova')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marcar lida' })).toHaveCount(1);

    // Marca todas como lidas
    await page.getByRole('button', { name: 'Marcar todas como lidas' }).click();
    await expect(page.getByText('1 nova')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Marcar todas como lidas' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Marcar lida' })).toHaveCount(0);

    // Alterna para a aba "Preferências & Push"
    await page.getByRole('radio', { name: 'Preferências & Push' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Web Push neste dispositivo' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ativar Push' })).toBeVisible();

    // Auditorias visuais e WCAG 2.1 AA na aba Preferências & Push
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    if (isMobile) {
      await assertMobileTouchTargets44px(page);
    }
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/notificacoes aba Preferências & Push (${testInfo.project.name})`,
    );

    // Altera preferência de antecedência (select) e switch com persistência
    const expenseDaysSelect = page.getByLabel('Antecedência (dias)');
    await expect(expenseDaysSelect).toHaveValue('3');
    await expenseDaysSelect.selectOption('5');
    await expect(expenseDaysSelect).toHaveValue('5');

    const overdueIncomeSwitch = page.getByRole('switch', {
      name: /Receita prevista atrasada/i,
    });
    await expect(overdueIncomeSwitch).toHaveAttribute('aria-checked', 'true');
    await overdueIncomeSwitch.click();
    await expect(overdueIncomeSwitch).toHaveAttribute('aria-checked', 'false');

    // Confirma envio de PUT /api/v1/notifications/preferences com Idempotency-Key e expectedVersion
    const prefUpdates = controller
      .getRequests()
      .filter((req) => req.pathname === '/api/v1/notifications/preferences');
    expect(prefUpdates.length).toBe(2);
    expect(prefUpdates[0]?.idempotencyKey).toBeTruthy();
    expect(prefUpdates[0]?.body).toMatchObject({
      upcomingExpenseDays: 5,
      expectedVersion: 1,
    });
    expect(prefUpdates[1]?.idempotencyKey).toBeTruthy();
    expect(prefUpdates[1]?.body).toMatchObject({
      overdueIncomeEnabled: false,
      expectedVersion: 2,
    });

    // Persiste após recarregar a página
    await page.reload();
    await page.getByRole('radio', { name: 'Preferências & Push' }).click();
    await expect(page.getByLabel('Antecedência (dias)')).toHaveValue('5');
    await expect(
      page.getByRole('switch', { name: /Receita prevista atrasada/i }),
    ).toHaveAttribute('aria-checked', 'false');

    // Valida seção Web Push também em /configuracoes
    await page.goto('/configuracoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Web Push neste dispositivo' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ativar Push' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Configurar alertas' })).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/configuracoes com Web Push (${testInfo.project.name})`,
    );

    // Atalho "Configurar alertas" navega para /notificacoes
    await page.getByRole('button', { name: 'Configurar alertas' }).click();
    await page.waitForURL((url) => url.pathname === '/notificacoes');
  });
});

test.describe('Fatia 6 — Motor Offline PWA, Outbox FIFO e Resolução Explícita 409 Conflict (ADR-005, NFR-PLAT-002)', () => {
  test('enfileira mutações offline em IndexedDB com feedback imediato e drena em ordem FIFO ao reconectar', async ({
    context,
    page,
  }, testInfo) => {
    const controller = await mockSlice6Api(page);

    await page.goto('/notificacoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Notificações' }),
    ).toBeVisible();
    await expect(page.getByText('2 novas')).toBeVisible();

    // 1. Perda de conexão
    await context.setOffline(true);
    const offlineBanner = page.getByRole('status').filter({ hasText: /Offline ·/i });
    await expect(offlineBanner).toBeVisible();

    // 2. Primeira mutação offline: marcar 1ª notificação como lida
    await page.getByRole('button', { name: 'Marcar lida' }).first().click();
    await expect(page.getByText('1 nova')).toBeVisible();
    await expect(offlineBanner).toContainText('1 na fila segura');

    // 3. Segunda mutação offline: alterar preferência de alerta
    await page.getByRole('radio', { name: 'Preferências & Push' }).click();
    const overdueSwitch = page.getByRole('switch', {
      name: /Receita prevista atrasada/i,
    });
    await expect(overdueSwitch).toHaveAttribute('aria-checked', 'true');
    await overdueSwitch.click();
    await expect(overdueSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(offlineBanner).toContainText('2 na fila segura');

    // Nenhuma requisição de mutação enviada enquanto offline
    expect(controller.getRequests()).toHaveLength(0);

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/notificacoes offline com fila (${testInfo.project.name})`,
    );

    // 4. Reconexão dispara Foreground Sync drenando em ordem estrita FIFO
    await context.setOffline(false);

    await expect(offlineBanner).toHaveCount(0);
    await expect(
      page.getByRole('status').filter({ hasText: /\d+ na fila segura/i }),
    ).toHaveCount(0);
    await expect
      .poll(() => controller.getRequests().length, { timeout: 5_000 })
      .toBe(2);

    const drained = controller.getRequests();
    expect(drained[0]).toMatchObject({
      method: 'PATCH',
      pathname: `/api/v1/notifications/${SLICE6_IDS.notif1}/read`,
      status: 200,
    });
    expect(drained[0]?.idempotencyKey).toBeTruthy();

    expect(drained[1]).toMatchObject({
      method: 'PUT',
      pathname: '/api/v1/notifications/preferences',
      status: 200,
      body: {
        overdueIncomeEnabled: false,
        expectedVersion: 1,
      },
    });
    expect(drained[1]?.idempotencyKey).toBeTruthy();
  });

  test('detecta 409 Conflict na reconexão, abre diálogo comparativo acessível e suporta Reaplicar e Manter servidor sem sobrescrita silenciosa', async ({
    context,
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'iphone-390';
    const controller = await mockSlice6Api(page);

    await page.goto('/notificacoes');
    await page.getByRole('radio', { name: 'Preferências & Push' }).click();

    const overdueSwitch = page.getByRole('switch', {
      name: /Receita prevista atrasada/i,
    });
    await expect(overdueSwitch).toHaveAttribute('aria-checked', 'true');

    // 1. Offline + mutação local com expectedVersion=1
    await context.setOffline(true);
    await expect(page.getByRole('status').filter({ hasText: /Offline/i })).toBeVisible();

    await overdueSwitch.click();
    await expect(
      page.getByRole('status').filter({ hasText: /1 na fila segura/i }),
    ).toBeVisible();

    // 2. Servidor avança para version=2 enquanto cliente estava offline
    controller.bumpServerPreferencesVersion({
      upcomingExpenseDays: 7,
      overdueIncomeEnabled: true,
    });

    // 3. Reconexão recebe 409 Conflict e pausa a fila sem sobrescrever o servidor
    await context.setOffline(false);
    const conflictAlert = page
      .getByRole('alert')
      .filter({ hasText: /precisa de resolução de conflito/i });
    await expect(conflictAlert).toBeVisible();
    expect(controller.getPreferences().overdueIncomeEnabled).toBe(true);
    expect(controller.getPreferences().version).toBe(2);

    // 4. Abre diálogo comparativo explícito de conflito 409
    await page.getByRole('button', { name: 'Resolver conflito' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Conflito de sincronização');
    await expect(dialog).toContainText('Sua alteração local');
    await expect(dialog).toContainText('Versão no servidor');
    await expect(dialog).toContainText('v2');
    await expect(
      dialog.getByRole('button', { name: 'Manter versão do servidor' }),
    ).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: 'Reaplicar minha alteração' }),
    ).toBeVisible();

    // Auditorias visuais e WCAG 2.1 AA no diálogo de conflito 409
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    if (isMobile) {
      await assertMobileTouchTargets44px(page);
    }
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `ConflictResolutionDialog 409 (${testInfo.project.name})`,
    );

    // 5. Caminho A: Reaplicar minha alteração (reenvia com expectedVersion=2 e nova Idempotency-Key)
    await dialog.getByRole('button', { name: 'Reaplicar minha alteração' }).click();
    await expect(dialog).toBeHidden();
    await expect(conflictAlert).toHaveCount(0);

    await expect
      .poll(() => controller.getPreferences().version, { timeout: 5_000 })
      .toBe(3);
    expect(controller.getPreferences().overdueIncomeEnabled).toBe(false);

    const prefRequests = controller
      .getRequests()
      .filter((req) => req.pathname === '/api/v1/notifications/preferences');
    expect(prefRequests.length).toBe(2);
    expect(prefRequests[0]?.status).toBe(409);
    expect(prefRequests[1]?.status).toBe(200);
    expect(prefRequests[1]?.body).toMatchObject({
      overdueIncomeEnabled: false,
      expectedVersion: 2,
    });
    expect(prefRequests[1]?.idempotencyKey).not.toBe(prefRequests[0]?.idempotencyKey);

    // 6. Caminho B: Novo conflito resolvido com "Manter versão do servidor"
    await expect(overdueSwitch).toHaveAttribute('aria-checked', 'false');
    await context.setOffline(true);
    await overdueSwitch.click();
    await expect(
      page.getByRole('status').filter({ hasText: /1 na fila segura/i }),
    ).toBeVisible();

    // Servidor avança para version=4 mantendo overdueIncomeEnabled=false
    controller.bumpServerPreferencesVersion({ overdueIncomeEnabled: false });

    await context.setOffline(false);
    await expect(conflictAlert).toBeVisible();

    await page.getByRole('button', { name: 'Resolver conflito' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('v4');

    await dialog.getByRole('button', { name: 'Manter versão do servidor' }).click();
    await expect(dialog).toBeHidden();
    await expect(conflictAlert).toHaveCount(0);

    // Estado do servidor foi preservado intacto (versão 4, false)
    expect(controller.getPreferences().version).toBe(4);
    expect(controller.getPreferences().overdueIncomeEnabled).toBe(false);
  });
});

interface ParsedPng {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  hasTrns: boolean;
  getAlphaAt: (x: number, y: number) => number;
}

function paethPredictor(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const distLeft = Math.abs(estimate - left);
  const distUp = Math.abs(estimate - up);
  const distUpLeft = Math.abs(estimate - upLeft);
  if (distLeft <= distUp && distLeft <= distUpLeft) {
    return left;
  }
  if (distUp <= distUpLeft) {
    return up;
  }
  return upLeft;
}

function parsePngMetadataAndAlpha(buffer: Buffer): ParsedPng {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buffer.subarray(0, 8).equals(pngSignature)).toBe(true);

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  let hasTrns = false;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 8 <= buffer.byteLength) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;

    if (type === 'IHDR') {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer.readUInt8(dataStart + 8);
      colorType = buffer.readUInt8(dataStart + 9);
      interlace = buffer.readUInt8(dataStart + 12);
    } else if (type === 'tRNS') {
      hasTrns = true;
    } else if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // pula CRC de 4 bytes
  }

  let rgbaPixels: Uint8Array | null = null;
  if (colorType === 6 && bitDepth === 8 && interlace === 0) {
    const inflated = inflateSync(Buffer.concat(idatChunks));
    const bpp = 4;
    const stride = width * bpp;
    rgbaPixels = new Uint8Array(height * stride);
    let inOffset = 0;

    for (let y = 0; y < height; y++) {
      const filterType = inflated[inOffset++] ?? 0;
      const rowOffset = y * stride;
      const prevRowOffset = (y - 1) * stride;

      for (let x = 0; x < stride; x++) {
        const raw = inflated[inOffset++] ?? 0;
        const left = x >= bpp ? (rgbaPixels[rowOffset + x - bpp] ?? 0) : 0;
        const up = y > 0 ? (rgbaPixels[prevRowOffset + x] ?? 0) : 0;
        const upLeft = y > 0 && x >= bpp ? (rgbaPixels[prevRowOffset + x - bpp] ?? 0) : 0;

        let recon = raw;
        if (filterType === 1) {
          recon = (raw + left) & 0xff;
        } else if (filterType === 2) {
          recon = (raw + up) & 0xff;
        } else if (filterType === 3) {
          recon = (raw + Math.floor((left + up) / 2)) & 0xff;
        } else if (filterType === 4) {
          recon = (raw + paethPredictor(left, up, upLeft)) & 0xff;
        }

        rgbaPixels[rowOffset + x] = recon;
      }
    }
  }

  return {
    width,
    height,
    bitDepth,
    colorType,
    hasTrns,
    getAlphaAt(x: number, y: number): number {
      if (!rgbaPixels) {
        throw new Error(`Decodificação RGBA indisponível para colorType=${colorType}`);
      }
      return rgbaPixels[(y * width + x) * 4 + 3] ?? -1;
    },
  };
}

test.describe('Fatia 6 — Service Worker, Manifesto PWA, Ícones e BrandMark (ADR-005, ADR-006, CR-002, CR-021)', () => {
  test('serve /sw.js com handlers de cache/Web Push (incluindo STATIC_CACHE v2 e icon), /manifest.webmanifest com icons e todos os assets de ícone com geometria, modo de cor e transparência canônicos', async ({
    request,
  }) => {
    const swResponse = await request.get('/sw.js');
    expect(swResponse.status()).toBe(200);
    const swSource = await swResponse.text();

    expect(swSource).toContain("const STATIC_CACHE = 'canario-static-v2';");
    expect(swSource).toContain("addEventListener('install'");
    expect(swSource).toContain("addEventListener('activate'");
    expect(swSource).toContain("addEventListener('fetch'");
    expect(swSource).toContain("addEventListener('push'");
    expect(swSource).toContain("addEventListener('notificationclick'");
    expect(swSource).toContain("url.pathname.startsWith('/api/')");
    expect(swSource).toContain("icon: '/icons/icon-192.png'");

    const manifestResponse = await request.get('/manifest.webmanifest');
    expect(manifestResponse.status()).toBe(200);
    const manifest = (await manifestResponse.json()) as Record<string, unknown>;

    expect(manifest).toMatchObject({
      name: 'Canário',
      short_name: 'Canário',
      lang: 'pt-BR',
      start_url: '/painel',
      scope: '/',
      display: 'standalone',
      theme_color: '#090A0D',
      background_color: '#090A0D',
      icons: [
        {
          src: '/icons/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/icons/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/icons/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    });

    const iconAssets: Array<{
      path: string;
      contentTypePattern: RegExp;
      isIco?: boolean;
      isSvg?: boolean;
      pngExpectation?: {
        width: number;
        height: number;
        colorType: 2 | 6;
        requireTransparentCorners: boolean;
      };
    }> = [
      {
        path: '/favicon.ico',
        contentTypePattern: /^image\/(x-icon|vnd\.microsoft\.icon)/i,
        isIco: true,
      },
      { path: '/favicon.svg', contentTypePattern: /^image\/svg\+xml/i, isSvg: true },
      {
        path: '/apple-touch-icon.png',
        contentTypePattern: /^image\/png/i,
        pngExpectation: {
          width: 180,
          height: 180,
          colorType: 2,
          requireTransparentCorners: false,
        },
      },
      {
        path: '/icons/icon-192.png',
        contentTypePattern: /^image\/png/i,
        pngExpectation: {
          width: 192,
          height: 192,
          colorType: 6,
          requireTransparentCorners: true,
        },
      },
      {
        path: '/icons/icon-512.png',
        contentTypePattern: /^image\/png/i,
        pngExpectation: {
          width: 512,
          height: 512,
          colorType: 6,
          requireTransparentCorners: true,
        },
      },
      {
        path: '/icons/icon-maskable-512.png',
        contentTypePattern: /^image\/png/i,
        pngExpectation: {
          width: 512,
          height: 512,
          colorType: 2,
          requireTransparentCorners: false,
        },
      },
    ];

    for (const asset of iconAssets) {
      const response = await request.get(asset.path);
      expect(response.status(), `status 200 para ${asset.path}`).toBe(200);

      const contentType = response.headers()['content-type'] ?? '';
      expect(contentType, `Content-Type não pode ser HTML em ${asset.path}`).not.toMatch(
        /text\/html/i,
      );
      expect(contentType, `Content-Type de imagem válido para ${asset.path}`).toMatch(
        asset.contentTypePattern,
      );

      const body = await response.body();
      expect(body.byteLength, `corpo não vazio em ${asset.path}`).toBeGreaterThan(0);

      if (asset.isIco) {
        // Cabeçalho ICO (00 00 01 00) com entradas 16x16 e 32x32
        expect(body.readUInt16LE(0), 'reserved ICO = 0').toBe(0);
        expect(body.readUInt16LE(2), 'type ICO = 1').toBe(1);
        const imageCount = body.readUInt16LE(4);
        expect(imageCount, 'favicon.ico deve conter ao menos 2 tamanhos').toBeGreaterThanOrEqual(2);
        const dimensions = Array.from({ length: imageCount }, (_, idx) => {
          const entryOffset = 6 + idx * 16;
          return `${body.readUInt8(entryOffset)}x${body.readUInt8(entryOffset + 1)}`;
        });
        expect(dimensions).toContain('16x16');
        expect(dimensions).toContain('32x32');
      }

      if (asset.pngExpectation) {
        const parsed = parsePngMetadataAndAlpha(body);
        expect(parsed.width, `largura de ${asset.path}`).toBe(asset.pngExpectation.width);
        expect(parsed.height, `altura de ${asset.path}`).toBe(asset.pngExpectation.height);
        expect(parsed.colorType, `color_type de ${asset.path}`).toBe(
          asset.pngExpectation.colorType,
        );

        if (asset.pngExpectation.requireTransparentCorners) {
          // Ícones purpose: "any" (CR-021): cantos extremos 100% transparentes e centro opaco
          const maxX = parsed.width - 1;
          const maxY = parsed.height - 1;
          expect(parsed.getAlphaAt(0, 0), `${asset.path} canto (0,0)`).toBe(0);
          expect(parsed.getAlphaAt(maxX, 0), `${asset.path} canto (w-1,0)`).toBe(0);
          expect(parsed.getAlphaAt(0, maxY), `${asset.path} canto (0,h-1)`).toBe(0);
          expect(parsed.getAlphaAt(maxX, maxY), `${asset.path} canto (w-1,h-1)`).toBe(0);
          expect(
            parsed.getAlphaAt(Math.floor(parsed.width / 2), Math.floor(parsed.height / 2)),
            `${asset.path} interior central opaco`,
          ).toBe(255);
        } else {
          // Ícones iOS e Android maskable (CR-021): RGB estritamente opaco sem chunk tRNS
          expect(parsed.hasTrns, `${asset.path} não pode conter chunk tRNS`).toBe(false);
        }
      }

      if (asset.isSvg) {
        const svgText = body.toString('utf-8');
        expect(svgText).toContain('<svg');
        expect(svgText).toContain('M 124 338');
        expect(svgText).toContain('<clipPath');
        expect(svgText).toContain('clip-path="url(#squircle-clip)"');
      }
    }
  });

  test('declara tags <link> de ícones no HTML e renderiza BrandMark vetorial acessível na tela de login e na sidebar desktop', async ({
    page,
  }, testInfo) => {
    const isDesktop = testInfo.project.name === 'desktop-1920';

    // 1. Tela de login (/entrar) — valida <head> links + BrandMark + WCAG 2.1 AA
    await mockUnauthenticatedSession(page);
    await page.goto('/entrar');
    await expect(page.getByRole('heading', { level: 1, name: 'Canário' })).toBeVisible();

    await expect(
      page.locator('head link[rel="apple-touch-icon"][sizes="180x180"][href="/apple-touch-icon.png"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('head link[rel="icon"][type="image/svg+xml"][href="/favicon.svg"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('head link[rel="icon"][sizes="32x32"][href="/favicon.ico"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('head link[rel="manifest"][href="/manifest.webmanifest"]'),
    ).toHaveCount(1);

    const loginBrandMark = page.locator('main svg[viewBox="0 0 512 512"]').first();
    await expect(loginBrandMark).toBeVisible();
    await expect(loginBrandMark).toHaveAttribute('aria-hidden', 'true');
    await expect(loginBrandMark.locator('path').first()).toHaveAttribute('d', /^M 124 338/);

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/entrar com BrandMark (${testInfo.project.name})`,
    );

    // 2. Sidebar Desktop (desktop-1920) — valida BrandMark no AppShell + WCAG 2.1 AA
    if (isDesktop) {
      await mockSlice6Api(page);
      await page.goto('/notificacoes');
      await expect(page.getByRole('heading', { level: 1, name: 'Notificações' })).toBeVisible();

      const sidebar = page.getByRole('complementary', { name: 'Navegação principal' });
      await expect(sidebar).toBeVisible();
      const sidebarBrandMark = sidebar.locator('svg[viewBox="0 0 512 512"]').first();
      await expect(sidebarBrandMark).toBeVisible();
      await expect(sidebarBrandMark).toHaveAttribute('aria-hidden', 'true');
      await expect(sidebarBrandMark.locator('path').first()).toHaveAttribute('d', /^M 124 338/);

      await assertNoCriticalOrSeriousA11yViolations(
        page,
        `AppShell sidebar BrandMark (${testInfo.project.name})`,
      );
    }
  });
});
