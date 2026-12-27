import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/domain/errors';
import { isSecureOrigin, resolveServerEnv } from '../../../src/server/env';

describe('Resolucao de variaveis de ambiente sem segredos hardcoded', () => {
  it('resolve todas as variaveis a partir dos bindings do Worker', () => {
    const resolved = resolveServerEnv({
      DATABASE_URL: 'postgres://u:p@localhost:5432/db',
      APP_BASE_URL: 'https://canario.workers.dev',
      GOOGLE_CLIENT_ID: 'gid',
      GOOGLE_CLIENT_SECRET: 'gsec',
      ALLOWED_USER_EMAIL: 'titular@canario.app',
      SESSION_SECRET: 'secret-value-at-least-32-characters-long',
    });

    expect(resolved.ALLOWED_USER_EMAIL).toBe('titular@canario.app');
    expect(isSecureOrigin(resolved.APP_BASE_URL)).toBe(true);
    expect(isSecureOrigin('http://localhost:5173')).toBe(false);
  });

  it('falha com INTERNAL_ERROR (stateMutated: false) quando faltam variaveis obrigatorias', () => {
    const backup: Record<string, string | undefined> = {
      DATABASE_URL: process.env.DATABASE_URL,
      APP_BASE_URL: process.env.APP_BASE_URL,
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
      ALLOWED_USER_EMAIL: process.env.ALLOWED_USER_EMAIL,
      SESSION_SECRET: process.env.SESSION_SECRET,
    };

    try {
      delete process.env.DATABASE_URL;
      delete process.env.APP_BASE_URL;
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
      delete process.env.ALLOWED_USER_EMAIL;
      delete process.env.SESSION_SECRET;

      expect(() => resolveServerEnv({})).toThrow(AppError);
      try {
        resolveServerEnv({});
      } catch (err) {
        const appError = err as AppError;
        expect(appError.code).toBe('INTERNAL_ERROR');
        expect(appError.stateMutated).toBe(false);
      }
    } finally {
      for (const [key, value] of Object.entries(backup)) {
        if (value !== undefined) {
          process.env[key] = value;
        }
      }
    }
  });
});
