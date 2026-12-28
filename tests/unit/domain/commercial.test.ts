import { describe, expect, it } from 'vitest';
import {
  allocateReceivedAcrossSaleItems,
  assertAmortizationWithinRemaining,
  assertSaleTotalCoversPaid,
  calculateAverageTicketCents,
  calculateCommercialShareBps,
  calculatePeriodComparisonBps,
  calculateRemainingAmountCents,
  calculateSaleLineTotalCents,
  calculateSaleTotalCents,
  deriveSaleStatus,
  isFiadoOverdue,
} from '../../../src/domain/commercial';
import {
  commercialOverviewQuerySchema,
  createCatalogItemSchema,
  createClientSchema,
  createSaleAmortizationSchema,
  createSaleSchema,
  updateCatalogItemSchema,
  updateClientSchema,
  updateSaleSchema,
} from '../../../src/domain/contracts/commercial';
import { AppError } from '../../../src/domain/errors';

describe('MOD-007 — Regras de Dominio Comercial (BR-006, BR-007, BR-013)', () => {
  it('calcula total de linha e total da venda em centavos inteiros (BR-001)', () => {
    expect(calculateSaleLineTotalCents(3, 4500)).toBe(13500);
    expect(calculateSaleLineTotalCents(1, 0)).toBe(0);
    expect(
      calculateSaleTotalCents([
        { quantity: 2, unitPriceCents: 3500 },
        { quantity: 1, unitPriceCents: 1500 },
      ]),
    ).toBe(8500);
  });

  it('rejeita quantidade invalida, lista vazia ou venda com total zero', () => {
    expect(() => calculateSaleLineTotalCents(0, 1000)).toThrow(AppError);
    expect(() => calculateSaleLineTotalCents(-2, 1000)).toThrow(AppError);
    expect(() => calculateSaleTotalCents([])).toThrow(AppError);
    expect(() => calculateSaleTotalCents([{ quantity: 1, unitPriceCents: 0 }])).toThrow(AppError);
  });

  it('deriva estados da venda (pending, partially_paid, paid) e bloqueia paid > total (BR-007)', () => {
    expect(deriveSaleStatus(10000, 0)).toBe('pending');
    expect(deriveSaleStatus(10000, 4000)).toBe('partially_paid');
    expect(deriveSaleStatus(10000, 10000)).toBe('paid');

    expect(calculateRemainingAmountCents(10000, 4000)).toBe(6000);
    expect(calculateRemainingAmountCents(10000, 10000)).toBe(0);

    try {
      deriveSaleStatus(8000, 10000);
      expect.fail('Deveria lancar SALE_TOTAL_BELOW_PAID');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('SALE_TOTAL_BELOW_PAID');
      expect((error as AppError).httpStatus).toBe(409);
      expect((error as AppError).stateMutated).toBe(false);
    }
  });

  it('aplica trava BR-007 (SALE_TOTAL_BELOW_PAID) ao reduzir total abaixo do valor amortizado', () => {
    expect(() => assertSaleTotalCoversPaid(10000, 10000)).not.toThrow();
    expect(() => assertSaleTotalCoversPaid(12000, 5000)).not.toThrow();

    try {
      assertSaleTotalCoversPaid(4500, 5000);
      expect.fail('Deveria bloquear reducao abaixo do ja pago');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appErr = error as AppError;
      expect(appErr.code).toBe('SALE_TOTAL_BELOW_PAID');
      expect(appErr.httpStatus).toBe(409);
      expect(appErr.stateMutated).toBe(false);
      expect(appErr.details).toMatchObject({
        newTotalAmountCents: 4500,
        paidAmountCents: 5000,
        excessPaidCents: 500,
      });
    }
  });

  it('valida limites de amortizacao contra saldo restante da venda', () => {
    expect(() => assertAmortizationWithinRemaining(5000, 5000)).not.toThrow();
    expect(() => assertAmortizationWithinRemaining(2000, 5000)).not.toThrow();
    expect(() => assertAmortizationWithinRemaining(5001, 5000)).toThrow(AppError);
    expect(() => assertAmortizationWithinRemaining(100, 0)).toThrow(AppError);
  });

  it('identifica corretamente fiado vencido em America/Sao_Paulo', () => {
    expect(isFiadoOverdue('pending', '2026-05-09', '2026-05-10')).toBe(true);
    expect(isFiadoOverdue('partially_paid', '2026-05-09', '2026-05-10')).toBe(true);
    expect(isFiadoOverdue('pending', '2026-05-10', '2026-05-10')).toBe(false);
    expect(isFiadoOverdue('paid', '2026-05-01', '2026-05-10')).toBe(false);
    expect(isFiadoOverdue('pending', null, '2026-05-10')).toBe(false);
  });

  it('rateia proporcionalmente valor recebido em venda multi-item sem perda de centavos (BR-006)', () => {
    const items = [
      {
        key: 'a',
        catalogItemId: null,
        name: 'Item A',
        itemType: 'service' as const,
        quantity: 1,
        lineTotalCents: 1000,
      },
      {
        key: 'b',
        catalogItemId: null,
        name: 'Item B',
        itemType: 'service' as const,
        quantity: 1,
        lineTotalCents: 1000,
      },
      {
        key: 'c',
        catalogItemId: null,
        name: 'Item C',
        itemType: 'product' as const,
        quantity: 1,
        lineTotalCents: 1000,
      },
    ];

    // 1000 / 3000 -> 333.33... => 334 + 333 + 333 = 1000 (exato!)
    const partial = allocateReceivedAcrossSaleItems(1000, items);
    expect(partial.map((i) => i.allocatedReceivedCents)).toEqual([334, 333, 333]);
    expect(partial.reduce((acc, i) => acc + i.allocatedReceivedCents, 0)).toBe(1000);

    // Recebimento integral devolve exatamente cada lineTotalCents
    const full = allocateReceivedAcrossSaleItems(3000, items);
    expect(full.map((i) => i.allocatedReceivedCents)).toEqual([1000, 1000, 1000]);

    // Recebimento zero retorna zeros
    const zero = allocateReceivedAcrossSaleItems(0, items);
    expect(zero.map((i) => i.allocatedReceivedCents)).toEqual([0, 0, 0]);
  });

  it('calcula Ticket Medio, Participacao Comercial e Comparativo vs periodo anterior (BR-006, BR-013)', () => {
    expect(calculateAverageTicketCents(15000, 3)).toBe(5000);
    expect(calculateAverageTicketCents(10000, 3)).toBe(3333);
    expect(calculateAverageTicketCents(0, 0)).toBe(0);

    expect(calculateCommercialShareBps(30000, 100000)).toBe(3000); // 30,00%
    expect(calculateCommercialShareBps(0, 0)).toBeNull();

    expect(calculatePeriodComparisonBps(12000, 10000)).toBe(2000); // +20,00%
    expect(calculatePeriodComparisonBps(8000, 10000)).toBe(-2000); // -20,00%
    expect(calculatePeriodComparisonBps(5000, 0)).toBeNull(); // ausencia de base
    expect(calculatePeriodComparisonBps(10000, -10000)).toBe(20000); // +200,00% saindo de prejuizo
  });

  it('valida contratos Zod do modulo comercial (zero campos descartados)', () => {
    const validCatalog = createCatalogItemSchema.parse({
      name: 'Consultoria Mensal',
      itemType: 'service',
      defaultPriceCents: 25000,
    });
    expect(validCatalog.active).toBe(true);

    expect(() => updateCatalogItemSchema.parse({ expectedVersion: 1 })).toThrow();

    const validClient = createClientSchema.parse({
      name: 'Maria Silva',
      phone: '11999990000',
    });
    expect(validClient.name).toBe('Maria Silva');
    expect(() => updateClientSchema.parse({ expectedVersion: 1 })).toThrow();

    // Venda a vista exige accountId
    expect(() =>
      createSaleSchema.parse({
        clientId: '11111111-1111-4111-8111-111111111111',
        paymentMode: 'cash',
        saleDate: '2026-05-10',
        items: [{ itemName: 'Servico', itemType: 'service', quantity: 1, unitPriceCents: 5000 }],
      }),
    ).toThrow();

    // Venda fiado exige dueDate
    expect(() =>
      createSaleSchema.parse({
        clientId: '11111111-1111-4111-8111-111111111111',
        paymentMode: 'credit_fiado',
        saleDate: '2026-05-10',
        items: [{ itemName: 'Servico', itemType: 'service', quantity: 1, unitPriceCents: 5000 }],
      }),
    ).toThrow();

    // Venda fiado valida com dueDate
    const validFiado = createSaleSchema.parse({
      clientId: '11111111-1111-4111-8111-111111111111',
      paymentMode: 'credit_fiado',
      saleDate: '2026-05-10',
      dueDate: '2026-05-25',
      items: [{ itemName: 'Servico', itemType: 'service', quantity: 1, unitPriceCents: 5000 }],
    });
    expect(validFiado.initialPaymentCents).toBe(0);

    expect(() => updateSaleSchema.parse({ expectedVersion: 1 })).toThrow();

    const validAmort = createSaleAmortizationSchema.parse({
      accountId: '22222222-2222-4222-8222-222222222222',
      amountCents: 2500,
      paidDate: '2026-05-15',
    });
    expect(validAmort.amountCents).toBe(2500);

    const overviewQuery = commercialOverviewQuerySchema.parse({ month: '2026-05' });
    expect(overviewQuery.evolutionMonths).toBe(6);
  });
});
