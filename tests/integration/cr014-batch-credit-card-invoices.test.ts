import crypto from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BatchTransactionsResponseDto } from '../../src/domain/contracts/transactions';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import {
  creditCardInvoices,
  expenseReservations,
  invoicePayments,
  transactions,
} from '../../src/server/db/schema/index';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

interface ErrorBody {
  error: {
    code: string;
    message: string;
    stateMutated: boolean;
  };
}

describe('CR-014 — Integracao PostgreSQL 16 (Lote de Faturas de Cartao no Radar — ACID, BR-004, BR-008, BR-012)', () => {
  let connection: DatabaseConnection;
  let releaseLock: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    releaseLock = await acquireIntegrationDbLock(INTEGRATION_DATABASE_URL);
    await runMigrations(INTEGRATION_DATABASE_URL);
    connection = createDatabase(INTEGRATION_DATABASE_URL);
  });

  beforeEach(async () => {
    await resetDatabase(connection.db);
  });

  afterAll(async () => {
    if (connection) {
      await connection.close();
    }
    if (releaseLock) {
      await releaseLock();
    }
  });

  async function createCardWithInvoiceExpense(
    user: Awaited<ReturnType<typeof createAuthenticatedTestUser>>,
    params: {
      cardName: string;
      defaultAccountId?: string | null;
      amountCents: number;
      description: string;
      purchaseDate: string;
    },
  ): Promise<{ cardId: string; invoiceId: string; itemId: string }> {
    const cardRes = await user.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: params.cardName,
        limitCents: 1_000_000,
        closingDay: 5,
        dueDay: 15,
        defaultAccountId: params.defaultAccountId ?? null,
      },
    });
    expect(cardRes.status).toBe(201);

    const txRes = await user.requestJson<{
      transaction: { id: string; invoiceId: string };
    }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: params.amountCents,
        description: params.description,
        dueDate: params.purchaseDate,
        creditCardId: cardRes.body.card.id,
      },
    });
    expect(txRes.status).toBe(201);

    return {
      cardId: cardRes.body.card.id,
      invoiceId: txRes.body.transaction.invoiceId,
      itemId: txRes.body.transaction.id,
    };
  }

  it('reserva em lote apenas faturas e lote misto (sem reserva, parcialmente reservada na mesma e outra caixinha, 100% reservada no-op e parcialmente paga)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-reserve@canario.test',
      name: 'Titular Reserva',
    });

    const opAcc = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 500_000 },
    });
    const pocketA = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas A', role: 'bills_pocket', initialBalanceCents: 500_000 },
    });
    const pocketB = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas B', role: 'bills_pocket', initialBalanceCents: 200_000 },
    });

    // Fatura 1: R$ 100,00 sem reserva
    const f1 = await createCardWithInvoiceExpense(user, {
      cardName: 'Nubank',
      amountCents: 10_000,
      description: 'Compra F1',
      purchaseDate: '2026-06-01',
    });

    // Fatura 2: R$ 200,00 parcialmente reservada (R$ 50,00 na pocketA -> uncovered 150,00)
    const f2 = await createCardWithInvoiceExpense(user, {
      cardName: 'Inter',
      amountCents: 20_000,
      description: 'Compra F2',
      purchaseDate: '2026-06-01',
    });
    const resF2 = await user.requestJson<{ reservation: { id: string; version: number } }>(
      '/api/v1/reservations',
      {
        method: 'POST',
        body: {
          billsPocketAccountId: pocketA.body.account.id,
          invoiceId: f2.invoiceId,
          reservedAmountCents: 5_000,
        },
      },
    );
    expect(resF2.status).toBe(201);

    // Fatura 3: R$ 120,00 parcialmente reservada na pocketB (R$ 40,00) -> reservar na pocketA deve criar nova reserva de R$ 80,00
    const f3 = await createCardWithInvoiceExpense(user, {
      cardName: 'Itau',
      amountCents: 12_000,
      description: 'Compra F3',
      purchaseDate: '2026-06-01',
    });
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketB.body.account.id,
        invoiceId: f3.invoiceId,
        reservedAmountCents: 4_000,
      },
    });

    // Fatura 4: R$ 80,00 ja 100% reservada na pocketA -> deve ser no-op seguro
    const f4 = await createCardWithInvoiceExpense(user, {
      cardName: 'C6',
      amountCents: 8_000,
      description: 'Compra F4',
      purchaseDate: '2026-06-01',
    });
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketA.body.account.id,
        invoiceId: f4.invoiceId,
        reservedAmountCents: 8_000,
      },
    });

    // Fatura 5: R$ 300,00 parcialmente paga (R$ 100,00 pagos -> remaining = R$ 200,00)
    const f5 = await createCardWithInvoiceExpense(user, {
      cardName: 'XP',
      amountCents: 30_000,
      description: 'Compra F5',
      purchaseDate: '2026-06-01',
    });
    const partialPay = await user.requestJson(`/api/v1/invoices/${f5.invoiceId}/payments`, {
      method: 'POST',
      body: {
        paymentType: 'generic_partial',
        amountCents: 10_000,
        accountId: opAcc.body.account.id,
        paidDate: '2026-06-02',
      },
    });
    expect(partialPay.status).toBe(201);

    // 1) Lote somente faturas (F1, F2, F3, F4) na pocketA:
    // Total necessario na pocketA: F1(10_000) + F2(15_000) + F3(8_000) + F4(0) = 33_000
    const onlyInvoicesBatch = await user.requestJson<BatchTransactionsResponseDto>(
      '/api/v1/transactions/batch',
      {
        method: 'POST',
        body: {
          action: 'reserve',
          invoiceIds: [f1.invoiceId, f2.invoiceId, f3.invoiceId, f4.invoiceId],
          billsPocketAccountId: pocketA.body.account.id,
        },
      },
    );
    expect(onlyInvoicesBatch.status).toBe(200);
    expect(onlyInvoicesBatch.body.action).toBe('reserve');
    expect(onlyInvoicesBatch.body.processedCount).toBe(4);
    expect(onlyInvoicesBatch.body.transactions).toHaveLength(0);
    expect(onlyInvoicesBatch.body.invoices).toHaveLength(4);

    for (const invDto of onlyInvoicesBatch.body.invoices) {
      expect(invDto.uncoveredCents).toBe(0);
      expect(invDto.coverageStatus).toBe('reserved');
      expect(invDto.reservedCents).toBe(invDto.remainingCents);
    }

    // Verifica que F2 fez UPDATE (version === 2) com 20_000 na pocketA
    const f2ResRows = await connection.db
      .select()
      .from(expenseReservations)
      .where(
        and(
          eq(expenseReservations.userId, user.user.id),
          eq(expenseReservations.invoiceId, f2.invoiceId),
        ),
      );
    expect(f2ResRows).toHaveLength(1);
    expect(f2ResRows[0]!.reservedAmountCents).toBe(20_000);
    expect(f2ResRows[0]!.version).toBe(2);

    // Verifica que F3 tem duas reservas somando 12_000 (4_000 na pocketB + 8_000 na pocketA)
    const f3ResRows = await connection.db
      .select()
      .from(expenseReservations)
      .where(
        and(
          eq(expenseReservations.userId, user.user.id),
          eq(expenseReservations.invoiceId, f3.invoiceId),
        ),
      );
    expect(f3ResRows).toHaveLength(2);
    expect(f3ResRows.reduce((acc, r) => acc + r.reservedAmountCents, 0)).toBe(12_000);

    // Verifica que F4 (ja 100% reservada) continuou com 1 unica reserva e version === 1 (no-op)
    const f4ResRows = await connection.db
      .select()
      .from(expenseReservations)
      .where(
        and(
          eq(expenseReservations.userId, user.user.id),
          eq(expenseReservations.invoiceId, f4.invoiceId),
        ),
      );
    expect(f4ResRows).toHaveLength(1);
    expect(f4ResRows[0]!.version).toBe(1);

    // 2) Lote misto: despesa comum (R$ 150,00) + fatura parcialmente paga F5 (remaining R$ 200,00)
    // pocketA tem saldo 500_000 e ja reservado: 5_000 + 8_000 + 33_000 = 46_000 -> livre = 454_000
    const pendingExpense = await user.requestJson<{ transaction: { id: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 15_000,
          description: 'Internet',
          dueDate: '2026-06-15',
          accountId: opAcc.body.account.id,
        },
      },
    );
    expect(pendingExpense.status).toBe(201);

    const mixedBatch = await user.requestJson<BatchTransactionsResponseDto>(
      '/api/v1/transactions/batch',
      {
        method: 'POST',
        body: {
          action: 'reserve',
          transactionIds: [pendingExpense.body.transaction.id],
          invoiceIds: [f5.invoiceId],
          billsPocketAccountId: pocketA.body.account.id,
        },
      },
    );
    expect(mixedBatch.status).toBe(200);
    expect(mixedBatch.body.processedCount).toBe(2);
    expect(mixedBatch.body.transactions).toHaveLength(1);
    expect(mixedBatch.body.transactions[0]!.reservedAmountCents).toBe(15_000);
    expect(mixedBatch.body.transactions[0]!.coverageStatus).toBe('reserved');
    expect(mixedBatch.body.invoices).toHaveLength(1);
    expect(mixedBatch.body.invoices[0]!).toMatchObject({
      id: f5.invoiceId,
      status: 'partially_paid',
      remainingCents: 20_000,
      reservedCents: 20_000,
      uncoveredCents: 0,
      coverageStatus: 'reserved',
    });
  });

  it('bloqueia reserve em lote com 409 POCKET_INSUFFICIENT_FREE_BALANCE e rollback integral quando soma de despesas + faturas excede saldo livre', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-insufficient@canario.test',
      name: 'Titular Saldo Insuficiente',
    });

    const opAcc = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 100_000 },
    });
    // Caixinha com apenas R$ 250,00 livres
    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha', role: 'bills_pocket', initialBalanceCents: 25_000 },
    });

    // Despesa de R$ 150,00 (cabe sozinha) + Fatura de R$ 150,00 (cabe sozinha), soma = R$ 300,00 > R$ 250,00
    const exp = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 15_000,
        description: 'Luz',
        dueDate: '2026-06-15',
        accountId: opAcc.body.account.id,
      },
    });
    const inv = await createCardWithInvoiceExpense(user, {
      cardName: 'Nubank',
      amountCents: 15_000,
      description: 'Compra Cartao',
      purchaseDate: '2026-06-01',
    });

    const failed = await user.requestJson<ErrorBody>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'reserve',
        transactionIds: [exp.body.transaction.id],
        invoiceIds: [inv.invoiceId],
        billsPocketAccountId: pocket.body.account.id,
      },
    });

    expect(failed.status).toBe(409);
    expect(failed.body.error.code).toBe('POCKET_INSUFFICIENT_FREE_BALANCE');
    expect(failed.body.error.stateMutated).toBe(false);

    // Rollback integral: nenhuma reserva gravada
    const totalRes = (await connection.db.select({ value: count() }).from(expenseReservations))[0]
      ?.value;
    expect(totalRes).toBe(0);
  });

  it('rejeita todo o lote com 422 VALIDATION_ERROR (stateMutated: false) se houver fatura ja quitada, inexistente ou de outro usuario', async () => {
    const userA = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-owner-a@canario.test',
      name: 'Usuario A',
    });
    const userB = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-owner-b@canario.test',
      name: 'Usuario B',
    });

    const opA = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente A', role: 'operational', initialBalanceCents: 500_000 },
    });
    const pocketA = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha A', role: 'bills_pocket', initialBalanceCents: 500_000 },
    });

    const validExpense = await userA.requestJson<{ transaction: { id: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 10_000,
          description: 'Despesa Valida',
          dueDate: '2026-06-15',
          accountId: opA.body.account.id,
        },
      },
    );

    // Fatura ja quitada
    const paidInv = await createCardWithInvoiceExpense(userA, {
      cardName: 'Nubank',
      amountCents: 10_000,
      description: 'Compra Quitada',
      purchaseDate: '2026-06-01',
    });
    const payRes = await userA.requestJson(`/api/v1/invoices/${paidInv.invoiceId}/payments`, {
      method: 'POST',
      body: { paymentType: 'full', accountId: opA.body.account.id },
    });
    expect(payRes.status).toBe(201);

    // Fatura de outro usuario (userB)
    const userBInv = await createCardWithInvoiceExpense(userB, {
      cardName: 'Cartao B',
      amountCents: 20_000,
      description: 'Compra B',
      purchaseDate: '2026-06-01',
    });

    // 1) Reserve com despesa valida + fatura ja quitada -> 422 + rollback
    const reservePaidInv = await userA.requestJson<ErrorBody>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'reserve',
        transactionIds: [validExpense.body.transaction.id],
        invoiceIds: [paidInv.invoiceId],
        billsPocketAccountId: pocketA.body.account.id,
      },
    });
    expect(reservePaidInv.status).toBe(422);
    expect(reservePaidInv.body.error.code).toBe('VALIDATION_ERROR');
    expect(reservePaidInv.body.error.stateMutated).toBe(false);

    // 2) Settle com despesa valida + fatura ja quitada -> 422 + rollback (despesa continua pending)
    const settlePaidInv = await userA.requestJson<ErrorBody>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'settle',
        transactionIds: [validExpense.body.transaction.id],
        invoiceIds: [paidInv.invoiceId],
      },
    });
    expect(settlePaidInv.status).toBe(422);
    expect(settlePaidInv.body.error.code).toBe('VALIDATION_ERROR');
    expect(settlePaidInv.body.error.stateMutated).toBe(false);

    // 3) Settle com fatura de outro usuario -> 422 + rollback
    const settleOtherUser = await userA.requestJson<ErrorBody>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'settle',
        transactionIds: [validExpense.body.transaction.id],
        invoiceIds: [userBInv.invoiceId],
      },
    });
    expect(settleOtherUser.status).toBe(422);
    expect(settleOtherUser.body.error.code).toBe('VALIDATION_ERROR');
    expect(settleOtherUser.body.error.stateMutated).toBe(false);

    // 4) Settle com fatura inexistente -> 422 + rollback
    const settleMissing = await userA.requestJson<ErrorBody>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'settle',
        invoiceIds: [crypto.randomUUID()],
      },
    });
    expect(settleMissing.status).toBe(422);
    expect(settleMissing.body.error.code).toBe('VALIDATION_ERROR');
    expect(settleMissing.body.error.stateMutated).toBe(false);

    // Despesa valida permanece intocada (pending e sem reserva)
    const [txRow] = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, validExpense.body.transaction.id));
    expect(txRow!.status).toBe('pending');

    const totalRes = (await connection.db.select({ value: count() }).from(expenseReservations))[0]
      ?.value;
    expect(totalRes).toBe(0);
  });

  it('quita lote misto com fatura parcialmente paga, parcialmente reservada e 100% reservada usando conta operacional padrao (BR-008), preservando paid_at e liberando reservas (BR-004)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-settle-default@canario.test',
      name: 'Titular Quitar Padrao',
    });

    // Cria primeiro emergency_reserve e goal_pocket para garantir que BR-008 NUNCA as escolhe
    const emergencyAcc = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Reserva Emergencia', role: 'emergency_reserve', initialBalanceCents: 900_000 },
    });
    const goalAcc = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Viagem', role: 'goal_pocket', initialBalanceCents: 900_000 },
    });
    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 500_000 },
    });
    // Primeira operacional (fallback canonico)
    const opPrimary = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente Principal', role: 'operational', initialBalanceCents: 800_000 },
    });
    // Segunda operacional (usada como card.defaultAccountId no cartao 2)
    const opSecondary = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente Secundaria', role: 'operational', initialBalanceCents: 800_000 },
    });

    // Cartao 1 sem defaultAccountId -> deve usar opPrimary (fallback operational), nunca emergency/goal
    const card1 = await user.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: { name: 'Nubank', limitCents: 500_000, closingDay: 5, dueDay: 15 },
    });
    const item1A = await user.requestJson<{ transaction: { id: string; invoiceId: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 10_000,
          description: 'Item Ja Pago',
          dueDate: '2026-06-01',
          creditCardId: card1.body.card.id,
        },
      },
    );
    const item1B = await user.requestJson<{ transaction: { id: string; invoiceId: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 15_000,
          description: 'Item Pendente',
          dueDate: '2026-06-02',
          creditCardId: card1.body.card.id,
        },
      },
    );
    const inv1Id = item1A.body.transaction.invoiceId;

    // Pagamento parcial por item especifico (item1A) em data anterior
    const partialRes = await user.requestJson<{ payment: { id: string } }>(
      `/api/v1/invoices/${inv1Id}/payments`,
      {
        method: 'POST',
        body: {
          paymentType: 'specific_items',
          itemIds: [item1A.body.transaction.id],
          accountId: opPrimary.body.account.id,
          paidDate: '2026-06-05',
        },
      },
    );
    expect(partialRes.status).toBe(201);

    const [item1ABefore] = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, item1A.body.transaction.id));
    expect(item1ABefore!.status).toBe('paid');
    const originalPaidAt = item1ABefore!.paidAt!.toISOString();
    const originalPaymentId = item1ABefore!.invoicePaymentId;

    // Reserva parcial de R$ 50,00 sobre inv1 (remaining = R$ 150,00)
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        invoiceId: inv1Id,
        reservedAmountCents: 5_000,
      },
    });

    // Cartao 2 com defaultAccountId = opSecondary -> 100% reservada na bills_pocket
    const inv2 = await createCardWithInvoiceExpense(user, {
      cardName: 'Itau',
      defaultAccountId: opSecondary.body.account.id,
      amountCents: 20_000,
      description: 'Compra Itau',
      purchaseDate: '2026-06-01',
    });
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        invoiceId: inv2.invoiceId,
        reservedAmountCents: 20_000,
      },
    });

    // Despesa comum pendente (R$ 80,00) tambem reservada na pocket
    const commonExp = await user.requestJson<{ transaction: { id: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 8_000,
          description: 'Agua',
          dueDate: '2026-06-15',
          accountId: opPrimary.body.account.id,
        },
      },
    );
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        transactionId: commonExp.body.transaction.id,
        reservedAmountCents: 8_000,
      },
    });

    // Quitar lote misto SEM accountId (BR-008)
    const settleBatch = await user.requestJson<BatchTransactionsResponseDto>(
      '/api/v1/transactions/batch',
      {
        method: 'POST',
        body: {
          action: 'settle',
          transactionIds: [commonExp.body.transaction.id],
          invoiceIds: [inv1Id, inv2.invoiceId],
          paidDate: '2026-06-15',
        },
      },
    );
    expect(settleBatch.status).toBe(200);
    expect(settleBatch.body.action).toBe('settle');
    expect(settleBatch.body.processedCount).toBe(3);
    expect(settleBatch.body.transactions).toHaveLength(1);
    expect(settleBatch.body.transactions[0]!.status).toBe('paid');
    expect(settleBatch.body.invoices).toHaveLength(2);

    for (const invRes of settleBatch.body.invoices) {
      expect(invRes.status).toBe('paid');
      expect(invRes.remainingCents).toBe(0);
      expect(invRes.reservedCents).toBe(0);
      expect(invRes.uncoveredCents).toBe(0);
      expect(invRes.coverageStatus).toBe('unreserved');
    }

    // Verifica invoice_payments criados:
    // inv1: novo pagamento 'full' de 15_000 na opPrimary (nunca emergency/goal)
    const inv1Payments = await connection.db
      .select()
      .from(invoicePayments)
      .where(eq(invoicePayments.invoiceId, inv1Id));
    expect(inv1Payments).toHaveLength(2);
    const fullPaymentInv1 = inv1Payments.find((p) => p.paymentType === 'full');
    expect(fullPaymentInv1).toBeDefined();
    expect(fullPaymentInv1!.amountCents).toBe(15_000);
    expect(fullPaymentInv1!.accountId).toBe(opPrimary.body.account.id);
    expect(fullPaymentInv1!.accountId).not.toBe(emergencyAcc.body.account.id);
    expect(fullPaymentInv1!.accountId).not.toBe(goalAcc.body.account.id);

    // inv2: pagamento 'full' de 20_000 na opSecondary (defaultAccountId do cartao)
    const inv2Payments = await connection.db
      .select()
      .from(invoicePayments)
      .where(eq(invoicePayments.invoiceId, inv2.invoiceId));
    expect(inv2Payments).toHaveLength(1);
    expect(inv2Payments[0]!.paymentType).toBe('full');
    expect(inv2Payments[0]!.amountCents).toBe(20_000);
    expect(inv2Payments[0]!.accountId).toBe(opSecondary.body.account.id);

    // Item ja pago anteriormente preservou paid_at e invoice_payment_id originais
    const [item1AAfter] = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, item1A.body.transaction.id));
    expect(item1AAfter!.paidAt!.toISOString()).toBe(originalPaidAt);
    expect(item1AAfter!.invoicePaymentId).toBe(originalPaymentId);

    // Item pendente foi marcado como paid com o novo invoicePaymentId
    const [item1BAfter] = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, item1B.body.transaction.id));
    expect(item1BAfter!.status).toBe('paid');
    expect(item1BAfter!.invoicePaymentId).toBe(fullPaymentInv1!.id);

    // Todas as reservas na bills_pocket foram liberadas automaticamente (BR-004)
    const remainingRes = (
      await connection.db.select({ value: count() }).from(expenseReservations)
    )[0]?.value;
    expect(remainingRes).toBe(0);
  });

  it('falha todo o lote em settle sem accountId quando nao existe conta operational ativa (nunca usa emergency_reserve ou goal_pocket)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-no-operational@canario.test',
      name: 'Sem Operacional',
    });

    await user.requestJson('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Reserva', role: 'emergency_reserve', initialBalanceCents: 500_000 },
    });
    await user.requestJson('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Meta', role: 'goal_pocket', initialBalanceCents: 500_000 },
    });

    const inv = await createCardWithInvoiceExpense(user, {
      cardName: 'Nubank',
      amountCents: 10_000,
      description: 'Compra',
      purchaseDate: '2026-06-01',
    });

    const res = await user.requestJson<ErrorBody>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'settle',
        invoiceIds: [inv.invoiceId],
      },
    });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.stateMutated).toBe(false);

    const paymentsCount = (await connection.db.select({ value: count() }).from(invoicePayments))[0]
      ?.value;
    expect(paymentsCount).toBe(0);
  });

  it('quita lote pela bills_pocket consumindo reservas e faz rollback integral em 409 POCKET_INSUFFICIENT_FREE_BALANCE', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-settle-pocket@canario.test',
      name: 'Titular Pocket Settle',
    });

    // Caixinha com R$ 300,00 de saldo total
    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 30_000 },
    });

    // Fatura 1: R$ 150,00 (100% reservada na pocket -> consome 150,00)
    const inv1 = await createCardWithInvoiceExpense(user, {
      cardName: 'Nubank',
      amountCents: 15_000,
      description: 'Compra 1',
      purchaseDate: '2026-06-01',
    });
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        invoiceId: inv1.invoiceId,
        reservedAmountCents: 15_000,
      },
    });

    // Fatura 2: R$ 150,00 (parcialmente reservada em R$ 100,00 -> precisa de R$ 50,00 livres; livre atual = 300 - 250 = 50 -> cabe exato!)
    const inv2 = await createCardWithInvoiceExpense(user, {
      cardName: 'Inter',
      amountCents: 15_000,
      description: 'Compra 2',
      purchaseDate: '2026-06-01',
    });
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        invoiceId: inv2.invoiceId,
        reservedAmountCents: 10_000,
      },
    });

    // Fatura 3: R$ 50,00 (nao reservada) -> incluir no lote excede saldo livre (precisa de 50 + 50 = 100 > 50 livres)
    const inv3 = await createCardWithInvoiceExpense(user, {
      cardName: 'C6',
      amountCents: 5_000,
      description: 'Compra 3',
      purchaseDate: '2026-06-01',
    });

    // 1) Lote com inv1 + inv2 + inv3 pela pocket deve falhar com 409 e rollback total (nem inv1 nem inv2 quitadas)
    const failed = await user.requestJson<ErrorBody>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'settle',
        invoiceIds: [inv1.invoiceId, inv2.invoiceId, inv3.invoiceId],
        accountId: pocket.body.account.id,
      },
    });
    expect(failed.status).toBe(409);
    expect(failed.body.error.code).toBe('POCKET_INSUFFICIENT_FREE_BALANCE');
    expect(failed.body.error.stateMutated).toBe(false);

    const paymentsAfterFail = (
      await connection.db.select({ value: count() }).from(invoicePayments)
    )[0]?.value;
    expect(paymentsAfterFail).toBe(0);

    const resAfterFail = (await connection.db.select({ value: count() }).from(expenseReservations))[0]
      ?.value;
    expect(resAfterFail).toBe(2);

    // 2) Lote com inv1 + inv2 pela pocket consome exatamente os R$ 250,00 reservados + R$ 50,00 livres
    const ok = await user.requestJson<BatchTransactionsResponseDto>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'settle',
        invoiceIds: [inv1.invoiceId, inv2.invoiceId],
        accountId: pocket.body.account.id,
        paidDate: '2026-06-15',
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.processedCount).toBe(2);
    expect(ok.body.invoices.every((i) => i.status === 'paid' && i.remainingCents === 0)).toBe(true);

    const resAfterOk = (await connection.db.select({ value: count() }).from(expenseReservations))[0]
      ?.value;
    expect(resAfterOk).toBe(0);

    const [inv1Db] = await connection.db
      .select()
      .from(creditCardInvoices)
      .where(eq(creditCardInvoices.id, inv1.invoiceId));
    expect(inv1Db!.status).toBe('paid');
  });

  it('garante idempotencia (BR-012) em reserve e settle de lote com faturas sem duplicar reservas, pagamentos ou transacoes de caixa', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr014-idempotency@canario.test',
      name: 'Titular Idempotente',
    });

    const opAcc = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 500_000 },
    });
    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha', role: 'bills_pocket', initialBalanceCents: 500_000 },
    });

    const exp = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 10_000,
        description: 'Aluguel',
        dueDate: '2026-06-15',
        accountId: opAcc.body.account.id,
      },
    });
    const inv = await createCardWithInvoiceExpense(user, {
      cardName: 'Nubank',
      amountCents: 20_000,
      description: 'Supermercado',
      purchaseDate: '2026-06-01',
    });

    // 1) Reserve com a mesma Idempotency-Key duas vezes
    const reserveKey = crypto.randomUUID();
    const reservePayload = {
      action: 'reserve',
      transactionIds: [exp.body.transaction.id],
      invoiceIds: [inv.invoiceId],
      billsPocketAccountId: pocket.body.account.id,
    };

    const r1 = await user.requestJson<BatchTransactionsResponseDto>('/api/v1/transactions/batch', {
      method: 'POST',
      idempotencyKey: reserveKey,
      body: reservePayload,
    });
    const r2 = await user.requestJson<BatchTransactionsResponseDto>('/api/v1/transactions/batch', {
      method: 'POST',
      idempotencyKey: reserveKey,
      body: reservePayload,
    });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r2.body).toEqual(r1.body);

    const resCount = (await connection.db.select({ value: count() }).from(expenseReservations))[0]
      ?.value;
    expect(resCount).toBe(2);

    // 2) Settle com a mesma Idempotency-Key duas vezes
    const settleKey = crypto.randomUUID();
    const settlePayload = {
      action: 'settle',
      transactionIds: [exp.body.transaction.id],
      invoiceIds: [inv.invoiceId],
      paidDate: '2026-06-15',
    };

    const s1 = await user.requestJson<BatchTransactionsResponseDto>('/api/v1/transactions/batch', {
      method: 'POST',
      idempotencyKey: settleKey,
      body: settlePayload,
    });
    const s2 = await user.requestJson<BatchTransactionsResponseDto>('/api/v1/transactions/batch', {
      method: 'POST',
      idempotencyKey: settleKey,
      body: settlePayload,
    });

    expect(s1.status).toBe(200);
    expect(s2.status).toBe(200);
    expect(s2.body).toEqual(s1.body);

    // Exatamente 1 registro em invoice_payments e nenhuma duplicacao de transacao de caixa
    const invPaymentsCount = (
      await connection.db
        .select({ value: count() })
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, inv.invoiceId))
    )[0]?.value;
    expect(invPaymentsCount).toBe(1);
  });
});
