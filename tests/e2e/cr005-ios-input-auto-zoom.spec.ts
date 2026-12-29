import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
  mockAuthenticatedSession,
} from './helpers/auth-mock';
import { mockSlice1Api } from './helpers/slice1-mock';
import { mockSlice5CommercialApi } from './helpers/slice5-mock';
import { mockSlice6Api } from './helpers/slice6-mock';

async function getComputedFontSize(locator: Locator): Promise<number> {
  await expect(locator).toBeVisible();
  return locator.evaluate((el) => Number.parseFloat(window.getComputedStyle(el).fontSize));
}

async function assertAccessibleViewportMeta(page: Page): Promise<void> {
  const viewportContent = await page
    .locator('meta[name="viewport"]')
    .getAttribute('content');
  expect(viewportContent, 'meta[name="viewport"] deve estar presente').toBeTruthy();
  expect(viewportContent).not.toMatch(/user-scalable\s*=\s*no/i);
  expect(viewportContent).not.toMatch(/maximum-scale\s*=\s*1(\.0+)?\b/i);
}

async function assertZeroWcag21AaViolations(
  page: Page,
  contextLabel: string,
): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const summary = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      failureSummary: node.failureSummary,
    })),
  }));

  expect(
    summary,
    `Violações WCAG 2.1 AA em "${contextLabel}": ${JSON.stringify(summary, null, 2)}`,
  ).toEqual([]);
}

async function assertAllVisibleFormControlsFontSize(
  page: Page,
  containerSelector: string,
  expected: { mode: 'mobile' | 'desktop'; excludeSelector?: string },
): Promise<void> {
  const controls = await page.evaluate(
    ({ selector, exclude }) => {
      const root = document.querySelector(selector);
      if (!root) return [];
      const nodes = root.querySelectorAll(
        "input:not([type='checkbox']):not([type='radio']):not([type='range']):not([type='hidden']), textarea, select",
      );
      const items: Array<{
        tag: string;
        type: string;
        label: string;
        fontSize: number;
      }> = [];
      for (const node of nodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (exclude && node.matches(exclude)) continue;
        const style = window.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = node.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        items.push({
          tag: node.tagName.toLowerCase(),
          type: node.getAttribute('type') ?? '',
          label:
            node.getAttribute('aria-label') ??
            node.getAttribute('placeholder') ??
            node.id ??
            node.tagName.toLowerCase(),
          fontSize: Number.parseFloat(style.fontSize),
        });
      }
      return items;
    },
    { selector: containerSelector, exclude: expected.excludeSelector ?? null },
  );

  expect(
    controls.length,
    `Esperado ao menos 1 controle de formulário visível em "${containerSelector}"`,
  ).toBeGreaterThan(0);

  for (const control of controls) {
    if (expected.mode === 'mobile') {
      expect(
        control.fontSize,
        `Controle "${control.label}" (${control.tag}) com font-size=${control.fontSize}px < 16px no mobile`,
      ).toBeGreaterThanOrEqual(16);
    } else {
      expect(
        control.fontSize,
        `Controle "${control.label}" (${control.tag}) com font-size=${control.fontSize}px !== 14px no desktop`,
      ).toBe(14);
    }
  }
}

