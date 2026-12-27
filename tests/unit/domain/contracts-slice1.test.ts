import { describe, expect, it } from 'vitest';
import {
  batchTransactionsSchema,
  createTransactionSchema,
  decodeTransactionCursor,
  encodeTransactionCursor,
} from '../../../src/domain/contracts/transactions';
import {
  createAccountSchema,
  createTransferSchema,
  walletQuerySchema,
} from '../../../src/domain/contracts/wallet';
import { AppError } from '../../../src/domain/errors';

describe('domain/contracts (wallet & transactions)', () => {
  it('codifica e decodifica cursor deterministico rejeitando formatos invalidos', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const encoded = encodeTransactionCursor({ effectiveDate: '2026-05-15', id });
    expect(encoded).toBe(`2026-05-15|${id}`);
    expect(decodeTransactionCursor(encoded)).toEqual({
      effectiveDate: '2026-05-15',
      id,
    });

    expect(() => decodeTransactionCursor('invalid-cursor')).toThrow(AppError);
  });

  it('valida contratos de transferencia, conta, lote e parcelamento', () => {
    const accA = '11111111-1111-4111-8111-111111111111';
    const accB = '22222222-2222-4222-8222-222222222222';

    expect(
      createTransferSchema.safeParse({
        sourceAccountId: accA,
        destinationAccountId: accA,
        amountCents: 1000,
        date: '2026-05-10',
      }).success,
    ).toBe(false);

    expect(
      createTransferSchema.safeParse({
        sourceAccountId: accA,
        destinationAccountId: accB,
        amountCents: 1000,
        date: '2026-05-10',
      }).success,
    ).toBe(true);

    expect(walletQuerySchema.parse({}).evolutionMonths).toBe(6);
    expect(walletQuerySchema.parse({ evolutionMonths: '12' }).evolutionMonths).toBe(12);

    expect(
      createAccountSchema.safeParse({
        name: 'Reserva',
        role: 'emergency_reserve',
        initialBalanceCents: 100_000,
        cdiPercentBps: 10_000,
      }).success,
    ).toBe(true);

    // Parcelado deve ser pending
    expect(
      createTransactionSchema.safeParse({
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 30_000,
        description: 'Compra parcelada',
        dueDate: '2026-05-10',
        accountId: accA,
        installmentTotal: 3,
      }).success,
    ).toBe(false);

    // Batch reserve exige billsPocketAccountId
    expect(
      batchTransactionsSchema.safeParse({
        action: 'reserve',
        transactionIds: [accA],
      }).success,
    ).toBe(false);
  });
});
