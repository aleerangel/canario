import { z } from 'zod';
import { AppError } from './errors';

export const CANONICAL_TIMEZONE = 'America/Sao_Paulo' as const;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_REGEX = /^\d{4}-\d{2}$/;

const saoPauloDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CANONICAL_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }

  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function isValidYearMonth(value: string): boolean {
  if (!YEAR_MONTH_REGEX.test(value)) {
    return false;
  }

  const [, monthStr] = value.split('-');
  const month = Number(monthStr);
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, 'Data deve estar no formato YYYY-MM-DD valido.');

export const yearMonthSchema = z
  .string()
  .trim()
  .refine(isValidYearMonth, 'Competencia mensal deve estar no formato YYYY-MM valido.');

export function formatDateInSaoPaulo(date: Date): string {
  const parts = saoPauloDateFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new AppError({
      code: 'INTERNAL_ERROR',
      message: 'Falha ao formatar data no fuso America/Sao_Paulo.',
      stateMutated: false,
    });
  }

  return `${year}-${month}-${day}`;
}

export function getTodayInSaoPaulo(now: Date = new Date()): string {
  return formatDateInSaoPaulo(now);
}

export function getYearMonthFromIsoDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Data invalida para extracao de competencia mensal.',
      stateMutated: false,
    });
  }
  return isoDate.slice(0, 7);
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getMonthBounds(yearMonth: string): { startDate: string; endDate: string } {
  if (!isValidYearMonth(yearMonth)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Competencia mensal deve estar no formato YYYY-MM valido.',
      stateMutated: false,
    });
  }

  const [yearStr, monthStr] = yearMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = getDaysInMonth(year, month);

  return {
    startDate: `${yearStr}-${monthStr}-01`,
    endDate: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function diffDaysIsoDate(fromIsoDate: string, toIsoDate: string): number {
  if (!isValidIsoDate(fromIsoDate) || !isValidIsoDate(toIsoDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Datas invalidas para calculo de intervalo.',
      stateMutated: false,
    });
  }

  const [fy, fm, fd] = fromIsoDate.split('-').map(Number);
  const [ty, tm, td] = toIsoDate.split('-').map(Number);
  const fromUtc = Date.UTC(fy!, fm! - 1, fd!);
  const toUtc = Date.UTC(ty!, tm! - 1, td!);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  if (!isValidIsoDate(isoDate) || !Number.isInteger(deltaDays)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Parametros invalidos para deslocamento diario de data.',
      stateMutated: false,
    });
  }

  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const utcDate = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + deltaDays),
  );

  const year = String(utcDate.getUTCFullYear()).padStart(4, '0');
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addMonthsToIsoDate(isoDate: string, deltaMonths: number): string {
  if (!isValidIsoDate(isoDate) || !Number.isInteger(deltaMonths)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Parametros invalidos para deslocamento mensal de data.',
      stateMutated: false,
    });
  }

  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const baseYear = Number(yearStr);
  const baseMonthIndex = Number(monthStr) - 1;
  const baseDay = Number(dayStr);

  const totalMonths = baseYear * 12 + baseMonthIndex + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;
  const targetMonth = targetMonthIndex + 1;
  const maxDay = getDaysInMonth(targetYear, targetMonth);
  const clampedDay = Math.min(baseDay, maxDay);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function addMonthsToYearMonth(yearMonth: string, deltaMonths: number): string {
  if (!isValidYearMonth(yearMonth) || !Number.isInteger(deltaMonths)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Parametros invalidos para deslocamento de competencia mensal.',
      stateMutated: false,
    });
  }

  const [yearStr, monthStr] = yearMonth.split('-');
  const totalMonths = Number(yearStr) * 12 + (Number(monthStr) - 1) + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}`;
}

export function listRecentYearMonths(endYearMonth: string, count: number): string[] {
  if (!isValidYearMonth(endYearMonth) || !Number.isInteger(count) || count < 1) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Parametros invalidos para serie mensal.',
      stateMutated: false,
    });
  }

  const months: string[] = [];
  for (let offset = -(count - 1); offset <= 0; offset += 1) {
    months.push(addMonthsToYearMonth(endYearMonth, offset));
  }
  return months;
}

export function isOverdue(
  dueDate: string,
  status: 'pending' | 'paid',
  todayIsoDate: string,
): boolean {
  return status === 'pending' && dueDate < todayIsoDate;
}

export function resolvePaidTimestamp(
  paidDate: string,
  referenceNow: Date = new Date(),
): { paidAt: Date; paidDate: string } {
  if (!isValidIsoDate(paidDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Data efetiva de pagamento invalida.',
      stateMutated: false,
    });
  }

  const todayInSaoPaulo = formatDateInSaoPaulo(referenceNow);
  if (paidDate === todayInSaoPaulo) {
    return { paidAt: referenceNow, paidDate };
  }

  // 15:00 UTC corresponde a 12:00 BRT (-03:00), preservando sempre o mesmo dia em America/Sao_Paulo.
  return {
    paidAt: new Date(`${paidDate}T15:00:00.000Z`),
    paidDate,
  };
}
