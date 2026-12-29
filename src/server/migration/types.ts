import type { InvoicePaymentType, InvoiceStatus } from '../../domain/cards';
import type { CatalogItemType, SalePaymentMode, SaleStatus } from '../../domain/commercial';
import type {
  AccountRole,
  CategoryType,
  TransactionDirection,
  TransactionKind,
  TransactionScope,
  TransactionStatus,
} from '../../domain/ledger';
import type { RecurrenceFrequency, RecurrenceKind } from '../../domain/planning';

export interface LegacyAuthUser {
  id: string;
  email: string;
  name?: string | null;
  user_metadata?: Record<string, unknown> | null;
  raw_user_meta_data?: Record<string, unknown> | null;
}

export interface LegacyBusinessProfile {
  id?: string;
  user_id: string;
  has_business?: boolean | null;
  business_name?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacyNotificationPreferences {
  id?: string;
  user_id: string;
  notify_bills?: boolean | null;
  notify_credits?: boolean | null;
  notify_days_before?: number[] | number | null;
  updated_at?: string | null;
}

export interface LegacyAccount {
  id: string;
  user_id: string;
  name: string;
  account_role?: string | null;
  role?: string | null;
  is_emergency_reserve?: boolean | null;
  initial_balance?: number | string | null;
  yield_rate?: number | string | null;
  emergency_target_amount?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacyCreditCard {
  id: string;
  user_id: string;
  name: string;
  credit_limit?: number | string | null;
  closing_day: number;
  due_day: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacyCategory {
  id: string;
  user_id: string;
  name: string;
  type: string;
  scope?: string | null;
  color?: string | null;
  icon?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacyRecurrence {
  id: string;
  user_id: string;
  type: string;
  scope?: string | null;
  description: string;
  amount: number | string;
  frequency?: string | null;
  due_day: number;
  account_id?: string | null;
  credit_card_id?: string | null;
  category_id?: string | null;
  active?: boolean | null;
  is_active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacyProduct {
  id: string;
  user_id: string;
  name: string;
  type?: string | null;
  price?: number | string | null;
  sale_price?: number | string | null;
  default_price?: number | string | null;
  active?: boolean | null;
  is_active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacyClient {
  id: string;
  user_id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacySale {
  id: string;
  user_id: string;
  client_id: string;
  payment_method: string;
  status: string;
  sale_date: string;
  due_date?: string | null;
  total_amount: number | string;
  paid_amount?: number | string | null;
  notes?: string | null;
  transaction_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacySaleItem {
  id: string;
  sale_id: string;
  product_id?: string | null;
  product_name: string;
  quantity: number | string;
  unit_price: number | string;
  total_price?: number | string | null;
}

export interface LegacySaleAmortization {
  id: string;
  user_id: string;
  sale_id: string;
  account_id: string;
  transaction_id?: string | null;
  amount: number | string;
  amortized_at: string;
  notes?: string | null;
  created_at?: string | null;
}

export interface LegacyTransaction {
  id: string;
  user_id: string;
  type: string;
  scope?: string | null;
  description: string;
  notes?: string | null;
  amount: number | string;
  due_date: string;
  is_paid?: boolean | null;
  paid_at?: string | null;
  account_id?: string | null;
  credit_card_id?: string | null;
  category_id?: string | null;
  installment_group_id?: string | null;
  current_installment?: number | null;
  total_installments?: number | null;
  recurrence_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LegacyBackupData {
  authUsers: LegacyAuthUser[];
  businessProfiles: LegacyBusinessProfile[];
  notificationPreferences: LegacyNotificationPreferences[];
  accounts: LegacyAccount[];
  creditCards: LegacyCreditCard[];
  categories: LegacyCategory[];
  recurrences: LegacyRecurrence[];
  products: LegacyProduct[];
  clients: LegacyClient[];
  sales: LegacySale[];
  saleItems: LegacySaleItem[];
  saleAmortizations: LegacySaleAmortization[];
  transactions: LegacyTransaction[];
}

export interface PlannedAccount {
  id: string;
  name: string;
  role: AccountRole;
  initialBalanceCents: number;
  cdiPercentBps: number | null;
  targetAmountCents: number | null;
  createdAt: Date;
  updatedAt: Date;
  expectedLegacyBalanceCents: number;
}

export interface PlannedCreditCard {
  id: string;
  name: string;
  limitCents: number;
  closingDay: number;
  dueDay: number;
  defaultAccountId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedInvoice {
  id: string;
  creditCardId: string;
  billingMonth: string;
  closingDate: string;
  dueDate: string;
  status: InvoiceStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedInvoicePayment {
  id: string;
  invoiceId: string;
  accountId: string;
  transactionId: string;
  paymentType: InvoicePaymentType;
  amountCents: number;
  paidDate: string;
  paidAt: Date;
}

export interface PlannedCategory {
  id: string;
  name: string;
  type: CategoryType;
  scope: TransactionScope;
  colorToken: string | null;
  icon: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedRecurrence {
  id: string;
  kind: RecurrenceKind;
  scope: TransactionScope;
  description: string;
  amountCents: number;
  frequency: RecurrenceFrequency;
  expectedDay: number;
  pessimisticDay: null;
  startDate: string;
  accountId: string | null;
  creditCardId: string | null;
  categoryId: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedCatalogItem {
  id: string;
  name: string;
  itemType: CatalogItemType;
  defaultPriceCents: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedClient {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedSale {
  id: string;
  clientId: string;
  paymentMode: SalePaymentMode;
  status: SaleStatus;
  saleDate: string;
  dueDate: string | null;
  totalAmountCents: number;
  paidAmountCents: number;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedSaleItem {
  id: string;
  saleId: string;
  catalogItemId: string | null;
  itemNameSnapshot: string;
  itemTypeSnapshot: CatalogItemType;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface PlannedSaleAmortization {
  id: string;
  saleId: string;
  accountId: string;
  amountCents: number;
  paidDate: string;
  paidAt: Date;
  notes: string | null;
  createdAt: Date;
}

export interface PlannedTransaction {
  id: string;
  kind: TransactionKind;
  direction: TransactionDirection;
  scope: TransactionScope;
  status: TransactionStatus;
  amountCents: number;
  description: string;
  notes: string | null;
  dueDate: string;
  paidAt: Date | null;
  paidDate: string | null;
  accountId: string | null;
  creditCardId: string | null;
  invoiceId: string | null;
  categoryId: string | null;
  transferGroupId: string | null;
  installmentGroupId: string | null;
  installmentNumber: number | null;
  installmentTotal: number | null;
  recurrenceId: string | null;
  recurrenceOccurrenceDate: string | null;
  saleId: string | null;
  saleAmortizationId: string | null;
  invoicePaymentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedUserProfile {
  legacyUserId: string;
  email: string;
  name: string;
  businessModeEnabled: boolean;
  businessDisplayName: string | null;
}

export interface PlannedNotificationPreferences {
  upcomingExpenseEnabled: boolean;
  upcomingExpenseDays: number;
  invoiceAlertsEnabled: boolean;
  invoiceDaysBefore: number;
  fiadoAlertsEnabled: boolean;
  fiadoDaysBefore: number;
  overdueIncomeEnabled: boolean;
  pushEnabled: boolean;
  updatedAt: Date;
}

export interface MigrationPlan {
  user: PlannedUserProfile;
  notificationPreferences: PlannedNotificationPreferences | null;
  accounts: PlannedAccount[];
  creditCards: PlannedCreditCard[];
  invoices: PlannedInvoice[];
  invoicePayments: PlannedInvoicePayment[];
  categories: PlannedCategory[];
  recurrences: PlannedRecurrence[];
  catalogItems: PlannedCatalogItem[];
  clients: PlannedClient[];
  sales: PlannedSale[];
  saleItems: PlannedSaleItem[];
  saleAmortizations: PlannedSaleAmortization[];
  cashTransactions: PlannedTransaction[];
  legacyTransactions: PlannedTransaction[];
  discardedUsersCount: number;
}

export interface AccountReconciliationItem {
  accountIdPrefix: string;
  role: AccountRole;
  initialBalanceCents: number;
  expectedLegacyBalanceCents: number;
  actualBalanceCents: number;
  diffCents: number;
}

export interface CardReconciliationItem {
  cardIdPrefix: string;
  limitCents: number;
  usedLimitCents: number;
  invoicesPaid: number;
  invoicesOpen: number;
  invoicesClosed: number;
  invoicesPartiallyPaid: number;
}

export interface ReconciliationReport {
  passed: boolean;
  violations: string[];
  gate1Accounts: {
    passed: boolean;
    totalExpectedPatrimonyCents: number;
    totalActualPatrimonyCents: number;
    totalDiffCents: number;
    accounts: AccountReconciliationItem[];
  };
  gate2Transfers: {
    passed: boolean;
    groupCount: number;
    legCount: number;
    orphanCount: number;
  };
  gate3Cards: {
    passed: boolean;
    cardItemsWithAccountCount: number;
    paidInvoicesWithRemainingCount: number;
    unpaidInvoicesMarkedPaidCount: number;
    cards: CardReconciliationItem[];
  };
  gate4Commercial: {
    passed: boolean;
    totalSalesPaidCents: number;
    totalSaleTransactionsPaidCents: number;
    salesWithMismatchedItemsCount: number;
  };
}

export interface MigrationExecutionResult {
  dryRun: boolean;
  committed: boolean;
  legacyUserIdPrefix: string;
  targetUserIdPrefix: string;
  discardedUsersCount: number;
  counts: {
    accounts: number;
    creditCards: number;
    invoices: number;
    invoicePayments: number;
    categories: number;
    recurrences: number;
    catalogItems: number;
    clients: number;
    sales: number;
    saleItems: number;
    saleAmortizations: number;
    transactions: number;
  };
  reconciliation: ReconciliationReport;
}

export interface BuildMigrationPlanOptions {
  legacyUserId?: string;
  defaultCardAccountId?: string;
  referenceDate?: string;
}

export interface RunLegacyMigrationOptions {
  backupDir: string;
  databaseUrl: string;
  targetEmail: string;
  legacyUserId?: string;
  defaultCardAccountId?: string;
  dryRun?: boolean;
  confirmProduction?: boolean;
  referenceDate?: string;
}
