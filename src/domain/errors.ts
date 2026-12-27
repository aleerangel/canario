import { z } from 'zod';

export const ERROR_CODES = [
  'UNAUTHORIZED',
  'FORBIDDEN_USER',
  'VALIDATION_ERROR',
  'VERSION_CONFLICT',
  'POCKET_INSUFFICIENT_FREE_BALANCE',
  'SALE_TOTAL_BELOW_PAID',
  'YIELD_BALANCE_BELOW_CURRENT',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_HTTP_STATUS = {
  UNAUTHORIZED: 401,
  FORBIDDEN_USER: 403,
  VALIDATION_ERROR: 422,
  VERSION_CONFLICT: 409,
  POCKET_INSUFFICIENT_FREE_BALANCE: 409,
  SALE_TOTAL_BELOW_PAID: 409,
  YIELD_BALANCE_BELOW_CURRENT: 422,
  INTERNAL_ERROR: 500,
} as const satisfies Record<ErrorCode, number>;

export type ErrorHttpStatus = (typeof ERROR_HTTP_STATUS)[ErrorCode];

export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string().min(1),
    stateMutated: z.boolean(),
    details: z.record(z.unknown()).optional(),
  }),
});

export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;

export interface AppErrorOptions {
  code: ErrorCode;
  message: string;
  stateMutated?: boolean;
  details?: Record<string, unknown>;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: ErrorHttpStatus;
  public readonly stateMutated: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(options: AppErrorOptions) {
    super(options.message);
    this.name = 'AppError';
    this.code = options.code;
    this.httpStatus = ERROR_HTTP_STATUS[options.code];
    this.stateMutated = options.stateMutated ?? false;
    this.details = options.details;
  }

  public toEnvelope(): ErrorEnvelope {
    return createErrorEnvelope({
      code: this.code,
      message: this.message,
      stateMutated: this.stateMutated,
      details: this.details,
    });
  }
}

export function createErrorEnvelope(input: {
  code: ErrorCode;
  message: string;
  stateMutated?: boolean;
  details?: Record<string, unknown>;
}): ErrorEnvelope {
  const envelope: ErrorEnvelope = {
    error: {
      code: input.code,
      message: input.message,
      stateMutated: input.stateMutated ?? false,
    },
  };

  if (input.details !== undefined) {
    envelope.error.details = input.details;
  }

  return envelope;
}

export function zodErrorToFieldErrors(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    const existing = fieldErrors[key];
    if (existing) {
      existing.push(issue.message);
    } else {
      fieldErrors[key] = [issue.message];
    }
  }

  return fieldErrors;
}
