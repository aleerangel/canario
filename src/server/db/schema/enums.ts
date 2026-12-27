import { pgEnum } from 'drizzle-orm/pg-core';
import { INVOICE_PAYMENT_TYPES, INVOICE_STATUSES } from '../../../domain/cards';
import {
  ACCOUNT_ROLES,
  CATEGORY_TYPES,
  TRANSACTION_DIRECTIONS,
  TRANSACTION_KINDS,
  TRANSACTION_SCOPES,
  TRANSACTION_STATUSES,
} from '../../../domain/ledger';

export const accountRoleEnum = pgEnum('account_role', ACCOUNT_ROLES);
export const transactionKindEnum = pgEnum('transaction_kind', TRANSACTION_KINDS);
export const transactionDirectionEnum = pgEnum('transaction_direction', TRANSACTION_DIRECTIONS);
export const transactionScopeEnum = pgEnum('transaction_scope', TRANSACTION_SCOPES);
export const transactionStatusEnum = pgEnum('transaction_status', TRANSACTION_STATUSES);
export const categoryTypeEnum = pgEnum('category_type', CATEGORY_TYPES);
export const invoiceStatusEnum = pgEnum('invoice_status', INVOICE_STATUSES);
export const invoicePaymentTypeEnum = pgEnum('invoice_payment_type', INVOICE_PAYMENT_TYPES);
