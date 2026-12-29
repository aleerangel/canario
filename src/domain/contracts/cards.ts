import { z } from 'zod';
import { CARD_VISUAL_THEMES, INVOICE_PAYMENT_TYPES, INVOICE_STATUSES } from '../cards';
import { isoDateSchema, yearMonthSchema } from '../date';
import { COVERAGE_STATUSES } from '../ledger';
import {
  MAX_SAFE_CENTS,
  MIN_SAFE_CENTS,
  nonNegativeCentsSchema,
  positiveCentsSchema,
} from '../money';
import { transactionDtoSchema } from './transactions';
import { expectedVersionSchema, reservationDtoSchema } from './wallet';

const signedCentsSchema = z
  .number()
  .int('Valor deve ser inteiro em centavos.')
  .min(MIN_SAFE_CENTS, 'Valor abaixo do limite seguro.')
  .max(MAX_SAFE_CENTS, 'Valor excede o limite seguro.');

export const invoiceStatusSchema = z.enum(INVOICE_STATUSES);
export const invoicePaymentTypeSchema = z.enum(INVOICE_PAYMENT_TYPES);
export const cardVisualThemeSchema = z.enum(CARD_VISUAL_THEMES);

const cardDaySchema = z
  .number()
  .int('Dia deve ser um numero inteiro.')
  .min(1, 'Dia deve ser entre 1 e 31.')
  .max(31, 'Dia deve ser entre 1 e 31.');

export const createCreditCardSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome do cartao e obrigatorio.')
      .max(80, 'Nome do cartao deve ter no maximo 80 caracteres.'),
    limitCents: nonNegativeCentsSchema,
    closingDay: cardDaySchema,
    dueDay: cardDaySchema,
    defaultAccountId: z.string().uuid('Conta padrao invalida.').nullable().optional(),
    visualTheme: cardVisualThemeSchema.nullable().optional(),
  })
  .strict();

export type CreateCreditCardInput = z.infer<typeof createCreditCardSchema>;

export const updateCreditCardSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome do cartao nao pode ficar vazio.')
      .max(80, 'Nome do cartao deve ter no maximo 80 caracteres.')
      .optional(),
    limitCents: nonNegativeCentsSchema.optional(),
    closingDay: cardDaySchema.optional(),
    dueDay: cardDaySchema.optional(),
    defaultAccountId: z.string().uuid('Conta padrao invalida.').nullable().optional(),
    visualTheme: cardVisualThemeSchema.nullable().optional(),
    archived: z.boolean().optional(),
    expectedVersion: expectedVersionSchema,
  })
  .strict()
  .refine(
    (payload) =>
      payload.name !== undefined ||
      payload.limitCents !== undefined ||
      payload.closingDay !== undefined ||
      payload.dueDay !== undefined ||
      payload.defaultAccountId !== undefined ||
      payload.visualTheme !== undefined ||
      payload.archived !== undefined,
    { message: 'Informe ao menos um campo para atualizar o cartao.' },
  );

export type UpdateCreditCardInput = z.infer<typeof updateCreditCardSchema>;

export const listCardInvoicesQuerySchema = z
  .object({
    month: yearMonthSchema.optional(),
  })
  .strict();

export type ListCardInvoicesQuery = z.infer<typeof listCardInvoicesQuerySchema>;

export const invoiceSummarySchema = z.object({
  id: z.string().uuid().nullable(),
  creditCardId: z.string().uuid(),
  billingMonth: yearMonthSchema,
  closingDate: isoDateSchema,
  dueDate: isoDateSchema,
  status: invoiceStatusSchema,
  grossExpensesCents: nonNegativeCentsSchema,
  refundsCents: nonNegativeCentsSchema,
  netTotalCents: nonNegativeCentsSchema,
  paidTotalCents: nonNegativeCentsSchema,
  remainingCents: nonNegativeCentsSchema,
  reservedCents: nonNegativeCentsSchema,
  uncoveredCents: nonNegativeCentsSchema,
  coverageStatus: z.enum(COVERAGE_STATUSES),
  version: expectedVersionSchema.nullable(),
});

