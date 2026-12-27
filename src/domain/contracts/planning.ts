import { z } from 'zod';
import { isoDateSchema, yearMonthSchema } from '../date';
import { ACCOUNT_ROLES, TRANSACTION_SCOPES } from '../ledger';
import {
  basisPointsSchema,
  MAX_SAFE_CENTS,
  MIN_SAFE_CENTS,
  nonNegativeCentsSchema,
  positiveCentsSchema,
} from '../money';
import {
  ALLOCATION_RULE_MODES,
  BUDGET_KINDS,
  BUDGET_MODES,
  BUDGET_SCOPES,
  EXPENSE_CAP_STATUSES,
  MAX_PERCENT_BPS,
  RECURRENCE_FREQUENCIES,
  RECURRENCE_KINDS,
  SAVINGS_GOAL_STATUSES,
} from '../planning';
import { categorySchema } from './categories';
import { expectedVersionSchema } from './wallet';

const signedCentsSchema = z
  .number()
  .int('Valor deve ser inteiro em centavos.')
  .min(MIN_SAFE_CENTS, 'Valor abaixo do limite seguro.')
  .max(MAX_SAFE_CENTS, 'Valor excede o limite seguro.');

export const recurrenceKindSchema = z.enum(RECURRENCE_KINDS);
export const recurrenceFrequencySchema = z.enum(RECURRENCE_FREQUENCIES);
export const budgetKindSchema = z.enum(BUDGET_KINDS);
export const budgetScopeSchema = z.enum(BUDGET_SCOPES);
export const budgetModeSchema = z.enum(BUDGET_MODES);
export const allocationRuleModeSchema = z.enum(ALLOCATION_RULE_MODES);

const dayOfMonthSchema = z
  .number()
  .int('Dia deve ser um numero inteiro.')
  .min(1, 'Dia deve estar entre 1 e 31.')
  .max(31, 'Dia deve estar entre 1 e 31.');

// ---- Regras de Distribuicao (allocation_rules — REQ-010, UX-FLOW-001) ----

export const allocationRuleSchema = z
  .object({
    id: z.string().uuid('Identificador da regra de distribuicao invalido.'),
    label: z
      .string()
      .trim()
      .min(1, 'Rotulo da regra de distribuicao e obrigatorio.')
      .max(120, 'Rotulo deve ter no maximo 120 caracteres.'),
    targetAccountId: z.string().uuid('Conta/caixinha de destino invalida.'),
    mode: allocationRuleModeSchema,
    value: z.number().int('Valor deve ser inteiro.').positive('Valor deve ser maior que zero.'),
    linkedRecurrenceId: z.string().uuid('Recorrencia vinculada invalida.').nullable().default(null),
  })
  .strict()
  .superRefine((rule, ctx) => {
    if (rule.mode === 'percent' && rule.value > MAX_PERCENT_BPS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Percentual da regra de distribuicao nao pode exceder 100% (10000 bps).',
      });
    }
    if (rule.mode === 'fixed_cents' && rule.value > MAX_SAFE_CENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Valor fixo excede o limite seguro.',
      });
    }
  });

export type AllocationRuleDto = z.infer<typeof allocationRuleSchema>;

export const allocationRuleInputSchema = z
  .object({
    id: z.string().uuid('Identificador da regra de distribuicao invalido.').optional(),
    label: z
      .string()
      .trim()
      .min(1, 'Rotulo da regra de distribuicao e obrigatorio.')
      .max(120, 'Rotulo deve ter no maximo 120 caracteres.'),
    targetAccountId: z.string().uuid('Conta/caixinha de destino invalida.'),
    mode: allocationRuleModeSchema,
    value: z.number().int('Valor deve ser inteiro.').positive('Valor deve ser maior que zero.'),
    linkedRecurrenceId: z.string().uuid('Recorrencia vinculada invalida.').nullable().optional(),
  })
  .strict()
  .superRefine((rule, ctx) => {
    if (rule.mode === 'percent' && rule.value > MAX_PERCENT_BPS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Percentual da regra de distribuicao nao pode exceder 100% (10000 bps).',
      });
    }
    if (rule.mode === 'fixed_cents' && rule.value > MAX_SAFE_CENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Valor fixo excede o limite seguro.',
      });
    }
  });

