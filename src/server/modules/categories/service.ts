import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
import type {
  CategoriesResponse,
  CategoryDto,
  CategoryResponse,
  CreateCategoryInput,
  DeleteCategoryResponse,
  ListCategoriesQuery,
  UpdateCategoryInput,
} from '../../../domain/contracts/categories';
import { AppError } from '../../../domain/errors';
import type { Database } from '../../db/client';
import { executeIdempotentTransaction, type IdempotentResult } from '../../db/idempotency';
import {
  categories,
  recurrences,
  transactions,
  type CategoryRow,
} from '../../db/schema/index';

export const CREATE_CATEGORY_OPERATION = 'categories.create';
export const UPDATE_CATEGORY_OPERATION = 'categories.update';
export const DELETE_CATEGORY_OPERATION = 'categories.delete';

export function toCategoryDto(row: CategoryRow): CategoryDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    scope: row.scope,
    colorToken: row.colorToken,
    icon: row.icon,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCategories(
  db: Database,
  userId: string,
  query: ListCategoriesQuery,
): Promise<CategoriesResponse> {
  const conditions = [eq(categories.userId, userId)];

  if (!query.includeArchived) {
    conditions.push(isNull(categories.archivedAt));
  }

  if (query.scope !== 'all') {
    conditions.push(eq(categories.scope, query.scope));
  }

  if (query.type !== 'all') {
    if (query.type === 'both') {
      conditions.push(eq(categories.type, 'both'));
    } else {
      conditions.push(or(eq(categories.type, query.type), eq(categories.type, 'both'))!);
    }
  }

  const rows = await db
    .select()
    .from(categories)
    .where(and(...conditions))
    .orderBy(asc(categories.name), asc(categories.id));

  return {
    categories: rows.map(toCategoryDto),
  };
}

export async function createCategory(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateCategoryInput,
  now = new Date(),
): Promise<IdempotentResult<CategoryResponse>> {
  return executeIdempotentTransaction<CategoryResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: CREATE_CATEGORY_OPERATION,
      now,
    },
    async (tx) => {
      const [inserted] = await tx
        .insert(categories)
        .values({
          userId,
          name: input.name,
          type: input.type,
          scope: input.scope,
          colorToken: input.colorToken ?? null,
          icon: input.icon ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return {
        status: 201,
        body: {
          category: toCategoryDto(inserted!),
        },
      };
    },
  );
}

export async function updateCategory(
  db: Database,
  userId: string,
  categoryId: string,
  idempotencyKey: string,
  input: UpdateCategoryInput,
  now = new Date(),
): Promise<IdempotentResult<CategoryResponse>> {
  return executeIdempotentTransaction<CategoryResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: UPDATE_CATEGORY_OPERATION,
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Categoria nao encontrada. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { categoryId: ['Categoria nao encontrada.'] } },
        });
      }

      if (existing.version !== input.expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'Esta categoria foi alterada por outra acao. Revise o estado atual do servidor.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toCategoryDto(existing),
          },
        });
      }

      const patch: Partial<typeof categories.$inferInsert> = {
        version: existing.version + 1,
        updatedAt: now,
      };

      if (input.name !== undefined) patch.name = input.name;
      if (input.type !== undefined) patch.type = input.type;
      if (input.scope !== undefined) patch.scope = input.scope;
      if (input.colorToken !== undefined) patch.colorToken = input.colorToken;
      if (input.icon !== undefined) patch.icon = input.icon;
      if (input.archived !== undefined) {
        patch.archivedAt = input.archived ? now : null;
      }

      const [updated] = await tx
        .update(categories)
        .set(patch)
        .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
        .returning();

      return {
        status: 200,
        body: {
          category: toCategoryDto(updated!),
        },
      };
    },
  );
}

/**
 * Exclusao segura de categoria preservando historico (REQ-011):
 * - Se houver lancamentos ou recorrencias vinculados, arquiva a categoria (archived = true) para manter 100% do historico intacto.
 * - Caso contrario, exclui fisicamente (archived = false).
 */
export async function deleteCategory(
  db: Database,
  userId: string,
  categoryId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<DeleteCategoryResponse>> {
  return executeIdempotentTransaction<DeleteCategoryResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: DELETE_CATEGORY_OPERATION,
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Categoria nao encontrada. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { categoryId: ['Categoria nao encontrada.'] } },
        });
      }

      if (existing.version !== expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message:
            'Esta categoria foi alterada por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toCategoryDto(existing),
          },
        });
      }

      const [txCountRow, recCountRow] = await Promise.all([
        tx
          .select({ count: sql<string>`COUNT(*)` })
          .from(transactions)
          .where(and(eq(transactions.userId, userId), eq(transactions.categoryId, categoryId))),
        tx
          .select({ count: sql<string>`COUNT(*)` })
          .from(recurrences)
          .where(and(eq(recurrences.userId, userId), eq(recurrences.categoryId, categoryId))),
      ]);

      const hasHistory =
        Number(txCountRow[0]?.count ?? 0) > 0 || Number(recCountRow[0]?.count ?? 0) > 0;

      if (hasHistory) {
        await tx
          .update(categories)
          .set({
            archivedAt: existing.archivedAt ?? now,
            version: existing.version + 1,
            updatedAt: now,
          })
          .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)));

        return {
          status: 200,
          body: {
            deletedId: categoryId,
            archived: true,
          },
        };
      }

      await tx
        .delete(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)));

      return {
        status: 200,
        body: {
          deletedId: categoryId,
          archived: false,
        },
      };
    },
  );
}
