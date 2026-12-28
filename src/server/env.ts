import { AppError } from '../domain/errors';

export interface ServerBindings {
  DATABASE_URL?: string;
  APP_BASE_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  ALLOWED_USER_EMAIL?: string;
  SESSION_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export interface ServerEnv {
  DATABASE_URL: string;
  APP_BASE_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  ALLOWED_USER_EMAIL: string;
  SESSION_SECRET: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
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
  const requiredKeys: Array<
    'DATABASE_URL' | 'APP_BASE_URL' | 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET' | 'ALLOWED_USER_EMAIL' | 'SESSION_SECRET'
  > = [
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

  const vapidPublicKey = readVar(bindings, 'VAPID_PUBLIC_KEY');
  const vapidPrivateKey = readVar(bindings, 'VAPID_PRIVATE_KEY');
  const vapidSubject = readVar(bindings, 'VAPID_SUBJECT');

  if (vapidPublicKey) resolved.VAPID_PUBLIC_KEY = vapidPublicKey;
  if (vapidPrivateKey) resolved.VAPID_PRIVATE_KEY = vapidPrivateKey;
  if (vapidSubject) resolved.VAPID_SUBJECT = vapidSubject;

  return resolved as ServerEnv;
}

export function resolveVapidConfig(env: ServerEnv): VapidConfig | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return null;
  }

  const subject = env.VAPID_SUBJECT ?? `mailto:${env.ALLOWED_USER_EMAIL}`;
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject,
  };
}

export function isSecureOrigin(appBaseUrl: string): boolean {
  return appBaseUrl.startsWith('https://');
}
