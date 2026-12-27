import { hc } from 'hono/client';
import type { AppType } from '@server/app';
import { sanitizeReturnToPath } from '@domain/auth';
import {
  meResponseSchema,
  type MeResponse,
  type UpdatePreferencesInput,
} from '@domain/contracts/me';
import {
  errorEnvelopeSchema,
  type ErrorCode,
  type ErrorEnvelope,
} from '@domain/errors';

export class ApiClientError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;
  public readonly stateMutated: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(options: {
    code: ErrorCode;
    httpStatus: number;
    message: string;
    stateMutated?: boolean;
    details?: Record<string, unknown>;
  }) {
    super(options.message);
    this.name = 'ApiClientError';
    this.code = options.code;
    this.httpStatus = options.httpStatus;
    this.stateMutated = options.stateMutated ?? false;
    this.details = options.details;
  }

  public get fieldErrors(): Record<string, string[]> {
    const raw = this.details?.fieldErrors;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
    const result: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (Array.isArray(value)) {
        result[key] = value.filter((item): item is string => typeof item === 'string');
      }
    }
    return result;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  // Fallback determinístico no formato UUID v4 para ambientes sem crypto.randomUUID
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost';
}

export function createRpcClient(customFetch?: typeof fetch) {
  const fetchImpl: typeof fetch = (input, init) => {
    const fn = customFetch ?? globalThis.fetch;
    return fn(input, {
      ...init,
      credentials: 'include',
    });
  };

  return hc<AppType>(getApiBaseUrl(), {
    fetch: fetchImpl,
  });
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  const status = response.status;
  let parsedEnvelope: ErrorEnvelope | null = null;

  try {
    const body: unknown = await response.json();
    const validation = errorEnvelopeSchema.safeParse(body);
    if (validation.success) {
      parsedEnvelope = validation.data;
    }
  } catch {
    // Corpo não-JSON cai no fallback seguro abaixo
  }

  if (parsedEnvelope) {
    return new ApiClientError({
      code: parsedEnvelope.error.code,
      httpStatus: status,
      message: parsedEnvelope.error.message,
      stateMutated: parsedEnvelope.error.stateMutated,
      details: parsedEnvelope.error.details,
    });
  }

  if (status === 401) {
    return new ApiClientError({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Sua sessão expirou. Entre novamente para continuar.',
      stateMutated: false,
    });
  }

  if (status === 403) {
    return new ApiClientError({
      code: 'FORBIDDEN_USER',
      httpStatus: 403,
      message: 'Esta conta Google não tem permissão para acessar o Canário.',
      stateMutated: false,
    });
  }

  return new ApiClientError({
    code: 'INTERNAL_ERROR',
    httpStatus: status,
    message: 'Não foi possível concluir a operação. Nenhum saldo foi alterado.',
    stateMutated: false,
  });
}

export async function fetchMe(customFetch?: typeof fetch): Promise<MeResponse> {
  const client = createRpcClient(customFetch);
  const response = await client.api.v1.me.$get();

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data: unknown = await response.json();
  return meResponseSchema.parse(data);
}

export async function updateMePreferences(
  input: UpdatePreferencesInput,
  options?: { idempotencyKey?: string; fetch?: typeof fetch },
): Promise<MeResponse> {
  const client = createRpcClient(options?.fetch);
  const idempotencyKey = options?.idempotencyKey ?? generateIdempotencyKey();

  const response = await client.api.v1.me.preferences.$patch(
    {
      json: input,
    },
    {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    },
  );

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data: unknown = await response.json();
  return meResponseSchema.parse(data);
}

export async function logoutSession(customFetch?: typeof fetch): Promise<void> {
  const client = createRpcClient(customFetch);
  const response = await client.api.v1.auth.logout.$post();

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export function getGoogleLoginUrl(returnTo?: string | null): string {
  const safePath = sanitizeReturnToPath(returnTo, '/painel');
  return `/api/v1/auth/google?returnTo=${encodeURIComponent(safePath)}`;
}
