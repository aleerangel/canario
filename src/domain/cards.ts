import { addMonthsToYearMonth, getDaysInMonth, isValidIsoDate, isValidYearMonth } from './date';
import { AppError } from './errors';
import { calculateCoverageStatus, type CoverageStatus } from './ledger';
import { assertNonNegativeCents, assertPositiveCents } from './money';

export const INVOICE_STATUSES = ['open', 'closed', 'partially_paid', 'paid'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_PAYMENT_TYPES = ['full', 'specific_items', 'generic_partial'] as const;
export type InvoicePaymentType = (typeof INVOICE_PAYMENT_TYPES)[number];

export const CARD_VISUAL_THEMES = [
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
] as const;
export type CardVisualTheme = (typeof CARD_VISUAL_THEMES)[number];

export const CARD_VISUAL_THEME_LABELS: Record<CardVisualTheme, string> = {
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
};

const CARD_VISUAL_THEME_SET: ReadonlySet<string> = new Set(CARD_VISUAL_THEMES);

interface CardThemeRule {
  theme: CardVisualTheme;
  patterns: readonly string[];
}

const CARD_THEME_PRIORITY_1_RULES: readonly CardThemeRule[] = [
  {
    theme: 'purple',
    patterns: ['nubank', 'roxinho', 'ultravioleta', 'nu'],
  },
  {
    theme: 'navy',
    patterns: [
      'personnalite',
      'btg',
      'pactual',
      'safra',
      'latam',
      'amex',
      'american express',
      'azul itau',
      'tudoazul',
    ],
  },
  {
    theme: 'gold',
    patterns: ['banco do brasil', 'ourocard', 'bb', 'will', 'willbank', 'will bank'],
  },
  {
    theme: 'orange',
    patterns: ['itau', 'itaucard', 'magalu', 'banco inter', 'inter'],
  },
  {
    theme: 'red',
    patterns: ['bradesco', 'santander', 'sx', 'renner', 'claro pay'],
  },
  {
    theme: 'blue',
    patterns: [
      'caixa',
      'mercado pago',
      'mercadopago',
      'digio',
      'banrisul',
      'banco pan',
      'pan',
      'trigg',
      'smiles',
    ],
  },
  {
    theme: 'green',
    patterns: [
      'picpay',
      'sicredi',
      'sicoob',
      'next',
      'stone',
      'pagbank',
      'pagseguro',
      'original',
      'wise',
    ],
  },
  {
    theme: 'teal',
    patterns: ['neon', 'nomad', 'porto', 'porto bank', 'porto seguro', 'cora', 'infinitepay'],
  },
  {
    theme: 'obsidian',
    patterns: ['c6', 'xp', 'rico', 'avenue', 'apple card'],
  },
  {
    theme: 'graphite',
    patterns: ['credicard', 'hipercard', 'samsung'],
  },
];

const CARD_THEME_PRIORITY_2_RULES: readonly CardThemeRule[] = [
  {
    theme: 'obsidian',
    patterns: ['black', 'carbon', 'infinite', 'obsidian', 'obsidiana', 'preto'],
  },
  {
    theme: 'gold',
    patterns: ['gold', 'ouro', 'dourado', 'nanquim'],
  },
  {
    theme: 'graphite',
    patterns: ['platinum', 'prata', 'silver', 'titanio', 'titanium', 'grafite'],
  },
  {
    theme: 'purple',
    patterns: ['roxo', 'purple'],
  },
  {
    theme: 'orange',
    patterns: ['laranja', 'orange'],
  },
  {
    theme: 'red',
    patterns: ['vermelho', 'red'],
  },
  {
    theme: 'blue',
    patterns: ['azul', 'blue'],
  },
  {
    theme: 'green',
    patterns: ['verde', 'green'],
  },
];

function normalizeCardNameForTheme(cardName: string): string {
  return cardName
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchesCardThemeRules(
  paddedName: string,
  rules: readonly CardThemeRule[],
): CardVisualTheme | null {
  for (const rule of rules) {
    for (const pattern of rule.patterns) {
      if (paddedName.includes(` ${pattern} `)) {
        return rule.theme;
      }
    }
  }
  return null;
}

export function isCardVisualTheme(value: unknown): value is CardVisualTheme {
  return typeof value === 'string' && CARD_VISUAL_THEME_SET.has(value);
}

/**
 * Infere deterministicamente o tema visual dark-first de um cartao a partir do nome (CR-012 / DS-TOK-008).
 * Usa fronteira de palavra/token para evitar falsos positivos em substrings (ex.: "nu" em "anual").
 */
export function inferCardVisualTheme(cardName: string): CardVisualTheme {
  const normalized = normalizeCardNameForTheme(cardName);
  if (normalized.length === 0) {
    return 'obsidian';
  }

  const padded = ` ${normalized} `;
  return (
    matchesCardThemeRules(padded, CARD_THEME_PRIORITY_1_RULES) ??
    matchesCardThemeRules(padded, CARD_THEME_PRIORITY_2_RULES) ??
    'obsidian'
  );
}

/**
 * Resolve o tema visual efetivo de um cartao: respeita override manual valido ou infere pelo nome.
 */
export function resolveCardVisualTheme(
  cardName: string,
  visualTheme?: CardVisualTheme | null,
): CardVisualTheme {
  if (isCardVisualTheme(visualTheme)) {
    return visualTheme;
  }
  return inferCardVisualTheme(cardName);
}

export interface InvoiceCycleDates {
  billingMonth: string; // YYYY-MM (mes do vencimento)
  closingDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function clampCardDayInYearMonth(yearMonth: string, day: number): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const maxDay = getDaysInMonth(Number(yearStr), Number(monthStr));
  return `${yearMonth}-${pad2(Math.min(day, maxDay))}`;
}

export function assertValidCardDay(day: number, fieldName: string): number {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: `${fieldName} deve ser um dia inteiro entre 1 e 31.`,
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Deve ser um inteiro entre 1 e 31.'],
        },
      },
    });
  }
  return day;
}

