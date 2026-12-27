import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import { resolveInvoiceCycleForPurchaseDate } from '../../../domain/cards';
import type { AllocationSuggestionDto } from '../../../domain/contracts/planning';
import { AppError } from '../../../domain/errors';
import { calculateRebalancedReservationCents, resolveDirectionForKind } from '../../../domain/ledger';
import {
  calculateAllocationPlan,
  generateRecurrenceOccurrences,
  recalculateOccurrenceDueDates,
  RECURRENCE_HORIZON_DAYS,
  type AllocationRule,
} from '../../../domain/planning';
import type { DbExecutor, DbTransaction } from '../../db/idempotency';
import {
  accounts,
  creditCards,
  expenseReservations,
  transactions,
  type RecurrenceRow,
} from '../../db/schema/index';
import {
  getOrCreateInvoiceForCycle,
  lockInvoiceForUpdate,
  recalculateAndSyncInvoiceState,
} from '../cards/invoice-helpers';

async function rebalanceTransactionReservationsInTx(
  tx: DbTransaction,
  userId: string,
  transactionId: string,
  newAmountCents: number,
  now: Date,
): Promise<void> {
  const existingReservations = await tx
    .select()
    .from(expenseReservations)
    .where(
      and(
        eq(expenseReservations.userId, userId),
        eq(expenseReservations.transactionId, transactionId),
      ),
    )
    .orderBy(desc(expenseReservations.createdAt), desc(expenseReservations.id))
    .for('update');

  if (existingReservations.length === 0) {
    return;
  }

  const currentTotal = existingReservations.reduce((sum, r) => sum + r.reservedAmountCents, 0);
  const { releasedCents } = calculateRebalancedReservationCents(newAmountCents, currentTotal);
  if (releasedCents === 0) {
    return;
  }

  let toReduce = releasedCents;
  for (const res of existingReservations) {
    if (toReduce <= 0) break;
    if (res.reservedAmountCents <= toReduce) {
      toReduce -= res.reservedAmountCents;
      await tx
        .delete(expenseReservations)
        .where(and(eq(expenseReservations.id, res.id), eq(expenseReservations.userId, userId)));
    } else {
      const updatedAmount = res.reservedAmountCents - toReduce;
      toReduce = 0;
      await tx
        .update(expenseReservations)
        .set({
          reservedAmountCents: updatedAmount,
          version: res.version + 1,
          updatedAt: now,
        })
        .where(and(eq(expenseReservations.id, res.id), eq(expenseReservations.userId, userId)));
    }
  }
}

/**
 * Constroi sugestoes enriquecidas de distribuicao a partir de uma entrada recebida e das allocation_rules da recorrencia (BR-010, UX-FLOW-001).
 * Nao executa nenhuma escrita no banco.
 */
