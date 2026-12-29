import { buildInvoiceCycleDates, deriveInvoiceStatus } from '../../domain/cards';
import type { CatalogItemType, SalePaymentMode, SaleStatus } from '../../domain/commercial';
import { formatDateInSaoPaulo, getTodayInSaoPaulo, isValidIsoDate } from '../../domain/date';
import {
  isYieldSupportedRole,
  type AccountRole,
  type CategoryType,
  type TransactionDirection,
  type TransactionKind,
  type TransactionScope,
} from '../../domain/ledger';
import type { RecurrenceFrequency, RecurrenceKind } from '../../domain/planning';
import type {
  BuildMigrationPlanOptions,
  LegacyAccount,
  LegacyAuthUser,
  LegacyBackupData,
  LegacyTransaction,
  MigrationPlan,
  PlannedAccount,
  PlannedCatalogItem,
  PlannedCategory,
  PlannedClient,
  PlannedCreditCard,
  PlannedInvoice,
  PlannedInvoicePayment,
  PlannedNotificationPreferences,
  PlannedRecurrence,
  PlannedSale,
  PlannedSaleAmortization,
  PlannedSaleItem,
  PlannedTransaction,
} from './types';
import { uuidv5 } from './uuidv5';

export function toCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') {
    return 0;
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    throw new Error(`Valor monetario invalido no backup legado: ${String(value)}`);
  }
  return Math.round(numeric * 100);
}

export function parseTimestamp(value: string | null | undefined, fallback: Date = new Date()): Date {
  if (!value) {
    return fallback;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return fallback;
  }
  return parsed;
}

