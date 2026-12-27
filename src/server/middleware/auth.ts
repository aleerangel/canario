import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { idempotencyKeySchema, type UserProfile } from '../../domain/contracts/me';
import { AppError, zodErrorToFieldErrors } from '../../domain/errors';
import { getAuthenticatedUserByCookie, SESSION_COOKIE_NAME } from '../auth/service';
import type { Database } from '../db/client';
import type { ServerBindings, ServerEnv } from '../env';

export interface AppVariables {
  db: Database;
  serverEnv: ServerEnv;
  user?: UserProfile;
  idempotencyKey?: string;
}

export interface HonoAppEnv {
  Bindings: ServerBindings;
  Variables: AppVariables;
}

export const requireAuth: MiddlewareHandler<HonoAppEnv> = async (c, next) => {
  const db = c.get('db');
  const env = c.get('serverEnv');
  const cookieValue = getCookie(c, SESSION_COOKIE_NAME);

  const user = await getAuthenticatedUserByCookie(db, env, cookieValue);
  if (!user) {
    throw new AppError({
      code: 'UNAUTHORIZED',
      message: 'Autenticacao obrigatoria para acessar este recurso.',
      stateMutated: false,
    });
  }

  c.set('user', user);
  await next();
};

export const requireIdempotencyKey: MiddlewareHandler<HonoAppEnv> = async (c, next) => {
  const rawKey = c.req.header('Idempotency-Key');
  const parsed = idempotencyKeySchema.safeParse(rawKey);

  if (!parsed.success) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Header Idempotency-Key obrigatorio no formato UUID v4. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          'Idempotency-Key': zodErrorToFieldErrors(parsed.error)._root ?? [
            'Header Idempotency-Key deve ser um UUID v4 valido.',
          ],
        },
      },
    });
  }

  c.set('idempotencyKey', parsed.data);
  await next();
};
