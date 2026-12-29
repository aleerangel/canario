import { describe, expect, it } from 'vitest';
import {
  buildInvoiceCycleDates,
  calculateCardLimitSummary,
  calculateInvoiceFinancials,
  CARD_VISUAL_THEME_LABELS,
  CARD_VISUAL_THEMES,
  deriveInvoiceStatus,
  inferCardVisualTheme,
  resolveCardVisualTheme,
  resolveInstallmentInvoiceCycles,
  resolveInvoiceCycleForPurchaseDate,
  sortWalletCardsByNextDue,
} from '../../../src/domain/cards';
import {
  createCreditCardSchema,
  updateCreditCardSchema,
} from '../../../src/domain/contracts/cards';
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
    expect(() => buildInvoiceCycleDates('2026-05', 32, 15)).toThrow();
    expect(() => buildInvoiceCycleDates('2026-05', 5, 0)).toThrow();
  });

  it('aplica clamp seguro para closingDay/dueDay 29..31 em fevereiro (bissexto e nao bissexto) e meses de 30 dias', () => {
    // Cartao com closingDay=29, dueDay=4 (CR-006):
    // Competencia 2026-03 -> fechamento em fev/2026 (nao bissexto, 28 dias) => 2026-02-28
    expect(buildInvoiceCycleDates('2026-03', 29, 4)).toEqual({
      billingMonth: '2026-03',
      closingDate: '2026-02-28',
      dueDate: '2026-03-04',
    });

    // Competencia 2024-03 e 2028-03 -> fechamento em fev bissexto (29 dias) => 2024-02-29 / 2028-02-29
    expect(buildInvoiceCycleDates('2024-03', 29, 4)).toEqual({
      billingMonth: '2024-03',
      closingDate: '2024-02-29',
      dueDate: '2024-03-04',
    });
    expect(buildInvoiceCycleDates('2028-03', 29, 4)).toEqual({
      billingMonth: '2028-03',
      closingDate: '2028-02-29',
      dueDate: '2028-03-04',
    });

    // Competencia 2027-02 -> fechamento em jan/2027 (31 dias), vencimento em fev/2027 (nao bissexto, 28 dias)
    expect(buildInvoiceCycleDates('2027-02', 31, 30)).toEqual({
      billingMonth: '2027-02',
      closingDate: '2027-01-31',
      dueDate: '2027-02-28',
    });

    // Competencia 2026-12 -> fechamento em nov/2026 (30 dias) => 2026-11-29
    expect(buildInvoiceCycleDates('2026-12', 29, 4)).toEqual({
      billingMonth: '2026-12',
      closingDate: '2026-11-29',
      dueDate: '2026-12-04',
    });

    // Cartao com closingDay=31, dueDay=31 em meses curtos (fev nao bissexto, fev bissexto, abril 30 dias)
    expect(buildInvoiceCycleDates('2026-02', 31, 31)).toEqual({
      billingMonth: '2026-02',
      closingDate: '2026-01-31',
      dueDate: '2026-02-28',
    });
    expect(buildInvoiceCycleDates('2028-02', 31, 31)).toEqual({
      billingMonth: '2028-02',
      closingDate: '2028-01-31',
      dueDate: '2028-02-29',
    });
    expect(buildInvoiceCycleDates('2026-05', 31, 10)).toEqual({
      billingMonth: '2026-05',
      closingDate: '2026-04-30',
      dueDate: '2026-05-10',
    });

    // Compra em 27/02/2026 com closingDay=31 (fechamento efetivo = 28/02) -> entra na fatura que fecha em 28/02 (vence 2026-03-04)
    expect(resolveInvoiceCycleForPurchaseDate('2026-02-27', 31, 4)).toEqual({
      billingMonth: '2026-03',
      closingDate: '2026-02-28',
      dueDate: '2026-03-04',
    });

    // Compra em 28/02/2026 com closingDay=31 (no dia efetivo de fechamento) -> entra no proximo ciclo (fecha 2026-03-31, vence 2026-04-04)
    expect(resolveInvoiceCycleForPurchaseDate('2026-02-28', 31, 4)).toEqual({
      billingMonth: '2026-04',
      closingDate: '2026-03-31',
      dueDate: '2026-04-04',
    });

    // Parcelamento atravessando fevereiro nao bissexto e abril (30 dias) com closingDay=31, dueDay=30
    expect(resolveInstallmentInvoiceCycles('2026-01-15', 31, 30, 3)).toEqual([
      { billingMonth: '2026-02', closingDate: '2026-01-31', dueDate: '2026-02-28' },
      { billingMonth: '2026-03', closingDate: '2026-02-28', dueDate: '2026-03-30' },
      { billingMonth: '2026-04', closingDate: '2026-03-31', dueDate: '2026-04-30' },
    ]);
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

  it('expoe catalogo canonico de 10 temas visuais e infere tema pelo nome com normalizacao e fronteira de palavra (CR-012)', () => {
    expect(CARD_VISUAL_THEMES).toEqual([
      'obsidian',
      'purple',
      'orange',
      'red',
      'blue',
      'navy',
      'green',
      'teal',
      'gold',
      'graphite',
    ]);
    expect(CARD_VISUAL_THEME_LABELS).toEqual({
      obsidian: 'Obsidiana',
      purple: 'Roxo',
      orange: 'Laranja',
      red: 'Vermelho',
      blue: 'Azul',
      navy: 'Marinho',
      green: 'Verde',
      teal: 'Petróleo',
      gold: 'Dourado',
      graphite: 'Titânio',
    });

    // Falsos positivos por substring devem ser evitados (fronteira de palavra/token)
    expect(inferCardVisualTheme('Anual')).toBe('obsidian');
    expect(inferCardVisualTheme('Cartao Internacional')).toBe('obsidian');
    expect(inferCardVisualTheme('Hobby Pessoal')).toBe('obsidian');
    expect(inferCardVisualTheme('Padaria do Bairro')).toBe('obsidian');

    // Fallback padrao
    expect(inferCardVisualTheme('Cartao Principal')).toBe('obsidian');
    expect(inferCardVisualTheme('')).toBe('obsidian');
    expect(inferCardVisualTheme('   ')).toBe('obsidian');

    // Prioridade 1 — Instituicoes / Marcas especificas (incluindo marcas compostas e acentos)
    expect(inferCardVisualTheme('Nubank Ultravioleta')).toBe('purple');
    expect(inferCardVisualTheme('  ROXINHO  ')).toBe('purple');
    expect(inferCardVisualTheme('Nu Conta')).toBe('purple');

    expect(inferCardVisualTheme('Itaú Personnalité')).toBe('navy');
    expect(inferCardVisualTheme('Azul Itaú')).toBe('navy');
    expect(inferCardVisualTheme('BTG Pactual')).toBe('navy');
    expect(inferCardVisualTheme('Safra')).toBe('navy');
    expect(inferCardVisualTheme('Latam Pass')).toBe('navy');
    expect(inferCardVisualTheme('American Express')).toBe('navy');
    expect(inferCardVisualTheme('Amex')).toBe('navy');
    expect(inferCardVisualTheme('TudoAzul')).toBe('navy');

    expect(inferCardVisualTheme('Banco do Brasil')).toBe('gold');
    expect(inferCardVisualTheme('Ourocard')).toBe('gold');
    expect(inferCardVisualTheme('BB Estilo')).toBe('gold');
    expect(inferCardVisualTheme('Will Bank')).toBe('gold');
    expect(inferCardVisualTheme('Willbank')).toBe('gold');

    expect(inferCardVisualTheme('Itaú')).toBe('orange');
    expect(inferCardVisualTheme('Itaucard')).toBe('orange');
    expect(inferCardVisualTheme('Magalu')).toBe('orange');
    expect(inferCardVisualTheme('Banco Inter')).toBe('orange');
    expect(inferCardVisualTheme('Inter Black')).toBe('orange');

    expect(inferCardVisualTheme('Bradesco')).toBe('red');
    expect(inferCardVisualTheme('Santander SX')).toBe('red');
    expect(inferCardVisualTheme('Renner')).toBe('red');
    expect(inferCardVisualTheme('Claro Pay')).toBe('red');

    expect(inferCardVisualTheme('Mercado Pago')).toBe('blue');
    expect(inferCardVisualTheme('MercadoPago')).toBe('blue');
    expect(inferCardVisualTheme('Caixa')).toBe('blue');
    expect(inferCardVisualTheme('Digio')).toBe('blue');
    expect(inferCardVisualTheme('Banrisul')).toBe('blue');
    expect(inferCardVisualTheme('Banco Pan')).toBe('blue');
    expect(inferCardVisualTheme('Pan')).toBe('blue');
    expect(inferCardVisualTheme('Trigg')).toBe('blue');
    expect(inferCardVisualTheme('Smiles')).toBe('blue');

    expect(inferCardVisualTheme('PicPay')).toBe('green');
    expect(inferCardVisualTheme('Sicredi')).toBe('green');
    expect(inferCardVisualTheme('Sicoob')).toBe('green');
    expect(inferCardVisualTheme('Next')).toBe('green');
    expect(inferCardVisualTheme('Stone')).toBe('green');
    expect(inferCardVisualTheme('PagBank')).toBe('green');
    expect(inferCardVisualTheme('PagSeguro')).toBe('green');
    expect(inferCardVisualTheme('Original')).toBe('green');
    expect(inferCardVisualTheme('Wise')).toBe('green');

    expect(inferCardVisualTheme('Neon')).toBe('teal');
    expect(inferCardVisualTheme('Nomad')).toBe('teal');
    expect(inferCardVisualTheme('Porto Bank')).toBe('teal');
    expect(inferCardVisualTheme('Porto Seguro')).toBe('teal');
    expect(inferCardVisualTheme('Cora')).toBe('teal');
    expect(inferCardVisualTheme('InfinitePay')).toBe('teal');

    expect(inferCardVisualTheme('C6 Carbon')).toBe('obsidian');
    expect(inferCardVisualTheme('XP Visa Infinite')).toBe('obsidian');
    expect(inferCardVisualTheme('Rico')).toBe('obsidian');
    expect(inferCardVisualTheme('Avenue')).toBe('obsidian');
    expect(inferCardVisualTheme('Apple Card')).toBe('obsidian');

    expect(inferCardVisualTheme('Credicard')).toBe('graphite');
    expect(inferCardVisualTheme('Hipercard')).toBe('graphite');
    expect(inferCardVisualTheme('Samsung')).toBe('graphite');

    // Prioridade 2 — Categorias / Metais / Cores (sem marca de Prioridade 1)
    expect(inferCardVisualTheme('Cartão Black')).toBe('obsidian');
    expect(inferCardVisualTheme('Cartão Infinite')).toBe('obsidian');
    expect(inferCardVisualTheme('Cartão Obsidiana')).toBe('obsidian');
    expect(inferCardVisualTheme('Cartão Gold')).toBe('gold');
    expect(inferCardVisualTheme('Elo Nanquim')).toBe('gold');
    expect(inferCardVisualTheme('Cartão Platinum')).toBe('graphite');
    expect(inferCardVisualTheme('Cartão Titânio')).toBe('graphite');
    expect(inferCardVisualTheme('Cartão Grafite')).toBe('graphite');
    expect(inferCardVisualTheme('Cartão Roxo')).toBe('purple');
    expect(inferCardVisualTheme('Cartão Laranja')).toBe('orange');
    expect(inferCardVisualTheme('Cartão Vermelho')).toBe('red');
    expect(inferCardVisualTheme('Cartão Azul')).toBe('blue');
    expect(inferCardVisualTheme('Cartão Verde')).toBe('green');

    // resolveCardVisualTheme: respeita override manual ou recorre a inferencia
    expect(resolveCardVisualTheme('Nubank Ultravioleta', null)).toBe('purple');
    expect(resolveCardVisualTheme('Nubank Ultravioleta', undefined)).toBe('purple');
    expect(resolveCardVisualTheme('Nubank Ultravioleta', 'teal')).toBe('teal');
    expect(resolveCardVisualTheme('Cartao Principal', 'gold')).toBe('gold');

    // Contratos Zod de criacao e atualizacao
    expect(
      createCreditCardSchema.safeParse({
        name: 'Mercado Pago',
        limitCents: 100_000,
        closingDay: 10,
        dueDay: 18,
        visualTheme: null,
      }).success,
    ).toBe(true);
    expect(
      updateCreditCardSchema.safeParse({
        visualTheme: 'navy',
        expectedVersion: 1,
      }).success,
    ).toBe(true);
    expect(
      updateCreditCardSchema.safeParse({
        visualTheme: null,
        expectedVersion: 2,
      }).success,
    ).toBe(true);
    expect(
      createCreditCardSchema.safeParse({
        name: 'Mercado Pago',
        limitCents: 100_000,
        closingDay: 10,
        dueDay: 18,
        visualTheme: 'magenta',
      }).success,
    ).toBe(false);
  });
});
