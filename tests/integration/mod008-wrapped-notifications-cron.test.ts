import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CommercialOverviewResponse } from '../../src/domain/contracts/commercial';
import type { DashboardResponseDto } from '../../src/domain/contracts/dashboard';
import type {
  NotificationsListResponseDto,
  PushSubscriptionsListResponseDto,
  PushTestResponseDto,
} from '../../src/domain/contracts/notifications';
import type { WrappedResponseDto } from '../../src/domain/contracts/wrapped';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import {
  economicIndicators,
  idempotencyKeys,
  notificationPreferences,
  notifications,
  pushSubscriptions,
  sessions,
} from '../../src/server/db/schema/index';
import {
  CRON_CDI_SCHEDULE,
  CRON_DAILY_SCHEDULE,
  dispatchScheduledEvent,
  runCdiSyncCronJob,
  runDailyCronJob,
} from '../../src/server/modules/cron/service';
import {
  bytesToBase64Url,
  generateVapidKeyPair,
} from '../../src/server/modules/notifications/web-push';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  INTEGRATION_TEST_ENV,
  resetDatabase,
} from './helpers/db-harness';

async function generateTestSubscriptionKeys() {
  const kp = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const auth = new Uint8Array(16);
  crypto.getRandomValues(auth);
  return {
    p256dh: bytesToBase64Url(pub),
    auth: bytesToBase64Url(auth),
  };
}

