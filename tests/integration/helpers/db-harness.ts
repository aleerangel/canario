import crypto from 'node:crypto';
import { Client as PgClient } from 'pg';
import { createApp } from '../../../src/server/app';
import { hashSessionToken, signSessionCookie } from '../../../src/server/auth/crypto';
import { SESSION_COOKIE_NAME } from '../../../src/server/auth/service';
import type { Database } from '../../../src/server/db/client';
import {
  accounts,
  budgets,
  catalogItems,
  categories,
  clients,
  creditCardInvoices,
  creditCards,
  economicIndicators,
  expenseReservations,
  idempotencyKeys,
  invoicePayments,
  notificationPreferences,
  notifications,
  pushSubscriptions,
  recurrences,
  saleAmortizations,
  saleItems,
  sales,
  sessions,
  transactions,
  users,
} from '../../../src/server/db/schema/index';
import type { ServerEnv } from '../../../src/server/env';
import type { FetchLike } from '../../../src/server/modules/notifications/web-push';

export const INTEGRATION_DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://canario:canario@localhost:5432/canario_dev';

export const INTEGRATION_TEST_ENV: ServerEnv = {
  DATABASE_URL: INTEGRATION_DATABASE_URL,
  APP_BASE_URL: 'http://localhost:5173',
  GOOGLE_CLIENT_ID: 'integration-google-client-id',
  GOOGLE_CLIENT_SECRET: 'integration-google-client-secret',
  ALLOWED_USER_EMAIL: 'titular@canario.test',
  SESSION_SECRET: 'integration-test-session-secret-with-32-plus-bytes',
};

const INTEGRATION_DB_LOCK_KEY = 424242;

export async function acquireIntegrationDbLock(
  databaseUrl: string = INTEGRATION_DATABASE_URL,
): Promise<() => Promise<void>> {
  const client = new PgClient({ connectionString: databaseUrl });
  await client.connect();
  await client.query('SELECT pg_advisory_lock($1)', [INTEGRATION_DB_LOCK_KEY]);
  return async () => {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [INTEGRATION_DB_LOCK_KEY]);
    } finally {
      await client.end();
    }
  };
}

export async function resetDatabase(db: Database): Promise<void> {
  await db.delete(notifications);
  await db.delete(pushSubscriptions);
  await db.delete(notificationPreferences);
  await db.delete(expenseReservations);
  await db.delete(invoicePayments);
  await db.delete(transactions);
  await db.delete(saleItems);
  await db.delete(saleAmortizations);
  await db.delete(sales);
  await db.delete(clients);
  await db.delete(catalogItems);
  await db.delete(budgets);
  await db.delete(recurrences);
  await db.delete(creditCardInvoices);
  await db.delete(creditCards);
  await db.delete(categories);
  await db.delete(accounts);
  await db.delete(economicIndicators);
  await db.delete(idempotencyKeys);
  await db.delete(sessions);
  await db.delete(users);
}

export async function createAuthenticatedTestUser(
  db: Database,
  params: {
    email: string;
    name: string;
    emergencyCostOverrideCents?: number | null;
    businessModeEnabled?: boolean;
    envOverrides?: Partial<ServerEnv>;
    fetchImpl?: FetchLike;
  },
) {
  const [user] = await db
    .insert(users)
    .values({
      email: params.email,
      name: params.name,
      emergencyCostOverrideCents: params.emergencyCostOverrideCents ?? null,
      businessModeEnabled: params.businessModeEnabled ?? false,
    })
    .returning();

  const rawToken = crypto.randomBytes(32).toString('hex');
  const sessionId = await hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    id: sessionId,
    userId: user!.id,
    expiresAt,
  });

  const signedCookie = await signSessionCookie(rawToken, INTEGRATION_TEST_ENV.SESSION_SECRET);
  const cookieHeader = `${SESSION_COOKIE_NAME}=${signedCookie}`;

  const app = createApp({
    db,
    env: {
      ...INTEGRATION_TEST_ENV,
      ALLOWED_USER_EMAIL: params.email,
      ...params.envOverrides,
    },
    fetchImpl: params.fetchImpl,
  });

  return {
    user: user!,
    cookieHeader,
    app,
    async requestJson<T = unknown>(
      path: string,
      init?: {
        method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
        body?: unknown;
        idempotencyKey?: string;
        omitIdempotencyKey?: boolean;
      },
    ): Promise<{ status: number; body: T }> {
      const method = init?.method ?? 'GET';
      const headers: Record<string, string> = {
        Cookie: cookieHeader,
      };
      if (init?.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      if (method !== 'GET' && !init?.omitIdempotencyKey) {
        headers['Idempotency-Key'] = init?.idempotencyKey ?? crypto.randomUUID();
      }

      const res = await app.request(path, {
        method,
        headers,
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      });

      const body = (await res.json()) as T;
      return { status: res.status, body };
    },
  };
}
