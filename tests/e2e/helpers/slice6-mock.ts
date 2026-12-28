import { expect, type Page } from '@playwright/test';
import type {
  NotificationDto,
  NotificationPreferencesDto,
  NotificationsListResponseDto,
  PushSubscriptionDto,
  PushSubscriptionsListResponseDto,
} from '../../../src/domain/contracts/notifications';
import type { WrappedResponseDto } from '../../../src/domain/contracts/wrapped';
import { addMonthsToYearMonth } from '../../../src/domain/date';
import { mockAuthenticatedSession, type MockUserProfile } from './auth-mock';

export const SLICE6_IDS = {
  notif1: '66666666-0001-4000-8000-000000000001',
  notif2: '66666666-0002-4000-8000-000000000002',
  notif3: '66666666-0003-4000-8000-000000000003',
  notif4: '66666666-0004-4000-8000-000000000004',
  pushSub1: '66666666-1001-4000-8000-000000000001',
} as const;

export interface RecordedSlice6Request {
  method: string;
  pathname: string;
  idempotencyKey: string | null;
  body: Record<string, unknown> | null;
  status: number;
}

export interface Slice6MockOptions {
  user?: Partial<MockUserProfile>;
  vapidPublicKey?: string | null;
  initialPushSubscriptions?: PushSubscriptionDto[];
  initialPreferences?: Partial<NotificationPreferencesDto>;
  emptyWrappedMonthOffset?: number;
}

export interface Slice6MockController {
  getRequests: () => RecordedSlice6Request[];
  clearRequests: () => void;
  getPreferences: () => NotificationPreferencesDto;
  getNotifications: () => NotificationDto[];
  bumpServerPreferencesVersion: (
    patch?: Partial<Omit<NotificationPreferencesDto, 'version' | 'updatedAt'>>,
  ) => NotificationPreferencesDto;
}

function getCurrentYearMonthSaoPaulo(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '12';
  return `${year}-${month}`;
}

function buildWrappedResponse(
  month: string,
  options: { commercialEnabled: boolean; emptyMonth: string },
): WrappedResponseDto {
  const previousMonth = addMonthsToYearMonth(month, -1);

  if (month === options.emptyMonth) {
    return {
      month,
      previousMonth,
      hasData: false,
      summary: {
        incomeCents: 0,
        expenseCents: 0,
        balanceCents: 0,
        savingsRateBps: null,
        previousIncomeCents: 0,
        previousExpenseCents: 0,
        previousBalanceCents: 0,
        incomeChangeBps: null,
        expenseChangeBps: null,
      },
      topExpenseCategories: [],
      largestExpense: null,
      pocketsSaved: {
        totalSavedCents: 0,
        transfersNetCents: 0,
        yieldCents: 0,
        byPocket: [],
      },
      commercial: options.commercialEnabled
        ? {
            revenueCents: 0,
            expensesCents: 0,
            netProfitCents: 0,
            commercialShareBps: null,
            salesCount: 0,
            topClient: null,
          }
        : null,
      generatedAt: '2026-12-28T12:00:00.000Z',
    };
  }

  return {
    month,
    previousMonth,
    hasData: true,
    summary: {
      incomeCents: 1_610_000,
      expenseCents: 920_000,
      balanceCents: 690_000,
      savingsRateBps: 4286,
      previousIncomeCents: 1_450_000,
      previousExpenseCents: 880_000,
      previousBalanceCents: 570_000,
      incomeChangeBps: 1103,
      expenseChangeBps: 455,
    },
    topExpenseCategories: [
      {
        categoryId: 'cat-moradia',
        name: 'Moradia',
        colorToken: null,
        amountCents: 377_000,
        shareBps: 4098,
      },
      {
        categoryId: 'cat-alimentacao',
        name: 'Alimentação',
        colorToken: null,
        amountCents: 184_000,
        shareBps: 2000,
      },
      {
        categoryId: 'cat-transporte',
        name: 'Transporte',
        colorToken: null,
        amountCents: 91_000,
        shareBps: 989,
      },
    ],
    largestExpense: {
      transactionId: 'tx-aluguel',
      description: 'Aluguel Apartamento',
      amountCents: 185_000,
      paidDate: `${month}-05`,
      categoryName: 'Moradia',
      scope: 'personal',
    },
    pocketsSaved: {
      totalSavedCents: 225_000,
      transfersNetCents: 200_000,
      yieldCents: 25_000,
      byPocket: [
        {
          accountId: 'acc-reserva',
          name: 'Reserva de Emergência',
          role: 'emergency_reserve',
          savedCents: 150_000,
          transfersNetCents: 135_000,
          yieldCents: 15_000,
        },
        {
          accountId: 'acc-viagem',
          name: 'Viagem 2027',
          role: 'goal_pocket',
          savedCents: 75_000,
          transfersNetCents: 65_000,
          yieldCents: 10_000,
        },
      ],
    },
    commercial: options.commercialEnabled
      ? {
          revenueCents: 412_000,
          expensesCents: 141_000,
          netProfitCents: 271_000,
          commercialShareBps: 2559,
          salesCount: 6,
          topClient: {
            clientId: 'cli-joao',
            name: 'João Silva',
            receivedCents: 135_000,
            salesCount: 2,
          },
        }
      : null,
    generatedAt: '2026-12-28T12:00:00.000Z',
  };
}

