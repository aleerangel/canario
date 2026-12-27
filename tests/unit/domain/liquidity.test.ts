import { describe, expect, it } from 'vitest';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '../../../src/domain/date';
import { AppError } from '../../../src/domain/errors';
import {
  calculateFreeToSpend,
  FREE_TO_SPEND_HORIZON_DAYS,
} from '../../../src/domain/liquidity';

describe('domain/liquidity — BR-005 Livre para Gastar 60 dias', () => {
  it('retorna saldo operacional integral em cenario saudavel sem pendencias', () => {
    const result = calculateFreeToSpend({
      operationalTotalCents: 250_000,
      todayIsoDate: '2026-10-10',
      pendingExpenses: [],
      pendingIncomes: [],
    });

    expect(result.freeCents).toBe(250_000);
    expect(result.deficitCents).toBe(0);
    expect(result.operationalTotalCents).toBe(250_000);
    expect(result.upcomingUncoveredCents).toBe(0);
    expect(result.bottleneckDate).toBeUndefined();
    expect(result.bottleneckLabel).toBeUndefined();
    expect(result.curve60d).toHaveLength(FREE_TO_SPEND_HORIZON_DAYS + 1);
    expect(result.curve60d[0]).toEqual({ date: '2026-10-10', balanceCents: 250_000 });
    expect(result.curve60d[60]).toEqual({ date: '2026-12-09', balanceCents: 250_000 });
  });

  it('calcula vale minimo saudavel com despesas e receitas intermediarias', () => {
    const result = calculateFreeToSpend({
      operationalTotalCents: 300_000, // R$ 3.000
      todayIsoDate: '2026-10-10',
      pendingExpenses: [
        { label: 'Aluguel', dueDate: '2026-10-15', amountCents: 180_000 }, // desce para 1.200
        { label: 'Energia', dueDate: '2026-10-25', amountCents: 40_000 }, // apos salario: 3.200 - 400 = 2.800
      ],
      pendingIncomes: [
        { label: 'Salario', dueDate: '2026-10-20', amountCents: 200_000 }, // sobe para 3.200
      ],
    });

    expect(result.freeCents).toBe(120_000);
    expect(result.deficitCents).toBe(0);
    expect(result.bottleneckDate).toBe('2026-10-15');
    expect(result.bottleneckLabel).toBe('Aluguel');
    expect(result.upcomingUncoveredCents).toBe(220_000);
    expect(Math.min(...result.curve60d.map((point) => point.balanceCents))).toBe(120_000);
  });

  it('detecta deficit e gargalo futuro mesmo com saldo operacional positivo hoje (virada de mes)', () => {
    const result = calculateFreeToSpend({
      operationalTotalCents: 150_000, // R$ 1.500 hoje
      todayIsoDate: '2026-10-20',
      pendingExpenses: [
        { label: 'Internet', dueDate: '2026-10-25', amountCents: 15_000 }, // 1.350
        { label: 'Financiamento', dueDate: '2026-11-01', amountCents: 169_000 }, // -340
      ],
      pendingIncomes: [
        { label: 'Salario Novembro', dueDate: '2026-11-05', amountCents: 400_000 },
      ],
    });

    expect(result.freeCents).toBe(0);
    expect(result.deficitCents).toBe(34_000);
    expect(result.bottleneckDate).toBe('2026-11-01');
    expect(result.bottleneckLabel).toBe('Financiamento');
    expect(result.operationalTotalCents).toBe(150_000);
    expect(result.upcomingUncoveredCents).toBe(184_000);

    const bottleneckPoint = result.curve60d.find((point) => point.date === '2026-11-01');
    expect(bottleneckPoint?.balanceCents).toBe(-34_000);
    const afterSalaryPoint = result.curve60d.find((point) => point.date === '2026-11-05');
    expect(afterSalaryPoint?.balanceCents).toBe(366_000);
  });

  it('abate reservas parciais e totais da Caixinha de Contas (BR-004/BR-005)', () => {
    const result = calculateFreeToSpend({
      operationalTotalCents: 100_000,
      todayIsoDate: '2026-10-10',
      pendingExpenses: [
        {
          label: 'IPVA (100% reservado)',
          dueDate: '2026-10-15',
          amountCents: 80_000,
          reservedCents: 80_000,
        },
        {
          label: 'Condominio (parcialmente reservado)',
          dueDate: '2026-10-18',
          amountCents: 60_000,
          reservedCents: 35_000, // descoberto = 25_000
        },
      ],
      pendingIncomes: [],
    });

    expect(result.upcomingUncoveredCents).toBe(25_000);
    expect(result.freeCents).toBe(75_000);
    expect(result.deficitCents).toBe(0);
    expect(result.bottleneckDate).toBe('2026-10-18');
    expect(result.bottleneckLabel).toBe('Condominio (parcialmente reservado)');
  });

  it('desconta despesas vencidas descobertas imediatamente em S0', () => {
    const result = calculateFreeToSpend({
      operationalTotalCents: 50_000,
      todayIsoDate: '2026-10-10',
      pendingExpenses: [
        {
          label: 'Conta de Agua Atrasada',
          dueDate: '2026-10-05',
          amountCents: 70_000,
          reservedCents: 10_000, // descoberto = 60_000
        },
      ],
      pendingIncomes: [{ label: 'Freela', dueDate: '2026-10-12', amountCents: 100_000 }],
    });

    // S0 = 50_000 - 60_000 = -10_000
    expect(result.freeCents).toBe(0);
    expect(result.deficitCents).toBe(10_000);
    expect(result.bottleneckDate).toBe('2026-10-05');
    expect(result.bottleneckLabel).toBe('Conta de Agua Atrasada');
    expect(result.curve60d[0]).toEqual({ date: '2026-10-10', balanceCents: -10_000 });
  });

  it('aplica ordenacao conservadora no mesmo dia: despesas antes de receitas', () => {
    const result = calculateFreeToSpend({
      operationalTotalCents: 10_000, // R$ 100
      todayIsoDate: '2026-10-10',
      pendingExpenses: [
        { label: 'Boleto no mesmo dia', dueDate: '2026-10-15', amountCents: 15_000 }, // cai para -50
      ],
      pendingIncomes: [
        { label: 'Salario no mesmo dia', dueDate: '2026-10-15', amountCents: 20_000 }, // sobe para +150
      ],
    });

    expect(result.freeCents).toBe(0);
    expect(result.deficitCents).toBe(5_000);
    expect(result.bottleneckDate).toBe('2026-10-15');
    expect(result.bottleneckLabel).toBe('Boleto no mesmo dia');
    // Ponto do dia do gargalo registra o vale intra-dia (-50), e o dia seguinte reflete +150
    expect(result.curve60d.find((p) => p.date === '2026-10-15')?.balanceCents).toBe(-5_000);
    expect(result.curve60d.find((p) => p.date === '2026-10-16')?.balanceCents).toBe(15_000);
  });

  it('usa data pessimista de receitas, exclui receitas atrasadas e exclui fiados (BR-005)', () => {
    const result = calculateFreeToSpend({
      operationalTotalCents: 50_000,
      todayIsoDate: '2026-10-10',
      pendingExpenses: [
        { label: 'Aluguel', dueDate: '2026-10-14', amountCents: 80_000 },
      ],
      pendingIncomes: [
        // Atrasada (< today): sai imediatamente da projecao
        { label: 'Receita atrasada', dueDate: '2026-10-09', amountCents: 500_000 },
        // Fiado em aberto: nunca entra na projecao
        { label: 'Fiado Cliente Joao', dueDate: '2026-10-11', amountCents: 500_000, isFiado: true },
        // Receita com data pessimista posterior ao aluguel (entra no dia 16, nao no dia 12)
        {
          label: 'Salario',
          dueDate: '2026-10-12',
          pessimisticDueDate: '2026-10-16',
          amountCents: 300_000,
        },
      ],
    });

    // Dia 14: 50_000 - 80_000 = -30_000 (porque salario so entra na data pessimista 2026-10-16)
    expect(result.freeCents).toBe(0);
    expect(result.deficitCents).toBe(30_000);
    expect(result.bottleneckDate).toBe('2026-10-14');
    expect(result.bottleneckLabel).toBe('Aluguel');
    expect(result.curve60d.find((p) => p.date === '2026-10-12')?.balanceCents).toBe(50_000);
    expect(result.curve60d.find((p) => p.date === '2026-10-16')?.balanceCents).toBe(270_000);
  });

  it('respeita o corte de fuso America/Sao_Paulo e a borda exata de 60 dias', () => {
    // 2026-10-10T02:30:00.000Z em UTC equivale a 2026-10-09 23:30 em America/Sao_Paulo
    const todayBrt = getTodayInSaoPaulo(new Date('2026-10-10T02:30:00.000Z'));
    expect(todayBrt).toBe('2026-10-09');

    const day60 = addDaysToIsoDate(todayBrt, 60); // 2026-12-08
    const day61 = addDaysToIsoDate(todayBrt, 61); // 2026-12-09
    expect(day60).toBe('2026-12-08');
    expect(day61).toBe('2026-12-09');

    const result = calculateFreeToSpend({
      operationalTotalCents: 100_000,
      todayIsoDate: todayBrt,
      pendingExpenses: [
        { label: 'Borda dia 60', dueDate: day60, amountCents: 40_000 },
        { label: 'Fora da janela dia 61', dueDate: day61, amountCents: 90_000 },
      ],
      pendingIncomes: [
        // Receita prevista para 2026-10-09 ainda esta no dia (nao atrasada em BRT!)
        { label: 'Receita hoje BRT', dueDate: '2026-10-09', amountCents: 10_000 },
      ],
    });

    // Hoje BRT: 100_000 + 10_000 = 110_000; dia 60: 110_000 - 40_000 = 70_000; dia 61 ignorado.
    expect(result.upcomingUncoveredCents).toBe(40_000);
    expect(result.freeCents).toBe(70_000);
    expect(result.deficitCents).toBe(0);
    expect(result.bottleneckDate).toBe(day60);
    expect(result.bottleneckLabel).toBe('Borda dia 60');
    expect(result.curve60d[result.curve60d.length - 1]).toEqual({
      date: day60,
      balanceCents: 70_000,
    });
  });

  it('trata saldo operacional negativo de partida e valida parametros invalidos', () => {
    const negativeStart = calculateFreeToSpend({
      operationalTotalCents: -25_000,
      todayIsoDate: '2026-10-10',
      pendingExpenses: [],
      pendingIncomes: [],
    });

    expect(negativeStart.freeCents).toBe(0);
    expect(negativeStart.deficitCents).toBe(25_000);
    expect(negativeStart.bottleneckDate).toBe('2026-10-10');
    expect(negativeStart.bottleneckLabel).toBe('Saldo operacional negativo');

    expect(() =>
      calculateFreeToSpend({
        operationalTotalCents: 10_000,
        todayIsoDate: '2026-13-45',
        pendingExpenses: [],
        pendingIncomes: [],
      }),
    ).toThrow(AppError);

    expect(() =>
      calculateFreeToSpend({
        operationalTotalCents: 10_000,
        todayIsoDate: '2026-10-10',
        horizonDays: 0,
        pendingExpenses: [],
        pendingIncomes: [],
      }),
    ).toThrow(AppError);
  });
});