describe('MOD-006/MOD-008 — Wrapped, Central de Notificacoes, Web Push VAPID e Crons (Postgres 16)', () => {
  let connection: DatabaseConnection;
  let releaseLock: () => Promise<void>;

  beforeAll(async () => {
    releaseLock = await acquireIntegrationDbLock(INTEGRATION_DATABASE_URL);
    await runMigrations(INTEGRATION_DATABASE_URL);
    connection = createDatabase(INTEGRATION_DATABASE_URL);
  });

  beforeEach(async () => {
    await resetDatabase(connection.db);
  });

  afterAll(async () => {
    if (connection) {
      await connection.close();
    }
    if (releaseLock) {
      await releaseLock();
    }
  });

  it('calcula Retrospectiva Wrapped em paridade exata com Dashboard e Painel Comercial, respeitando modo comercial e zero escrita em GET', async () => {
    const auth = await createAuthenticatedTestUser(connection.db, {
      email: 'wrapped@canario.test',
      name: 'Titular Wrapped',
      businessModeEnabled: true,
    });

    // Contas: operacional + caixinha de meta + reserva de emergencia
    const opRes = await auth.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Principal', role: 'operational', initialBalanceCents: 100_000 },
    });
    const opId = opRes.body.account.id;

    const goalRes = await auth.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Viagem', role: 'goal_pocket', initialBalanceCents: 50_000 },
    });
    const goalId = goalRes.body.account.id;

    // Categorias
    const catFood = (
      await auth.requestJson<{ category: { id: string } }>('/api/v1/categories', {
        method: 'POST',
        body: { name: 'Alimentacao', type: 'expense', scope: 'personal' },
      })
    ).body.category.id;

    const catHousing = (
      await auth.requestJson<{ category: { id: string } }>('/api/v1/categories', {
        method: 'POST',
        body: { name: 'Moradia', type: 'expense', scope: 'personal' },
      })
    ).body.category.id;

    const catBizExp = (
      await auth.requestJson<{ category: { id: string } }>('/api/v1/categories', {
        method: 'POST',
        body: { name: 'Insumos', type: 'expense', scope: 'business' },
      })
    ).body.category.id;

    // Mes anterior (2026-11): receita 500000, despesa 200000
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 500_000,
        description: 'Salario Nov',
        dueDate: '2026-11-05',
        paidDate: '2026-11-05',
        accountId: opId,
      },
    });
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 200_000,
        description: 'Aluguel Nov',
        dueDate: '2026-11-10',
        paidDate: '2026-11-10',
        accountId: opId,
        categoryId: catHousing,
      },
    });

    // Mes alvo (2026-12):
    // 1. Salario pessoal: 600_000
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 600_000,
        description: 'Salario Dez',
        dueDate: '2026-12-05',
        paidDate: '2026-12-05',
        accountId: opId,
      },
    });

    // 2. Despesas: Aluguel 250_000, Mercado 120_000 - Estorno 20_000 (= 100_000), Insumos 50_000
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 250_000,
        description: 'Aluguel Dez',
        dueDate: '2026-12-10',
        paidDate: '2026-12-10',
        accountId: opId,
        categoryId: catHousing,
      },
    });
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 120_000,
        description: 'Supermercado',
        dueDate: '2026-12-12',
        paidDate: '2026-12-12',
        accountId: opId,
        categoryId: catFood,
      },
    });
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        status: 'paid',
        amountCents: 20_000,
        description: 'Estorno mercado',
        dueDate: '2026-12-13',
        paidDate: '2026-12-13',
        accountId: opId,
        categoryId: catFood,
      },
    });
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'business',
        status: 'paid',
        amountCents: 50_000,
        description: 'Compra insumos',
        dueDate: '2026-12-14',
        paidDate: '2026-12-14',
        accountId: opId,
        categoryId: catBizExp,
      },
    });

    // 3. Transferencia para Caixinha (80_000) + Rendimento (5_000) — nao infla receita/despesa!
    await auth.requestJson('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: opId,
        destinationAccountId: goalId,
        amountCents: 80_000,
        date: '2026-12-15',
        description: 'Aporte Viagem',
      },
    });
    await auth.requestJson(`/api/v1/accounts/${goalId}/yield`, {
      method: 'POST',
      body: {
        mode: 'yield_amount',
        valueCents: 5_000,
        date: '2026-12-20',
      },
    });

    // 4. Comercial: 1 venda a vista (150_000) + 1 fiado em aberto (200_000, nao recebido ainda!)
    const clientA = (
      await auth.requestJson<{ client: { id: string } }>('/api/v1/commercial/clients', {
        method: 'POST',
        body: { name: 'Cliente Ouro' },
      })
    ).body.client.id;

    const itemRes = (
      await auth.requestJson<{ item: { id: string } }>('/api/v1/commercial/catalog', {
        method: 'POST',
        body: { name: 'Consultoria', itemType: 'service', defaultPriceCents: 150_000 },
      })
    ).body.item.id;

    await auth.requestJson('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: clientA,
        paymentMode: 'cash',
        saleDate: '2026-12-16',
        accountId: opId,
        items: [{ catalogItemId: itemRes, name: 'Consultoria', itemType: 'service', quantity: 1, unitPriceCents: 150_000 }],
      },
    });

    await auth.requestJson('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: clientA,
        paymentMode: 'credit_fiado',
        saleDate: '2026-12-18',
        dueDate: '2026-12-30',
        items: [{ catalogItemId: itemRes, name: 'Consultoria Fiado', itemType: 'service', quantity: 1, unitPriceCents: 200_000 }],
      },
    });

    // Consulta Wrapped, Dashboard e Painel Comercial no mesmo mes
    const wrappedRes = await auth.requestJson<WrappedResponseDto>('/api/v1/wrapped?month=2026-12');
    const dashRes = await auth.requestJson<DashboardResponseDto>(
      '/api/v1/dashboard?month=2026-12&scope=all',
    );
    const commRes = await auth.requestJson<CommercialOverviewResponse>(
      '/api/v1/commercial/overview?month=2026-12',
    );

    expect(wrappedRes.status).toBe(200);
    const w = wrappedRes.body;

    // Paridade exata com Dashboard Consolidado
    expect(w.summary.incomeCents).toBe(750_000); // 600k + 150k (fiado 200k excluido!)
    expect(w.summary.expenseCents).toBe(400_000); // 250k + (120k - 20k) + 50k
    expect(w.summary.balanceCents).toBe(350_000);
    expect(w.summary.incomeCents).toBe(dashRes.body.monthlySummary.consolidated.incomeCents);
    expect(w.summary.expenseCents).toBe(dashRes.body.monthlySummary.consolidated.expenseCents);
    expect(w.summary.balanceCents).toBe(dashRes.body.monthlySummary.consolidated.balanceCents);
    expect(w.summary.savingsRateBps).toBe(dashRes.body.monthlySummary.consolidated.savingsRateBps);

    // Top 3 categorias de despesa liquida
    expect(w.topExpenseCategories).toHaveLength(3);
    expect(w.topExpenseCategories[0]).toMatchObject({ name: 'Moradia', amountCents: 250_000 });
    expect(w.topExpenseCategories[1]).toMatchObject({ name: 'Alimentacao', amountCents: 100_000 });
    expect(w.topExpenseCategories[2]).toMatchObject({ name: 'Insumos', amountCents: 50_000 });

    // Maior gasto unico
    expect(w.largestExpense).toMatchObject({
      description: 'Aluguel Dez',
      amountCents: 250_000,
      categoryName: 'Moradia',
    });

    // Total guardado em caixinhas (transferencia 80k + rendimento 5k)
    expect(w.pocketsSaved.totalSavedCents).toBe(85_000);
    expect(w.pocketsSaved.transfersNetCents).toBe(80_000);
    expect(w.pocketsSaved.yieldCents).toBe(5_000);

    // Bloco comercial em paridade exata com Raio-X Comercial (regime de caixa)
    expect(w.commercial).not.toBeNull();
    expect(w.commercial!.revenueCents).toBe(commRes.body.summary.revenueCents);
    expect(w.commercial!.expensesCents).toBe(commRes.body.summary.expensesCents);
    expect(w.commercial!.netProfitCents).toBe(commRes.body.summary.netProfitCents);
    expect(w.commercial!.topClient).toMatchObject({
      name: 'Cliente Ouro',
      receivedCents: 150_000,
    });

    // Usuario com businessModeEnabled=false recebe commercial: null
    const personalUser = await createAuthenticatedTestUser(connection.db, {
      email: 'pessoal@canario.test',
      name: 'Titular Pessoal',
      businessModeEnabled: false,
    });
    const personalWrapped = await personalUser.requestJson<WrappedResponseDto>(
      '/api/v1/wrapped?month=2026-12',
    );
    expect(personalWrapped.status).toBe(200);
    expect(personalWrapped.body.commercial).toBeNull();
    expect(personalWrapped.body.hasData).toBe(false);
  });

  it('gerencia preferencias com lock otimista 409, assinaturas Web Push, push de teste com remocao 410 e leitura de notificacoes', async () => {
    const vapidPair = await generateVapidKeyPair();
    const pushRequests: string[] = [];

    const auth = await createAuthenticatedTestUser(connection.db, {
      email: 'push@canario.test',
      name: 'Titular Push',
      envOverrides: {
        VAPID_PUBLIC_KEY: vapidPair.publicKey,
        VAPID_PRIVATE_KEY: vapidPair.privateKey,
        VAPID_SUBJECT: 'mailto:push@canario.test',
      },
      fetchImpl: async (input) => {
        const url = String(input);
        pushRequests.push(url);
        if (url.includes('expired')) {
          return new Response(null, { status: 410 });
        }
        return new Response(null, { status: 201 });
      },
    });

    // GET /api/v1/notifications nao escreve no banco mesmo sem registro previo em notification_preferences
    const initialList = await auth.requestJson<NotificationsListResponseDto>('/api/v1/notifications');
    expect(initialList.status).toBe(200);
    expect(initialList.body.unreadCount).toBe(0);
    expect(initialList.body.vapidPublicKey).toBe(vapidPair.publicKey);
    expect(initialList.body.preferences.version).toBe(1);

    const prefRowsAfterGet = await connection.db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, auth.user.id));
    expect(prefRowsAfterGet).toHaveLength(0);

    // PUT /api/v1/notifications/preferences com version=1 -> version=2
    const updateOk = await auth.requestJson<{ preferences: { version: number; upcomingExpenseDays: number } }>(
      '/api/v1/notifications/preferences',
      {
        method: 'PUT',
        body: { upcomingExpenseDays: 5, expectedVersion: 1 },
      },
    );
    expect(updateOk.status).toBe(200);
    expect(updateOk.body.preferences.version).toBe(2);
    expect(updateOk.body.preferences.upcomingExpenseDays).toBe(5);

    // Conflito otimista 409 VERSION_CONFLICT com snapshot atual do servidor
    const updateConflict = await auth.requestJson<{
      error: { code: string; stateMutated: boolean; details: { currentVersion: number; serverSnapshot: { version: number } } };
    }>('/api/v1/notifications/preferences', {
      method: 'PUT',
      body: { upcomingExpenseDays: 7, expectedVersion: 1 },
    });
    expect(updateConflict.status).toBe(409);
    expect(updateConflict.body.error.code).toBe('VERSION_CONFLICT');
    expect(updateConflict.body.error.stateMutated).toBe(false);
    expect(updateConflict.body.error.details.currentVersion).toBe(2);
    expect(updateConflict.body.error.details.serverSnapshot.version).toBe(2);

    // GET /api/v1/push/subscriptions antes de registrar assinaturas (contrato { vapidPublicKey, items })
    const pushListEmpty = await auth.requestJson<PushSubscriptionsListResponseDto>(
      '/api/v1/push/subscriptions',
    );
    expect(pushListEmpty.status).toBe(200);
    expect(pushListEmpty.body).toEqual({
      vapidPublicKey: vapidPair.publicKey,
      items: [],
    });

    // Cadastro de 2 assinaturas Web Push (1 ativa, 1 que respondera 410 Gone)
    const keys1 = await generateTestSubscriptionKeys();
    const keys2 = await generateTestSubscriptionKeys();

    const sub1 = await auth.requestJson<{ subscription: { id: string } }>('/api/v1/push/subscriptions', {
      method: 'POST',
      body: {
        endpoint: 'https://web.push.apple.com/device-ok',
        keys: keys1,
        userAgent: 'iPhone Safari PWA',
      },
    });
    expect(sub1.status).toBe(201);

    const sub2 = await auth.requestJson<{ subscription: { id: string } }>('/api/v1/push/subscriptions', {
      method: 'POST',
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-expired',
        keys: keys2,
        userAgent: 'Desktop Chrome',
      },
    });
    expect(sub2.status).toBe(201);

    // GET /api/v1/push/subscriptions apos registro valida DTO compartilhado { vapidPublicKey, items }
    const pushListAfterCreate = await auth.requestJson<PushSubscriptionsListResponseDto>(
      '/api/v1/push/subscriptions',
    );
    expect(pushListAfterCreate.status).toBe(200);
    expect(pushListAfterCreate.body.vapidPublicKey).toBe(vapidPair.publicKey);
    expect(pushListAfterCreate.body.items).toHaveLength(2);
    expect(pushListAfterCreate.body.items.map((item) => item.endpoint).sort()).toEqual([
      'https://fcm.googleapis.com/fcm/send/device-expired',
      'https://web.push.apple.com/device-ok',
    ]);

    // Disparo de teste: 1 enviada, 1 removida por 410 Gone
    const testRes = await auth.requestJson<PushTestResponseDto>('/api/v1/push/test', {
      method: 'POST',
      body: {},
    });
    expect(testRes.status).toBe(200);
    expect(testRes.body).toEqual({ sentCount: 1, removedCount: 1, failedCount: 0 });
    expect(pushRequests).toHaveLength(2);

    const pushListAfterGone = await auth.requestJson<PushSubscriptionsListResponseDto>(
      '/api/v1/push/subscriptions',
    );
    expect(pushListAfterGone.status).toBe(200);
    expect(pushListAfterGone.body.vapidPublicKey).toBe(vapidPair.publicKey);
    expect(pushListAfterGone.body.items).toHaveLength(1);
    expect(pushListAfterGone.body.items[0]!.endpoint).toBe('https://web.push.apple.com/device-ok');

    const remainingSubs = await connection.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, auth.user.id));
    expect(remainingSubs).toHaveLength(1);
    expect(remainingSubs[0]!.endpoint).toBe('https://web.push.apple.com/device-ok');

    // Inserir 2 notificacoes para testar marcar como lida e read-all
    const [n1] = await connection.db
      .insert(notifications)
      .values([
        {
          userId: auth.user.id,
          alertType: 'upcoming_expense',
          dedupKey: 'upcoming_expense:tx1:2026-12-28',
          title: 'Vence hoje: Luz',
          body: 'R$ 180,00',
          targetRoute: '/extrato',
        },
        {
          userId: auth.user.id,
          alertType: 'overdue_income',
          dedupKey: 'overdue_income:tx2:2026-12-28',
          title: 'Receita atrasada',
          body: 'R$ 500,00',
          targetRoute: '/painel',
        },
      ])
      .returning();

    const unreadBefore = await auth.requestJson<{ unreadCount: number }>(
      '/api/v1/notifications/unread-count',
    );
    expect(unreadBefore.body.unreadCount).toBe(2);

    const markOne = await auth.requestJson(`/api/v1/notifications/${n1!.id}/read`, {
      method: 'PATCH',
    });
    expect(markOne.status).toBe(200);

    const unreadMid = await auth.requestJson<{ unreadCount: number }>(
      '/api/v1/notifications/unread-count',
    );
    expect(unreadMid.body.unreadCount).toBe(1);

    const markAll = await auth.requestJson<{ markedCount: number }>('/api/v1/notifications/read-all', {
      method: 'POST',
      body: {},
    });
    expect(markAll.status).toBe(200);
    expect(markAll.body.markedCount).toBe(1);

    const unreadAfter = await auth.requestJson<{ unreadCount: number }>(
      '/api/v1/notifications/unread-count',
    );
    expect(unreadAfter.body.unreadCount).toBe(0);
  });

  it('executa Cron Diario 08:00 BRT com deduplicacao idempotente, push + higiene 410 e limpeza de sessoes/chaves expiradas', async () => {
    const vapidPair = await generateVapidKeyPair();
    const envWithVapid = {
      ...INTEGRATION_TEST_ENV,
      ALLOWED_USER_EMAIL: 'cron@canario.test',
      VAPID_PUBLIC_KEY: vapidPair.publicKey,
      VAPID_PRIVATE_KEY: vapidPair.privateKey,
      VAPID_SUBJECT: 'mailto:cron@canario.test',
    };

    const auth = await createAuthenticatedTestUser(connection.db, {
      email: 'cron@canario.test',
      name: 'Titular Cron',
      businessModeEnabled: true,
      envOverrides: envWithVapid,
    });

    const opId = (
      await auth.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
        method: 'POST',
        body: { name: 'Conta Cron', role: 'operational', initialBalanceCents: 100_000 },
      })
    ).body.account.id;

    // 1. Despesa pendente vencendo hoje (2026-12-28)
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 15_000,
        description: 'Internet Fibra',
        dueDate: '2026-12-28',
        accountId: opId,
      },
    });

    // 2. Receita pendente atrasada (2026-12-25)
    await auth.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'pending',
        amountCents: 90_000,
        description: 'Freela Atrasado',
        dueDate: '2026-12-25',
        accountId: opId,
      },
    });

    // 3. Fiado vencido (2026-12-27)
    const clientId = (
      await auth.requestJson<{ client: { id: string } }>('/api/v1/commercial/clients', {
        method: 'POST',
        body: { name: 'Cliente Fiado' },
      })
    ).body.client.id;

    const fiadoSaleRes = await auth.requestJson('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId,
        paymentMode: 'credit_fiado',
        saleDate: '2026-12-20',
        dueDate: '2026-12-27',
        items: [{ itemName: 'Servico', itemType: 'service', quantity: 1, unitPriceCents: 45_000 }],
      },
    });
    expect(fiadoSaleRes.status).toBe(201);

    // 4. Assinatura Push ativa + 1 expirada (410)
    const keys1 = await generateTestSubscriptionKeys();
    const keys2 = await generateTestSubscriptionKeys();
    await auth.requestJson('/api/v1/push/subscriptions', {
      method: 'POST',
      body: { endpoint: 'https://web.push.apple.com/cron-ok', keys: keys1 },
    });
    await auth.requestJson('/api/v1/push/subscriptions', {
      method: 'POST',
      body: { endpoint: 'https://fcm.googleapis.com/fcm/send/cron-gone', keys: keys2 },
    });

    // 5. Registros expirados para higiene (idempotency_key > 30 dias e session expirada)
    const now = new Date('2026-12-28T11:00:00.000Z'); // 08:00 BRT
    await connection.db.insert(idempotencyKeys).values({
      userId: auth.user.id,
      key: crypto.randomUUID(),
      operationType: 'legacy.test',
      responseStatus: 200,
      responseBody: { ok: true },
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
    });
    await connection.db.insert(sessions).values({
      id: 'expired-session-hash',
      userId: auth.user.id,
      expiresAt: new Date('2026-12-01T00:00:00.000Z'),
    });

    let pushCalls = 0;
    const mockFetch = async (input: string | URL | Request) => {
      pushCalls += 1;
      if (String(input).includes('cron-gone')) {
        return new Response(null, { status: 410 });
      }
      return new Response(null, { status: 201 });
    };

    const run1 = await runDailyCronJob(connection.db, envWithVapid, {
      now,
      fetchImpl: mockFetch,
    });

    expect(run1.notificationsCreated).toBe(3); // despesa + receita atrasada + fiado vencido
    expect(run1.pushSent).toBe(3); // 3 alertas para o dispositivo valido
    expect(run1.pushSubscriptionsRemoved).toBe(1); // dispositivo 410 removido
    expect(run1.expiredIdempotencyKeysDeleted).toBeGreaterThanOrEqual(1);
    expect(run1.expiredSessionsDeleted).toBe(1);

    // Segunda execucao no mesmo dia: 100% idempotente (0 novas notificacoes, 0 pushes)
    const pushCallsBeforeSecondRun = pushCalls;
    const run2 = await runDailyCronJob(connection.db, envWithVapid, {
      now,
      fetchImpl: mockFetch,
    });
    expect(run2.notificationsCreated).toBe(0);
    expect(run2.pushSent).toBe(0);
    expect(pushCalls).toBe(pushCallsBeforeSecondRun);
  });

  it('executa Cron CDI 09:30 BRT atualizando economic_indicators e preservando cache em caso de falha do BCB SGS (NFR-REL-002)', async () => {
    const now1 = new Date('2026-12-28T12:30:00.000Z');

    // Execucao 1: BCB SGS responde serie 12 (0.055131% ao dia -> 1490 bps)
    const okRun = await runCdiSyncCronJob(connection.db, {
      now: now1,
      fetchImpl: async () =>
        new Response(JSON.stringify([{ data: '26/12/2026', valor: '0.055131' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    expect(okRun).toEqual({
      updated: true,
      fallbackPreserved: false,
      rateBps: 1490,
      referenceDate: '2026-12-26',
    });

    // Execucao 2: BCB SGS falha com HTTP 503 -> preserva taxa 1490 bps intacta!
    const failRun = await runCdiSyncCronJob(connection.db, {
      now: new Date('2026-12-29T12:30:00.000Z'),
      fetchImpl: async () => new Response('Service Unavailable', { status: 503 }),
    });

    expect(failRun.updated).toBe(false);
    expect(failRun.fallbackPreserved).toBe(true);
    expect(failRun.rateBps).toBe(1490);
    expect(failRun.referenceDate).toBe('2026-12-26');

    const [stored] = await connection.db
      .select()
      .from(economicIndicators)
      .where(eq(economicIndicators.code, 'CDI_ANNUAL'));
    expect(stored?.rateBps).toBe(1490);
    expect(stored?.referenceDate).toBe('2026-12-26');

    // Valida dispatchScheduledEvent para ambos os crons
    const dispatchedCdi = await dispatchScheduledEvent(
      CRON_CDI_SCHEDULE,
      connection.db,
      INTEGRATION_TEST_ENV,
      {
        now: new Date('2026-12-30T12:30:00.000Z'),
        fetchImpl: async () =>
          new Response(JSON.stringify([{ data: '29/12/2026', valor: '0.050000' }]), {
            status: 200,
          }),
      },
    );
    expect(dispatchedCdi.job).toBe('cdi');

    const dispatchedDaily = await dispatchScheduledEvent(
      CRON_DAILY_SCHEDULE,
      connection.db,
      INTEGRATION_TEST_ENV,
      { now: new Date('2026-12-30T11:00:00.000Z') },
    );
    expect(dispatchedDaily.job).toBe('daily');
  });
});
