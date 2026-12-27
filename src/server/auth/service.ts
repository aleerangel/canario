import { and, eq, gt } from 'drizzle-orm';
import { isEmailAllowed, normalizeEmail } from '../../domain/auth';
import type { UserProfile } from '../../domain/contracts/me';
import { AppError } from '../../domain/errors';
import type { Database } from '../db/client';
import { sessions, users, type UserRow } from '../db/schema/index';
import type { ServerEnv } from '../env';
import {
  generateSessionToken,
  hashSessionToken,
  signSessionCookie,
  verifySessionCookie,
} from './crypto';
import type { GoogleUserProfile } from './google-oauth';

export const SESSION_COOKIE_NAME = 'canario_session';
export const OAUTH_STATE_COOKIE_NAME = 'canario_oauth_state';
export const OAUTH_VERIFIER_COOKIE_NAME = 'canario_oauth_verifier';
export const OAUTH_RETURN_TO_COOKIE_NAME = 'canario_oauth_return_to';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export function toUserProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    businessModeEnabled: row.businessModeEnabled,
    businessDisplayName: row.businessDisplayName,
    emergencyCostOverrideCents: row.emergencyCostOverrideCents,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function authenticateWithGoogleProfile(
  db: Database,
  env: ServerEnv,
  profile: GoogleUserProfile,
  now = new Date(),
): Promise<{
  user: UserProfile;
  signedCookieValue: string;
  expiresAt: Date;
}> {
  if (!isEmailAllowed(profile.email, env.ALLOWED_USER_EMAIL, profile.emailVerified)) {
    throw new AppError({
      code: 'FORBIDDEN_USER',
      message: 'Esta conta Google nao esta autorizada para acessar o Canario.',
      stateMutated: false,
    });
  }

  const normalizedEmail = normalizeEmail(profile.email);
  const displayName = profile.name.trim().slice(0, 120) || 'Titular';
  const rawToken = generateSessionToken();
  const sessionId = await hashSessionToken(rawToken);
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

  const userRow = await db.transaction(async (tx) => {
    const [upserted] = await tx
      .insert(users)
      .values({
        email: normalizedEmail,
        name: displayName,
        businessModeEnabled: false,
        businessDisplayName: null,
        emergencyCostOverrideCents: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: {
          name: displayName,
          updatedAt: now,
        },
      })
      .returning();

    if (!upserted) {
      throw new AppError({
        code: 'INTERNAL_ERROR',
        message: 'Nao foi possivel provisionar o titular autenticado.',
        stateMutated: false,
      });
    }

    await tx.insert(sessions).values({
      id: sessionId,
      userId: upserted.id,
      expiresAt,
      createdAt: now,
    });

    return upserted;
  });

  const signedCookieValue = await signSessionCookie(rawToken, env.SESSION_SECRET);

  return {
    user: toUserProfile(userRow),
    signedCookieValue,
    expiresAt,
  };
}

export async function getAuthenticatedUserByCookie(
  db: Database,
  env: ServerEnv,
  cookieValue: string | undefined,
  now = new Date(),
): Promise<UserProfile | null> {
  const rawToken = await verifySessionCookie(cookieValue, env.SESSION_SECRET);
  if (!rawToken) {
    return null;
  }

  const sessionId = await hashSessionToken(rawToken);

  const rows = await db
    .select({
      user: users,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, now)))
    .limit(1);

  const match = rows[0];
  if (!match) {
    return null;
  }

  if (!isEmailAllowed(match.user.email, env.ALLOWED_USER_EMAIL, true)) {
    return null;
  }

  return toUserProfile(match.user);
}

export async function revokeSessionByCookie(
  db: Database,
  env: ServerEnv,
  cookieValue: string | undefined,
): Promise<void> {
  const rawToken = await verifySessionCookie(cookieValue, env.SESSION_SECRET);
  if (!rawToken) {
    return;
  }

  const sessionId = await hashSessionToken(rawToken);
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}
