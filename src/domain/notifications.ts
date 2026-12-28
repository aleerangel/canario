import type { NotificationAlertType } from './contracts/notifications';
import { diffDaysIsoDate, isValidIsoDate } from './date';
import { AppError } from './errors';

export const BUSINESS_DAYS_PER_YEAR = 252;

export const DEFAULT_NOTIFICATION_PREFERENCES = {
  upcomingExpenseEnabled: true,
  upcomingExpenseDays: 3,
  invoiceAlertsEnabled: true,
  invoiceDaysBefore: 3,
  fiadoAlertsEnabled: true,
  fiadoDaysBefore: 3,
  overdueIncomeEnabled: true,
  pushEnabled: false,
} as const;

/**
 * Gera chave deterministica diaria de deduplicacao para evitar alertas repetidos no mesmo dia (ADR-006).
 */
export function buildNotificationDedupKey(
  alertType: NotificationAlertType,
  entityId: string,
  referenceDateIso: string,
): string {
  if (!isValidIsoDate(referenceDateIso)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Data de referencia invalida para deduplicacao de notificacao.',
      stateMutated: false,
    });
  }
  const cleanEntity = entityId.trim();
  if (!cleanEntity) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Identificador de entidade obrigatorio para deduplicacao de notificacao.',
      stateMutated: false,
    });
  }
  return `${alertType}:${cleanEntity}:${referenceDateIso}`;
}

export type AlertWindowStatus = 'overdue' | 'due_today' | 'upcoming' | 'outside';

/**
 * Classifica um vencimento em relacao a data atual e a antecedencia configurada em dias.
 */
export function evaluateAlertWindow(
  targetDateIso: string,
  todayIsoDate: string,
  daysBefore: number,
): { status: AlertWindowStatus; daysUntil: number } {
  const daysUntil = diffDaysIsoDate(todayIsoDate, targetDateIso);
  if (daysUntil < 0) {
    return { status: 'overdue', daysUntil };
  }
  if (daysUntil === 0) {
    return { status: 'due_today', daysUntil: 0 };
  }
  if (daysUntil <= daysBefore) {
    return { status: 'upcoming', daysUntil };
  }
  return { status: 'outside', daysUntil };
}

/**
 * Converte data brasileira DD/MM/YYYY retornada pela API SGS do Banco Central em ISO YYYY-MM-DD.
 */
export function parseBcbBrazilianDate(brDate: string): string {
  const trimmed = brDate.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Formato de data retornado pelo BCB SGS e invalido.',
      stateMutated: false,
    });
  }

  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  if (!isValidIsoDate(iso)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Data retornada pelo BCB SGS e inexistente no calendario.',
      stateMutated: false,
    });
  }
  return iso;
}

/**
 * Converte a taxa CDI diaria (%) da serie 12 do BCB SGS para taxa anual equivalente em basis points (252 dias uteis).
 * Exemplo: "0.055131" (% ao dia) -> ((1 + 0.00055131)^252 - 1) * 10000 = 1490 bps (14,90% a.a.).
 */
export function convertDailyCdiPercentToAnnualBps(dailyPercentRaw: string | number): number {
  const numeric =
    typeof dailyPercentRaw === 'number'
      ? dailyPercentRaw
      : Number(dailyPercentRaw.trim().replace(',', '.'));

  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 5) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Valor de taxa CDI diaria fora da faixa esperada.',
      stateMutated: false,
    });
  }

  const dailyDecimal = numeric / 100;
  const annualDecimal = Math.pow(1 + dailyDecimal, BUSINESS_DAYS_PER_YEAR) - 1;
  return Math.round(annualDecimal * 10_000);
}
