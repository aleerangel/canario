import { z } from 'zod';
import { INVOICE_STATUSES } from '../cards';
import { isoDateSchema, yearMonthSchema } from '../date';
import { AppError } from '../errors';
import {
  COVERAGE_STATUSES,
  TRANSACTION_DIRECTIONS,
  TRANSACTION_KINDS,
  TRANSACTION_SCOPES,
  TRANSACTION_STATUSES,
} from '../ledger';
import {
  MAX_SAFE_CENTS,
  MIN_SAFE_CENTS,
  nonNegativeCentsSchema,
  positiveCentsSchema,
} from '../money';
import { expectedVersionSchema } from './wallet';

export const transactionKindSchema = z.enum(TRANSACTION_KINDS);
export const transactionDirectionSchema = z.enum(TRANSACTION_DIRECTIONS);
export const transactionScopeSchema = z.enum(TRANSACTION_SCOPES);
export const transactionStatusSchema = z.enum(TRANSACTION_STATUSES);
export const coverageStatusSchema = z.enum(COVERAGE_STATUSES);

const CURSOR_REGEX = /^(\d{4}-\d{2}-\d{2})\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export interface TransactionCursor {
  effectiveDate: string;
  id: string;
}

export function encodeTransactionCursor(cursor: TransactionCursor): string {
  return `${cursor.effectiveDate}|${cursor.id}`;
}

export function decodeTransactionCursor(raw: string): TransactionCursor {
  const match = CURSOR_REGEX.exec(raw.trim());
  if (!match) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Cursor de paginacao invalido.',
      stateMutated: false,
      details: {
        fieldErrors: {
          cursor: ['Cursor de paginacao invalido.'],
        },
      },
    });
  }

  const effectiveDate = isoDateSchema.parse(match[1]);
  return {
    effectiveDate,
    id: match[2]!,
  };
}

export const listTransactionsQuerySchema = z
  .object({
    month: yearMonthSchema.optional(),
    scope: z.enum(['all', 'personal', 'business']).default('all'),
    status: z.enum(['all', 'pending', 'paid']).default('all'),
    kind: transactionKindSchema.optional(),
    accountId: z.string().uuid().optional(),
    creditCardId: z.string().uuid().optional(),
    invoiceId: z.string().uuid().optional(),
    categoryId: z.string().uuid().optional(),
    q: z.string().trim().max(120).optional(),
    cursor: z.string().trim().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;

export const createTransactionSchema = z
  .object({
    kind: z.enum(['income', 'expense', 'refund']),
    scope: transactionScopeSchema,
    status: transactionStatusSchema.default('pending'),
    amountCents: positiveCentsSchema,
    description: z
      .string()
      .trim()
      .min(1, 'Descricao e obrigatoria.')
      .max(200, 'Descricao deve ter no maximo 200 caracteres.'),
    notes: z.string().trim().max(1000).nullable().optional(),
    dueDate: isoDateSchema,
    paidDate: isoDateSchema.optional(),
    accountId: z.string().uuid('Conta invalida.').optional(),
    creditCardId: z.string().uuid('Cartao de credito invalido.').optional(),
    categoryId: z.string().uuid('Categoria invalida.').nullable().optional(),
    installmentTotal: z.number().int().min(1).max(60).optional(),
    installmentsCount: z.number().int().min(1).max(60).optional(),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const hasAccount = payload.accountId !== undefined;
    const hasCard = payload.creditCardId !== undefined;

    if (hasAccount === hasCard) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasCard ? 'creditCardId' : 'accountId'],
        message: 'Informe exatamente uma conta ou um cartao de credito.',
      });
    }

    if (
      payload.installmentTotal !== undefined &&
      payload.installmentsCount !== undefined &&
      payload.installmentTotal !== payload.installmentsCount
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['installmentsCount'],
        message: 'installmentsCount e installmentTotal devem coincidir.',
      });
    }

    const totalInstallments = payload.installmentTotal ?? payload.installmentsCount ?? 1;

    if (hasCard) {
      if (payload.kind === 'income') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['kind'],
          message: 'Cartao de credito aceita apenas despesa (expense) ou estorno (refund).',
        });
      }
      if (payload.status === 'paid') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['status'],
          message:
            'Lancamentos no cartao entram como pendentes na fatura e sao quitados pelo pagamento da fatura.',
        });
      }
      if (payload.kind === 'refund' && totalInstallments > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['installmentTotal'],
          message: 'Estorno no cartao nao pode ser parcelado.',
        });
      }
    }

    if (totalInstallments > 1 && payload.status !== 'pending') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['status'],
        message: 'Lancamentos parcelados devem ser criados como pendentes.',
      });
    }
  })
  .transform(({ installmentsCount, installmentTotal, ...rest }) => ({
    ...rest,
    installmentTotal: installmentTotal ?? installmentsCount ?? 1,
  }));

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

export const updateTransactionSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, 'Descricao nao pode ficar vazia.')
      .max(200, 'Descricao deve ter no maximo 200 caracteres.')
      .optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    amountCents: positiveCentsSchema.optional(),
    scope: transactionScopeSchema.optional(),
    dueDate: isoDateSchema.optional(),
    paidDate: isoDateSchema.optional(),
    accountId: z.string().uuid('Conta invalida.').optional(),
    categoryId: z.string().uuid('Categoria invalida.').nullable().optional(),
    expectedVersion: expectedVersionSchema,
  })
  .strict()
  .refine(
    (payload) =>
      payload.description !== undefined ||
      payload.notes !== undefined ||
      payload.amountCents !== undefined ||
      payload.scope !== undefined ||
      payload.dueDate !== undefined ||
      payload.paidDate !== undefined ||
      payload.accountId !== undefined ||
      payload.categoryId !== undefined,
    { message: 'Informe ao menos um campo para atualizar o lancamento.' },
  );

