import { z } from 'zod';
import { AppError } from './errors';

export const MAX_SAFE_CENTS = Number.MAX_SAFE_INTEGER;
export const MIN_SAFE_CENTS = Number.MIN_SAFE_INTEGER;

export function assertValidCents(value: number, fieldName = 'amountCents'): number {
  if (!Number.isSafeInteger(value)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: `O campo ${fieldName} deve ser um valor inteiro em centavos.`,
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Valor monetario deve ser inteiro em centavos (sem ponto flutuante).'],
        },
      },
    });
  }
  return value;
}

export function assertNonNegativeCents(value: number, fieldName = 'amountCents'): number {
  assertValidCents(value, fieldName);
  if (value < 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: `O campo ${fieldName} nao pode ser negativo.`,
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Valor monetario deve ser maior ou igual a zero.'],
        },
      },
    });
  }
  return value;
}

export function assertPositiveCents(value: number, fieldName = 'amountCents'): number {
  assertValidCents(value, fieldName);
  if (value <= 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: `O campo ${fieldName} deve ser maior que zero.`,
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Valor monetario deve ser maior que zero.'],
        },
      },
    });
  }
  return value;
}

export function assertBasisPoints(value: number, fieldName = 'rateBps'): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: `O campo ${fieldName} deve ser um inteiro nao negativo em basis points.`,
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Percentual deve ser inteiro nao negativo em basis points.'],
        },
      },
    });
  }
  return value;
}

export const nonNegativeCentsSchema = z
  .number()
  .int('Valor deve ser inteiro em centavos.')
  .min(0, 'Valor deve ser maior ou igual a zero.')
  .max(MAX_SAFE_CENTS, 'Valor excede o limite seguro.');

export const positiveCentsSchema = z
  .number()
  .int('Valor deve ser inteiro em centavos.')
  .min(1, 'Valor deve ser maior que zero.')
  .max(MAX_SAFE_CENTS, 'Valor excede o limite seguro.');

export const basisPointsSchema = z
  .number()
  .int('Percentual deve ser inteiro em basis points.')
  .min(0, 'Percentual deve ser maior ou igual a zero.');

/**
 * Formata um valor inteiro em centavos para moeda BRL (ex.: 125090 -> "R$ 1.250,90") sem ponto flutuante.
 */
export function formatCentsToBrl(cents: number): string {
  assertValidCents(cents, 'amountCents');
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const reais = Math.trunc(abs / 100);
  const centavos = String(abs % 100).padStart(2, '0');
  const reaisFormatted = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}R$ ${reaisFormatted},${centavos}`;
}
