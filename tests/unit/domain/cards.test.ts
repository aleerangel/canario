import { describe, expect, it } from 'vitest';
import {
  buildInvoiceCycleDates,
  calculateCardLimitSummary,
  calculateInvoiceFinancials,
  deriveInvoiceStatus,
  resolveInstallmentInvoiceCycles,
  resolveInvoiceCycleForPurchaseDate,
  sortWalletCardsByNextDue,
} from '../../../src/domain/cards';
import { splitInstallmentsCents } from '../../../src/domain/ledger';

describe('domain/cards — BR-008 e BR-013 (Cartoes, Faturas, Parcelamento e Wallet)', () => {
  it('calcula datas de ciclo para fechamento e vencimento no mesmo mes e virando mes/ano', () => {
    // Fecha dia 05, vence dia 15 -> mesmo mes
    expect(buildInvoiceCycleDates('2026-05', 5, 15)).toEqual({
      billingMonth: '2026-05',
      closingDate: '2026-05-05',
      dueDate: '2026-05-15',
    });

    // Fecha dia 25, vence dia 05 -> fechamento no mes anterior (virada de ano)
    expect(buildInvoiceCycleDates('2026-01', 25, 5)).toEqual({
      billingMonth: '2026-01',
      closingDate: '2025-12-25',
      dueDate: '2026-01-05',
    });

    expect(() => buildInvoiceCycleDates('2026-13', 5, 15)).toThrow();
    expect(() => buildInvoiceCycleDates('2026-05', 29, 15)).toThrow();
    expect(() => buildInvoiceCycleDates('2026-05', 5, 0)).toThrow();
  });

  it('determina competencia da fatura conforme closingDay e dueDay (melhor dia de compra)', () => {
    // Cartao fecha dia 10, vence dia 18 (mesmo mes)
    // Compra dia 09/05 (< 10) -> entra na fatura de 2026-05
    expect(resolveInvoiceCycleForPurchaseDate('2026-05-09', 10, 18)).toEqual({
      billingMonth: '2026-05',
      closingDate: '2026-05-10',
      dueDate: '2026-05-18',
    });

    // Compra dia 10/05 (>= 10, melhor dia) -> entra na fatura de 2026-06
    expect(resolveInvoiceCycleForPurchaseDate('2026-05-10', 10, 18)).toEqual({
      billingMonth: '2026-06',
      closingDate: '2026-06-10',
      dueDate: '2026-06-18',
    });

    // Cartao fecha dia 25, vence dia 05 (vencimento no mes seguinte ao fechamento)
    // Compra dia 20/11 (< 25) -> fecha 25/11, vence 05/12 (2026-12)
    expect(resolveInvoiceCycleForPurchaseDate('2026-11-20', 25, 5)).toEqual({
      billingMonth: '2026-12',
      closingDate: '2026-11-25',
      dueDate: '2026-12-05',
    });

    // Compra dia 25/11 (>= 25) -> fecha 25/12, vence 05/01/2027 (2027-01)
    expect(resolveInvoiceCycleForPurchaseDate('2026-11-25', 25, 5)).toEqual({
      billingMonth: '2027-01',
      closingDate: '2026-12-25',
      dueDate: '2027-01-05',
    });
  });

  it('gera ciclos consecutivos para parcelamentos e aloca resto de centavos na 1a parcela (BR-008)', () => {
    const installments = splitInstallmentsCents(10_000, 3);
    expect(installments).toEqual([3_334, 3_333, 3_333]);
    expect(installments.reduce((a, b) => a + b, 0)).toBe(10_000);

    const cycles = resolveInstallmentInvoiceCycles('2026-11-26', 25, 5, 3);
    expect(cycles).toEqual([
      { billingMonth: '2027-01', closingDate: '2026-12-25', dueDate: '2027-01-05' },
      { billingMonth: '2027-02', closingDate: '2027-01-25', dueDate: '2027-02-05' },
      { billingMonth: '2027-03', closingDate: '2027-02-25', dueDate: '2027-03-05' },
    ]);
  });

  it('calcula totais liquidos com estornos, pagamentos parciais/especificos sem duplicidade e cobertura', () => {
    // 2 compras (R$ 100 + R$ 200) + estorno (R$ 50) = R$ 250 liquido
    const open = calculateInvoiceFinancials({
      items: [
        { kind: 'expense', amountCents: 10_000 },
        { kind: 'expense', amountCents: 20_000 },
        { kind: 'refund', amountCents: 5_000 },
      ],
      payments: [],
      reservedCents: 10_000,
      closingDate: '2026-05-10',
      todayIsoDate: '2026-05-05',
    });

    expect(open).toEqual({
      grossExpensesCents: 30_000,
      refundsCents: 5_000,
      signedNetTotalCents: 25_000,
      netTotalCents: 25_000,
      paidTotalCents: 0,
      remainingCents: 25_000,
      reservedCents: 10_000,
      uncoveredCents: 15_000,
      coverageStatus: 'partially_reserved',
      status: 'open',
    });

    // Apos fechamento sem pagamento -> closed
    expect(
      deriveInvoiceStatus({
        netTotalCents: 25_000,
        paidTotalCents: 0,
        closingDate: '2026-05-10',
        todayIsoDate: '2026-05-10',
      }),
    ).toBe('closed');

    // Pagamento de item especifico (R$ 100) + pagamento parcial generico (R$ 50) = R$ 150 pago, R$ 100 restante
    const partial = calculateInvoiceFinancials({
      items: [
        { kind: 'expense', amountCents: 10_000 },
        { kind: 'expense', amountCents: 20_000 },
        { kind: 'refund', amountCents: 5_000 },
      ],
      payments: [{ amountCents: 10_000 }, { amountCents: 5_000 }],
      reservedCents: 10_000,
      closingDate: '2026-05-10',
      todayIsoDate: '2026-05-12',
    });

    expect(partial.paidTotalCents).toBe(15_000);
    expect(partial.remainingCents).toBe(10_000);
    expect(partial.coverageStatus).toBe('reserved');
    expect(partial.uncoveredCents).toBe(0);
    expect(partial.status).toBe('partially_paid');

    // Quitacao do saldo restante (R$ 100) -> paid sem duplicidade
    const paid = calculateInvoiceFinancials({
      items: [
        { kind: 'expense', amountCents: 10_000 },
        { kind: 'expense', amountCents: 20_000 },
        { kind: 'refund', amountCents: 5_000 },
      ],
      payments: [{ amountCents: 10_000 }, { amountCents: 5_000 }, { amountCents: 10_000 }],
      reservedCents: 0,
      closingDate: '2026-05-10',
      todayIsoDate: '2026-05-15',
    });

    expect(paid.remainingCents).toBe(0);
    expect(paid.status).toBe('paid');
  });

  it('calcula limite utilizado e disponivel do cartao e ordena Wallet pelo proximo vencimento (BR-013)', () => {
    expect(calculateCardLimitSummary(500_000, [120_000, 80_000])).toEqual({
      limitCents: 500_000,
      usedLimitCents: 200_000,
      availableLimitCents: 300_000,
    });

    // Gasto acima do limite gera disponivel negativo
    expect(calculateCardLimitSummary(100_000, [120_000])).toEqual({
      limitCents: 100_000,
      usedLimitCents: 120_000,
      availableLimitCents: -20_000,
    });

    const sorted = sortWalletCardsByNextDue([
      { name: 'Zero Cedo', dueDate: '2026-05-02', currentInvoiceCents: 0 },
      { name: 'Nubank', dueDate: '2026-05-18', currentInvoiceCents: 45_000 },
      { name: 'Inter', dueDate: '2026-05-08', currentInvoiceCents: 30_000 },
      { name: 'XP', dueDate: '2026-05-08', currentInvoiceCents: 10_000 },
    ]);

    expect(sorted.map((c) => c.name)).toEqual(['Inter', 'XP', 'Nubank', 'Zero Cedo']);
  });
});
