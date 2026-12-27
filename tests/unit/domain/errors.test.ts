import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AppError,
  createErrorEnvelope,
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  errorEnvelopeSchema,
  zodErrorToFieldErrors,
} from '../../../src/domain/errors';

describe('CTR-ERR-001 — Catalogo fechado de erros estruturados', () => {
  it('expoe exatamente os 8 codigos semanticos com seus status HTTP canonicos', () => {
    expect(ERROR_CODES).toEqual([
      'UNAUTHORIZED',
      'FORBIDDEN_USER',
      'VALIDATION_ERROR',
      'VERSION_CONFLICT',
      'POCKET_INSUFFICIENT_FREE_BALANCE',
      'SALE_TOTAL_BELOW_PAID',
      'YIELD_BALANCE_BELOW_CURRENT',
      'INTERNAL_ERROR',
    ]);

    expect(ERROR_HTTP_STATUS).toEqual({
      UNAUTHORIZED: 401,
      FORBIDDEN_USER: 403,
      VALIDATION_ERROR: 422,
      VERSION_CONFLICT: 409,
      POCKET_INSUFFICIENT_FREE_BALANCE: 409,
      SALE_TOTAL_BELOW_PAID: 409,
      YIELD_BALANCE_BELOW_CURRENT: 422,
      INTERNAL_ERROR: 500,
    });
  });

  it('gera envelope valido com stateMutated=false por padrao e preserva details', () => {
    const err = new AppError({
      code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
      message: 'Saldo livre insuficiente na Caixinha de Contas. Nenhum saldo foi alterado.',
      details: { freeBalanceCents: 12000, requestedCents: 25000 },
    });

    expect(err.httpStatus).toBe(409);
    expect(err.stateMutated).toBe(false);

    const envelope = err.toEnvelope();
    expect(errorEnvelopeSchema.parse(envelope)).toEqual({
      error: {
        code: 'POCKET_INSUFFICIENT_FREE_BALANCE',
        message: 'Saldo livre insuficiente na Caixinha de Contas. Nenhum saldo foi alterado.',
        stateMutated: false,
        details: { freeBalanceCents: 12000, requestedCents: 25000 },
      },
    });
  });

  it('omite details quando nao fornecido em createErrorEnvelope', () => {
    const envelope = createErrorEnvelope({
      code: 'UNAUTHORIZED',
      message: 'Autenticacao obrigatoria.',
    });

    expect(envelope).toEqual({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Autenticacao obrigatoria.',
        stateMutated: false,
      },
    });
    expect('details' in envelope.error).toBe(false);
  });

  it('converte ZodError em fieldErrors por caminho e _root', () => {
    const schema = z
      .object({
        name: z.string().min(2, 'Muito curto'),
      })
      .refine(() => false, 'Erro raiz');

    const result = schema.safeParse({ name: 'a' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = zodErrorToFieldErrors(result.error);
      expect(fieldErrors.name).toEqual(['Muito curto']);
    }

    const rootResult = z.object({ a: z.string() }).refine(() => false, 'Falha geral').safeParse({
      a: 'ok',
    });
    expect(rootResult.success).toBe(false);
    if (!rootResult.success) {
      expect(zodErrorToFieldErrors(rootResult.error)._root).toEqual(['Falha geral']);
    }
  });
});