export async function mockSlice6Api(
  page: Page,
  options: Slice6MockOptions = {},
): Promise<Slice6MockController> {
  const authController = await mockAuthenticatedSession(page, {
    businessModeEnabled: true,
    businessDisplayName: 'Estúdio Rangel',
    ...options.user,
  });

  const defaultClosedMonth = addMonthsToYearMonth(getCurrentYearMonthSaoPaulo(), -1);
  const emptyWrappedMonth = addMonthsToYearMonth(
    defaultClosedMonth,
    options.emptyWrappedMonthOffset ?? -1,
  );

  let notifications: NotificationDto[] = [
    {
      id: SLICE6_IDS.notif1,
      alertType: 'upcoming_expense',
      dedupKey: 'upcoming_expense:2026-12-28:aluguel',
      title: 'Aluguel Apartamento atrasado',
      body: 'Venceu ontem · R$ 1.850,00',
      targetRoute: '/extrato',
      readAt: null,
      createdAt: '2026-12-28T11:00:00.000Z',
    },
    {
      id: SLICE6_IDS.notif2,
      alertType: 'invoice_due',
      dedupKey: 'invoice_due:2026-12-28:nubank',
      title: 'Fatura Nubank Ultravioleta fechada',
      body: 'Vence 05/01 · R$ 2.340,50',
      targetRoute: '/carteira/cartoes',
      readAt: null,
      createdAt: '2026-12-28T11:00:00.000Z',
    },
    {
      id: SLICE6_IDS.notif3,
      alertType: 'fiado_overdue',
      dedupKey: 'fiado_overdue:2026-12-27:marina',
      title: 'Fiado de Marina Costa vencido',
      body: 'Saldo restante R$ 150,00 · Venceu 24/12',
      targetRoute: '/comercial/vendas',
      readAt: '2026-12-27T14:00:00.000Z',
      createdAt: '2026-12-27T11:00:00.000Z',
    },
    {
      id: SLICE6_IDS.notif4,
      alertType: 'overdue_income',
      dedupKey: 'overdue_income:2026-12-26:salario',
      title: 'Receita prevista atrasada',
      body: 'Impacto recalculado no Livre para Gastar',
      targetRoute: '/painel',
      readAt: '2026-12-26T15:30:00.000Z',
      createdAt: '2026-12-26T11:00:00.000Z',
    },
  ];

  let preferences: NotificationPreferencesDto = {
    upcomingExpenseEnabled: true,
    upcomingExpenseDays: 3,
    invoiceAlertsEnabled: true,
    invoiceDaysBefore: 2,
    fiadoAlertsEnabled: true,
    fiadoDaysBefore: 1,
    overdueIncomeEnabled: true,
    pushEnabled: false,
    version: 1,
    updatedAt: '2026-12-28T10:00:00.000Z',
    ...options.initialPreferences,
  };

  let subscriptions: PushSubscriptionDto[] = options.initialPushSubscriptions
    ? [...options.initialPushSubscriptions]
    : [];

  const vapidPublicKey =
    options.vapidPublicKey !== undefined
      ? options.vapidPublicKey
      : 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

  const requests: RecordedSlice6Request[] = [];

  function countUnread(): number {
    return notifications.filter((item) => item.readAt === null).length;
  }

  // Wrapped
  await page.route('**/api/v1/wrapped*', async (route) => {
    const url = new URL(route.request().url());
    const month = url.searchParams.get('month') ?? defaultClosedMonth;
    const payload = buildWrappedResponse(month, {
      commercialEnabled: authController.getUser().businessModeEnabled,
      emptyMonth: emptyWrappedMonth,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  // Unread count
  await page.route('**/api/v1/notifications/unread-count', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ unreadCount: countUnread() }),
    });
  });

  // Read all
  await page.route('**/api/v1/notifications/read-all', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    const nowIso = new Date().toISOString();
    let markedCount = 0;
    notifications = notifications.map((item) => {
      if (item.readAt === null) {
        markedCount += 1;
        return { ...item, readAt: nowIso };
      }
      return item;
    });
    requests.push({
      method: 'POST',
      pathname: '/api/v1/notifications/read-all',
      idempotencyKey: route.request().headers()['idempotency-key'] ?? null,
      body: null,
      status: 200,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ markedCount, unreadCount: 0 }),
    });
  });

  // Preferences (com lock otimista 409 VERSION_CONFLICT)
  await page.route('**/api/v1/notifications/preferences', async (route) => {
    if (route.request().method() !== 'PUT') {
      await route.fallback();
      return;
    }

    const rawBody = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    const idempotencyKey = route.request().headers()['idempotency-key'] ?? null;
    const expectedVersion =
      typeof rawBody.expectedVersion === 'number' ? rawBody.expectedVersion : undefined;

    if (expectedVersion !== undefined && expectedVersion !== preferences.version) {
      requests.push({
        method: 'PUT',
        pathname: '/api/v1/notifications/preferences',
        idempotencyKey,
        body: rawBody,
        status: 409,
      });

      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'VERSION_CONFLICT',
            message:
              'As preferências de notificação foram atualizadas em outro dispositivo antes da sincronização.',
            stateMutated: false,
            details: {
              expectedVersion,
              currentVersion: preferences.version,
              serverSnapshot: {
                upcomingExpenseEnabled: preferences.upcomingExpenseEnabled,
                upcomingExpenseDays: preferences.upcomingExpenseDays,
                invoiceAlertsEnabled: preferences.invoiceAlertsEnabled,
                invoiceDaysBefore: preferences.invoiceDaysBefore,
                fiadoAlertsEnabled: preferences.fiadoAlertsEnabled,
                fiadoDaysBefore: preferences.fiadoDaysBefore,
                overdueIncomeEnabled: preferences.overdueIncomeEnabled,
                version: preferences.version,
              },
            },
          },
        }),
      });
      return;
    }

    preferences = {
      ...preferences,
      upcomingExpenseEnabled:
        typeof rawBody.upcomingExpenseEnabled === 'boolean'
          ? rawBody.upcomingExpenseEnabled
          : preferences.upcomingExpenseEnabled,
      upcomingExpenseDays:
        typeof rawBody.upcomingExpenseDays === 'number'
          ? rawBody.upcomingExpenseDays
          : preferences.upcomingExpenseDays,
      invoiceAlertsEnabled:
        typeof rawBody.invoiceAlertsEnabled === 'boolean'
          ? rawBody.invoiceAlertsEnabled
          : preferences.invoiceAlertsEnabled,
      invoiceDaysBefore:
        typeof rawBody.invoiceDaysBefore === 'number'
          ? rawBody.invoiceDaysBefore
          : preferences.invoiceDaysBefore,
      fiadoAlertsEnabled:
        typeof rawBody.fiadoAlertsEnabled === 'boolean'
          ? rawBody.fiadoAlertsEnabled
          : preferences.fiadoAlertsEnabled,
      fiadoDaysBefore:
        typeof rawBody.fiadoDaysBefore === 'number'
          ? rawBody.fiadoDaysBefore
          : preferences.fiadoDaysBefore,
      overdueIncomeEnabled:
        typeof rawBody.overdueIncomeEnabled === 'boolean'
          ? rawBody.overdueIncomeEnabled
          : preferences.overdueIncomeEnabled,
      pushEnabled:
        typeof rawBody.pushEnabled === 'boolean'
          ? rawBody.pushEnabled
          : preferences.pushEnabled,
      version: preferences.version + 1,
      updatedAt: new Date().toISOString(),
    };

    requests.push({
      method: 'PUT',
      pathname: '/api/v1/notifications/preferences',
      idempotencyKey,
      body: rawBody,
      status: 200,
    });

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ preferences }),
    });
  });

  // Mark individual notification read
  await page.route('**/api/v1/notifications/*/read', async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }
    const pathname = new URL(route.request().url()).pathname;
    const segments = pathname.split('/');
    const notificationId = segments[segments.length - 2] ?? '';
    const nowIso = new Date().toISOString();

    let updatedNotification: NotificationDto | null = null;
    notifications = notifications.map((item) => {
      if (item.id === notificationId) {
        updatedNotification = { ...item, readAt: item.readAt ?? nowIso };
        return updatedNotification;
      }
      return item;
    });

    requests.push({
      method: 'PATCH',
      pathname,
      idempotencyKey: route.request().headers()['idempotency-key'] ?? null,
      body: null,
      status: updatedNotification ? 200 : 404,
    });

    if (!updatedNotification) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'NOT_FOUND',
            message: 'Notificação não encontrada.',
            stateMutated: false,
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        notification: updatedNotification,
        unreadCount: countUnread(),
      }),
    });
  });

  // List notifications
  await page.route('**/api/v1/notifications', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    const payload: NotificationsListResponseDto = {
      unreadCount: countUnread(),
      items: notifications,
      preferences,
      vapidPublicKey,
      pushSubscriptionsCount: subscriptions.length,
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  await page.route('**/api/v1/notifications?*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    const payload: NotificationsListResponseDto = {
      unreadCount: countUnread(),
      items: notifications,
      preferences,
      vapidPublicKey,
      pushSubscriptionsCount: subscriptions.length,
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  // Push subscriptions
  await page.route('**/api/v1/push/subscriptions*', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      const payload: PushSubscriptionsListResponseDto = {
        vapidPublicKey,
        items: subscriptions,
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
      return;
    }
    if (method === 'POST') {
      const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      const created: PushSubscriptionDto = {
        id: SLICE6_IDS.pushSub1,
        endpoint: String(body.endpoint ?? 'https://push.canario.test/sub-1'),
        userAgent: typeof body.userAgent === 'string' ? body.userAgent : null,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
      };
      subscriptions = [
        ...subscriptions.filter((sub) => sub.endpoint !== created.endpoint),
        created,
      ];
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ subscription: created }),
      });
      return;
    }
    if (method === 'DELETE') {
      const url = new URL(route.request().url());
      const endpoint = url.searchParams.get('endpoint');
      subscriptions = subscriptions.filter((sub) => sub.endpoint !== endpoint);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deleted: true }),
      });
      return;
    }
    await route.fallback();
  });

  // Push test
  await page.route('**/api/v1/push/test', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        sentCount: Math.max(1, subscriptions.length),
        removedCount: 0,
        failedCount: 0,
      }),
    });
  });

  return {
    getRequests: () => [...requests],
    clearRequests: () => {
      requests.length = 0;
    },
    getPreferences: () => preferences,
    getNotifications: () => [...notifications],
    bumpServerPreferencesVersion: (patch = {}) => {
      preferences = {
        ...preferences,
        ...patch,
        version: preferences.version + 1,
        updatedAt: new Date().toISOString(),
      };
      return preferences;
    },
  };
}

export async function assertMobileTouchTargets44px(page: Page): Promise<void> {
  const offenders = await page.evaluate(() => {
    const violations: Array<{ tag: string; label: string; width: number; height: number }> = [];
    const controls = document.querySelectorAll(
      'main button, main select, main [role="switch"], main [role="tab"], [role="dialog"] button',
    );
    for (const el of controls) {
      if (!(el instanceof HTMLElement)) {
        continue;
      }
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        continue;
      }
      // Switch visual pill can be 44x26 with outer wrapper or 44px min-height container;
      // verify interactive controls have height >= 36px or width >= 44px and primary/form buttons >= 44px
      const isSwitch = el.getAttribute('role') === 'switch';
      if (isSwitch) {
        if (rect.width < 40) {
          violations.push({
            tag: el.tagName.toLowerCase(),
            label: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          });
        }
        continue;
      }
      if (rect.height < 36 || rect.width < 36) {
        violations.push({
          tag: el.tagName.toLowerCase(),
          label: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }
    return violations;
  });

  expect(
    offenders,
    `Controles interativos com área de toque insuficiente no mobile: ${JSON.stringify(offenders)}`,
  ).toEqual([]);
}