export type AllocationRuleInput = z.infer<typeof allocationRuleInputSchema>;

export const allocationSuggestionSchema = z.object({
  ruleId: z.string().uuid(),
  label: z.string(),
  sourceAccountId: z.string().uuid().nullable(),
  targetAccountId: z.string().uuid(),
  targetAccountName: z.string(),
  targetAccountRole: z.enum(ACCOUNT_ROLES),
  mode: allocationRuleModeSchema,
  ruleValue: z.number().int().positive(),
  suggestedAmountCents: positiveCentsSchema,
  linkedRecurrenceId: z.string().uuid().nullable(),
  linkedTransactionId: z.string().uuid().nullable(),
  linkedTransactionDescription: z.string().nullable(),
  linkedTransactionDueDate: isoDateSchema.nullable(),
  linkedTransactionAmountCents: positiveCentsSchema.nullable(),
});

export type AllocationSuggestionDto = z.infer<typeof allocationSuggestionSchema>;

export const allocationSuggestionsQuerySchema = z
  .object({
    amountCents: z.coerce.number().int().positive('Valor deve ser positivo em centavos.').optional(),
    sourceAccountId: z.string().uuid('Conta de origem invalida.').optional(),
  })
  .strict();

export type AllocationSuggestionsQuery = z.infer<typeof allocationSuggestionsQuerySchema>;

export const applyAllocationItemSchema = z
  .object({
    targetAccountId: z.string().uuid('Conta/caixinha de destino invalida.'),
    amountCents: positiveCentsSchema,
    description: z.string().trim().min(1).max(200).optional(),
    reserveTransactionId: z.string().uuid('Lancamento para reserva invalido.').nullable().optional(),
    reserveInvoiceId: z.string().uuid('Fatura para reserva invalida.').nullable().optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (item.reserveTransactionId && item.reserveInvoiceId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reserveInvoiceId'],
        message: 'Informe apenas reserveTransactionId ou reserveInvoiceId por item.',
      });
    }
  });

export const applyAllocationsSchema = z
  .object({
    sourceAccountId: z.string().uuid('Conta de origem obrigatoria.'),
    date: isoDateSchema.optional(),
    items: z
      .array(applyAllocationItemSchema)
      .min(1, 'Selecione ao menos uma distribuicao para aplicar.')
      .max(20, 'Maximo de 20 distribuicoes por confirmacao.'),
  })
  .strict();

export type ApplyAllocationsInput = z.infer<typeof applyAllocationsSchema>;

export const applyAllocationsResponseSchema = z.object({
  recurrenceId: z.string().uuid(),
  sourceAccountId: z.string().uuid(),
  date: isoDateSchema,
  totalAllocatedCents: nonNegativeCentsSchema,
  transfers: z.array(
    z.object({
      transferGroupId: z.string().uuid(),
      targetAccountId: z.string().uuid(),
      amountCents: positiveCentsSchema,
      reservationId: z.string().uuid().nullable(),
    }),
  ),
});

export type ApplyAllocationsResponse = z.infer<typeof applyAllocationsResponseSchema>;

// ---- Recorrencias (BR-011, REQ-010) ----

export const createRecurrenceSchema = z
  .object({
    kind: recurrenceKindSchema,
    scope: z.enum(TRANSACTION_SCOPES),
    description: z
      .string()
      .trim()
      .min(1, 'Descricao da recorrencia e obrigatoria.')
      .max(200, 'Descricao deve ter no maximo 200 caracteres.'),
    amountCents: positiveCentsSchema,
    frequency: recurrenceFrequencySchema.default('monthly'),
    expectedDay: dayOfMonthSchema,
    pessimisticDay: dayOfMonthSchema.nullable().optional(),
    startDate: isoDateSchema,
    endDate: isoDateSchema.nullable().optional(),
    accountId: z.string().uuid('Conta invalida.').nullable().optional(),
    creditCardId: z.string().uuid('Cartao de credito invalido.').nullable().optional(),
    categoryId: z.string().uuid('Categoria invalida.').nullable().optional(),
    active: z.boolean().default(true),
    allocationRules: z.array(allocationRuleInputSchema).max(20).default([]),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const hasAccount = payload.accountId !== undefined && payload.accountId !== null;
    const hasCard = payload.creditCardId !== undefined && payload.creditCardId !== null;

    if (hasAccount === hasCard) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasCard ? 'creditCardId' : 'accountId'],
        message: 'Informe exatamente uma conta ou um cartao de credito.',
      });
    }

    if (payload.kind === 'income' && hasCard) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['creditCardId'],
        message: 'Receita recorrente nao pode ser vinculada a cartao de credito.',
      });
    }

    if (payload.kind === 'expense' && payload.pessimisticDay !== undefined && payload.pessimisticDay !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pessimisticDay'],
        message: 'Data pessimista aplica-se apenas a receitas recorrentes.',
      });
    }

    if (payload.kind === 'expense' && payload.allocationRules.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['allocationRules'],
        message: 'Regras de distribuicao aplicam-se apenas a receitas recorrentes.',
      });
    }

    if (payload.endDate && payload.endDate < payload.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Data de termino deve ser maior ou igual a data de inicio.',
      });
    }
  });

