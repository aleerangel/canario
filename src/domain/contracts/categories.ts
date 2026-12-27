import { z } from 'zod';
import { CATEGORY_TYPES, TRANSACTION_SCOPES } from '../ledger';
import { expectedVersionSchema } from './wallet';

export const categoryTypeSchema = z.enum(CATEGORY_TYPES);
export const categoryScopeSchema = z.enum(TRANSACTION_SCOPES);

export const categorySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  type: categoryTypeSchema,
  scope: categoryScopeSchema,
  colorToken: z.string().min(1).max(64).nullable(),
  icon: z.string().min(1).max(64).nullable(),
  archivedAt: z.string().datetime().nullable(),
  version: z.number().int().min(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type CategoryDto = z.infer<typeof categorySchema>;

export const listCategoriesQuerySchema = z
  .object({
    scope: z.enum(['all', 'personal', 'business']).default('all'),
    type: z.enum(['all', 'income', 'expense', 'both']).default('all'),
    includeArchived: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
  })
  .strict();

export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

export const createCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da categoria e obrigatorio.')
      .max(80, 'Nome da categoria deve ter no maximo 80 caracteres.'),
    type: categoryTypeSchema,
    scope: categoryScopeSchema,
    colorToken: z.string().trim().min(1).max(64).nullable().optional(),
    icon: z.string().trim().min(1).max(64).nullable().optional(),
  })
  .strict();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da categoria nao pode ficar vazio.')
      .max(80, 'Nome da categoria deve ter no maximo 80 caracteres.')
      .optional(),
    type: categoryTypeSchema.optional(),
    scope: categoryScopeSchema.optional(),
    colorToken: z.string().trim().min(1).max(64).nullable().optional(),
    icon: z.string().trim().min(1).max(64).nullable().optional(),
    archived: z.boolean().optional(),
    expectedVersion: expectedVersionSchema,
  })
  .strict()
  .refine(
    (payload) =>
      payload.name !== undefined ||
      payload.type !== undefined ||
      payload.scope !== undefined ||
      payload.colorToken !== undefined ||
      payload.icon !== undefined ||
      payload.archived !== undefined,
    { message: 'Informe ao menos um campo para atualizar a categoria.' },
  );

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const categoriesResponseSchema = z.object({
  categories: z.array(categorySchema),
});

export type CategoriesResponse = z.infer<typeof categoriesResponseSchema>;

export const categoryResponseSchema = z.object({
  category: categorySchema,
});

export type CategoryResponse = z.infer<typeof categoryResponseSchema>;

export const deleteCategoryResponseSchema = z.object({
  deletedId: z.string().uuid(),
  archived: z.boolean(),
});

export type DeleteCategoryResponse = z.infer<typeof deleteCategoryResponseSchema>;