export type InvoiceSummaryDto = z.infer<typeof invoiceSummarySchema>;

export const creditCardSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  limitCents: nonNegativeCentsSchema,
  usedLimitCents: nonNegativeCentsSchema,
  availableLimitCents: signedCentsSchema,
  closingDay: cardDaySchema,
  dueDay: cardDaySchema,
  defaultAccountId: z.string().uuid().nullable(),
  visualTheme: cardVisualThemeSchema.nullable(),
  resolvedVisualTheme: cardVisualThemeSchema,
  archivedAt: z.string().datetime().nullable(),
  openInvoicesCount: z.number().int().min(0),
  currentInvoice: invoiceSummarySchema,
  version: expectedVersionSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type CreditCardSummaryDto = z.infer<typeof creditCardSummarySchema>;

export const invoicePaymentDtoSchema = z.object({
  id: z.string().uuid(),
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  accountName: z.string().min(1).nullable(),
  transactionId: z.string().uuid(),
  paymentType: invoicePaymentTypeSchema,
  amountCents: positiveCentsSchema,
  paidDate: isoDateSchema,
  paidAt: z.string().datetime(),
});

export type InvoicePaymentDto = z.infer<typeof invoicePaymentDtoSchema>;

export const invoiceDetailResponseSchema = z.object({
  invoice: invoiceSummarySchema.extend({
    id: z.string().uuid(),
    version: expectedVersionSchema,
  }),
  card: z.object({
    id: z.string().uuid(),
    name: z.string().min(1),
    limitCents: nonNegativeCentsSchema,
    usedLimitCents: nonNegativeCentsSchema,
    availableLimitCents: signedCentsSchema,
    closingDay: cardDaySchema,
    dueDay: cardDaySchema,
    defaultAccountId: z.string().uuid().nullable(),
    visualTheme: cardVisualThemeSchema.nullable(),
    resolvedVisualTheme: cardVisualThemeSchema,
  }),
  items: z.array(transactionDtoSchema),
  payments: z.array(invoicePaymentDtoSchema),
  reservations: z.array(reservationDtoSchema),
});

export type InvoiceDetailResponseDto = z.infer<typeof invoiceDetailResponseSchema>;

export const createInvoicePaymentSchema = z
  .object({
    paymentType: invoicePaymentTypeSchema,
    accountId: z.string().uuid('Conta pagadora invalida.').optional(),
    amountCents: positiveCentsSchema.optional(),
    itemIds: z.array(z.string().uuid('ID de item invalido.')).min(1).max(200).optional(),
    paidDate: isoDateSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    expectedVersion: expectedVersionSchema.optional(),
  })
  .strict()
  .superRefine((payload, ctx) => {
    if (payload.paymentType === 'generic_partial') {
      if (payload.amountCents === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['amountCents'],
          message: 'Informe o valor em centavos para pagamento parcial generico.',
        });
      }
      if (payload.itemIds !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['itemIds'],
          message: 'Pagamento parcial generico nao deve informar itemIds.',
        });
      }
    }

    if (payload.paymentType === 'specific_items') {
      if (!payload.itemIds || payload.itemIds.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['itemIds'],
          message: 'Selecione ao menos um item da fatura para quitar.',
        });
      }
      if (payload.amountCents !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['amountCents'],
          message: 'Pagamento de itens especificos calcula o valor automaticamente pelos itens.',
        });
      }
    }

    if (payload.paymentType === 'full') {
      if (payload.amountCents !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['amountCents'],
          message: 'Quitacao integral calcula o saldo restante automaticamente.',
        });
      }
      if (payload.itemIds !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['itemIds'],
          message: 'Quitacao integral nao deve informar itemIds.',
        });
      }
    }
  });

export type CreateInvoicePaymentInput = z.infer<typeof createInvoicePaymentSchema>;