export type CreateRecurrenceInput = z.infer<typeof createRecurrenceSchema>;

export const updateRecurrenceSchema = z
  .object({
    scope: z.enum(TRANSACTION_SCOPES).optional(),
    description: z
      .string()
      .trim()
      .min(1, 'Descricao nao pode ficar vazia.')
      .max(200, 'Descricao deve ter no maximo 200 caracteres.')
      .optional(),
    amountCents: positiveCentsSchema.optional(),
    frequency: recurrenceFrequencySchema.optional(),
    expectedDay: dayOfMonthSchema.optional(),
    pessimisticDay: dayOfMonthSchema.nullable().optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.nullable().optional(),
    accountId: z.string().uuid('Conta invalida.').nullable().optional(),
    creditCardId: z.string().uuid('Cartao de credito invalido.').nullable().optional(),
    categoryId: z.string().uuid('Categoria invalida.').nullable().optional(),
    active: z.boolean().optional(),
    allocationRules: z.array(allocationRuleInputSchema).max(20).optional(),
    expectedVersion: expectedVersionSchema,
  })
  .strict()
  .refine(
    (payload) =>
      payload.scope !== undefined ||
      payload.description !== undefined ||
      payload.amountCents !== undefined ||
      payload.frequency !== undefined ||
      payload.expectedDay !== undefined ||
      payload.pessimisticDay !== undefined ||
      payload.startDate !== undefined ||
      payload.endDate !== undefined ||
      payload.accountId !== undefined ||
      payload.creditCardId !== undefined ||
      payload.categoryId !== undefined ||
      payload.active !== undefined ||
      payload.allocationRules !== undefined,
    { message: 'Informe ao menos um campo para atualizar a recorrencia.' },
  );

export type UpdateRecurrenceInput = z.infer<typeof updateRecurrenceSchema>;

export const recurrenceDtoSchema = z.object({
  id: z.string().uuid(),
  kind: recurrenceKindSchema,
  scope: z.enum(TRANSACTION_SCOPES),
  description: z.string(),
  amountCents: positiveCentsSchema,
  frequency: recurrenceFrequencySchema,
  expectedDay: dayOfMonthSchema,
  pessimisticDay: dayOfMonthSchema.nullable(),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable(),
  accountId: z.string().uuid().nullable(),
  accountName: z.string().nullable(),
  creditCardId: z.string().uuid().nullable(),
  creditCardName: z.string().nullable(),
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().nullable(),
  active: z.boolean(),
  allocationRules: z.array(allocationRuleSchema),
  pendingOccurrencesCount: z.number().int().min(0),
  nextDueDate: isoDateSchema.nullable(),
  version: expectedVersionSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type RecurrenceDto = z.infer<typeof recurrenceDtoSchema>;

// ---- Orcamentos e Metas (BR-010, REQ-011) ----

export const createBudgetSchema = z
  .object({
    budgetKind: budgetKindSchema,
    scope: budgetScopeSchema.default('all'),
    categoryId: z.string().uuid('Categoria invalida.').nullable().optional(),
    targetAccountId: z.string().uuid('Caixinha alvo invalida.').nullable().optional(),
    mode: budgetModeSchema,
    targetValue: z
      .number()
      .int('Valor-alvo deve ser inteiro.')
      .positive('Valor-alvo deve ser maior que zero.'),
    active: z.boolean().default(true),
  })
  .strict()
  .superRefine((payload, ctx) => {
    if (payload.mode === 'percent_of_expected_income' && payload.targetValue > MAX_PERCENT_BPS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetValue'],
        message: 'Percentual do orcamento nao pode exceder 100% (10000 bps).',
      });
    }
    if (payload.mode === 'fixed_cents' && payload.targetValue > MAX_SAFE_CENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetValue'],
        message: 'Valor-alvo excede o limite seguro.',
      });
    }
    if (payload.budgetKind === 'expense_cap' && payload.targetAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetAccountId'],
        message: 'Teto de despesa nao pode apontar para caixinha alvo.',
      });
    }
    if (payload.budgetKind === 'savings_goal' && payload.categoryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['categoryId'],
        message: 'Meta de dinheiro guardado nao pode apontar para categoria de despesa.',
      });
    }
  });

