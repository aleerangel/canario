import { AppError } from '../domain/errors';

export interface ServerBindings {
  DATABASE_URL?: string;
  APP_BASE_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  ALLOWED_USER_EMAIL?: string;
  SESSION_SECRET?: string;
}

export interface ServerEnv {
  DATABASE_URL: string;
  APP_BASE_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  ALLOWED_USER_EMAIL: string;
  SESSION_SECRET: string;
}

function readVar(
  bindings: ServerBindings | undefined,
  key: keyof ServerEnv,
): string | undefined {
  const fromBinding = bindings?.[key];
  if (typeof fromBinding === 'string' && fromBinding.trim().length > 0) {
    return fromBinding.trim();
  }

  const fromProcess =
    typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
  if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) {
    return fromProcess.trim();
  }

  return undefined;
}

export function resolveServerEnv(bindings?: ServerBindings): ServerEnv {
  const requiredKeys: Array<keyof ServerEnv> = [
    'DATABASE_URL',
    'APP_BASE_URL',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'ALLOWED_USER_EMAIL',
    'SESSION_SECRET',
  ];

  const missing: string[] = [];
  const resolved: Partial<ServerEnv> = {};

  for (const key of requiredKeys) {
    const value = readVar(bindings, key);
    if (!value) {
      missing.push(key);
    } else {
      resolved[key] = value;
    }
  }

  if (missing.length > 0) {
    throw new AppError({
      code: 'INTERNAL_ERROR',
      message: 'Configuracao obrigatoria do servidor ausente. Nenhum estado foi alterado.',
      stateMutated: false,
      details: { missingKeys: missing },
    });
  }

  return resolved as ServerEnv;
}

export function isSecureOrigin(appBaseUrl: string): boolean {
  return appBaseUrl.startsWith('https://');
}
