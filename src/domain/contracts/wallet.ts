import { z } from 'zod';
import { isoDateSchema, yearMonthSchema } from '../date';
import { ACCOUNT_ROLES, COVERAGE_STATUSES } from '../ledger';
import {
  basisPointsSchema,
  MAX_SAFE_CENTS,
  MIN_SAFE_CENTS,
  nonNegativeCentsSchema,
  positiveCentsSchema,
} from '../money';

export const accountRoleSchema = z.enum(ACCOUNT_ROLES);

const signedCentsSchema = z
  .number()
  .int('Valor deve ser inteiro em centavos.')
  .min(MIN_SAFE_CENTS, 'Valor abaixo do limite seguro.')
  .max(MAX_SAFE_CENTS, 'Valor excede o limite seguro.');

export const expectedVersionSchema = z
  .number()
  .int('Versao esperada deve ser um inteiro positivo.')
  .min(1, 'Versao esperada deve ser maior ou igual a 1.');

export const cdiProjectionSchema = z.object({
  annualCdiBps: basisPointsSchema,
  cdiPercentBps: basisPointsSchema,
  irRateBps: basisPointsSchema,
  netAnnualRateBps: basisPointsSchema,
  projectedNextMonthYieldCents: nonNegativeCentsSchema,
  projected12MonthsYieldCents: nonNegativeCentsSchema,
  progressBps: z.number().int().min(0).nullable(),
  requiredMonthlyContributionCents: nonNegativeCentsSchema.nullable(),
});

export type CdiProjectionDto = z.infer<typeof cdiProjectionSchema>;

export const accountSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  role: accountRoleSchema,
  initialBalanceCents: signedCentsSchema,
  currentBalanceCents: signedCentsSchema,
  reservedTotalCents: nonNegativeCentsSchema,
  freeBalanceCents: signedCentsSchema,
  cdiPercentBps: basisPointsSchema.nullable(),
  targetAmountCents: positiveCentsSchema.nullable(),
  targetDate: isoDateSchema.nullable(),
  targetMonths: z.number().int().min(1).max(120).nullable(),
  totalYieldCents: nonNegativeCentsSchema,
  averageMonthlyContributionCents: nonNegativeCentsSchema,
  cdiProjection: cdiProjectionSchema.nullable(),
  archivedAt: z.string().datetime().nullable(),
  version: expectedVersionSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type AccountSummaryDto = z.infer<typeof accountSummarySchema>;

export const walletQuerySchema = z
  .object({
    evolutionMonths: z
      .enum(['6', '12'])
      .default('6')
      .transform((value) => (value === '12' ? 12 : 6)),
  })
  .strict();

export type WalletQuery = z.infer<typeof walletQuerySchema>;

export const createAccountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da conta e obrigatorio.')
      .max(80, 'Nome da conta deve ter no maximo 80 caracteres.'),
    role: accountRoleSchema,
    initialBalanceCents: signedCentsSchema.default(0),
    cdiPercentBps: basisPointsSchema.max(50_000).nullable().optional(),
    targetAmountCents: positiveCentsSchema.nullable().optional(),
    targetDate: isoDateSchema.nullable().optional(),
    targetMonths: z.number().int().min(1).max(120).nullable().optional(),
  })
  .strict();

export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da conta nao pode ficar vazio.')
      .max(80, 'Nome da conta deve ter no maximo 80 caracteres.')
      .optional(),
    cdiPercentBps: basisPointsSchema.max(50_000).nullable().optional(),
    targetAmountCents: positiveCentsSchema.nullable().optional(),
    targetDate: isoDateSchema.nullable().optional(),
    targetMonths: z.number().int().min(1).max(120).nullable().optional(),
    archived: z.boolean().optional(),
    expectedVersion: expectedVersionSchema,
  })
  .strict()
  .refine(
    (payload) =>
      payload.name !== undefined ||
      payload.cdiPercentBps !== undefined ||
      payload.targetAmountCents !== undefined ||
      payload.targetDate !== undefined ||
      payload.targetMonths !== undefined ||
      payload.archived !== undefined,
    { message: 'Informe ao menos um campo para atualizar a conta.' },
  );

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const deleteVersionQuerySchema = z
  .object({
    expectedVersion: z.coerce.number().int().min(1),
  })
  .strict();

