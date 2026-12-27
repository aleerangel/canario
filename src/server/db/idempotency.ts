import { and, eq } from 'drizzle-orm';
import type { Database } from './client';
import { idempotencyKeys } from './schema/index';

export type DbTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type DbExecutor = Database | DbTransaction;

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

export async function executeIdempotentTransaction<T>(
  db: Database,
  params: {
    userId: string;
    idempotencyKey: string;
    operationType: string;
    now?: Date;
  },
  handler: (tx: DbTransaction) => Promise<{ status: number; body: T }>,
): Promise<IdempotentResult<T>> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const existingKeys = await tx
      .select()
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.userId, params.userId),
          eq(idempotencyKeys.key, params.idempotencyKey),
        ),
      )
      .limit(1);

    const existing = existingKeys[0];
    if (existing) {
      return {
        status: existing.responseStatus,
        body: existing.responseBody as T,
        replayed: true,
      };
    }

    const result = await handler(tx);

    await tx.insert(idempotencyKeys).values({
      userId: params.userId,
      key: params.idempotencyKey,
      operationType: params.operationType,
      responseStatus: result.status,
      responseBody: result.body as Record<string, unknown>,
      createdAt: now,
    });

    return {
      status: result.status,
      body: result.body,
      replayed: false,
    };
  });
}
