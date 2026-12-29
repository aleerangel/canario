import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import {
  holdButton,
  holdButtonPartialAndRelease,
  holdButtonWithKeyboard,
} from './helpers/hold-to-delete';
import { mockSlice4PlanningApi, SLICE4_IDS } from './helpers/slice4-mock';
import { mockSlice5CommercialApi } from './helpers/slice5-mock';

test.describe('CR-011 — Hold-to-Delete em botões destrutivos (DS-COMP-001, DS-A11Y-001, BR-012)', () => {
  test('diálogo de exclusão (/planejar): cancelamento ao soltar antes de 100%, conclusão executando DELETE 1 única vez com Idempotency-Key, proteções iOS PWA e axe-core WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice4PlanningApi(page);
    await page.goto('/planejar');

    await page.getByRole('tab', { name: 'Categorias' }).click();
    await page.getByRole('button', { name: /Reembolsos & Ajustes/i }).click();

    const editDialog = page.getByRole('dialog', { name: 'Editar categoria' });
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole('button', { name: 'Excluir' }).click();

    const confirmDialog = page.getByRole('dialog', {
      name: 'Excluir categoria?',
    });
    await expect(confirmDialog).toBeVisible();

    const holdBtn = confirmDialog.getByRole('button', {
      name: 'Confirmar exclusão',
    });
    await expect(holdBtn).toBeVisible();
    await expect(holdBtn).toHaveAttribute('data-state', 'idle');
    await expect(holdBtn).toHaveAttribute('data-hold-progress', '0');

    // Instrução acessível vinculada via aria-describedby (DS-A11Y-001)
    const describedById = await holdBtn.getAttribute('aria-describedby');
    expect(describedById).toBeTruthy();
    const hintText = await page.evaluate((id) => {
      if (!id) return '';
      return id
        .split(/\s+/)
        .map((part) => document.getElementById(part)?.textContent ?? '')
        .join(' ')
        .trim();
    }, describedById);
    expect(hintText).toContain('Mantenha pressionado para confirmar');

    // Proteções iOS Safari PWA + área mínima >= 44px no mobile (DS-TOK-007)
    const buttonStyles = await holdBtn.evaluate((el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        touchAction: style.touchAction,
        userSelect: style.userSelect,
        height: rect.height,
      };
    });
    expect(buttonStyles.touchAction).toBe('none');
    expect(buttonStyles.userSelect).toBe('none');
    if (testInfo.project.name === 'iphone-390') {
      expect(buttonStyles.height).toBeGreaterThanOrEqual(44);
    }

    // Auditoria visual e WCAG 2.1 AA no diálogo em estado idle
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-011 diálogo excluir categoria (${testInfo.project.name})`,
    );

    // Clique simples nunca dispara DELETE
    await holdBtn.click();
    await page.waitForTimeout(120);
    await expect(holdBtn).toHaveAttribute('data-state', 'idle');
    await expect(holdBtn).toHaveAttribute('data-hold-progress', '0');
    expect(
      controller.getMutations().filter((m) => m.method === 'DELETE'),
    ).toHaveLength(0);

    // Segurar parcialmente e soltar antes de 100% cancela sem disparar DELETE
    await holdButtonPartialAndRelease(page, holdBtn, 350);
    expect(
      controller.getMutations().filter((m) => m.method === 'DELETE'),
    ).toHaveLength(0);

    // Segurar até 100% dispara DELETE exatamente 1 vez com Idempotency-Key (BR-012)
    await holdButton(page, holdBtn);

    await expect(
      page
        .getByRole('status')
        .filter({
          hasText: /Categoria "Reembolsos & Ajustes" arquivada para preservar/i,
        }),
    ).toBeVisible();

    const deleteCalls = controller
      .getMutations()
      .filter(
        (m) =>
          m.method === 'DELETE' &&
          m.pathname === `/api/v1/categories/${SLICE4_IDS.catBothPersonal}`,
      );
    expect(deleteCalls).toHaveLength(1);
    expect(deleteCalls[0]?.idempotencyKey).toBeTruthy();
  });

  test('teclado (Space/Enter e Escape) + bloco inline size="sm" (/comercial/catalogo): Escape cancela hold em andamento e Enter completa DELETE exatamente 1 vez com WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice5CommercialApi(page);
    await page.goto('/comercial/catalogo');

    await page.getByRole('button', { name: /Consultoria Estratégica/i }).click();
    const sheetDialog = page.getByRole('dialog');
    await expect(sheetDialog).toBeVisible();

    await sheetDialog
      .getByRole('button', { name: 'Inativar / excluir item' })
      .click();

    const holdBtn = sheetDialog.getByRole('button', {
      name: 'Confirmar inativação',
    });
    await expect(holdBtn).toBeVisible();

    // Mesmo size="sm" respeita >= 44px no mobile 390×844 (DS-TOK-007)
    if (testInfo.project.name === 'iphone-390') {
      const box = await holdBtn.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `CR-011 bloco inline inativar catálogo (${testInfo.project.name})`,
    );

    // 1. Iniciar hold via Space e pressionar Escape antes de 100% cancela sem disparar DELETE
    await holdBtn.focus();
    await expect(holdBtn).toBeFocused();
    await page.keyboard.down('Space');
    try {
      await expect(holdBtn).toHaveAttribute('data-state', 'holding');
      await page.waitForTimeout(350);
      await page.keyboard.press('Escape');
    } finally {
      await page.keyboard.up('Space');
    }

    await expect(sheetDialog).toBeHidden();
    expect(
      controller.getMutations().filter((m) => m.method === 'DELETE'),
    ).toHaveLength(0);

    // 2. Reabrir e completar exclusão mantendo Enter pressionado até 100%
    await page.getByRole('button', { name: /Consultoria Estratégica/i }).click();
    const reopenedDialog = page.getByRole('dialog');
    await expect(reopenedDialog).toBeVisible();
    await reopenedDialog
      .getByRole('button', { name: 'Inativar / excluir item' })
      .click();

    const holdBtnReopened = reopenedDialog.getByRole('button', {
      name: 'Confirmar inativação',
    });
    await holdButtonWithKeyboard(page, holdBtnReopened, 'Enter');

    await expect(reopenedDialog).toBeHidden();

    const deleteCalls = controller
      .getMutations()
      .filter(
        (m) =>
          m.method === 'DELETE' && m.pathname.startsWith('/api/v1/commercial/catalog/'),
      );
    expect(deleteCalls).toHaveLength(1);
    expect(deleteCalls[0]?.idempotencyKey).toBeTruthy();
  });

  test('prefers-reduced-motion: reduce preserva duração de 1000 ms sem disparo prematuro e completa normalmente com Space', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const controller = await mockSlice4PlanningApi(page);
    await page.goto('/planejar');

    await page.getByRole('tab', { name: 'Categorias' }).click();
    await page.getByRole('button', { name: /Reembolsos & Ajustes/i }).click();

    const editDialog = page.getByRole('dialog', { name: 'Editar categoria' });
    await editDialog.getByRole('button', { name: 'Excluir' }).click();

    const confirmDialog = page.getByRole('dialog', {
      name: 'Excluir categoria?',
    });
    const holdBtn = confirmDialog.getByRole('button', {
      name: 'Confirmar exclusão',
    });

    // Pressão curta (300 ms) NÃO pode disparar sob reduced-motion (prova que não encurtou para 0.01ms)
    await holdButtonPartialAndRelease(page, holdBtn, 300);
    expect(
      controller.getMutations().filter((m) => m.method === 'DELETE'),
    ).toHaveLength(0);

    // Segurar Space até 100% completa exatamente 1 vez
    await holdButtonWithKeyboard(page, holdBtn, 'Space');
    await expect(confirmDialog).toBeHidden();

    const deleteCalls = controller
      .getMutations()
      .filter(
        (m) =>
          m.method === 'DELETE' &&
          m.pathname === `/api/v1/categories/${SLICE4_IDS.catBothPersonal}`,
      );
    expect(deleteCalls).toHaveLength(1);
    expect(deleteCalls[0]?.idempotencyKey).toBeTruthy();
  });
});