export async function buildAllocationSuggestionsForRecurrence(
  executor: DbExecutor,
  params: {
    userId: string;
    rules: readonly AllocationRule[];
    receivedAmountCents: number;
    sourceAccountId: string | null;
    todayIsoDate: string;
  },
): Promise<AllocationSuggestionDto[]> {
  const { userId, rules, receivedAmountCents, sourceAccountId, todayIsoDate } = params;
  if (rules.length === 0 || receivedAmountCents <= 0) {
    return [];
  }

  const plan = calculateAllocationPlan({
    receivedAmountCents,
    rules,
  });

  if (plan.items.length === 0) {
    return [];
  }

  const targetAccountIds = [...new Set(plan.items.map((item) => item.targetAccountId))];
  const linkedRecurrenceIds = [
    ...new Set(
      plan.items
        .map((item) => item.linkedRecurrenceId)
        .filter((id): id is string => id !== null),
    ),
  ];

  const [accountRows, linkedPendingRows] = await Promise.all([
    executor
      .select({
        id: accounts.id,
        name: accounts.name,
        role: accounts.role,
        archivedAt: accounts.archivedAt,
      })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), inArray(accounts.id, targetAccountIds))),
    linkedRecurrenceIds.length > 0
      ? executor
          .select({
            id: transactions.id,
            recurrenceId: transactions.recurrenceId,
            description: transactions.description,
            dueDate: transactions.dueDate,
            amountCents: transactions.amountCents,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(transactions.recurrenceId, linkedRecurrenceIds),
              eq(transactions.status, 'pending'),
              gte(transactions.dueDate, todayIsoDate),
            ),
          )
          .orderBy(asc(transactions.dueDate), asc(transactions.id))
      : Promise.resolve([]),
  ]);

  const accountsById = new Map(accountRows.map((acc) => [acc.id, acc]));
  const nextPendingByRecurrenceId = new Map<
    string,
    { id: string; description: string; dueDate: string; amountCents: number }
  >();
  for (const row of linkedPendingRows) {
    if (row.recurrenceId && !nextPendingByRecurrenceId.has(row.recurrenceId)) {
      nextPendingByRecurrenceId.set(row.recurrenceId, {
        id: row.id,
        description: row.description,
        dueDate: row.dueDate,
        amountCents: row.amountCents,
      });
    }
  }

  const suggestions: AllocationSuggestionDto[] = [];
  for (const item of plan.items) {
    const targetAccount = accountsById.get(item.targetAccountId);
    if (!targetAccount || targetAccount.archivedAt) {
      continue;
    }

    const linkedTx = item.linkedRecurrenceId
      ? nextPendingByRecurrenceId.get(item.linkedRecurrenceId) ?? null
      : null;

    suggestions.push({
      ruleId: item.ruleId,
      label: item.label,
      sourceAccountId,
      targetAccountId: targetAccount.id,
      targetAccountName: targetAccount.name,
      targetAccountRole: targetAccount.role,
      mode: item.mode,
      ruleValue: item.ruleValue,
      suggestedAmountCents: item.suggestedAmountCents,
      linkedRecurrenceId: item.linkedRecurrenceId,
      linkedTransactionId: linkedTx?.id ?? null,
      linkedTransactionDescription: linkedTx?.description ?? null,
      linkedTransactionDueDate: linkedTx?.dueDate ?? null,
      linkedTransactionAmountCents: linkedTx?.amountCents ?? null,
    });
  }

  return suggestions;
}

/**
 * Materializa ocorrencias pendentes de uma recorrencia ativa garantindo horizonte minimo >= 60 dias (BR-011).
 * 100% idempotente via verificacao das datas ja existentes + indice unico (recurrence_id, recurrence_occurrence_date).
 */