test.describe('CR-005 — Prevenção de auto-zoom do iOS Safari em campos de formulário', () => {
  test('TransactionSheet e busca em /extrato: TextInput/Textarea >= 16px no mobile, 14px no desktop, MoneyInput >= 24px e WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'iphone-390';

    await mockSlice1Api(page, { pageSize: 6 });
    await page.goto('/extrato');
    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();

    await assertAccessibleViewportMeta(page);

    // Campo de busca do /extrato (TextInput)
    const searchInput = page.getByLabel('Buscar no extrato');
    const searchFontSize = await getComputedFontSize(searchInput);
    if (isMobile) {
      expect(searchFontSize).toBeGreaterThanOrEqual(16);
    } else {
      expect(searchFontSize).toBe(14);
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);

    // Abre TransactionSheet e expande Observação (Textarea)
    await page.getByRole('button', { name: 'Novo lançamento' }).click();
    const txDialog = page.getByRole('dialog');
    await expect(txDialog.getByRole('heading', { name: 'Novo lançamento' })).toBeVisible();

    const moneyInput = txDialog.getByLabel('Valor');
    const descriptionInput = txDialog.getByLabel('Descrição');

    await txDialog.getByRole('button', { name: '+ Observação' }).click();
    const notesTextarea = txDialog.getByLabel('Observação');

    // MoneyInput preserva 24px (text-2xl) em ambos viewports
    const moneyFontSize = await getComputedFontSize(moneyInput);
    expect(moneyFontSize).toBeGreaterThanOrEqual(24);

    // Descrição (TextInput) e Observação (Textarea)
    const descriptionFontSize = await getComputedFontSize(descriptionInput);
    const notesFontSize = await getComputedFontSize(notesTextarea);

    if (isMobile) {
      expect(descriptionFontSize).toBeGreaterThanOrEqual(16);
      expect(notesFontSize).toBeGreaterThanOrEqual(16);
    } else {
      expect(descriptionFontSize).toBe(14);
      expect(notesFontSize).toBe(14);
    }

    // Valida todos os demais inputs/textareas visíveis no dialog (excluindo MoneyInput de 24px)
    await assertAllVisibleFormControlsFontSize(page, '[role="dialog"]', {
      mode: isMobile ? 'mobile' : 'desktop',
      excludeSelector: 'input[inputmode="numeric"]',
    });

    await assertNoHorizontalOverflow(page);
    await assertZeroWcag21AaViolations(
      page,
      `TransactionSheet CR-005 (${testInfo.project.name})`,
    );
  });

  test('/configuracoes: inputs nativos >= 16px no mobile, 14px no desktop, sem overflow e WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'iphone-390';

    await mockAuthenticatedSession(page, {
      businessModeEnabled: true,
      businessDisplayName: 'Estúdio Rangel',
    });
    await page.goto('/configuracoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeVisible();

    await assertAccessibleViewportMeta(page);

    const displayNameInput = page.getByLabel('Nome de exibição', { exact: true });
    const businessNameInput = page.getByLabel('Nome de exibição comercial (opcional)');

    const displayNameFontSize = await getComputedFontSize(displayNameInput);
    const businessNameFontSize = await getComputedFontSize(businessNameInput);

    if (isMobile) {
      expect(displayNameFontSize).toBeGreaterThanOrEqual(16);
      expect(businessNameFontSize).toBeGreaterThanOrEqual(16);
    } else {
      expect(displayNameFontSize).toBe(14);
      expect(businessNameFontSize).toBe(14);
    }

    await assertAllVisibleFormControlsFontSize(page, 'main', {
      mode: isMobile ? 'mobile' : 'desktop',
    });

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertZeroWcag21AaViolations(
      page,
      `/configuracoes CR-005 (${testInfo.project.name})`,
    );
  });

  test('/notificacoes: selects nativos >= 16px no mobile, 14px no desktop, sem overflow e WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'iphone-390';

    await mockSlice6Api(page, {
      user: { businessModeEnabled: true },
    });
    await page.goto('/notificacoes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Notificações' }),
    ).toBeVisible();

    await assertAccessibleViewportMeta(page);

    await page.getByRole('radio', { name: 'Preferências & Push' }).click();

    const selects = page.locator('main select');
    await expect(selects).toHaveCount(3);

    for (let index = 0; index < 3; index += 1) {
      const fontSize = await getComputedFontSize(selects.nth(index));
      if (isMobile) {
        expect(fontSize).toBeGreaterThanOrEqual(16);
      } else {
        expect(fontSize).toBe(14);
      }
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertZeroWcag21AaViolations(
      page,
      `/notificacoes preferências CR-005 (${testInfo.project.name})`,
    );
  });

  test('/comercial (Vendas, Clientes e Catálogo): inputs de busca >= 16px no mobile, 14px no desktop, sem overflow e WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'iphone-390';

    await mockSlice5CommercialApi(page);

    const commercialRoutes: Array<{ path: string; heading: string; placeholder: string }> = [
      {
        path: '/comercial/vendas',
        heading: 'Vendas & Fiados',
        placeholder: 'Buscar cliente ou serviço...',
      },
      {
        path: '/comercial/clientes',
        heading: 'Clientes',
        placeholder: 'Buscar cliente...',
      },
      {
        path: '/comercial/catalogo',
        heading: 'Catálogo',
        placeholder: 'Buscar produto ou serviço...',
      },
    ];

    for (const route of commercialRoutes) {
      await page.goto(route.path);
      await expect(
        page.getByRole('heading', { level: 1, name: route.heading }),
      ).toBeVisible();

      await assertAccessibleViewportMeta(page);

      const searchInput = page.getByPlaceholder(route.placeholder);
      const fontSize = await getComputedFontSize(searchInput);

      if (isMobile) {
        expect(fontSize).toBeGreaterThanOrEqual(16);
      } else {
        expect(fontSize).toBe(14);
      }

      await assertNoHorizontalOverflow(page);
      await assertMinFontSize12px(page);
      await assertNoInternalSpecCodes(page);
      await assertZeroWcag21AaViolations(
        page,
        `${route.path} CR-005 (${testInfo.project.name})`,
      );
    }
  });
});