export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;

export const updateBudgetSchema = z
  .object({
    scope: budgetScopeSchema.optional(),
    categoryId: z.string().uuid('Categoria invalida.').nullable().optional(),
    targetAccountId: z.string().uuid('Caixinha alvo invalida.').nullable().optional(),
    mode: budgetModeSchema.optional(),
    targetValue: z
      .number()
      .int('Valor-alvo deve ser inteiro.')
      .positive('Valor-alvo deve ser maior que zero.')
      .optional(),
    active: z.boolean().optional(),
    expectedVersion: expectedVersionSchema,
  })
  .strict()
  .refine(
    (payload) =>
      payload.scope !== undefined ||
      payload.categoryId !== undefined ||
      payload.targetAccountId !== undefined ||
      payload.mode !== undefined ||
      payload.targetValue !== undefined ||
      payload.active !== undefined,
    { message: 'Informe ao menos um campo para atualizar o orcamento.' },
  );

export type UpdateBudgetInput = z.infer<typeof updateBudgetSchema>;

export const budgetDtoSchema = z.object({
  id: z.string().uuid(),
  budgetKind: budgetKindSchema,
  scope: budgetScopeSchema,
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().nullable(),
  categoryColorToken: z.string().nullable(),
  targetAccountId: z.string().uuid().nullable(),
  targetAccountName: z.string().nullable(),
  mode: budgetModeSchema,
  targetValue: z.number().int().positive(),
  active: z.boolean(),
  version: expectedVersionSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type BudgetDto = z.infer<typeof budgetDtoSchema>;

export const budgetWithProgressDtoSchema = budgetDtoSchema.extend({
  expectedIncomeBaseCents: nonNegativeCentsSchema,
  resolvedTargetCents: nonNegativeCentsSchema,
  consolidatedCents: nonNegativeCentsSchema,
  plannedTotalCents: nonNegativeCentsSchema,
  remainingCents: signedCentsSchema,
  consolidatedPercentBps: basisPointsSchema,
  plannedPercentBps: basisPointsSchema,
  status: z.union([z.enum(EXPENSE_CAP_STATUSES), z.enum(SAVINGS_GOAL_STATUSES)]),
});

export type BudgetWithProgressDto = z.infer<typeof budgetWithProgressDtoSchema>;

// ---- Consulta Consolidada de Planejamento (GET /api/v1/planning) ----

export const planningQuerySchema = z
  .object({
    month: yearMonthSchema.optional(),
    scope: budgetScopeSchema.default('all'),
    includeArchivedCategories: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    includeInactive: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  })
  .strict();

export type PlanningQuery = z.infer<typeof planningQuerySchema>;

export const planningOverviewResponseSchema = z.object({
  month: yearMonthSchema,
  scope: budgetScopeSchema,
  referenceDate: isoDateSchema,
  expectedIncomeByScope: z.object({
    all: nonNegativeCentsSchema,
    personal: nonNegativeCentsSchema,
    business: nonNegativeCentsSchema,
  }),
  categories: z.array(categorySchema),
  budgets: z.array(budgetWithProgressDtoSchema),
  recurrences: z.array(recurrenceDtoSchema),
});

export type PlanningOverviewResponseDto = z.infer<typeof planningOverviewResponseSchema>;
