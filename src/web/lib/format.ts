import { getTodayInSaoPaulo } from '@domain/date';
import type { AccountRole, CoverageStatus } from '@domain/ledger';

const SHORT_MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

const LONG_MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export function formatYearMonthShort(yearMonth: string): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const monthIdx = Number(monthStr) - 1;
  const label = SHORT_MONTHS_PT[monthIdx] ?? monthStr ?? '';
  return `${label} ${yearStr ?? ''}`.trim();
}

export function formatYearMonthSlash(yearMonth: string): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const monthIdx = Number(monthStr) - 1;
  const label = SHORT_MONTHS_PT[monthIdx] ?? monthStr ?? '';
  return yearStr ? `${label}/${yearStr}` : label;
}

export function formatYearMonthLong(yearMonth: string): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const monthIdx = Number(monthStr) - 1;
  const label = LONG_MONTHS_PT[monthIdx] ?? monthStr ?? '';
  return `${label} de ${yearStr ?? ''}`.trim();
}

export function formatMonthAbbrev(yearMonth: string): string {
  const [, monthStr] = yearMonth.split('-');
  const monthIdx = Number(monthStr) - 1;
  return SHORT_MONTHS_PT[monthIdx] ?? monthStr ?? '';
}

export function formatIsoDateShort(isoDate: string): string {
  const [, monthStr, dayStr] = isoDate.split('-');
  const monthIdx = Number(monthStr) - 1;
  const monthLabel = SHORT_MONTHS_PT[monthIdx] ?? monthStr ?? '';
  return `${dayStr ?? ''}/${monthLabel}`;
}

export function formatIsoDateBR(isoDate: string): string {
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  if (!yearStr || !monthStr || !dayStr) {
    return isoDate;
  }
  return `${dayStr}/${monthStr}/${yearStr}`;
}

export function formatRelativeDateGroup(
  isoDate: string,
  todayIso: string = getTodayInSaoPaulo(),
): string {
  const short = formatIsoDateShort(isoDate);
  if (isoDate === todayIso) {
    return `Hoje · ${short}`;
  }

  const [ty, tm, td] = todayIso.split('-').map(Number);
  if (ty && tm && td) {
    const yesterday = new Date(Date.UTC(ty, tm - 1, td - 1));
    const yStr = `${String(yesterday.getUTCFullYear()).padStart(4, '0')}-${String(
      yesterday.getUTCMonth() + 1,
    ).padStart(2, '0')}-${String(yesterday.getUTCDate()).padStart(2, '0')}`;
    if (isoDate === yStr) {
      return `Ontem · ${short}`;
    }
  }

  return short;
}

export function formatBpsPercent(bps: number, decimals = 2): string {
  const percent = bps / 100;
  return `${percent.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function formatSignedBpsPercent(bps: number, decimals = 1): string {
  const prefix = bps > 0 ? '+' : '';
  return `${prefix}${formatBpsPercent(bps, decimals)}`;
}

export function formatCdiPercent(cdiPercentBps: number): string {
  const pct = cdiPercentBps / 100;
  const hasDecimals = Math.abs(pct - Math.round(pct)) > 0.001;
  return `${pct.toLocaleString('pt-BR', {
    minimumFractionDigits: hasDecimals ? 1 : 0,
    maximumFractionDigits: 2,
  })}% CDI`;
}

export function formatMonthsCoverage(months: number): string {
  const formatted = months.toLocaleString('pt-BR', {
    minimumFractionDigits: Number.isInteger(months) ? 0 : 1,
    maximumFractionDigits: 1,
  });
  return months === 1 ? `${formatted} mês` : `${formatted} meses`;
}

export function formatWalletAccountDisplayName(
  accountName: string,
  accountRole: AccountRole,
): string {
  const trimmed = accountName.trim();
  if (accountRole === 'bills_pocket' && trimmed.toLocaleLowerCase('pt-BR') === 'contas') {
    return 'Caixinha de Contas';
  }
  return trimmed || accountName;
}

export function getCurrentYearMonth(): string {
  return getTodayInSaoPaulo().slice(0, 7);
}

export interface PartialReservationMetrics {
  reservedCents: number;
  uncoveredCents: number;
  percent: number;
}

export function getPartialReservationMetrics(params: {
  totalCents: number;
  reservedCents: number;
  uncoveredCents?: number | null;
  coverageStatus?: CoverageStatus | null;
}): PartialReservationMetrics {
  const safeTotal = Math.max(0, Math.trunc(params.totalCents));
  const reservedCents = Math.min(Math.max(0, Math.trunc(params.reservedCents)), safeTotal);
  const uncoveredCents =
    params.uncoveredCents !== undefined && params.uncoveredCents !== null
      ? Math.max(0, Math.trunc(params.uncoveredCents))
      : Math.max(0, safeTotal - reservedCents);

  const isPartial =
    params.coverageStatus === 'partially_reserved' ||
    (params.coverageStatus === undefined && reservedCents > 0 && uncoveredCents > 0);

  let percent: number;
  if (safeTotal <= 0) {
    percent = 0;
  } else if (isPartial) {
    percent = Math.min(
      99,
      Math.max(1, Math.round((reservedCents / Math.max(1, safeTotal)) * 100)),
    );
  } else if (reservedCents >= safeTotal) {
    percent = 100;
  } else if (reservedCents <= 0) {
    percent = 0;
  } else {
    percent = Math.min(
      99,
      Math.max(1, Math.round((reservedCents / Math.max(1, safeTotal)) * 100)),
    );
  }

  return {
    reservedCents,
    uncoveredCents,
    percent,
  };
}