export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

export const deleteTransactionQuerySchema = z
  .object({
    scope: z.enum(['single', 'all_installments']).default('single'),
    expectedVersion: z.coerce.number().int().min(1),
  })
  .strict();

export type DeleteTransactionQuery = z.infer<typeof deleteTransactionQuerySchema>;

export const settleTransactionSchema = z
  .object({
    accountId: z.string().uuid('Conta invalida.').optional(),
    paidDate: isoDateSchema.optional(),
    expectedVersion: expectedVersionSchema,
  })
  .strict();

export type SettleTransactionInput = z.infer<typeof settleTransactionSchema>;

export const batchTransactionsSchema = z
  .object({
    action: z.enum(['settle', 'reserve']),
    transactionIds: z
      .array(z.string().uuid('ID de lancamento invalido.'))
      .default([]),
    invoiceIds: z
      .array(z.string().uuid('ID de fatura invalido.'))
      .default([]),
    accountId: z.string().uuid('Conta invalida.').optional(),
    billsPocketAccountId: z.string().uuid('Caixinha de Contas invalida.').optional(),
    paidDate: isoDateSchema.optional(),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const uniqueTxCount = new Set(payload.transactionIds).size;
    const uniqueInvCount = new Set(payload.invoiceIds).size;
    const totalUniqueCount = uniqueTxCount + uniqueInvCount;

    if (totalUniqueCount < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['transactionIds'],
        message: 'Selecione ao menos um lancamento ou fatura.',
      });
    }

    if (totalUniqueCount > 50) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['transactionIds'],
        message: 'Maximo de 50 itens por lote.',
      });
    }

    if (payload.action === 'reserve' && payload.billsPocketAccountId === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['billsPocketAccountId'],
        message: 'Informe a Caixinha de Contas para reservar em lote.',
      });
    }
  });

export type BatchTransactionsInput = z.input<typeof batchTransactionsSchema>;
export type ParsedBatchTransactionsInput = z.output<typeof batchTransactionsSchema>;

export const batchInvoiceResultSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(INVOICE_STATUSES),
  remainingCents: nonNegativeCentsSchema,
  reservedCents: nonNegativeCentsSchema,
  uncoveredCents: nonNegativeCentsSchema,
  coverageStatus: coverageStatusSchema,
  version: expectedVersionSchema,
});

export type BatchInvoiceResultDto = z.infer<typeof batchInvoiceResultSchema>;

export const transactionDtoSchema = z.object({
  id: z.string().uuid(),
  kind: transactionKindSchema,
  direction: transactionDirectionSchema,
  scope: transactionScopeSchema,
  status: transactionStatusSchema,
  amountCents: positiveCentsSchema,
  description: z.string(),
  notes: z.string().nullable(),
  dueDate: isoDateSchema,
  paidDate: isoDateSchema.nullable(),
  paidAt: z.string().datetime().nullable(),
  effectiveDate: isoDateSchema,
  accountId: z.string().uuid().nullable(),
  creditCardId: z.string().uuid().nullable().optional(),
  invoiceId: z.string().uuid().nullable().optional(),
  invoicePaymentId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable(),
  transferGroupId: z.string().uuid().nullable(),
  installmentGroupId: z.string().uuid().nullable(),
  installmentNumber: z.number().int().nullable(),
  installmentTotal: z.number().int().nullable(),
  recurrenceId: z.string().uuid().nullable().optional(),
  recurrenceOccurrenceDate: isoDateSchema.nullable().optional(),
  reservedAmountCents: nonNegativeCentsSchema,
  coverageStatus: coverageStatusSchema,
  version: expectedVersionSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type TransactionDto = z.infer<typeof transactionDtoSchema>;

const signedCentsSchema = z
  .number()
  .int('Valor deve ser inteiro em centavos.')
  .min(MIN_SAFE_CENTS, 'Valor abaixo do limite seguro.')
  .max(MAX_SAFE_CENTS, 'Valor excede o limite seguro.');

export const transactionsSummaryBucketSchema = z.object({
  incomeCents: nonNegativeCentsSchema,
  expenseCents: signedCentsSchema,
  balanceCents: signedCentsSchema,
});

export type TransactionsSummaryBucketDto = z.infer<typeof transactionsSummaryBucketSchema>;

export const transactionsSummarySchema = z.object({
  consolidated: transactionsSummaryBucketSchema,
  planned: transactionsSummaryBucketSchema,
});

export type TransactionsSummaryDto = z.infer<typeof transactionsSummarySchema>;

export const listTransactionsResponseSchema = z.object({
  transactions: z.array(transactionDtoSchema),
  nextCursor: z.string().nullable(),
  totalCount: z.number().int().min(0),
  summary: transactionsSummarySchema,
});

export type ListTransactionsResponseDto = z.infer<typeof listTransactionsResponseSchema>;

export const batchTransactionsResponseSchema = z.object({
  action: z.enum(['settle', 'reserve']),
  processedCount: z.number().int().min(0),
  transactions: z.array(transactionDtoSchema),
  invoices: z.array(batchInvoiceResultSchema),
});

export type BatchTransactionsResponseDto = z.infer<typeof batchTransactionsResponseSchema>;
