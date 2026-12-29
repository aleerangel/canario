import { describe, expect, it } from 'vitest';
import {
  batchInvoiceResultSchema,
  batchTransactionsResponseSchema,
  batchTransactionsSchema,
  createTransactionSchema,
  decodeTransactionCursor,
  encodeTransactionCursor,
} from '../../../src/domain/contracts/transactions';
import {
  createAccountSchema,
  createTransferSchema,
  recordYieldSchema,
  walletOverviewResponseSchema,
  walletQuerySchema,
  walletReservationItemSchema,
  yieldDestinationSchema,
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

  it('valida yieldDestinationSchema e recordYieldSchema (CR-010)', () => {
    const accId = '11111111-1111-4111-8111-111111111111';
    const txId = '22222222-2222-4222-8222-222222222222';
    const invId = '33333333-3333-4333-8333-333333333333';

    // Retrocompativel sem destination
    expect(
      recordYieldSchema.safeParse({
        mode: 'yield_amount',
        valueCents: 1_500,
      }).success,
    ).toBe(true);

    // keep_in_pocket valido e estrito
    expect(yieldDestinationSchema.safeParse({ type: 'keep_in_pocket' }).success).toBe(true);
    expect(
      yieldDestinationSchema.safeParse({ type: 'keep_in_pocket', extra: true }).success,
    ).toBe(false);

    // transfer exige destinationAccountId UUID e e estrito
    expect(
      yieldDestinationSchema.safeParse({ type: 'transfer', destinationAccountId: accId }).success,
    ).toBe(true);
    expect(yieldDestinationSchema.safeParse({ type: 'transfer' }).success).toBe(false);
    expect(
      yieldDestinationSchema.safeParse({ type: 'transfer', destinationAccountId: 'not-a-uuid' })
        .success,
    ).toBe(false);

    // apply_reservation exige transactionId XOR invoiceId
    expect(
      yieldDestinationSchema.safeParse({ type: 'apply_reservation', transactionId: txId }).success,
    ).toBe(true);
    expect(
      yieldDestinationSchema.safeParse({ type: 'apply_reservation', invoiceId: invId }).success,
    ).toBe(true);
    expect(yieldDestinationSchema.safeParse({ type: 'apply_reservation' }).success).toBe(false);
    expect(
      yieldDestinationSchema.safeParse({
        type: 'apply_reservation',
        transactionId: txId,
        invoiceId: invId,
      }).success,
    ).toBe(false);

    // Payload completo no recordYieldSchema
    expect(
      recordYieldSchema.safeParse({
        mode: 'bank_balance',
        valueCents: 105_000,
        date: '2026-05-20',
        destination: { type: 'apply_reservation', invoiceId: invId },
      }).success,
    ).toBe(true);
  });

  it('valida batchTransactionsSchema com transactionIds, invoiceIds e lotes mistos (CR-014)', () => {
    const makeUuid = (n: number) =>
      `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const pocketId = makeUuid(999);
    const tx1 = makeUuid(1);
    const inv1 = makeUuid(101);
    const inv2 = makeUuid(102);

    // Somente transactionIds (retrocompatibilidade)
    const onlyTx = batchTransactionsSchema.parse({
      action: 'settle',
      transactionIds: [tx1],
    });
    expect(onlyTx.transactionIds).toEqual([tx1]);
    expect(onlyTx.invoiceIds).toEqual([]);

    // Somente invoiceIds
    const onlyInv = batchTransactionsSchema.parse({
      action: 'settle',
      invoiceIds: [inv1, inv2],
    });
    expect(onlyInv.transactionIds).toEqual([]);
    expect(onlyInv.invoiceIds).toEqual([inv1, inv2]);

    // Lote misto (despesas + faturas) em reserve com billsPocketAccountId
    const mixedReserve = batchTransactionsSchema.parse({
      action: 'reserve',
      transactionIds: [tx1],
      invoiceIds: [inv1],
      billsPocketAccountId: pocketId,
    });
    expect(mixedReserve.transactionIds).toEqual([tx1]);
    expect(mixedReserve.invoiceIds).toEqual([inv1]);

    // Exatamente 50 itens unicos no total (25 tx + 25 inv) -> valido
    const tx25 = Array.from({ length: 25 }, (_, i) => makeUuid(i + 1));
    const inv25 = Array.from({ length: 25 }, (_, i) => makeUuid(i + 101));
    expect(
      batchTransactionsSchema.safeParse({
        action: 'settle',
        transactionIds: tx25,
        invoiceIds: inv25,
      }).success,
    ).toBe(true);

    // 50 unicos com duplicatas -> valido
    expect(
      batchTransactionsSchema.safeParse({
        action: 'settle',
        transactionIds: [...tx25, tx25[0]!],
        invoiceIds: [...inv25, inv25[0]!],
      }).success,
    ).toBe(true);

    // Lote vazio (sem arrays ou arrays vazios) -> rejeitado
    expect(batchTransactionsSchema.safeParse({ action: 'settle' }).success).toBe(false);
    expect(
      batchTransactionsSchema.safeParse({
        action: 'settle',
        transactionIds: [],
        invoiceIds: [],
      }).success,
    ).toBe(false);

    // Mais de 50 itens unicos no somatorio (26 tx + 25 inv = 51) -> rejeitado
    expect(
      batchTransactionsSchema.safeParse({
        action: 'settle',
        transactionIds: [...tx25, makeUuid(26)],
        invoiceIds: inv25,
      }).success,
    ).toBe(false);

    // Mais de 50 faturas unicas -> rejeitado
    const inv51 = Array.from({ length: 51 }, (_, i) => makeUuid(i + 200));
    expect(
      batchTransactionsSchema.safeParse({
        action: 'settle',
        invoiceIds: inv51,
      }).success,
    ).toBe(false);

    // action: 'reserve' sem billsPocketAccountId (apenas faturas) -> rejeitado
    expect(
      batchTransactionsSchema.safeParse({
        action: 'reserve',
        invoiceIds: [inv1],
      }).success,
    ).toBe(false);

    // UUID invalido em invoiceIds -> rejeitado
    expect(
      batchTransactionsSchema.safeParse({
        action: 'settle',
        invoiceIds: ['nao-e-uuid'],
      }).success,
    ).toBe(false);

    // Strict rejeita campos desconhecidos
    expect(
      batchTransactionsSchema.safeParse({
        action: 'settle',
        invoiceIds: [inv1],
        extraField: true,
      }).success,
    ).toBe(false);

    // Valida schemas de resposta (CTR-001)
    const sampleInvoiceResult = {
      id: inv1,
      status: 'paid' as const,
      remainingCents: 0,
      reservedCents: 0,
      uncoveredCents: 0,
      coverageStatus: 'unreserved' as const,
      version: 2,
    };
    expect(batchInvoiceResultSchema.safeParse(sampleInvoiceResult).success).toBe(true);
    expect(
      batchTransactionsResponseSchema.safeParse({
        action: 'settle',
        processedCount: 1,
        transactions: [],
        invoices: [sampleInvoiceResult],
      }).success,
    ).toBe(true);
  });

  it('valida walletReservationItemSchema e walletOverviewResponseSchema (CR-015)', () => {
    const resId = '11111111-1111-4111-8111-111111111111';
    const pocketId = '22222222-2222-4222-8222-222222222222';
    const invId = '33333333-3333-4333-8333-333333333333';

    const validItem = {
      id: resId,
      billsPocketAccountId: pocketId,
      targetType: 'invoice' as const,
      transactionId: null,
      invoiceId: invId,
      description: 'Fatura Nubank (2026-07)',
      dueDate: '2026-07-15',
      targetAmountCents: 35_000,
      reservedAmountCents: 20_000,
      totalReservedCents: 20_000,
      uncoveredCents: 15_000,
      coverageStatus: 'partially_reserved' as const,
      version: 1,
    };

    expect(walletReservationItemSchema.safeParse(validItem).success).toBe(true);
    expect(
      walletReservationItemSchema.safeParse({
        ...validItem,
        reservedAmountCents: 0,
      }).success,
    ).toBe(false);

    expect(
      walletOverviewResponseSchema.safeParse({
        patrimony: {
          totalCents: 100_000,
          byRole: {
            operationalCents: 50_000,
            billsPocketCents: 50_000,
            goalPocketCents: 0,
            emergencyReserveCents: 0,
          },
          evolution: [
            {
              month: '2026-07',
              totalCents: 100_000,
              operationalCents: 50_000,
              billsPocketCents: 50_000,
              goalPocketCents: 0,
              emergencyReserveCents: 0,
            },
          ],
        },
        cdi: {
          annualRateBps: 1315,
          referenceDate: '2026-07-01',
          isFallback: false,
        },
        emergencyReserve: {
          totalBalanceCents: 0,
          averageMonthlyCostCents: null,
          costSource: 'none',
          coverageMonths: null,
        },
        accounts: [],
        reservations: [validItem],
        yields: {
          referenceMonth: '2026-07',
          referenceYear: 2026,
          realized: {
            monthCents: 0,
            yearCents: 0,
            byAccount: [],
          },
          projected: {
            nextMonthCents: 0,
            next12MonthsCents: 0,
            eligibleAccountsCount: 0,
            eligibleBalanceCents: 0,
            byAccount: [],
          },
        },
      }).success,
    ).toBe(true);
  });
});
