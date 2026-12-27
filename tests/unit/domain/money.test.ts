import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/domain/errors';
import {
  assertBasisPoints,
  assertNonNegativeCents,
  assertPositiveCents,
  assertValidCents,
} from '../../../src/domain/money';

describe('Precisao monetaria em centavos inteiros (DB-CONV-001)', () => {
  it('aceita inteiros seguros em centavos e basis points', () => {
    expect(assertValidCents(0)).toBe(0);
    expect(assertValidCents(-500)).toBe(-500);
    expect(assertNonNegativeCents(0)).toBe(0);
    expect(assertNonNegativeCents(125000)).toBe(125000);
    expect(assertPositiveCents(1)).toBe(1);
    expect(assertBasisPoints(10000)).toBe(10000);
  });

  it('rejeita ponto flutuante, NaN e Infinity com VALIDATION_ERROR', () => {
    for (const invalid of [10.5, 0.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => assertValidCents(invalid)).toThrow(AppError);
      try {
        assertValidCents(invalid, 'emergencyCostOverrideCents');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        const appError = err as AppError;
        expect(appError.code).toBe('VALIDATION_ERROR');
        expect(appError.stateMutated).toBe(false);
      }
    }
  });

  it('rejeita valores negativos ou zero quando nao permitidos', () => {
    expect(() => assertNonNegativeCents(-1)).toThrow(AppError);
    expect(() => assertPositiveCents(0)).toThrow(AppError);
    expect(() => assertPositiveCents(-100)).toThrow(AppError);
    expect(() => assertBasisPoints(-1)).toThrow(AppError);
    expect(() => assertBasisPoints(12.5)).toThrow(AppError);
  });
});