export function toSaoPauloIsoDate(value: string): string {
  const trimmed = value.trim();
  if (isValidIsoDate(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Data/timestamp invalido no backup legado: ${value}`);
  }
  return formatDateInSaoPaulo(parsed);
}

export function mapAccountRole(account: LegacyAccount): AccountRole {
  const raw = (account.account_role ?? account.role ?? '').trim().toLowerCase();
  switch (raw) {
    case 'operational':
      return 'operational';
    case 'pocket_bills':
    case 'bills_pocket':
      return 'bills_pocket';
    case 'pocket_goal':
    case 'goal_pocket':
      return 'goal_pocket';
    case 'emergency_reserve':
      return 'emergency_reserve';
    default:
      return account.is_emergency_reserve ? 'emergency_reserve' : 'operational';
  }
}

export function cleanLegacyNotes(notes: string | null | undefined): string | null {
  if (!notes) {
    return null;
  }
  const trimmed = notes.trim();
  if (!trimmed) {
    return null;
  }

  // Notas inteiramente tecnicas geradas pelo legado
  if (
    /^\[Transfer[eê]ncia\]/i.test(trimmed) ||
    /^\[Ajuste de Saldo\]/i.test(trimmed) ||
    /^\[Rendimento\]/i.test(trimmed)
  ) {
    return null;
  }

  const cleaned = trimmed
    .replace(/\[PAGAMENTO_ADIANTADO\]/gi, '')
    .replace(/\[ADVANCE_PARTIAL_PAYMENT:\{[^}]*\}\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.length > 0 ? cleaned : null;
}

export function classifyLegacyTransaction(tx: LegacyTransaction): {
  kind: TransactionKind;
  direction: TransactionDirection;
  clearCategory: boolean;
} {
  const trimmedNotes = (tx.notes ?? '').trim();
  const isIncome = tx.type === 'income';

  if (/^\[Transfer[eê]ncia\]/i.test(trimmedNotes)) {
    return {
      kind: 'transfer',
      direction: isIncome ? 'in' : 'out',
      clearCategory: true,
    };
  }

  if (/^\[Ajuste de Saldo\]/i.test(trimmedNotes)) {
    return {
      kind: 'balance_adjustment',
      direction: isIncome ? 'in' : 'out',
      clearCategory: true,
    };
  }

  if (/^\[Rendimento\]/i.test(trimmedNotes)) {
    return {
      kind: 'yield',
      direction: 'in',
      clearCategory: true,
    };
  }

  if (isIncome) {
    return {
      kind: 'income',
      direction: 'in',
      clearCategory: false,
    };
  }

  return {
    kind: 'expense',
    direction: 'out',
    clearCategory: false,
  };
}

function normalizeScope(scope: string | null | undefined): TransactionScope {
  return scope === 'business' ? 'business' : 'personal';
}

function normalizeCategoryType(type: string): CategoryType {
  if (type === 'income' || type === 'expense' || type === 'both') {
    return type;
  }
  return 'expense';
}

function normalizeRecurrenceKind(type: string): RecurrenceKind {
  return type === 'income' ? 'income' : 'expense';
}

function normalizeRecurrenceFrequency(frequency: string | null | undefined): RecurrenceFrequency {
  if (frequency === 'yearly') {
    return 'yearly';
  }
  return 'monthly';
}

function normalizeCatalogItemType(type: string | null | undefined): CatalogItemType {
  return type === 'product' ? 'product' : 'service';
}

function normalizeSaleStatus(status: string): SaleStatus {
  if (status === 'paid') {
    return 'paid';
  }
  if (status === 'partial' || status === 'partially_paid') {
    return 'partially_paid';
  }
  return 'pending';
}

function resolveUserDisplayName(authUser: LegacyAuthUser, email: string): string {
  const meta = authUser.user_metadata ?? authUser.raw_user_meta_data ?? {};
  const fullName =
    (typeof authUser.name === 'string' && authUser.name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim());
  if (fullName) {
    return fullName;
  }
  return email.split('@')[0] || 'Titular';
}

function resolveMaxNotifyDays(value: number[] | number | null | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(30, Math.max(0, Math.round(value)));
  }
  if (Array.isArray(value) && value.length > 0) {
    const valid = value.filter((n) => typeof n === 'number' && Number.isFinite(n));
    if (valid.length > 0) {
      return Math.min(30, Math.max(0, Math.round(Math.max(...valid))));
    }
  }
  return 3;
}

function pairLegacyTransfers(
  transfers: Array<{ tx: LegacyTransaction; direction: TransactionDirection; amountCents: number }>,
): Map<string, string> {
  const outs = transfers
    .filter((t) => t.direction === 'out')
    .sort(
      (a, b) =>
        a.tx.due_date.localeCompare(b.tx.due_date) ||
        a.amountCents - b.amountCents ||
        a.tx.id.localeCompare(b.tx.id),
    );
  const ins = transfers
    .filter((t) => t.direction === 'in')
    .sort(
      (a, b) =>
        a.tx.due_date.localeCompare(b.tx.due_date) ||
        a.amountCents - b.amountCents ||
        a.tx.id.localeCompare(b.tx.id),
    );

  const usedInIds = new Set<string>();
  const groupByTxId = new Map<string, string>();

  for (const outItem of outs) {
    const candidates = ins.filter(
      (inItem) =>
        !usedInIds.has(inItem.tx.id) &&
        inItem.amountCents === outItem.amountCents &&
        inItem.tx.due_date === outItem.tx.due_date &&
        inItem.tx.account_id !== outItem.tx.account_id,
    );

    const exactNoteMatch = candidates.find(
      (c) => (c.tx.notes ?? '').trim() === (outItem.tx.notes ?? '').trim(),
    );
    const chosen = exactNoteMatch ?? candidates[0];

    if (!chosen) {
      throw new Error(
        `Transferencia orfa detectada (saida ${outItem.tx.id.slice(0, 8)} em ${outItem.tx.due_date}, ${outItem.amountCents} centavos). Abortando ETL.`,
      );
    }

    usedInIds.add(chosen.tx.id);
    const sortedPair = [outItem.tx.id, chosen.tx.id].sort();
    const transferGroupId = uuidv5(`transfer_group:${sortedPair.join(':')}`);
    groupByTxId.set(outItem.tx.id, transferGroupId);
    groupByTxId.set(chosen.tx.id, transferGroupId);
  }

  if (usedInIds.size !== ins.length) {
    const orphanIn = ins.find((i) => !usedInIds.has(i.tx.id));
    throw new Error(
      `Transferencia orfa detectada (entrada ${orphanIn?.tx.id.slice(0, 8)}). Abortando ETL.`,
    );
  }

  return groupByTxId;
}

export function buildMigrationPlan(
  backup: LegacyBackupData,
  targetEmail: string,
  optionsOrReferenceDate: string | BuildMigrationPlanOptions = {},
): MigrationPlan {
  const options: BuildMigrationPlanOptions =
    typeof optionsOrReferenceDate === 'string'
      ? { referenceDate: optionsOrReferenceDate }
      : optionsOrReferenceDate;
  const referenceDate = options.referenceDate ?? getTodayInSaoPaulo();
  const normalizedEmail = targetEmail.trim().toLowerCase();

  let matchedAuthUser: LegacyAuthUser | undefined;
  let legacyUserId: string;

  if (options.legacyUserId) {
    legacyUserId = options.legacyUserId.trim();
    matchedAuthUser = backup.authUsers.find((u) => u.id === legacyUserId);
  } else {
    matchedAuthUser = backup.authUsers.find(
      (u) => u.email.trim().toLowerCase() === normalizedEmail,
    );
    if (!matchedAuthUser) {
      throw new Error(
        `Titular nao encontrado em auth_users.json para o e-mail configurado. Total de usuarios no backup: ${backup.authUsers.length}.`,
      );
    }
    legacyUserId = matchedAuthUser.id;
  }

  const distinctOtherUsers = new Set(
    backup.authUsers.filter((u) => u.id !== legacyUserId).map((u) => u.id),
  );
  const discardedUsersCount = distinctOtherUsers.size;

  // Isolamento estrito pelo legacyUserId
  const userProfiles = backup.businessProfiles.filter((r) => r.user_id === legacyUserId);
  const userNotifPrefs = backup.notificationPreferences.filter((r) => r.user_id === legacyUserId);
  const userAccounts = backup.accounts.filter((r) => r.user_id === legacyUserId);
  const userCards = backup.creditCards.filter((r) => r.user_id === legacyUserId);
  const userCategories = backup.categories.filter((r) => r.user_id === legacyUserId);
  const userRecurrences = backup.recurrences.filter((r) => r.user_id === legacyUserId);
  const userProducts = backup.products.filter((r) => r.user_id === legacyUserId);
  const userClients = backup.clients.filter((r) => r.user_id === legacyUserId);
  const userSales = backup.sales.filter((r) => r.user_id === legacyUserId);
  const userSaleIds = new Set(userSales.map((s) => s.id));
  const userSaleItems = backup.saleItems.filter((item) => userSaleIds.has(item.sale_id));
  const userAmortizations = backup.saleAmortizations.filter((r) => r.user_id === legacyUserId);
  const userTransactions = backup.transactions.filter((r) => r.user_id === legacyUserId);

  const profile = userProfiles[0];
  const plannedUser = {
    legacyUserId,
    email: normalizedEmail,
    name: matchedAuthUser
      ? resolveUserDisplayName(matchedAuthUser, normalizedEmail)
      : normalizedEmail.split('@')[0] || 'Titular',
    businessModeEnabled: Boolean(profile?.has_business),
    businessDisplayName: profile?.business_name?.trim() || null,
  };

  const rawNotifPref = userNotifPrefs[0];
  const plannedNotificationPreferences: PlannedNotificationPreferences | null = rawNotifPref
    ? {
        upcomingExpenseEnabled: rawNotifPref.notify_bills ?? true,
        upcomingExpenseDays: resolveMaxNotifyDays(rawNotifPref.notify_days_before),
        invoiceAlertsEnabled: rawNotifPref.notify_bills ?? true,
        invoiceDaysBefore: 3,
        fiadoAlertsEnabled: rawNotifPref.notify_credits ?? true,
        fiadoDaysBefore: 3,
        overdueIncomeEnabled: true,
        pushEnabled: false,
        updatedAt: parseTimestamp(rawNotifPref.updated_at),
      }
    : null;

  // Saldos esperados do legado por conta (BR-002)
  const legacyAccountDelta = new Map<string, number>();
  const accountUsageCount = new Map<string, number>();
  for (const tx of userTransactions) {
    if (tx.account_id) {
      accountUsageCount.set(tx.account_id, (accountUsageCount.get(tx.account_id) ?? 0) + 1);
      if (tx.is_paid) {
        const cents = toCents(tx.amount);
        const signed = tx.type === 'income' ? cents : -cents;
        legacyAccountDelta.set(tx.account_id, (legacyAccountDelta.get(tx.account_id) ?? 0) + signed);
      }
    }
  }

  const plannedAccounts: PlannedAccount[] = userAccounts.map((acc) => {
    const role = mapAccountRole(acc);
    const initialBalanceCents = toCents(acc.initial_balance);
    const rawYield = acc.yield_rate !== null && acc.yield_rate !== undefined ? Number(acc.yield_rate) : null;
    const cdiPercentBps =
      isYieldSupportedRole(role) && rawYield !== null && Number.isFinite(rawYield) && rawYield >= 0
        ? Math.round(rawYield * 100)
        : null;
    const rawTarget = toCents(acc.emergency_target_amount);
    const targetAmountCents = rawTarget > 0 ? rawTarget : null;
    const expectedLegacyBalanceCents = initialBalanceCents + (legacyAccountDelta.get(acc.id) ?? 0);

    return {
      id: acc.id,
      name: acc.name.trim(),
      role,
      initialBalanceCents,
      cdiPercentBps,
      targetAmountCents,
      createdAt: parseTimestamp(acc.created_at),
      updatedAt: parseTimestamp(acc.updated_at ?? acc.created_at),
      expectedLegacyBalanceCents,
    };
  });

  // Conta operacional principal derivada deterministicamente (parametro explicito -> maior uso -> mais antiga -> menor UUID)
  const validAccountIds = new Set(plannedAccounts.map((a) => a.id));
  if (options.defaultCardAccountId && !validAccountIds.has(options.defaultCardAccountId)) {
    throw new Error(
      `defaultCardAccountId informado (${options.defaultCardAccountId.slice(0, 8)}) nao pertence as contas do titular.`,
    );
  }
  const operationalAccounts = plannedAccounts
    .filter((a) => a.role === 'operational')
    .sort((a, b) => {
      const usageDiff = (accountUsageCount.get(b.id) ?? 0) - (accountUsageCount.get(a.id) ?? 0);
      if (usageDiff !== 0) return usageDiff;
      const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (createdDiff !== 0) return createdDiff;
      return a.id.localeCompare(b.id);
    });
  const defaultOperationalAccountId =
    options.defaultCardAccountId ?? operationalAccounts[0]?.id ?? null;

  const cardById = new Map<string, PlannedCreditCard>();
  const plannedCreditCards: PlannedCreditCard[] = userCards.map((card) => {
    const planned: PlannedCreditCard = {
      id: card.id,
      name: card.name.trim(),
      limitCents: Math.max(0, toCents(card.credit_limit)),
      closingDay: Number(card.closing_day),
      dueDay: Number(card.due_day),
      defaultAccountId: defaultOperationalAccountId,
      createdAt: parseTimestamp(card.created_at),
      updatedAt: parseTimestamp(card.updated_at ?? card.created_at),
    };
    cardById.set(planned.id, planned);
    return planned;
  });

  const plannedCategories: PlannedCategory[] = userCategories.map((cat) => ({
    id: cat.id,
    name: cat.name.trim(),
    type: normalizeCategoryType(cat.type),
    scope: normalizeScope(cat.scope),
    colorToken: cat.color?.trim() || null,
    icon: cat.icon?.trim() || null,
    createdAt: parseTimestamp(cat.created_at),
    updatedAt: parseTimestamp(cat.updated_at ?? cat.created_at),
  }));
  const validCategoryIds = new Set(plannedCategories.map((c) => c.id));

  // Derivar start_date = MIN(due_date) por recorrencia
  const minDueDateByRecurrence = new Map<string, string>();
  for (const tx of userTransactions) {
    if (!tx.recurrence_id) continue;
    const dueIso = toSaoPauloIsoDate(tx.due_date);
    const currentMin = minDueDateByRecurrence.get(tx.recurrence_id);
    if (!currentMin || dueIso < currentMin) {
      minDueDateByRecurrence.set(tx.recurrence_id, dueIso);
    }
  }

  const plannedRecurrences: PlannedRecurrence[] = userRecurrences.map((rec) => {
    const createdAt = parseTimestamp(rec.created_at);
    const kind = normalizeRecurrenceKind(rec.type);
    const startDate =
      minDueDateByRecurrence.get(rec.id) ?? formatDateInSaoPaulo(createdAt);
    const creditCardId = kind === 'expense' ? (rec.credit_card_id ?? null) : null;
    const accountId = creditCardId ? null : (rec.account_id ?? defaultOperationalAccountId);

    return {
      id: rec.id,
      kind,
      scope: normalizeScope(rec.scope),
      description: rec.description.trim(),
      amountCents: toCents(rec.amount),
      frequency: normalizeRecurrenceFrequency(rec.frequency),
      expectedDay: Number(rec.due_day),
      pessimisticDay: null,
      startDate,
      accountId,
      creditCardId,
      categoryId: rec.category_id && validCategoryIds.has(rec.category_id) ? rec.category_id : null,
      active: rec.active ?? rec.is_active ?? true,
      createdAt,
      updatedAt: parseTimestamp(rec.updated_at ?? rec.created_at),
    };
  });
  const validRecurrenceIds = new Set(plannedRecurrences.map((r) => r.id));

  const productTypeById = new Map<string, CatalogItemType>();
  const plannedCatalogItems: PlannedCatalogItem[] = userProducts.map((prod) => {
    const itemType = normalizeCatalogItemType(prod.type);
    productTypeById.set(prod.id, itemType);
    const rawPrice = prod.price ?? prod.sale_price ?? prod.default_price ?? 0;
    return {
      id: prod.id,
      name: prod.name.trim(),
      itemType,
      defaultPriceCents: Math.max(0, toCents(rawPrice)),
      active: prod.active ?? prod.is_active ?? true,
      createdAt: parseTimestamp(prod.created_at),
      updatedAt: parseTimestamp(prod.updated_at ?? prod.created_at),
    };
  });

  const plannedClients: PlannedClient[] = userClients.map((cli) => ({
    id: cli.id,
    name: cli.name.trim(),
    phone: cli.phone?.trim() || null,
    notes: cli.notes?.trim() || null,
    createdAt: parseTimestamp(cli.created_at),
    updatedAt: parseTimestamp(cli.updated_at ?? cli.created_at),
  }));

  const saleIdByTransactionId = new Map<string, string>();
  const plannedSales: PlannedSale[] = userSales.map((sale) => {
    const paymentMode: SalePaymentMode =
      sale.payment_method === 'on_credit' ? 'credit_fiado' : 'cash';
    const saleDate = toSaoPauloIsoDate(sale.sale_date);
    const dueDate = sale.due_date
      ? toSaoPauloIsoDate(sale.due_date)
      : paymentMode === 'credit_fiado'
        ? saleDate
        : null;
    const totalAmountCents = toCents(sale.total_amount);
    const status = normalizeSaleStatus(sale.status);
    const rawPaidCents =
      sale.paid_amount !== null && sale.paid_amount !== undefined
        ? toCents(sale.paid_amount)
        : status === 'paid'
          ? totalAmountCents
          : 0;
    const paidAmountCents = Math.min(totalAmountCents, Math.max(0, rawPaidCents));

    if (sale.transaction_id) {
      saleIdByTransactionId.set(sale.transaction_id, sale.id);
    }

    return {
      id: sale.id,
      clientId: sale.client_id,
      paymentMode,
      status,
      saleDate,
      dueDate,
      totalAmountCents,
      paidAmountCents,
      notes: sale.notes?.trim() || null,
      createdAt: parseTimestamp(sale.created_at),
      updatedAt: parseTimestamp(sale.updated_at ?? sale.created_at),
    };
  });

  const plannedSaleItems: PlannedSaleItem[] = userSaleItems.map((item) => {
    const quantity = Math.max(1, Math.round(Number(item.quantity)));
    const unitPriceCents = Math.max(0, toCents(item.unit_price));
    const catalogItemId =
      item.product_id && productTypeById.has(item.product_id) ? item.product_id : null;
    const itemTypeSnapshot =
      (catalogItemId ? productTypeById.get(catalogItemId) : undefined) ?? 'service';

    return {
      id: item.id,
      saleId: item.sale_id,
      catalogItemId,
      itemNameSnapshot: item.product_name.trim(),
      itemTypeSnapshot,
      quantity,
      unitPriceCents,
      lineTotalCents: quantity * unitPriceCents,
    };
  });

  const amortizationLinkByTxId = new Map<string, { saleId: string; amortizationId: string }>();
  const plannedSaleAmortizations: PlannedSaleAmortization[] = userAmortizations.map((amort) => {
    const paidAt = parseTimestamp(amort.amortized_at);
    const paidDate = formatDateInSaoPaulo(paidAt);
    if (amort.transaction_id) {
      amortizationLinkByTxId.set(amort.transaction_id, {
        saleId: amort.sale_id,
        amortizationId: amort.id,
      });
    }

    return {
      id: amort.id,
      saleId: amort.sale_id,
      accountId: amort.account_id,
      amountCents: toCents(amort.amount),
      paidDate,
      paidAt,
      notes: amort.notes?.trim() || null,
      createdAt: parseTimestamp(amort.created_at ?? amort.amortized_at),
    };
  });

  // Classificacao previa + pareamento de transferencias
  const classifiedList = userTransactions.map((tx) => ({
    tx,
    amountCents: toCents(tx.amount),
    ...classifyLegacyTransaction(tx),
  }));

  const transferGroupByTxId = pairLegacyTransfers(
    classifiedList
      .filter((c) => c.kind === 'transfer')
      .map((c) => ({ tx: c.tx, direction: c.direction, amountCents: c.amountCents })),
  );

  // Sintetizacao de credit_card_invoices, invoice_payments e cashTx
  const cardItemsByInvoiceKey = new Map<
    string,
    {
      creditCardId: string;
      billingMonth: string;
      items: Array<{
        tx: LegacyTransaction;
        amountCents: number;
        kind: TransactionKind;
        paidAt: Date | null;
        paidDate: string | null;
      }>;
    }
  >();

  for (const entry of classifiedList) {
    const { tx, amountCents, kind } = entry;
    if (!tx.credit_card_id) continue;
    const dueIso = toSaoPauloIsoDate(tx.due_date);
    const billingMonth = dueIso.slice(0, 7);
    const key = `${tx.credit_card_id}:${billingMonth}`;
    let bucket = cardItemsByInvoiceKey.get(key);
    if (!bucket) {
      bucket = {
        creditCardId: tx.credit_card_id,
        billingMonth,
        items: [],
      };
      cardItemsByInvoiceKey.set(key, bucket);
    }

    let paidAt: Date | null = null;
    let paidDate: string | null = null;
    if (tx.is_paid) {
      if (tx.paid_at) {
        paidAt = parseTimestamp(tx.paid_at);
        paidDate = formatDateInSaoPaulo(paidAt);
      } else {
        paidDate = dueIso;
        paidAt = new Date(`${dueIso}T15:00:00.000Z`);
      }
    }

    bucket.items.push({ tx, amountCents, kind, paidAt, paidDate });
  }

  const plannedInvoices: PlannedInvoice[] = [];
  const plannedInvoicePayments: PlannedInvoicePayment[] = [];
  const cashTransactions: PlannedTransaction[] = [];
  const invoiceIdByTxId = new Map<string, string>();
  const invoicePaymentIdByTxId = new Map<string, string>();

  const sortedInvoiceEntries = [...cardItemsByInvoiceKey.values()].sort(
    (a, b) =>
      a.creditCardId.localeCompare(b.creditCardId) ||
      a.billingMonth.localeCompare(b.billingMonth),
  );

  for (const group of sortedInvoiceEntries) {
    const card = cardById.get(group.creditCardId);
    if (!card) {
      throw new Error(
        `Transacao de cartao referencia credit_card_id inexistente (${group.creditCardId.slice(0, 8)}).`,
      );
    }

    const invoiceId = uuidv5(`invoice:${group.creditCardId}:${group.billingMonth}`);
    const cycle = buildInvoiceCycleDates(group.billingMonth, card.closingDay, card.dueDay);

    // Preservar due_date exato do legado (pegar o due_date canonico dos itens da fatura)
    const dueDate = toSaoPauloIsoDate(group.items[0]!.tx.due_date);
    const closingDate = cycle.closingDate;

    // Agrupar itens pagos por (invoiceId, paidDateSp, payingAccountId)
    const paidLots = new Map<
      string,
      {
        paidDate: string;
        payingAccountId: string;
        paidAt: Date;
        amountCents: number;
        itemTxIds: string[];
      }
    >();

    let netTotalCents = 0;
    for (const item of group.items) {
      invoiceIdByTxId.set(item.tx.id, invoiceId);
      if (item.kind === 'refund') {
        netTotalCents -= item.amountCents;
      } else {
        netTotalCents += item.amountCents;
      }

      if (item.tx.is_paid && item.paidDate && item.paidAt) {
        const payingAccountId = item.tx.account_id ?? card.defaultAccountId;
        if (!payingAccountId) {
          throw new Error(
            `Item de cartao pago (${item.tx.id.slice(0, 8)}) sem account_id e sem conta operacional padrao.`,
          );
        }
        const lotKey = `${invoiceId}:${item.paidDate}:${payingAccountId}`;
        let lot = paidLots.get(lotKey);
        if (!lot) {
          lot = {
            paidDate: item.paidDate,
            payingAccountId,
            paidAt: item.paidAt,
            amountCents: 0,
            itemTxIds: [],
          };
          paidLots.set(lotKey, lot);
        }
        lot.amountCents += item.amountCents;
        if (item.paidAt.getTime() > lot.paidAt.getTime()) {
          lot.paidAt = item.paidAt;
        }
        lot.itemTxIds.push(item.tx.id);
      }
    }

    const sortedLots = [...paidLots.values()].sort(
      (a, b) =>
        a.paidDate.localeCompare(b.paidDate) || a.payingAccountId.localeCompare(b.payingAccountId),
    );

    let paidTotalCents = 0;
    for (const lot of sortedLots) {
      paidTotalCents += lot.amountCents;
      const cashTxId = uuidv5(
        `invoice_payment_cash_tx:${invoiceId}:${lot.paidDate}:${lot.payingAccountId}`,
      );
      const invoicePaymentId = uuidv5(
        `invoice_payment:${invoiceId}:${lot.paidDate}:${lot.payingAccountId}`,
      );
      const isSingleFullLot =
        sortedLots.length === 1 && lot.itemTxIds.length === group.items.length;

      cashTransactions.push({
        id: cashTxId,
        kind: 'expense',
        direction: 'out',
        scope: 'personal',
        status: 'paid',
        amountCents: lot.amountCents,
        description: `Pagamento fatura ${card.name} (${group.billingMonth})`,
        notes: null,
        dueDate,
        paidAt: lot.paidAt,
        paidDate: lot.paidDate,
        accountId: lot.payingAccountId,
        creditCardId: null,
        invoiceId: null,
        categoryId: null,
        transferGroupId: null,
        installmentGroupId: null,
        installmentNumber: null,
        installmentTotal: null,
        recurrenceId: null,
        recurrenceOccurrenceDate: null,
        saleId: null,
        saleAmortizationId: null,
        invoicePaymentId: null,
        createdAt: lot.paidAt,
        updatedAt: lot.paidAt,
      });

      plannedInvoicePayments.push({
        id: invoicePaymentId,
        invoiceId,
        accountId: lot.payingAccountId,
        transactionId: cashTxId,
        paymentType: isSingleFullLot ? 'full' : 'specific_items',
        amountCents: lot.amountCents,
        paidDate: lot.paidDate,
        paidAt: lot.paidAt,
      });

      for (const txId of lot.itemTxIds) {
        invoicePaymentIdByTxId.set(txId, invoicePaymentId);
      }
    }

    const status = deriveInvoiceStatus({
      netTotalCents: Math.max(0, netTotalCents),
      paidTotalCents,
      closingDate,
      todayIsoDate: referenceDate,
      hasItems: group.items.length > 0,
    });

    const earliestCreatedAt = group.items
      .map((i) => parseTimestamp(i.tx.created_at))
      .sort((a, b) => a.getTime() - b.getTime())[0]!;

    plannedInvoices.push({
      id: invoiceId,
      creditCardId: group.creditCardId,
      billingMonth: group.billingMonth,
      closingDate,
      dueDate,
      status,
      createdAt: earliestCreatedAt,
      updatedAt: earliestCreatedAt,
    });
  }

  // Montar as transacoes legadas saneadas
  const legacyTransactions: PlannedTransaction[] = classifiedList.map((entry) => {
    const { tx, amountCents, kind, direction, clearCategory } = entry;
    const dueDate = toSaoPauloIsoDate(tx.due_date);
    const isPaid = Boolean(tx.is_paid);

    let paidAt: Date | null = null;
    let paidDate: string | null = null;
    if (isPaid) {
      if (tx.paid_at) {
        paidAt = parseTimestamp(tx.paid_at);
        paidDate = formatDateInSaoPaulo(paidAt);
      } else {
        paidDate = dueDate;
        paidAt = new Date(`${dueDate}T15:00:00.000Z`);
      }
    }

    const isCardItem = Boolean(tx.credit_card_id);
    const amortLink = amortizationLinkByTxId.get(tx.id);
    const saleId = amortLink?.saleId ?? saleIdByTransactionId.get(tx.id) ?? null;
    const saleAmortizationId = amortLink?.amortizationId ?? null;
    const recurrenceId =
      tx.recurrence_id && validRecurrenceIds.has(tx.recurrence_id) ? tx.recurrence_id : null;
    const recurrenceOccurrenceDate = recurrenceId ? dueDate : null;

    const categoryId =
      !clearCategory && tx.category_id && validCategoryIds.has(tx.category_id)
        ? tx.category_id
        : null;

    return {
      id: tx.id,
      kind,
      direction,
      scope: normalizeScope(tx.scope),
      status: isPaid ? 'paid' : 'pending',
      amountCents,
      description: tx.description.trim(),
      notes: cleanLegacyNotes(tx.notes),
      dueDate,
      paidAt,
      paidDate,
      accountId: isCardItem ? null : (tx.account_id ?? null),
      creditCardId: tx.credit_card_id ?? null,
      invoiceId: isCardItem ? (invoiceIdByTxId.get(tx.id) ?? null) : null,
      categoryId,
      transferGroupId: kind === 'transfer' ? (transferGroupByTxId.get(tx.id) ?? null) : null,
      installmentGroupId: tx.installment_group_id ?? null,
      installmentNumber: tx.current_installment ?? null,
      installmentTotal: tx.total_installments ?? null,
      recurrenceId,
      recurrenceOccurrenceDate,
      saleId,
      saleAmortizationId,
      invoicePaymentId: isCardItem ? (invoicePaymentIdByTxId.get(tx.id) ?? null) : null,
      createdAt: parseTimestamp(tx.created_at),
      updatedAt: parseTimestamp(tx.updated_at ?? tx.created_at),
    };
  });

  return {
    user: plannedUser,
    notificationPreferences: plannedNotificationPreferences,
    accounts: plannedAccounts,
    creditCards: plannedCreditCards,
    invoices: plannedInvoices,
    invoicePayments: plannedInvoicePayments,
    categories: plannedCategories,
    recurrences: plannedRecurrences,
    catalogItems: plannedCatalogItems,
    clients: plannedClients,
    sales: plannedSales,
    saleItems: plannedSaleItems,
    saleAmortizations: plannedSaleAmortizations,
    cashTransactions,
    legacyTransactions,
    discardedUsersCount,
  };
}
