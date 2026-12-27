import { pgEnum } from 'drizzle-orm/pg-core';
import { INVOICE_PAYMENT_TYPES, INVOICE_STATUSES } from '../../../domain/cards';
import {
  CATALOG_ITEM_TYPES,
  SALE_PAYMENT_MODES,
  SALE_STATUSES,
} from '../../../domain/commercial';
import {
  ACCOUNT_ROLES,
  CATEGORY_TYPES,
  TRANSACTION_DIRECTIONS,
  TRANSACTION_KINDS,
  TRANSACTION_SCOPES,
  TRANSACTION_STATUSES,
} from '../../../domain/ledger';
import {
  BUDGET_KINDS,
  BUDGET_MODES,
  BUDGET_SCOPES,
  RECURRENCE_FREQUENCIES,
  RECURRENCE_KINDS,
} from '../../../domain/planning';

export const accountRoleEnum = pgEnum('account_role', ACCOUNT_ROLES);
export const transactionKindEnum = pgEnum('transaction_kind', TRANSACTION_KINDS);
export const transactionDirectionEnum = pgEnum('transaction_direction', TRANSACTION_DIRECTIONS);
export const transactionScopeEnum = pgEnum('transaction_scope', TRANSACTION_SCOPES);
export const transactionStatusEnum = pgEnum('transaction_status', TRANSACTION_STATUSES);
export const categoryTypeEnum = pgEnum('category_type', CATEGORY_TYPES);
export const invoiceStatusEnum = pgEnum('invoice_status', INVOICE_STATUSES);
export const invoicePaymentTypeEnum = pgEnum('invoice_payment_type', INVOICE_PAYMENT_TYPES);
export const recurrenceKindEnum = pgEnum('recurrence_kind', RECURRENCE_KINDS);
export const recurrenceFrequencyEnum = pgEnum('recurrence_frequency', RECURRENCE_FREQUENCIES);
export const budgetKindEnum = pgEnum('budget_kind', BUDGET_KINDS);
export const budgetScopeEnum = pgEnum('budget_scope', BUDGET_SCOPES);
export const budgetModeEnum = pgEnum('budget_mode', BUDGET_MODES);
export const catalogItemTypeEnum = pgEnum('catalog_item_type', CATALOG_ITEM_TYPES);
export const salePaymentModeEnum = pgEnum('sale_payment_mode', SALE_PAYMENT_MODES);
export const saleStatusEnum = pgEnum('sale_status', SALE_STATUSES);
