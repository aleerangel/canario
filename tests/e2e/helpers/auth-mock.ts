import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export interface MockUserProfile {
  id: string;
  email: string;
  name: string;
  businessModeEnabled: boolean;
  businessDisplayName: string | null;
  emergencyCostOverrideCents: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecordedPreferencePatch {
  body: Record<string, unknown>;
  idempotencyKey: string | null;
}

export interface AuthenticatedMockController {
  getUser: () => MockUserProfile;
  getPatchRequests: () => RecordedPreferencePatch[];
  getLogoutCount: () => number;
}

const INTERNAL_SPEC_CODE_REGEX =
  /\b(?:REQ|BR|AUD|UX|DS|CTR|MOD|DB|ARC|GOV|ADR|NFR|PRD|IDX|AGT)-[A-Z0-9-]+\b/;

export function createDefaultMockUser(
  overrides: Partial<MockUserProfile> = {},
): MockUserProfile {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'titular@canario.test',
    name: 'Alexandre Rangel',
    businessModeEnabled: true,
    businessDisplayName: 'Estúdio Rangel',
    emergencyCostOverrideCents: null,
    createdAt: '2026-12-27T12:00:00.000Z',
    updatedAt: '2026-12-27T12:00:00.000Z',
    ...overrides,
  };
}

export async function mockUnauthenticatedSession(page: Page): Promise<void> {
  await page.route('**/api/v1/me', async (route) => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Sessão inválida ou expirada.',
          stateMutated: false,
        },
      }),
    });
  });
}

export async function mockAuthenticatedSession(
  page: Page,
  overrides: Partial<MockUserProfile> = {},
): Promise<AuthenticatedMockController> {
  let user = createDefaultMockUser(overrides);
  let authenticated = true;
  const patchRequests: RecordedPreferencePatch[] = [];
  let logoutCount = 0;

  await page.route('**/api/v1/me', async (route) => {
    if (!authenticated) {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Sessão encerrada.',
            stateMutated: false,
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user }),
    });
  });

  await page.route('**/api/v1/me/preferences', async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }

    const rawBody = route.request().postDataJSON() as Record<string, unknown>;
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    patchRequests.push({ body: rawBody, idempotencyKey });

    if (typeof rawBody.name === 'string') {
      user = { ...user, name: rawBody.name };
    }
    if (typeof rawBody.businessModeEnabled === 'boolean') {
      user = { ...user, businessModeEnabled: rawBody.businessModeEnabled };
    }
    if (
      typeof rawBody.businessDisplayName === 'string' ||
      rawBody.businessDisplayName === null
    ) {
      user = { ...user, businessDisplayName: rawBody.businessDisplayName };
    }
    user = { ...user, updatedAt: new Date().toISOString() };

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user }),
    });
  });

  await page.route('**/api/v1/auth/logout', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }

    logoutCount += 1;
    authenticated = false;

    await route.fulfill({
      status: 204,
      body: '',
    });
  });

  return {
    getUser: () => user,
    getPatchRequests: () => patchRequests,
    getLogoutCount: () => logoutCount,
  };
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));

  expect(
    metrics.scrollWidth,
    `Scroll horizontal detectado: scrollWidth=${metrics.scrollWidth}px > innerWidth=${metrics.innerWidth}px`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

export async function assertMinFontSize12px(page: Page): Promise<void> {
  const offenders = await page.evaluate(() => {
    const violations: Array<{ tag: string; text: string; fontSize: number }> = [];
    const elements = document.querySelectorAll('body *');
    for (const element of elements) {
      if (!(element instanceof HTMLElement)) {
        continue;
      }
      const style = window.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') {
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        continue;
      }
      const hasDirectText = Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0,
      );
      if (!hasDirectText) {
        continue;
      }
      const fontSize = Number.parseFloat(style.fontSize);
      if (!Number.isNaN(fontSize) && fontSize < 12) {
        violations.push({
          tag: element.tagName.toLowerCase(),
          text: (element.textContent ?? '').trim().slice(0, 40),
          fontSize,
        });
      }
    }
    return violations;
  });

  expect(
    offenders,
    `Elementos com fonte menor que 12px encontrados: ${JSON.stringify(offenders)}`,
  ).toEqual([]);
}

export async function assertNoInternalSpecCodes(page: Page): Promise<void> {
  const visibleText = await page.locator('body').innerText();
  const match = visibleText.match(INTERNAL_SPEC_CODE_REGEX);
  expect(
    match,
    `Código interno de especificação vazado na UI: ${match?.[0] ?? ''}`,
  ).toBeNull();
}

export async function assertNoCriticalOrSeriousA11yViolations(
  page: Page,
  contextLabel: string,
): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const blocking = results.violations.filter(
    (violation) => violation.impact === 'critical' || violation.impact === 'serious',
  );

  const summary = blocking.map((violation) => ({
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
    `Violações WCAG 2.1 AA críticas/sérias em "${contextLabel}": ${JSON.stringify(summary, null, 2)}`,
  ).toEqual([]);
}