/**
 * Constroi as datas canonicas de fechamento e vencimento para uma competencia (YYYY-MM).
 * Convencao brasileira:
 * - billingMonth e sempre o mes de vencimento (dueDate = YYYY-MM-DD).
 * - Se dueDay > closingDay, fechamento e vencimento ocorrem no mesmo mes.
 * - Se dueDay <= closingDay, fechamento ocorre no mes anterior ao vencimento.
 * - Dias 29..31 sofrem clamp automatico ao ultimo dia valido do mes (ex.: fev 28/29, abr 30).
 */
export function buildInvoiceCycleDates(
  billingMonth: string,
  closingDay: number,
  dueDay: number,
): InvoiceCycleDates {
  if (!isValidYearMonth(billingMonth)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Competencia da fatura deve estar no formato YYYY-MM valido.',
      stateMutated: false,
    });
  }

  const validClosingDay = assertValidCardDay(closingDay, 'closingDay');
  const validDueDay = assertValidCardDay(dueDay, 'dueDay');

  const dueDate = clampCardDayInYearMonth(billingMonth, validDueDay);
  const closingMonth =
    validDueDay > validClosingDay ? billingMonth : addMonthsToYearMonth(billingMonth, -1);
  const closingDate = clampCardDayInYearMonth(closingMonth, validClosingDay);

  return {
    billingMonth,
    closingDate,
    dueDate,
  };
}

/**
 * Determina o ciclo de fatura (billingMonth, closingDate, dueDate) de uma compra
 * segundo closingDay e dueDay do cartao (BR-008):
 * - Compras antes do dia efetivo de fechamento no mes (com clamp em meses curtos) entram na fatura que fecha no proprio mes.
 * - Compras no dia efetivo de fechamento ou depois entram na fatura do proximo fechamento.
 */
export function resolveInvoiceCycleForPurchaseDate(
  purchaseDate: string,
  closingDay: number,
  dueDay: number,
): InvoiceCycleDates {
  if (!isValidIsoDate(purchaseDate)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Data da compra invalida. Use o formato YYYY-MM-DD.',
      stateMutated: false,
    });
  }

  const validClosingDay = assertValidCardDay(closingDay, 'closingDay');
  const validDueDay = assertValidCardDay(dueDay, 'dueDay');

  const purchaseMonth = purchaseDate.slice(0, 7);
  const purchaseYear = Number(purchaseDate.slice(0, 4));
  const purchaseMonthNum = Number(purchaseDate.slice(5, 7));
  const purchaseDay = Number(purchaseDate.slice(8, 10));
  const effectiveClosingDay = Math.min(
    validClosingDay,
    getDaysInMonth(purchaseYear, purchaseMonthNum),
  );

  const closingMonth =
    purchaseDay < effectiveClosingDay ? purchaseMonth : addMonthsToYearMonth(purchaseMonth, 1);

  const billingMonth =
    validDueDay > validClosingDay ? closingMonth : addMonthsToYearMonth(closingMonth, 1);

  return buildInvoiceCycleDates(billingMonth, validClosingDay, validDueDay);
}

/**
 * Calcula os ciclos consecutivos de fatura para uma compra a vista ou parcelada (1..N).
 */
export function resolveInstallmentInvoiceCycles(
  purchaseDate: string,
  closingDay: number,
  dueDay: number,
  installmentTotal: number,
): InvoiceCycleDates[] {
  if (!Number.isInteger(installmentTotal) || installmentTotal < 1 || installmentTotal > 60) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Quantidade de parcelas no cartao deve ser um inteiro entre 1 e 60.',
      stateMutated: false,
    });
  }

  const firstCycle = resolveInvoiceCycleForPurchaseDate(purchaseDate, closingDay, dueDay);
  const cycles: InvoiceCycleDates[] = [firstCycle];

  for (let idx = 1; idx < installmentTotal; idx += 1) {
    const nextBillingMonth = addMonthsToYearMonth(firstCycle.billingMonth, idx);
    cycles.push(buildInvoiceCycleDates(nextBillingMonth, closingDay, dueDay));
  }

  return cycles;
}

