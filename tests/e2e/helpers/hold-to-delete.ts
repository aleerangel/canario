import { expect, type Locator, type Page } from '@playwright/test';

export const DEFAULT_HOLD_COMPLETE_MS = 1150;
export const DEFAULT_HOLD_PARTIAL_MS = 350;

/**
 * Segura um HoldToDeleteButton via ponteiro (mouse/touch) no centro do elemento.
 * Funciona tanto em desktop-1920 quanto em iphone-390 (Chromium com hasTouch).
 */
export async function holdButton(
  page: Page,
  locator: Locator,
  durationMs = DEFAULT_HOLD_COMPLETE_MS,
): Promise<void> {
  await expect(locator).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error('HoldToDeleteButton não possui boundingBox visível.');
  }

  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  try {
    await page.waitForTimeout(durationMs);
  } finally {
    await page.mouse.up();
  }
}

/**
 * Inicia um hold via ponteiro, verifica que entrou em estado "holding" com progresso > 0,
 * e solta antes de completar 100%, retornando para "idle" / progresso 0.
 */
export async function holdButtonPartialAndRelease(
  page: Page,
  locator: Locator,
  durationMs = DEFAULT_HOLD_PARTIAL_MS,
): Promise<void> {
  await expect(locator).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error('HoldToDeleteButton não possui boundingBox visível.');
  }

  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  try {
    await expect(locator).toHaveAttribute('data-state', 'holding');
    await page.waitForTimeout(durationMs);
    const progressAttr = await locator.getAttribute('data-hold-progress');
    expect(Number(progressAttr ?? '0')).toBeGreaterThan(0);
    expect(Number(progressAttr ?? '0')).toBeLessThan(100);
  } finally {
    await page.mouse.up();
  }

  await expect(locator).toHaveAttribute('data-state', 'idle');
  await expect(locator).toHaveAttribute('data-hold-progress', '0');
}

/**
 * Aciona um HoldToDeleteButton mantendo Space ou Enter pressionado até completar.
 */
export async function holdButtonWithKeyboard(
  page: Page,
  locator: Locator,
  key: 'Space' | 'Enter' = 'Space',
  durationMs = DEFAULT_HOLD_COMPLETE_MS,
): Promise<void> {
  await expect(locator).toBeVisible();
  await locator.focus();
  await expect(locator).toBeFocused();
  await page.keyboard.down(key);
  try {
    await page.waitForTimeout(durationMs);
  } finally {
    await page.keyboard.up(key);
  }
}
