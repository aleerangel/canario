import { describe, expect, it } from 'vitest';
import {
  createCreditCardSchema,
  createInvoicePaymentSchema,
  updateCreditCardSchema,
} from '../../../src/domain/contracts/cards';
import { createTransactionSchema } from '../../../src/domain/contracts/transactions';
import { createReservationSchema } from '../../../src/domain/contracts/wallet';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

describe('domain/contracts/cards — contratos Zod da Fatia 3', () => {
  it('valida criacao e atualizacao de cartoes com closingDay/dueDay entre 1 e 31', () => {
    const created = createCreditCardSchema.parse({
      name: 'Nubank Ultravioleta',
      limitCents: 1_200_000,
      closingDay: 29,
      dueDay: 31,
      defaultAccountId: UUID_A,
    });

    expect(created.name).toBe('Nubank Ultravioleta');
    expect(created.closingDay).toBe(29);
    expect(created.dueDay).toBe(31);

    expect(() =>
      createCreditCardSchema.parse({
        name: 'Invalido',
        limitCents: 100_000,
        closingDay: 32,
        dueDay: 10,
      }),
    ).toThrow();

    expect(() =>
      createCreditCardSchema.parse({
        name: 'Invalido',
        limitCents: 100_000,
        closingDay: 10,
        dueDay: 0,
      }),
    ).toThrow();

    const updated = updateCreditCardSchema.parse({
      dueDay: 30,
      expectedVersion: 1,
    });
    expect(updated.dueDay).toBe(30);
  });

  it('valida os 3 modos de pagamento de fatura (full, specific_items, generic_partial)', () => {
    expect(
      createInvoicePaymentSchema.parse({
        paymentType: 'full',
      }),
    ).toEqual({ paymentType: 'full' });

    expect(
      createInvoicePaymentSchema.parse({
        paymentType: 'specific_items',
        itemIds: [UUID_A, UUID_B],
        accountId: UUID_A,
      }),
    ).toMatchObject({ paymentType: 'specific_items', itemIds: [UUID_A, UUID_B] });

    expect(
      createInvoicePaymentSchema.parse({
        paymentType: 'generic_partial',
        amountCents: 50_000,
      }),
    ).toMatchObject({ paymentType: 'generic_partial', amountCents: 50_000 });

    // Rejeicoes invalidas
    expect(() =>
      createInvoicePaymentSchema.parse({
        paymentType: 'generic_partial',
      }),
    ).toThrow();

    expect(() =>
      createInvoicePaymentSchema.parse({
        paymentType: 'specific_items',
        amountCents: 10_000,
        itemIds: [UUID_A],
      }),
    ).toThrow();

    expect(() =>
      createInvoicePaymentSchema.parse({
        paymentType: 'full',
        amountCents: 10_000,
      }),
    ).toThrow();
  });

  it('valida lancamentos em cartao (compra parcelada com installmentsCount e estorno) e reservas de fatura', () => {
    const parsedCardPurchase = createTransactionSchema.parse({
      kind: 'expense',
      scope: 'personal',
      amountCents: 30_000,
      description: 'Notebook',
      dueDate: '2026-05-04',
      creditCardId: UUID_A,
      installmentsCount: 3,
    });

    expect(parsedCardPurchase.status).toBe('pending');
    expect(parsedCardPurchase.installmentTotal).toBe(3);
    expect(parsedCardPurchase.creditCardId).toBe(UUID_A);

    // Rejeita income no cartao
    expect(() =>
      createTransactionSchema.parse({
        kind: 'income',
        scope: 'personal',
        amountCents: 10_000,
        description: 'Salario no cartao',
        dueDate: '2026-05-04',
        creditCardId: UUID_A,
      }),
    ).toThrow();

    // Rejeita status paid direto no cartao
    expect(() =>
      createTransactionSchema.parse({
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 10_000,
        description: 'Compra paga direto',
        dueDate: '2026-05-04',
        creditCardId: UUID_A,
      }),
    ).toThrow();

    // Rejeita conta e cartao simultaneos
    expect(() =>
      createTransactionSchema.parse({
        kind: 'expense',
        scope: 'personal',
        amountCents: 10_000,
        description: 'Ambos',
        dueDate: '2026-05-04',
        accountId: UUID_A,
        creditCardId: UUID_B,
      }),
    ).toThrow();

    // Reserva de fatura (XOR transactionId vs invoiceId)
    const invoiceReservation = createReservationSchema.parse({
      billsPocketAccountId: UUID_A,
      invoiceId: UUID_B,
      reservedAmountCents: 25_000,
    });
    expect(invoiceReservation.invoiceId).toBe(UUID_B);

    expect(() =>
      createReservationSchema.parse({
        billsPocketAccountId: UUID_A,
        transactionId: UUID_A,
        invoiceId: UUID_B,
        reservedAmountCents: 25_000,
      }),
    ).toThrow();
  });
});