export async function materializeRecurrenceOccurrencesInTx(
  tx: DbTransaction,
  params: {
    userId: string;
    recurrence: RecurrenceRow;
    referenceDate: string;
    windowStartDate?: string;
    horizonDays?: number;
    now: Date;
  },
): Promise<{ createdCount: number }> {
  const { userId, recurrence, referenceDate, windowStartDate, horizonDays, now } = params;

  if (!recurrence.active) {
    return { createdCount: 0 };
  }

  const planned = generateRecurrenceOccurrences({
    kind: recurrence.kind,
    frequency: recurrence.frequency,
    expectedDay: recurrence.expectedDay,
    pessimisticDay: recurrence.pessimisticDay,
    startDate: recurrence.startDate,
    endDate: recurrence.endDate,
    referenceDate,
    windowStartDate,
    horizonDays: horizonDays ?? RECURRENCE_HORIZON_DAYS,
  });

  if (planned.length === 0) {
    return { createdCount: 0 };
  }

  const existingRows = await tx
    .select({
      occurrenceDate: transactions.recurrenceOccurrenceDate,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.recurrenceId, recurrence.id)));

  const existingDates = new Set(
    existingRows
      .map((r) => r.occurrenceDate)
      .filter((d): d is string => d !== null),
  );

  const toCreate = planned.filter((occ) => !existingDates.has(occ.occurrenceDate));
  if (toCreate.length === 0) {
    return { createdCount: 0 };
  }

  const direction = resolveDirectionForKind(recurrence.kind);

  if (recurrence.creditCardId) {
    const cardRows = await tx
      .select()
      .from(creditCards)
      .where(and(eq(creditCards.id, recurrence.creditCardId), eq(creditCards.userId, userId)))
      .limit(1);

    const card = cardRows[0];
    if (!card || card.archivedAt) {
      throw new AppError({
        code: 'VALIDATION_ERROR',
        message: 'Cartao de credito da recorrencia nao encontrado ou arquivado. Nenhum dado foi alterado.',
        stateMutated: false,
        details: { fieldErrors: { creditCardId: ['Cartao de credito invalido ou arquivado.'] } },
      });
    }

    const affectedInvoiceIds = new Set<string>();

    for (const occ of toCreate) {
      const cycle = resolveInvoiceCycleForPurchaseDate(occ.dueDate, card.closingDay, card.dueDay);
      const invoice = await getOrCreateInvoiceForCycle(tx, userId, card, cycle, now);

      await tx.insert(transactions).values({
        userId,
        kind: recurrence.kind,
        direction,
        scope: recurrence.scope,
        status: 'pending',
        amountCents: recurrence.amountCents,
        description: recurrence.description,
        notes: null,
        dueDate: occ.dueDate,
        pessimisticDueDate: null,
        paidAt: null,
        paidDate: null,
        accountId: null,
        creditCardId: card.id,
        invoiceId: invoice.id,
        categoryId: recurrence.categoryId,
        recurrenceId: recurrence.id,
        recurrenceOccurrenceDate: occ.occurrenceDate,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });

      affectedInvoiceIds.add(invoice.id);
    }

    for (const invoiceId of affectedInvoiceIds) {
      const invoice = await lockInvoiceForUpdate(tx, userId, invoiceId, 'invoiceId');
      await recalculateAndSyncInvoiceState(tx, userId, invoice, referenceDate, now);
    }

    return { createdCount: toCreate.length };
  }

  await tx.insert(transactions).values(
    toCreate.map((occ) => ({
      userId,
      kind: recurrence.kind,
      direction,
      scope: recurrence.scope,
      status: 'pending' as const,
      amountCents: recurrence.amountCents,
      description: recurrence.description,
      notes: null,
      dueDate: occ.dueDate,
      pessimisticDueDate: occ.pessimisticDueDate,
      paidAt: null,
      paidDate: null,
      accountId: recurrence.accountId,
      creditCardId: null,
      invoiceId: null,
      categoryId: recurrence.categoryId,
      recurrenceId: recurrence.id,
      recurrenceOccurrenceDate: occ.occurrenceDate,
      version: 1,
      createdAt: now,
      updatedAt: now,
    })),
  );

  return { createdCount: toCreate.length };
}

/**
 * Remove lancamentos futuros ainda pendentes (status = 'pending' AND due_date >= todayIsoDate)
 * preservando 100% do historico ja pago (status = 'paid') (BR-011).
 */
export async function removePendingFutureOccurrencesInTx(
  tx: DbTransaction,
  params: {
    userId: string;
    recurrenceId: string;
    fromIsoDate: string;
    todayIsoDate: string;
    now: Date;
  },
): Promise<{ removedCount: number }> {
  const { userId, recurrenceId, fromIsoDate, todayIsoDate, now } = params;

  const pendingFutureRows = await tx
    .select({
      id: transactions.id,
      invoiceId: transactions.invoiceId,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.recurrenceId, recurrenceId),
        eq(transactions.status, 'pending'),
        gte(transactions.dueDate, fromIsoDate),
      ),
    )
    .for('update');

  if (pendingFutureRows.length === 0) {
    return { removedCount: 0 };
  }

  const idsToDelete = pendingFutureRows.map((r) => r.id);
  const affectedInvoiceIds = [
    ...new Set(
      pendingFutureRows.map((r) => r.invoiceId).filter((id): id is string => id !== null),
    ),
  ];

  await tx
    .delete(transactions)
    .where(and(eq(transactions.userId, userId), inArray(transactions.id, idsToDelete)));

  for (const invoiceId of affectedInvoiceIds) {
    const invoice = await lockInvoiceForUpdate(tx, userId, invoiceId, 'invoiceId');
    await recalculateAndSyncInvoiceState(tx, userId, invoice, todayIsoDate, now);
  }

  return { removedCount: idsToDelete.length };
}

/**
 * Propaga edicao/pausa/reativacao de recorrencia para lancamentos futuros pendentes sem jamais alterar lancamentos ja pagos (BR-011).
 */
