import crypto from 'node:crypto';
import { count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import {
  accounts,
  economicIndicators,
  expenseReservations,
  idempotencyKeys,
  transactions,
} from '../../src/server/db/schema/index';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('MOD-003 — Integracao PostgreSQL 16 (Carteira, Contas, Caixinhas, Reservas, Transferencias e CDI)', () => {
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

  it('executa CRUD de contas com Idempotency-Key, lock otimista 409 VERSION_CONFLICT e isolamento user_id', async () => {
    const userA = await createAuthenticatedTestUser(connection.db, {
      email: 'user-a@canario.test',
      name: 'Titular A',
    });
    const userB = await createAuthenticatedTestUser(connection.db, {
      email: 'user-b@canario.test',
      name: 'Titular B',
    });

    const createKey = crypto.randomUUID();
    const created = await userA.requestJson<{ account: { id: string; name: string; version: number; currentBalanceCents: number } }>(
      '/api/v1/accounts',
      {
        method: 'POST',
        idempotencyKey: createKey,
        body: {
          name: 'Conta Principal',
          role: 'operational',
          initialBalanceCents: 150_000,
        },
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.account.version).toBe(1);
    expect(created.body.account.currentBalanceCents).toBe(150_000);

    // Replay da mesma Idempotency-Key nao cria conta duplicada
    const replay = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      idempotencyKey: createKey,
      body: { name: 'Outra Conta', role: 'operational', initialBalanceCents: 999 },
    });
    expect(replay.status).toBe(201);
    expect(replay.body.account.id).toBe(created.body.account.id);

    const accountCount = await connection.db.select({ value: count() }).from(accounts);
    expect(accountCount[0]?.value).toBe(1);

    // Atualizacao valida incrementa version para 2
    const updated = await userA.requestJson<{ account: { id: string; name: string; version: number } }>(
      `/api/v1/accounts/${created.body.account.id}`,
      {
        method: 'PATCH',
        body: { name: 'Nubank Corrente', expectedVersion: 1 },
      },
    );
    expect(updated.status).toBe(200);
    expect(updated.body.account.name).toBe('Nubank Corrente');
    expect(updated.body.account.version).toBe(2);

    // Lock otimista: expectedVersion desatualizado retorna 409 VERSION_CONFLICT com serverSnapshot
    const conflict = await userA.requestJson<{
      error: { code: string; stateMutated: boolean; details: { currentVersion: number; serverSnapshot: { name: string } } };
    }>(`/api/v1/accounts/${created.body.account.id}`, {
      method: 'PATCH',
      body: { name: 'Nome Obsoleto', expectedVersion: 1 },
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('VERSION_CONFLICT');
    expect(conflict.body.error.stateMutated).toBe(false);
    expect(conflict.body.error.details.currentVersion).toBe(2);
    expect(conflict.body.error.details.serverSnapshot.name).toBe('Nubank Corrente');

    // Isolamento user_id: userB nao enxerga nem edita conta de userA
    const listB = await userB.requestJson<{ accounts: unknown[] }>('/api/v1/accounts');
    expect(listB.status).toBe(200);
    expect(listB.body.accounts).toHaveLength(0);

    const hijackB = await userB.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${created.body.account.id}`,
      {
        method: 'PATCH',
        body: { name: 'Hack', expectedVersion: 2 },
      },
    );
    expect(hijackB.status).toBe(422);
    expect(hijackB.body.error.stateMutated).toBe(false);
  });

  it('executa Bater Saldo (preview zero-escrita + confirmacao balance_adjustment) e Rendimento CDI com bloqueio YIELD_BALANCE_BELOW_CURRENT', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'titular@canario.test',
      name: 'Titular',
    });

    const checking = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 100_000 },
    });
    const reserve = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Reserva de Emergencia',
        role: 'emergency_reserve',
        initialBalanceCents: 500_000,
        cdiPercentBps: 10_000,
      },
    });

    // Preview de Bater Saldo nao escreve nada no banco
    const preview = await user.requestJson<{
      confirmed: boolean;
      differenceCents: number;
      adjustmentTransaction: unknown;
    }>(`/api/v1/accounts/${checking.body.account.id}/reconcile`, {
      method: 'POST',
      body: { bankBalanceCents: 125_000, confirm: false },
    });
    expect(preview.status).toBe(200);
    expect(preview.body.confirmed).toBe(false);
    expect(preview.body.differenceCents).toBe(25_000);
    expect(preview.body.adjustmentTransaction).toBeNull();
    expect((await connection.db.select({ value: count() }).from(transactions))[0]?.value).toBe(0);

    // Confirmacao de Bater Saldo gera balance_adjustment atomico
    const confirmed = await user.requestJson<{
      confirmed: boolean;
      newBalanceCents: number;
      adjustmentTransaction: { kind: string; direction: string; amountCents: number };
    }>(`/api/v1/accounts/${checking.body.account.id}/reconcile`, {
      method: 'POST',
      body: { bankBalanceCents: 125_000, confirm: true, date: '2026-05-10' },
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.confirmed).toBe(true);
    expect(confirmed.body.newBalanceCents).toBe(125_000);
    expect(confirmed.body.adjustmentTransaction.kind).toBe('balance_adjustment');
    expect(confirmed.body.adjustmentTransaction.direction).toBe('in');
    expect(confirmed.body.adjustmentTransaction.amountCents).toBe(25_000);

    // Rendimento por saldo inferior ao atual -> 422 YIELD_BALANCE_BELOW_CURRENT sem mutar estado (BR-009)
    const blockedYield = await user.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>(`/api/v1/accounts/${reserve.body.account.id}/yield`, {
      method: 'POST',
      body: { mode: 'bank_balance', valueCents: 490_000, date: '2026-05-15' },
    });
    expect(blockedYield.status).toBe(422);
    expect(blockedYield.body.error.code).toBe('YIELD_BALANCE_BELOW_CURRENT');
    expect(blockedYield.body.error.stateMutated).toBe(false);

    // Rendimento valido por bank_balance -> gera lancamento kind='yield' com a diferenca exata
    const validYield = await user.requestJson<{
      yieldCents: number;
      newBalanceCents: number;
      transaction: { kind: string; amountCents: number };
    }>(`/api/v1/accounts/${reserve.body.account.id}/yield`, {
      method: 'POST',
      body: { mode: 'bank_balance', valueCents: 504_200, date: '2026-05-15' },
    });
    expect(validYield.status).toBe(201);
    expect(validYield.body.yieldCents).toBe(4_200);
    expect(validYield.body.newBalanceCents).toBe(504_200);
    expect(validYield.body.transaction.kind).toBe('yield');
  });

  it('impõe invariantes ACID de Caixinha de Contas, Reservas e Transferencias pareadas (BR-003, BR-004)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'titular@canario.test',
      name: 'Titular',
    });

    const checking = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 300_000 },
    });
    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 0 },
    });

    // Transferencia atomica pareada: 1000,00 da Corrente -> Caixinha Contas
    const transfer = await user.requestJson<{
      transferGroupId: string;
      outTransaction: { id: string; version: number; amountCents: number };
      inTransaction: { id: string; amountCents: number };
    }>('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: checking.body.account.id,
        destinationAccountId: pocket.body.account.id,
        amountCents: 100_000,
        date: '2026-05-05',
      },
    });
    expect(transfer.status).toBe(201);
    expect(transfer.body.outTransaction.amountCents).toBe(100_000);
    expect(transfer.body.inTransaction.amountCents).toBe(100_000);

    // Cria despesa pendente de 800,00 e reserva 800,00 na Caixinha Contas
    const expense = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 80_000,
        description: 'Aluguel',
        dueDate: '2026-05-20',
        accountId: checking.body.account.id,
      },
    });
    expect(expense.status).toBe(201);

    const reservation = await user.requestJson<{
      reservation: { id: string; version: number };
      transactionCoverageStatus: string;
      pocketFreeBalanceCents: number;
    }>('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        transactionId: expense.body.transaction.id,
        reservedAmountCents: 80_000,
      },
    });
    expect(reservation.status).toBe(201);
    expect(reservation.body.transactionCoverageStatus).toBe('reserved');
    expect(reservation.body.pocketFreeBalanceCents).toBe(20_000);

    // Tentar transferir 300,00 saindo da Caixinha (saldo livre = 200,00) -> 409 POCKET_INSUFFICIENT_FREE_BALANCE
    const blockedWithdraw = await user.requestJson<{
      error: { code: string; stateMutated: boolean; details: { freeBalanceCents: number; requestedCents: number } };
    }>('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: pocket.body.account.id,
        destinationAccountId: checking.body.account.id,
        amountCents: 30_000,
        date: '2026-05-06',
      },
    });
    expect(blockedWithdraw.status).toBe(409);
    expect(blockedWithdraw.body.error.code).toBe('POCKET_INSUFFICIENT_FREE_BALANCE');
    expect(blockedWithdraw.body.error.stateMutated).toBe(false);
    expect(blockedWithdraw.body.error.details.freeBalanceCents).toBe(20_000);

    // Reduzir reserva de 800,00 para 500,00 libera 300,00 (saldo livre = 500,00)
    const reduced = await user.requestJson<{
      reservation: { version: number };
      transactionCoverageStatus: string;
      pocketFreeBalanceCents: number;
    }>(`/api/v1/reservations/${reservation.body.reservation.id}`, {
      method: 'PATCH',
      body: { reservedAmountCents: 50_000, expectedVersion: 1 },
    });
    expect(reduced.status).toBe(200);
    expect(reduced.body.transactionCoverageStatus).toBe('partially_reserved');
    expect(reduced.body.pocketFreeBalanceCents).toBe(50_000);

    // Agora transferencia de 300,00 saindo da Caixinha funciona
    const allowedWithdraw = await user.requestJson<{
      outTransaction: { id: string; version: number };
    }>('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: pocket.body.account.id,
        destinationAccountId: checking.body.account.id,
        amountCents: 30_000,
        date: '2026-05-06',
      },
    });
    expect(allowedWithdraw.status).toBe(201);

    // Desreservar libera os 500,00 restantes
    const deletedRes = await user.requestJson<{ deleted: boolean; releasedCents: number; pocketFreeBalanceCents: number }>(
      `/api/v1/reservations/${reservation.body.reservation.id}?expectedVersion=2`,
      { method: 'DELETE' },
    );
    expect(deletedRes.status).toBe(200);
    expect(deletedRes.body.deleted).toBe(true);
    expect(deletedRes.body.releasedCents).toBe(50_000);
    expect(deletedRes.body.pocketFreeBalanceCents).toBe(70_000);

    // Editar uma perna da transferencia inicial atualiza ambas atomicamente (BR-003)
    const editedTransfer = await user.requestJson<{ transaction: { amountCents: number; version: number } }>(
      `/api/v1/transactions/${transfer.body.outTransaction.id}`,
      {
        method: 'PATCH',
        body: { amountCents: 110_000, expectedVersion: 1 },
      },
    );
    expect(editedTransfer.status).toBe(200);
    const legsAfterEdit = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.transferGroupId, transfer.body.transferGroupId));
    expect(legsAfterEdit).toHaveLength(2);
    expect(legsAfterEdit.every((leg) => leg.amountCents === 110_000 && leg.version === 2)).toBe(true);

    // Excluir uma perna da transferencia de saque (300,00) exclui ambas atomicamente (BR-003)
    const deletedWithdraw = await user.requestJson<{ deletedIds: string[] }>(
      `/api/v1/transactions/${allowedWithdraw.body.outTransaction.id}?expectedVersion=1`,
      { method: 'DELETE' },
    );
    expect(deletedWithdraw.status).toBe(200);
    expect(deletedWithdraw.body.deletedIds).toHaveLength(2);

    // Agora excluir uma perna da transferencia inicial tambem exclui ambas atomicamente (BR-003)
    const deletedTransfer = await user.requestJson<{ deletedIds: string[] }>(
      `/api/v1/transactions/${transfer.body.outTransaction.id}?expectedVersion=2`,
      { method: 'DELETE' },
    );
    expect(deletedTransfer.status).toBe(200);
    expect(deletedTransfer.body.deletedIds).toHaveLength(2);
  });

  it('retorna GET /api/v1/wallet com Patrimonio, Evolucao 6/12m, CDI e Reserva de Emergencia com ZERO escritas', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'titular@canario.test',
      name: 'Titular',
    });

    await connection.db.insert(economicIndicators).values({
      code: 'CDI_ANNUAL',
      rateBps: 1315,
      referenceDate: '2026-05-01',
    });

    const checking = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 200_000 },
    });
    await user.requestJson('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Reserva',
        role: 'emergency_reserve',
        initialBalanceCents: 1_200_000,
        cdiPercentBps: 10_000,
      },
    });
    await user.requestJson('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Casamento',
        role: 'goal_pocket',
        initialBalanceCents: 300_000,
        cdiPercentBps: 11_000,
        targetAmountCents: 1_000_000,
        targetDate: '2028-05-01',
      },
    });

    // Despesa paga de 4000,00 -> custo medio mensal = 4000,00 -> cobertura = 12000 / 4000 = 3 meses
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 400_000,
        description: 'Custo de vida',
        dueDate: '2026-05-05',
        paidDate: '2026-05-05',
        accountId: checking.body.account.id,
      },
    });

    const beforeKeys = (await connection.db.select({ value: count() }).from(idempotencyKeys))[0]?.value;
    const beforeTx = (await connection.db.select({ value: count() }).from(transactions))[0]?.value;

    const walletRes = await user.requestJson<{
      patrimony: {
        totalCents: number;
        byRole: {
          operationalCents: number;
          billsPocketCents: number;
          goalPocketCents: number;
          emergencyReserveCents: number;
        };
        evolution: Array<{ month: string; totalCents: number }>;
      };
      cdi: { annualRateBps: number; isFallback: boolean };
      emergencyReserve: { coverageMonths: number; averageMonthlyCostCents: number };
      accounts: Array<{ role: string; cdiProjection: unknown }>;
    }>('/api/v1/wallet?evolutionMonths=12');

    expect(walletRes.status).toBe(200);
    expect(walletRes.body.cdi).toEqual({
      annualRateBps: 1315,
      referenceDate: '2026-05-01',
      isFallback: false,
    });
    expect(walletRes.body.patrimony.evolution).toHaveLength(12);
    expect(walletRes.body.patrimony.totalCents).toBe(
      walletRes.body.patrimony.byRole.operationalCents +
        walletRes.body.patrimony.byRole.billsPocketCents +
        walletRes.body.patrimony.byRole.goalPocketCents +
        walletRes.body.patrimony.byRole.emergencyReserveCents,
    );
    expect(walletRes.body.emergencyReserve.averageMonthlyCostCents).toBe(400_000);
    expect(walletRes.body.emergencyReserve.coverageMonths).toBe(3);

    // Zero escritas em GET /api/v1/wallet (ARC-PERF-001)
    expect((await connection.db.select({ value: count() }).from(idempotencyKeys))[0]?.value).toBe(beforeKeys);
    expect((await connection.db.select({ value: count() }).from(transactions))[0]?.value).toBe(beforeTx);
  });

  it('impõe constraints CHECK no PostgreSQL para transactions e expense_reservations', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'titular@canario.test',
      name: 'Titular',
    });
    const [acc] = await connection.db
      .insert(accounts)
      .values({ userId: user.user.id, name: 'Conta', role: 'bills_pocket' })
      .returning();

    // CHECK: paid sem paid_at/paid_date deve falhar no Postgres
    await expect(
      connection.db.execute(sql`
        INSERT INTO transactions (user_id, kind, direction, scope, status, amount_cents, description, due_date, account_id)
        VALUES (${user.user.id}, 'expense', 'out', 'personal', 'paid', 1000, 'Invalido', '2026-05-01', ${acc!.id})
      `),
    ).rejects.toThrow();

    // CHECK: expense_reservations sem transaction_id e sem invoice_id deve falhar no Postgres
    await expect(
      connection.db.execute(sql`
        INSERT INTO expense_reservations (user_id, bills_pocket_account_id, reserved_amount_cents)
        VALUES (${user.user.id}, ${acc!.id}, 1000)
      `),
    ).rejects.toThrow();

    expect((await connection.db.select({ value: count() }).from(expenseReservations))[0]?.value).toBe(0);
  });
});
