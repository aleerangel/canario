import { describe, expect, it } from 'vitest';
import {
  addMonthsToIsoDate,
  addMonthsToYearMonth,
  diffDaysIsoDate,
  formatDateInSaoPaulo,
  getMonthBounds,
  getTodayInSaoPaulo,
  getYearMonthFromIsoDate,
  isOverdue,
  isValidIsoDate,
  isValidYearMonth,
  listRecentYearMonths,
  resolvePaidTimestamp,
} from '../../../src/domain/date';

describe('domain/date (BR-001)', () => {
  it('valida datas ISO e competencias YYYY-MM rejeitando datas inexistentes', () => {
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-01-32')).toBe(false);
    expect(isValidIsoDate('26-01-01')).toBe(false);

    expect(isValidYearMonth('2026-01')).toBe(true);
    expect(isValidYearMonth('2026-12')).toBe(true);
    expect(isValidYearMonth('2026-00')).toBe(false);
    expect(isValidYearMonth('2026-13')).toBe(false);
  });

  it('converte timestamps UTC para a data canonica em America/Sao_Paulo na virada de dia', () => {
    // 2026-03-01T01:30:00Z corresponde a 2026-02-28 22:30 BRT (ainda fevereiro em Sao Paulo)
    const lateNightBrt = new Date('2026-03-01T01:30:00.000Z');
    expect(formatDateInSaoPaulo(lateNightBrt)).toBe('2026-02-28');
    expect(getTodayInSaoPaulo(lateNightBrt)).toBe('2026-02-28');

    // 2026-03-01T03:00:00Z corresponde a 2026-03-01 00:00 BRT
    const midnightBrt = new Date('2026-03-01T03:00:00.000Z');
    expect(formatDateInSaoPaulo(midnightBrt)).toBe('2026-03-01');
  });

  it('calcula limites de mes, deslocamento mensal com clamp e diferenca exata de dias', () => {
    expect(getMonthBounds('2024-02')).toEqual({
      startDate: '2024-02-01',
      endDate: '2024-02-29',
    });
    expect(getMonthBounds('2026-02')).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28',
    });

    expect(addMonthsToIsoDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsToIsoDate('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonthsToYearMonth('2026-01', -1)).toBe('2025-12');
    expect(listRecentYearMonths('2026-03', 6)).toEqual([
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
    ]);

    expect(diffDaysIsoDate('2026-01-01', '2026-01-31')).toBe(30);
    expect(diffDaysIsoDate('2026-01-31', '2026-01-01')).toBe(-30);
    expect(getYearMonthFromIsoDate('2026-07-15')).toBe('2026-07');
  });

  it('determina atraso apenas para pending com due_date < hoje e resolve paid_at preservando paid_date BRT', () => {
    expect(isOverdue('2026-05-09', 'pending', '2026-05-10')).toBe(true);
    expect(isOverdue('2026-05-10', 'pending', '2026-05-10')).toBe(false);
    expect(isOverdue('2026-05-09', 'paid', '2026-05-10')).toBe(false);

    const now = new Date('2026-05-10T14:00:00.000Z');
    const sameDay = resolvePaidTimestamp('2026-05-10', now);
    expect(sameDay.paidDate).toBe('2026-05-10');
    expect(sameDay.paidAt.toISOString()).toBe(now.toISOString());

    const retro = resolvePaidTimestamp('2026-04-30', now);
    expect(retro.paidDate).toBe('2026-04-30');
    expect(formatDateInSaoPaulo(retro.paidAt)).toBe('2026-04-30');
  });
});