export async function propagateRecurrenceUpdateInTx(
  tx: DbTransaction,
  params: {
    userId: string;
    recurrence: RecurrenceRow;
    todayIsoDate: string;
    now: Date;
  },
): Promise<{ updatedPendingCount: number; removedPendingCount: number; createdPendingCount: number }> {
  const { userId, recurrence, todayIsoDate, now } = params;

  if (!recurrence.active) {
    const { removedCount } = await removePendingFutureOccurrencesInTx(tx, {
      userId,
      recurrenceId: recurrence.id,
      fromIsoDate: todayIsoDate,
      todayIsoDate,
      now,
    });
    return {
      updatedPendingCount: 0,
      removedPendingCount: removedCount,
      createdPendingCount: 0,
    };
  }

  const pendingFutureRows = await tx
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.recurrenceId, recurrence.id),
        eq(transactions.status, 'pending'),
        gte(transactions.dueDate, todayIsoDate),
      ),
    )
    .for('update');

  let updatedPendingCount = 0;
  let removedPendingCount = 0;
  const affectedInvoiceIds = new Set<string>();

  let cardRow: { id: string; closingDay: number; dueDay: number; archivedAt: Date | null } | null =
    null;
  if (recurrence.creditCardId) {
    const rows = await tx
      .select({
        id: creditCards.id,
        closingDay: creditCards.closingDay,
        dueDay: creditCards.dueDay,
        archivedAt: creditCards.archivedAt,
      })
      .from(creditCards)
      .where(and(eq(creditCards.id, recurrence.creditCardId), eq(creditCards.userId, userId)))
      .limit(1);
    cardRow = rows[0] ?? null;
  }

  for (const row of pendingFutureRows) {
    const baseOccDate = row.recurrenceOccurrenceDate ?? row.dueDate;
    const { dueDate, pessimisticDueDate } = recalculateOccurrenceDueDates({
      occurrenceDate: baseOccDate,
      kind: recurrence.kind,
      expectedDay: recurrence.expectedDay,
      pessimisticDay: recurrence.pessimisticDay,
    });

    const outOfRange =
      dueDate < recurrence.startDate ||
      (recurrence.endDate !== null && dueDate > recurrence.endDate);

    if (outOfRange) {
      if (row.invoiceId) {
        affectedInvoiceIds.add(row.invoiceId);
      }
      await tx
        .delete(transactions)
        .where(and(eq(transactions.id, row.id), eq(transactions.userId, userId)));
      removedPendingCount += 1;
      continue;
    }

    let nextInvoiceId: string | null = null;
    if (cardRow) {
      const cycle = resolveInvoiceCycleForPurchaseDate(dueDate, cardRow.closingDay, cardRow.dueDay);
      const invoice = await getOrCreateInvoiceForCycle(tx, userId, cardRow, cycle, now);
      nextInvoiceId = invoice.id;
      if (row.invoiceId && row.invoiceId !== nextInvoiceId) {
        affectedInvoiceIds.add(row.invoiceId);
      }
      affectedInvoiceIds.add(nextInvoiceId);
    } else if (row.invoiceId) {
      affectedInvoiceIds.add(row.invoiceId);
    }

    await tx
      .update(transactions)
      .set({
        scope: recurrence.scope,
        description: recurrence.description,
        amountCents: recurrence.amountCents,
        dueDate,
        pessimisticDueDate,
        accountId: recurrence.accountId,
        creditCardId: recurrence.creditCardId,
        invoiceId: nextInvoiceId,
        categoryId: recurrence.categoryId,
        version: row.version + 1,
        updatedAt: now,
      })
      .where(and(eq(transactions.id, row.id), eq(transactions.userId, userId)));

    if (!nextInvoiceId && recurrence.kind === 'expense' && row.amountCents !== recurrence.amountCents) {
      await rebalanceTransactionReservationsInTx(tx, userId, row.id, recurrence.amountCents, now);
    }

    updatedPendingCount += 1;
  }

  for (const invoiceId of affectedInvoiceIds) {
    const invoice = await lockInvoiceForUpdate(tx, userId, invoiceId, 'invoiceId');
    await recalculateAndSyncInvoiceState(tx, userId, invoice, todayIsoDate, now);
  }

  const windowStartDate =
    recurrence.startDate > todayIsoDate ? recurrence.startDate : todayIsoDate;

  const { createdCount } = await materializeRecurrenceOccurrencesInTx(tx, {
    userId,
    recurrence,
    referenceDate: todayIsoDate,
    windowStartDate,
    now,
  });

  return {
    updatedPendingCount,
    removedPendingCount,
    createdPendingCount: createdCount,
  };
}
