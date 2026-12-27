import { and, asc, eq, isNull, or } from 'drizzle-orm';
import type {
  CategoriesResponse,
  CategoryDto,
  CategoryResponse,
  CreateCategoryInput,
  ListCategoriesQuery,
} from '../../../domain/contracts/categories';
import type { Database } from '../../db/client';
import { executeIdempotentTransaction, type IdempotentResult } from '../../db/idempotency';
import { categories, type CategoryRow } from '../../db/schema/index';

export const CREATE_CATEGORY_OPERATION = 'categories.create';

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
  return executeIdempotentTransaction(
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
