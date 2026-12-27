import { and, eq } from 'drizzle-orm';
import type { MeResponse, UpdatePreferencesInput } from '../../../domain/contracts/me';
import { AppError } from '../../../domain/errors';
import { toUserProfile } from '../../auth/service';
import type { Database } from '../../db/client';
import { idempotencyKeys, users } from '../../db/schema/index';

export const UPDATE_PREFERENCES_OPERATION = 'me.preferences.update';

export async function getMeProfile(db: Database, userId: string): Promise<MeResponse> {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new AppError({
      code: 'UNAUTHORIZED',
      message: 'Sessao invalida ou titular nao encontrado.',
      stateMutated: false,
    });
  }

  return { user: toUserProfile(row) };
}

export async function updateMePreferences(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: UpdatePreferencesInput,
  now = new Date(),
): Promise<{ status: number; body: MeResponse; replayed: boolean }> {
  return db.transaction(async (tx) => {
    const existingKeys = await tx
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, idempotencyKey)))
      .limit(1);

    const existing = existingKeys[0];
    if (existing) {
      return {
        status: existing.responseStatus,
        body: existing.responseBody as MeResponse,
        replayed: true,
      };
    }

    const patch: Partial<typeof users.$inferInsert> = {
      updatedAt: now,
    };

    if (input.name !== undefined) {
      patch.name = input.name;
    }
    if (input.businessModeEnabled !== undefined) {
      patch.businessModeEnabled = input.businessModeEnabled;
    }
    if (input.businessDisplayName !== undefined) {
      patch.businessDisplayName = input.businessDisplayName;
    }
    if (input.emergencyCostOverrideCents !== undefined) {
      patch.emergencyCostOverrideCents = input.emergencyCostOverrideCents;
    }

    const [updated] = await tx
      .update(users)
      .set(patch)
      .where(eq(users.id, userId))
      .returning();

    if (!updated) {
      throw new AppError({
        code: 'UNAUTHORIZED',
        message: 'Titular nao encontrado. Nenhum dado foi alterado.',
        stateMutated: false,
      });
    }

    const responseBody: MeResponse = {
      user: toUserProfile(updated),
    };

    await tx.insert(idempotencyKeys).values({
      userId,
      key: idempotencyKey,
      operationType: UPDATE_PREFERENCES_OPERATION,
      responseStatus: 200,
      responseBody,
      createdAt: now,
    });

    return {
      status: 200,
      body: responseBody,
      replayed: false,
    };
  });
}