export const reconcileAccountSchema = z
  .object({
    bankBalanceCents: signedCentsSchema,
    confirm: z.boolean().default(true),
    date: isoDateSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export type ReconcileAccountInput = z.infer<typeof reconcileAccountSchema>;

export const yieldDestinationSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('keep_in_pocket') }).strict(),
    z
      .object({
        type: z.literal('transfer'),
        destinationAccountId: z.string().uuid('Conta de destino invalida.'),
      })
      .strict(),
    z
      .object({
        type: z.literal('apply_reservation'),
        transactionId: z.string().uuid('Lancamento alvo invalido.').optional(),
        invoiceId: z.string().uuid('Fatura alvo invalida.').optional(),
      })
      .strict(),
  ])
  .superRefine((payload, ctx) => {
    if (
      payload.type === 'apply_reservation' &&
      (payload.transactionId !== undefined) === (payload.invoiceId !== undefined)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['transactionId'],
        message: 'Informe exatamente um lancamento (transactionId) ou uma fatura (invoiceId).',
      });
    }
  });

export type YieldDestinationInput = z.infer<typeof yieldDestinationSchema>;

export const recordYieldSchema = z
  .object({
    mode: z.enum(['yield_amount', 'bank_balance']),
    valueCents: nonNegativeCentsSchema,
    date: isoDateSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    destination: yieldDestinationSchema.optional(),
  })
  .strict();

export type RecordYieldInput = z.infer<typeof recordYieldSchema>;

