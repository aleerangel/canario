import crypto from 'node:crypto';
import { count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app';
import type { GoogleOAuthProvider, GoogleUserProfile } from '../../src/server/auth/google-oauth';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { idempotencyKeys, sessions, users } from '../../src/server/db/schema/index';
import type { ServerEnv } from '../../src/server/env';
import { acquireIntegrationDbLock, resetDatabase } from './helpers/db-harness';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://canario:canario@localhost:5432/canario_dev';

const TEST_ENV: ServerEnv = {
  DATABASE_URL,
  APP_BASE_URL: 'http://localhost:5173',
  GOOGLE_CLIENT_ID: 'integration-google-client-id',
  GOOGLE_CLIENT_SECRET: 'integration-google-client-secret',
  ALLOWED_USER_EMAIL: 'titular@canario.test',
  SESSION_SECRET: 'integration-test-session-secret-with-32-plus-bytes',
};

function extractSetCookies(response: Response): Record<string, string> {
  const headers = response.headers.getSetCookie();
  const cookies: Record<string, string> = {};
  for (const header of headers) {
    const [pair] = header.split(';');
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    cookies[name] = value;
  }
  return cookies;
}

function buildCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function createMockGoogleProvider(profile: GoogleUserProfile): GoogleOAuthProvider {
  return {
    createAuthorizationURL(state: string, codeVerifier: string): URL {
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge_verifier_len', String(codeVerifier.length));
      return url;
    },
    async exchangeCodeForProfile(): Promise<GoogleUserProfile> {
      return profile;
    },
  };
}

describe('MOD-001 — Integracao PostgreSQL 16 (OAuth, Sessao, /api/v1/me e Idempotencia)', () => {
  let connection: DatabaseConnection;
  let releaseLock: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    releaseLock = await acquireIntegrationDbLock(DATABASE_URL);
    await runMigrations(DATABASE_URL);
    connection = createDatabase(DATABASE_URL);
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

  async function loginViaOAuth(
    profile: GoogleUserProfile,
    options?: { acceptJson?: boolean; returnTo?: string },
  ) {
    const app = createApp({
      db: connection.db,
      env: TEST_ENV,
      googleOAuthProvider: createMockGoogleProvider(profile),
    });

    const startPath = options?.returnTo
      ? `/api/v1/auth/google?returnTo=${encodeURIComponent(options.returnTo)}`
      : '/api/v1/auth/google';
    const startRes = await app.request(startPath);
    expect(startRes.status).toBe(302);

    const startCookies = extractSetCookies(startRes);
    const location = startRes.headers.get('Location');
    expect(location).toBeTruthy();
    const state = new URL(location!).searchParams.get('state');
    expect(state).toBeTruthy();

    const callbackHeaders: Record<string, string> = {
      Cookie: buildCookieHeader(startCookies),
    };
    if (options?.acceptJson) {
      callbackHeaders.Accept = 'application/json';
    }

    const callbackRes = await app.request(
      `/api/v1/auth/google/callback?code=fake-auth-code&state=${encodeURIComponent(state!)}`,
      { headers: callbackHeaders },
    );

    return { app, callbackRes, cookies: extractSetCookies(callbackRes) };
  }

  it('responde healthcheck sem autenticacao', async () => {
    const app = createApp({ db: connection.db, env: TEST_ENV });
    const res = await app.request('/api/v1/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', service: 'canario' });
  });

  it('bloqueia /api/v1/me sem sessao ou com cookie adulterado retornando CTR-ERR-001', async () => {
    const app = createApp({ db: connection.db, env: TEST_ENV });

    const unauthRes = await app.request('/api/v1/me');
    expect(unauthRes.status).toBe(401);
    expect(await unauthRes.json()).toEqual({
      error: {
        code: 'UNAUTHORIZED',
        message: expect.any(String),
        stateMutated: false,
      },
    });

    const forgedRes = await app.request('/api/v1/me', {
      headers: { Cookie: 'canario_session=forged-token.deadbeef' },
    });
    expect(forgedRes.status).toBe(401);
    const forgedBody = (await forgedRes.json()) as { error: { code: string; stateMutated: boolean } };
    expect(forgedBody.error.code).toBe('UNAUTHORIZED');
    expect(forgedBody.error.stateMutated).toBe(false);
  });

  it('bloqueia conta Google fora da allowlist (FORBIDDEN_USER) sem mutar banco', async () => {
    const { callbackRes } = await loginViaOAuth(
      {
        email: 'intruso@exemplo.com',
        emailVerified: true,
        name: 'Intruso',
      },
      { acceptJson: true },
    );

    expect(callbackRes.status).toBe(403);
    expect(await callbackRes.json()).toEqual({
      error: {
        code: 'FORBIDDEN_USER',
        message: expect.any(String),
        stateMutated: false,
      },
    });

    const userCountRows = await connection.db.select({ value: count() }).from(users);
    const sessionCountRows = await connection.db.select({ value: count() }).from(sessions);
    expect(userCountRows[0]?.value).toBe(0);
    expect(sessionCountRows[0]?.value).toBe(0);
  });

  it('redireciona navegador para /entrar?error=FORBIDDEN_USER quando conta nao esta na allowlist', async () => {
    const { callbackRes } = await loginViaOAuth({
      email: 'outro@exemplo.com',
      emailVerified: true,
      name: 'Outro',
    });

    expect(callbackRes.status).toBe(302);
    expect(callbackRes.headers.get('Location')).toBe('/entrar?error=FORBIDDEN_USER');
  });

  it('autentica titular da allowlist, provisiona perfil limpo, grava hash SHA-256 e garante zero escrita em GET /api/v1/me', async () => {
    const { app, callbackRes, cookies } = await loginViaOAuth(
      {
        email: 'Titular@Canario.Test',
        emailVerified: true,
        name: 'Alexandre Rangel',
      },
      { returnTo: '/configuracoes' },
    );

    expect(callbackRes.status).toBe(302);
    expect(callbackRes.headers.get('Location')).toBe('/configuracoes');
    expect(cookies.canario_session).toBeTruthy();

    const setCookieHeader = callbackRes.headers
      .getSetCookie()
      .find((h) => h.startsWith('canario_session='));
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('SameSite=Lax');

    const storedSessions = await connection.db.select().from(sessions);
    expect(storedSessions).toHaveLength(1);
    expect(storedSessions[0]!.id).toMatch(/^[0-9a-f]{64}$/);
    expect(storedSessions[0]!.id).not.toBe(cookies.canario_session);

    const beforeUsers = await connection.db.select().from(users);
    expect(beforeUsers).toHaveLength(1);
    const initialUpdatedAt = beforeUsers[0]!.updatedAt.toISOString();

    const meRes = await app.request('/api/v1/me', {
      headers: { Cookie: `canario_session=${cookies.canario_session}` },
    });
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as {
      user: {
        email: string;
        name: string;
        businessModeEnabled: boolean;
        businessDisplayName: string | null;
        emergencyCostOverrideCents: number | null;
        updatedAt: string;
      };
    };

    expect(meBody.user.email).toBe('titular@canario.test');
    expect(meBody.user.name).toBe('Alexandre Rangel');
    expect(meBody.user.businessModeEnabled).toBe(false);
    expect(meBody.user.businessDisplayName).toBeNull();
    expect(meBody.user.emergencyCostOverrideCents).toBeNull();

    // Confirma zero escrita em GET /api/v1/me (ARC-PERF-001)
    const afterUsers = await connection.db.select().from(users);
    const afterSessions = await connection.db.select().from(sessions);
    const afterIdempotency = await connection.db.select().from(idempotencyKeys);
    expect(afterUsers[0]!.updatedAt.toISOString()).toBe(initialUpdatedAt);
    expect(afterSessions).toHaveLength(1);
    expect(afterIdempotency).toHaveLength(0);
  });

  it('atualiza preferencias em PATCH /api/v1/me/preferences com idempotencia ACID e validacao estrita', async () => {
    const { app, cookies } = await loginViaOAuth({
      email: 'titular@canario.test',
      emailVerified: true,
      name: 'Alexandre',
    });
    const sessionHeader = `canario_session=${cookies.canario_session}`;

    // Sem Idempotency-Key -> 422 VALIDATION_ERROR (stateMutated: false)
    const missingKeyRes = await app.request('/api/v1/me/preferences', {
      method: 'PATCH',
      headers: {
        Cookie: sessionHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ businessModeEnabled: true }),
    });
    expect(missingKeyRes.status).toBe(422);
    expect(await missingKeyRes.json()).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        stateMutated: false,
      },
    });

    // Payload com campo legado descartado -> 422 VALIDATION_ERROR (stateMutated: false)
    const invalidPayloadRes = await app.request('/api/v1/me/preferences', {
      method: 'PATCH',
      headers: {
        Cookie: sessionHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({ businessModeEnabled: true, pixKey: 'chave-legada' }),
    });
    expect(invalidPayloadRes.status).toBe(422);
    expect(await invalidPayloadRes.json()).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        stateMutated: false,
      },
    });

    // Atualizacao valida com Idempotency-Key
    const idempotencyKey = crypto.randomUUID();
    const updateRes = await app.request('/api/v1/me/preferences', {
      method: 'PATCH',
      headers: {
        Cookie: sessionHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        businessModeEnabled: true,
        businessDisplayName: 'Estudio Canario',
        emergencyCostOverrideCents: 650000,
      }),
    });
    expect(updateRes.status).toBe(200);
    const updateBody = (await updateRes.json()) as {
      user: {
        businessModeEnabled: boolean;
        businessDisplayName: string | null;
        emergencyCostOverrideCents: number | null;
      };
    };
    expect(updateBody.user.businessModeEnabled).toBe(true);
    expect(updateBody.user.businessDisplayName).toBe('Estudio Canario');
    expect(updateBody.user.emergencyCostOverrideCents).toBe(650000);

    // Replay da mesma Idempotency-Key com outro payload NAO muta estado e retorna resposta original
    const replayRes = await app.request('/api/v1/me/preferences', {
      method: 'PATCH',
      headers: {
        Cookie: sessionHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        businessModeEnabled: false,
        businessDisplayName: 'Outro Nome',
      }),
    });
    expect(replayRes.status).toBe(200);
    expect(await replayRes.json()).toEqual(updateBody);

    const [persistedUser] = await connection.db.select().from(users);
    expect(persistedUser!.businessModeEnabled).toBe(true);
    expect(persistedUser!.businessDisplayName).toBe('Estudio Canario');

    const storedKeys = await connection.db.select().from(idempotencyKeys);
    expect(storedKeys).toHaveLength(1);
    expect(storedKeys[0]!.key).toBe(idempotencyKey);
  });

  it('invalida sessoes expiradas e encerra sessao no logout', async () => {
    const { app, cookies } = await loginViaOAuth({
      email: 'titular@canario.test',
      emailVerified: true,
      name: 'Alexandre',
    });
    const sessionHeader = `canario_session=${cookies.canario_session}`;

    // Expiracao da sessao no banco -> 401
    await connection.db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) });

    const expiredRes = await app.request('/api/v1/me', {
      headers: { Cookie: sessionHeader },
    });
    expect(expiredRes.status).toBe(401);

    // Nova sessao valida seguida de logout
    const secondLogin = await loginViaOAuth({
      email: 'titular@canario.test',
      emailVerified: true,
      name: 'Alexandre',
    });
    const secondCookie = `canario_session=${secondLogin.cookies.canario_session}`;

    const logoutRes = await secondLogin.app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { Cookie: secondCookie },
    });
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await secondLogin.app.request('/api/v1/me', {
      headers: { Cookie: secondCookie },
    });
    expect(afterLogoutRes.status).toBe(401);
  });

  it('impõe constraint CHECK no PostgreSQL para emergency_cost_override_cents >= 0', async () => {
    const [inserted] = await connection.db
      .insert(users)
      .values({
        email: 'titular@canario.test',
        name: 'Alexandre',
      })
      .returning();

    await expect(
      connection.db.execute(
        sql`UPDATE users SET emergency_cost_override_cents = -100 WHERE id = ${inserted!.id}`,
      ),
    ).rejects.toThrow();

    const [reloaded] = await connection.db
      .select()
      .from(users)
      .where(eq(users.id, inserted!.id));
    expect(reloaded!.emergencyCostOverrideCents).toBeNull();
  });
});