export interface InvoiceItemAmount {
  kind: 'expense' | 'refund';
  amountCents: number;
}

export interface InvoicePaymentAmount {
  amountCents: number;
}

export interface InvoiceFinancials {
  grossExpensesCents: number;
  refundsCents: number;
  signedNetTotalCents: number;
  netTotalCents: number;
  paidTotalCents: number;
  remainingCents: number;
  reservedCents: number;
  uncoveredCents: number;
  coverageStatus: CoverageStatus;
  status: InvoiceStatus;
}

export function deriveInvoiceStatus(input: {
  netTotalCents: number;
  paidTotalCents: number;
  closingDate: string;
  todayIsoDate: string;
  hasItems?: boolean;
}): InvoiceStatus {
  const netTotal = assertNonNegativeCents(input.netTotalCents, 'netTotalCents');
  const paidTotal = assertNonNegativeCents(input.paidTotalCents, 'paidTotalCents');
  const remaining = Math.max(0, netTotal - paidTotal);

  if ((netTotal > 0 || paidTotal > 0) && remaining === 0) {
    return 'paid';
  }
  if (paidTotal > 0 && remaining > 0) {
    return 'partially_paid';
  }
  if (input.todayIsoDate >= input.closingDate && (netTotal > 0 || input.hasItems)) {
    return 'closed';
  }
  return 'open';
}

/**
 * Calcula totais liquidos, saldo em aberto, cobertura de reserva e status canonico da fatura (BR-004, BR-008).
 * - Estornos (refund) abatem imediatamente o total liquido da fatura.
 * - Pagamentos (full, specific_items, generic_partial) somam-se em paidTotalCents sem duplicidade.
 */
export function calculateInvoiceFinancials(input: {
  items: readonly InvoiceItemAmount[];
  payments: readonly InvoicePaymentAmount[];
  reservedCents: number;
  closingDate: string;
  todayIsoDate: string;
}): InvoiceFinancials {
  let grossExpensesCents = 0;
  let refundsCents = 0;

  for (const item of input.items) {
    const cents = assertPositiveCents(item.amountCents, 'item.amountCents');
    if (item.kind === 'expense') {
      grossExpensesCents += cents;
    } else {
      refundsCents += cents;
    }
  }

  let paidTotalCents = 0;
  for (const payment of input.payments) {
    paidTotalCents += assertPositiveCents(payment.amountCents, 'payment.amountCents');
  }

  const signedNetTotalCents = grossExpensesCents - refundsCents;
  const netTotalCents = Math.max(0, signedNetTotalCents);
  const remainingCents = Math.max(0, netTotalCents - paidTotalCents);
  const reservedCents = assertNonNegativeCents(input.reservedCents, 'reservedCents');
  const effectiveReservedCents = Math.min(reservedCents, remainingCents);
  const uncoveredCents = Math.max(0, remainingCents - effectiveReservedCents);
  const coverageStatus: CoverageStatus =
    remainingCents > 0 ? calculateCoverageStatus(remainingCents, effectiveReservedCents) : 'unreserved';

  const status = deriveInvoiceStatus({
    netTotalCents,
    paidTotalCents,
    closingDate: input.closingDate,
    todayIsoDate: input.todayIsoDate,
    hasItems: input.items.length > 0,
  });

  return {
    grossExpensesCents,
    refundsCents,
    signedNetTotalCents,
    netTotalCents,
    paidTotalCents,
    remainingCents,
    reservedCents: effectiveReservedCents,
    uncoveredCents,
    coverageStatus,
    status,
  };
}

export function calculateCardLimitSummary(
  limitCents: number,
  openInvoiceRemainingCents: readonly number[],
): { limitCents: number; usedLimitCents: number; availableLimitCents: number } {
  const validLimit = assertNonNegativeCents(limitCents, 'limitCents');
  let usedLimitCents = 0;
  for (const remaining of openInvoiceRemainingCents) {
    usedLimitCents += assertNonNegativeCents(remaining, 'remainingCents');
  }
  return {
    limitCents: validLimit,
    usedLimitCents,
    availableLimitCents: validLimit - usedLimitCents,
  };
}

export interface SortableWalletCard {
  name: string;
  dueDate: string;
  currentInvoiceCents: number;
}

/**
 * Ordenacao canonica da Wallet de Cartoes (BR-013):
 * Cartoes com fatura em aberto/fechada nao quitada aparecem primeiro, ordenados de forma crescente
 * pela data de vencimento da proxima fatura; cartoes zerados seguem ordenados por vencimento e nome.
 */
export function sortWalletCardsByNextDue<T extends SortableWalletCard>(cards: readonly T[]): T[] {
  return [...cards].sort((a, b) => {
    const aHasOpen = a.currentInvoiceCents > 0 ? 0 : 1;
    const bHasOpen = b.currentInvoiceCents > 0 ? 0 : 1;
    if (aHasOpen !== bHasOpen) {
      return aHasOpen - bHasOpen;
    }
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}