export const createTransferSchema = z
  .object({
    sourceAccountId: z.string().uuid('Conta de origem invalida.'),
    destinationAccountId: z.string().uuid('Conta de destino invalida.'),
    amountCents: positiveCentsSchema,
    date: isoDateSchema,
    description: z.string().trim().min(1).max(200).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine((payload) => payload.sourceAccountId !== payload.destinationAccountId, {
    path: ['destinationAccountId'],
    message: 'Conta de origem e destino devem ser diferentes.',
  });

export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const createReservationSchema = z
  .object({
    billsPocketAccountId: z.string().uuid('Caixinha de Contas invalida.'),
    transactionId: z.string().uuid('Lancamento alvo invalido.').optional(),
    invoiceId: z.string().uuid('Fatura alvo invalida.').optional(),
    reservedAmountCents: positiveCentsSchema,
  })
  .strict()
  .refine(
    (payload) =>
      (payload.transactionId !== undefined) !== (payload.invoiceId !== undefined),
    {
      path: ['transactionId'],
      message: 'Informe exatamente um lancamento (transactionId) ou uma fatura (invoiceId).',
    },
  );

export type CreateReservationInput = z.infer<typeof createReservationSchema>;

export const updateReservationSchema = z
  .object({
    reservedAmountCents: positiveCentsSchema,
    expectedVersion: expectedVersionSchema,
  })
  .strict();

export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;

export const reservationDtoSchema = z.object({
  id: z.string().uuid(),
  billsPocketAccountId: z.string().uuid(),
  transactionId: z.string().uuid().nullable(),
  invoiceId: z.string().uuid().nullable(),
  reservedAmountCents: positiveCentsSchema,
  version: expectedVersionSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ReservationDto = z.infer<typeof reservationDtoSchema>;

export const reservationMutationResponseSchema = z.object({
  reservation: reservationDtoSchema,
  transactionCoverageStatus: z.enum(COVERAGE_STATUSES),
  transactionReservedTotalCents: nonNegativeCentsSchema,
  pocketFreeBalanceCents: signedCentsSchema,
});

export type ReservationMutationResponse = z.infer<typeof reservationMutationResponseSchema>;

export const walletReservationTargetTypeSchema = z.enum(['transaction', 'invoice']);
export type WalletReservationTargetType = z.infer<typeof walletReservationTargetTypeSchema>;

export const walletReservationItemSchema = z.object({
  id: z.string().uuid(),
  billsPocketAccountId: z.string().uuid(),
  targetType: walletReservationTargetTypeSchema,
  transactionId: z.string().uuid().nullable(),
  invoiceId: z.string().uuid().nullable(),
  description: z.string().min(1),
  dueDate: isoDateSchema,
  targetAmountCents: nonNegativeCentsSchema,
  reservedAmountCents: positiveCentsSchema,
  totalReservedCents: nonNegativeCentsSchema,
  uncoveredCents: nonNegativeCentsSchema,
  coverageStatus: z.enum(COVERAGE_STATUSES),
  version: expectedVersionSchema,
});

export type WalletReservationItemDto = z.infer<typeof walletReservationItemSchema>;

export const walletEvolutionPointSchema = z.object({
  month: yearMonthSchema,
  totalCents: signedCentsSchema,
  operationalCents: signedCentsSchema,
  billsPocketCents: signedCentsSchema,
  goalPocketCents: signedCentsSchema,
  emergencyReserveCents: signedCentsSchema,
});

export type WalletEvolutionPointDto = z.infer<typeof walletEvolutionPointSchema>;

export const walletRealizedYieldAccountSchema = z.object({
  accountId: z.string().uuid(),
  accountName: z.string().min(1).max(80),
  accountRole: accountRoleSchema,
  isArchived: z.boolean(),
  monthCents: nonNegativeCentsSchema,
  yearCents: nonNegativeCentsSchema,
});

export type WalletRealizedYieldAccountDto = z.infer<typeof walletRealizedYieldAccountSchema>;

export const walletProjectedYieldAccountSchema = z.object({
  accountId: z.string().uuid(),
  accountName: z.string().min(1).max(80),
  accountRole: accountRoleSchema,
  currentBalanceCents: signedCentsSchema,
  cdiPercentBps: basisPointsSchema,
  irRateBps: basisPointsSchema,
  netAnnualRateBps: basisPointsSchema,
  projectedNextMonthYieldCents: nonNegativeCentsSchema,
  projected12MonthsYieldCents: nonNegativeCentsSchema,
});

export type WalletProjectedYieldAccountDto = z.infer<typeof walletProjectedYieldAccountSchema>;

export const walletYieldOverviewSchema = z.object({
  referenceMonth: yearMonthSchema,
  referenceYear: z.number().int().min(2000).max(2100),
  realized: z.object({
    monthCents: nonNegativeCentsSchema,
    yearCents: nonNegativeCentsSchema,
    byAccount: z.array(walletRealizedYieldAccountSchema),
  }),
  projected: z.object({
    nextMonthCents: nonNegativeCentsSchema,
    next12MonthsCents: nonNegativeCentsSchema,
    eligibleAccountsCount: z.number().int().min(0),
    eligibleBalanceCents: nonNegativeCentsSchema,
    byAccount: z.array(walletProjectedYieldAccountSchema),
  }),
});

export type WalletYieldOverviewDto = z.infer<typeof walletYieldOverviewSchema>;

export const walletOverviewResponseSchema = z.object({
  patrimony: z.object({
    totalCents: signedCentsSchema,
    byRole: z.object({
      operationalCents: signedCentsSchema,
      billsPocketCents: signedCentsSchema,
      goalPocketCents: signedCentsSchema,
      emergencyReserveCents: signedCentsSchema,
    }),
    evolution: z.array(walletEvolutionPointSchema),
  }),
  cdi: z.object({
    annualRateBps: basisPointsSchema,
    referenceDate: isoDateSchema,
    isFallback: z.boolean(),
  }),
  emergencyReserve: z.object({
    totalBalanceCents: signedCentsSchema,
    averageMonthlyCostCents: positiveCentsSchema.nullable(),
    costSource: z.enum(['override', 'consolidated_average', 'none']),
    coverageMonths: z.number().min(0).nullable(),
  }),
  accounts: z.array(accountSummarySchema),
  reservations: z.array(walletReservationItemSchema),
  yields: walletYieldOverviewSchema,
});

export type WalletOverviewResponseDto = z.infer<typeof walletOverviewResponseSchema>;
