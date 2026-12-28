import { describe, expect, it } from 'vitest';
import {
  createPushSubscriptionSchema,
  deletePushSubscriptionSchema,
  listNotificationsQuerySchema,
  updateNotificationPreferencesSchema,
} from '../../../src/domain/contracts/notifications';
import { wrappedQuerySchema } from '../../../src/domain/contracts/wrapped';
import { formatCentsToBrl } from '../../../src/domain/money';
import {
  buildNotificationDedupKey,
  convertDailyCdiPercentToAnnualBps,
  evaluateAlertWindow,
  parseBcbBrazilianDate,
} from '../../../src/domain/notifications';

describe('domain/notifications & contracts (MOD-008 / Wrapped)', () => {
  it('gera chave deterministica diaria de deduplicacao e rejeita data/entidade invalida', () => {
    expect(buildNotificationDedupKey('upcoming_expense', 'tx-123', '2026-12-28')).toBe(
      'upcoming_expense:tx-123:2026-12-28',
    );
    expect(() => buildNotificationDedupKey('invoice_due', 'inv-1', '2026-13-40')).toThrow();
    expect(() => buildNotificationDedupKey('invoice_due', '   ', '2026-12-28')).toThrow();
  });

  it('avalia corretamente janela de alerta (overdue, due_today, upcoming, outside)', () => {
    expect(evaluateAlertWindow('2026-12-26', '2026-12-28', 3)).toEqual({
      status: 'overdue',
      daysUntil: -2,
    });
    expect(evaluateAlertWindow('2026-12-28', '2026-12-28', 3)).toEqual({
      status: 'due_today',
      daysUntil: 0,
    });
    expect(evaluateAlertWindow('2026-12-31', '2026-12-28', 3)).toEqual({
      status: 'upcoming',
      daysUntil: 3,
    });
    expect(evaluateAlertWindow('2027-01-01', '2026-12-28', 3)).toEqual({
      status: 'outside',
      daysUntil: 4,
    });
  });

  it('converte data brasileira DD/MM/YYYY do BCB SGS e rejeita datas invalidas', () => {
    expect(parseBcbBrazilianDate('26/12/2026')).toBe('2026-12-26');
    expect(() => parseBcbBrazilianDate('2026-12-26')).toThrow();
    expect(() => parseBcbBrazilianDate('31/02/2026')).toThrow();
  });

  it('converte taxa CDI diaria (%) da serie 12 do BCB para taxa anual em basis points (252 dias uteis)', () => {
    // 0.055131% ao dia -> ~14.90% a.a. -> 1490 bps
    expect(convertDailyCdiPercentToAnnualBps('0.055131')).toBe(1490);
    // 0.043739% ao dia -> ~11.65% a.a. -> 1165 bps
    expect(convertDailyCdiPercentToAnnualBps('0,043739')).toBe(1165);
    expect(convertDailyCdiPercentToAnnualBps(0)).toBe(0);
    expect(() => convertDailyCdiPercentToAnnualBps('-0.01')).toThrow();
    expect(() => convertDailyCdiPercentToAnnualBps('invalid')).toThrow();
  });

  it('formata centavos inteiros em BRL sem ponto flutuante', () => {
    expect(formatCentsToBrl(0)).toBe('R$ 0,00');
    expect(formatCentsToBrl(5)).toBe('R$ 0,05');
    expect(formatCentsToBrl(125090)).toBe('R$ 1.250,90');
    expect(formatCentsToBrl(-1000000)).toBe('-R$ 10.000,00');
  });

  it('valida contratos Zod de notificacoes, push e wrapped', () => {
    expect(wrappedQuerySchema.parse({ month: '2026-12' })).toEqual({ month: '2026-12' });
    expect(() => wrappedQuerySchema.parse({ month: '2026-13' })).toThrow();

    expect(listNotificationsQuerySchema.parse({ unreadOnly: 'true', limit: '20' })).toEqual({
      unreadOnly: true,
      limit: 20,
    });

    expect(
      updateNotificationPreferencesSchema.parse({
        upcomingExpenseDays: 5,
        pushEnabled: true,
        expectedVersion: 1,
      }),
    ).toMatchObject({ upcomingExpenseDays: 5, pushEnabled: true, expectedVersion: 1 });

    expect(() =>
      updateNotificationPreferencesSchema.parse({
        upcomingExpenseDays: 31,
        expectedVersion: 1,
      }),
    ).toThrow();

    expect(
      createPushSubscriptionSchema.parse({
        endpoint: 'https://web.push.apple.com/QHx-test-endpoint',
        keys: {
          p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
          auth: '8eIP_2k1n9X9d3h2mK8qQw',
        },
      }),
    ).toBeTruthy();

    expect(() =>
      createPushSubscriptionSchema.parse({
        endpoint: 'http://insecure.push.local/sub',
        keys: { p256dh: '12345678901234567890', auth: '1234567890' },
      }),
    ).toThrow();

    expect(
      deletePushSubscriptionSchema.parse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      }),
    ).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc' });
  });
});
