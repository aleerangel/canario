import crypto from 'node:crypto';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import {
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

describe('MOD-002 — Integracao PostgreSQL 16 (Extrato, Cursor, Quitar, Reequilibrio, Lote e Categorias)', () => {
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

  it('cria categorias (both), lancamentos parcelados (BR-008) e pagina extrato por cursor deterministico com filtros e zero escritas', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'titular@canario.test',
      name: 'Titular',
    });

    const acc = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 100_000 },
    });

    const cat = await user.requestJson<{ category: { id: string; type: string } }>(
      '/api/v1/categories',
      {
        method: 'POST',
        body: { name: 'Servicos Gerais', type: 'both', scope: 'business', colorToken: 'accent.solid' },
      },
    );
    expect(cat.status).toBe(201);
    expect(cat.body.category.type).toBe('both');

    // GET /api/v1/categories filtrando type=expense inclui categorias 'both'
    const listedCats = await user.requestJson<{ categories: Array<{ id: string }> }>(
      '/api/v1/categories?scope=business&type=expense',
    );
    expect(listedCats.status).toBe(200);
    expect(listedCats.body.categories).toHaveLength(1);

    // Cria despesa parcelada em 3x de R$ 100,00 -> [3334, 3333, 3333]
    const installments = await user.requestJson<{
      transactions: Array<{ id: string; amountCents: number; installmentNumber: number; dueDate: string }>;
    }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'business',
        status: 'pending',
        amountCents: 10_000,
        description: 'Equipamento',
        dueDate: '2026-05-10',
        accountId: acc.body.account.id,
        categoryId: cat.body.category.id,
        installmentTotal: 3,
      },
    });
    expect(installments.status).toBe(201);
    expect(installments.body.transactions.map((t) => t.amountCents)).toEqual([3_334, 3_333, 3_333]);
    expect(installments.body.transactions.map((t) => t.dueDate)).toEqual([
      '2026-05-10',
      '2026-06-10',
      '2026-07-10',
    ]);

    // Cria mais 2 lancamentos pessoais para testar paginacao por cursor (limit=2) e filtros
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 500_000,
        description: 'Salario Mensal',
        dueDate: '2026-05-05',
        paidDate: '2026-05-05',
        accountId: acc.body.account.id,
      },
    });
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        status: 'paid',
        amountCents: 15_000,
        description: 'Estorno Mercado',
        dueDate: '2026-05-12',
        paidDate: '2026-05-12',
        accountId: acc.body.account.id,
      },
    });

    const beforeKeys = (await connection.db.select({ value: count() }).from(idempotencyKeys))[0]?.value;

    // Paginacao por cursor: 5 itens totais com limit=2 -> 3 paginas sem duplicados
    const seenIds = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;

    do {
      const url: string = cursor
        ? `/api/v1/transactions?limit=2&cursor=${encodeURIComponent(cursor)}`
        : '/api/v1/transactions?limit=2';
      const page = await user.requestJson<{
        transactions: Array<{ id: string }>;
        nextCursor: string | null;
      }>(url);
      expect(page.status).toBe(200);
      for (const item of page.body.transactions) {
        expect(seenIds.has(item.id)).toBe(false);
        seenIds.add(item.id);
      }
      cursor = page.body.nextCursor;
      pages += 1;
    } while (cursor !== null);

    expect(seenIds.size).toBe(5);
    expect(pages).toBe(3);

    // Filtros: scope=business + q=Equipamento + month=2026-05
    const filtered = await user.requestJson<{ transactions: Array<{ description: string }> }>(
      '/api/v1/transactions?scope=business&month=2026-05&q=equipamento',
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.transactions).toHaveLength(1);
    expect(filtered.body.transactions[0]?.description).toContain('Equipamento (1/3)');

    // Zero escritas em GET /api/v1/transactions
    expect((await connection.db.select({ value: count() }).from(idempotencyKeys))[0]?.value).toBe(beforeKeys);
  });

  it('reequilibra reserva ao alterar valor da despesa e consome ou libera reserva na quitacao (BR-004)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'titular@canario.test',
      name: 'Titular',
    });

    const checking = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 200_000 },
    });
    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 200_000 },
    });

    // Despesa A (1000,00) -> reserva 1000,00 -> diminui para 700,00 -> devolve 300,00 automaticamente!
    const expA = await user.requestJson<{ transaction: { id: string; version: number } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 100_000,
          description: 'Luz',
          dueDate: '2026-05-15',
          accountId: pocket.body.account.id,
        },
      },
    );
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        transactionId: expA.body.transaction.id,
        reservedAmountCents: 100_000,
      },
    });

    const reducedExpA = await user.requestJson<{
      transaction: { version: number; reservedAmountCents: number; coverageStatus: string };
      releasedReservationCents: number;
    }>(`/api/v1/transactions/${expA.body.transaction.id}`, {
      method: 'PATCH',
      body: { amountCents: 70_000, expectedVersion: 1 },
    });
    expect(reducedExpA.status).toBe(200);
    expect(reducedExpA.body.releasedReservationCents).toBe(30_000);
    expect(reducedExpA.body.transaction.reservedAmountCents).toBe(70_000);
    expect(reducedExpA.body.transaction.coverageStatus).toBe('reserved');

    // Quitar Despesa A usando a propria bills_pocket -> consome reserva e debita caixinha (2000 - 700 = 1300)
    const settleA = await user.requestJson<{
      consumedReservationCents: number;
      releasedReservationCents: number;
    }>(`/api/v1/transactions/${expA.body.transaction.id}/settle`, {
      method: 'POST',
      body: {
        accountId: pocket.body.account.id,
        paidDate: '2026-05-15',
        expectedVersion: reducedExpA.body.transaction.version,
      },
    });
    expect(settleA.status).toBe(200);
    expect(settleA.body.consumedReservationCents).toBe(70_000);
    expect(settleA.body.releasedReservationCents).toBe(0);

    // Despesa B (500,00) -> reserva 500,00 na bills_pocket -> quitar pela Corrente libera reserva automaticamente!
    const expB = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 50_000,
        description: 'Internet',
        dueDate: '2026-05-18',
        accountId: pocket.body.account.id,
      },
    });
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        transactionId: expB.body.transaction.id,
        reservedAmountCents: 50_000,
      },
    });

    const settleB = await user.requestJson<{
      consumedReservationCents: number;
      releasedReservationCents: number;
    }>(`/api/v1/transactions/${expB.body.transaction.id}/settle`, {
      method: 'POST',
      body: {
        accountId: checking.body.account.id,
        paidDate: '2026-05-18',
        expectedVersion: 1,
      },
    });
    expect(settleB.status).toBe(200);
    expect(settleB.body.consumedReservationCents).toBe(0);
    expect(settleB.body.releasedReservationCents).toBe(50_000);

    // Nenhuma reserva pendente restante e saldo livre da Caixinha == saldo atual (1300,00)
    expect((await connection.db.select({ value: count() }).from(expenseReservations))[0]?.value).toBe(0);
    const accountsAfter = await user.requestJson<{
      accounts: Array<{ id: string; currentBalanceCents: number; freeBalanceCents: number }>;
    }>('/api/v1/accounts');
    const pocketAfter = accountsAfter.body.accounts.find((a) => a.id === pocket.body.account.id);
    const checkingAfter = accountsAfter.body.accounts.find((a) => a.id === checking.body.account.id);
    expect(pocketAfter?.currentBalanceCents).toBe(130_000);
    expect(pocketAfter?.freeBalanceCents).toBe(130_000);
    expect(checkingAfter?.currentBalanceCents).toBe(150_000);
  });

  it('executa acoes em lote (reserve e settle) em modo all-or-nothing com Idempotency-Key (REQ-009, BR-012)', async () => {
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
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 60_000 },
    });

    const tx1 = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 40_000,
        description: 'Conta 1',
        dueDate: '2026-05-10',
        accountId: checking.body.account.id,
      },
    });
    const tx2 = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 30_000,
        description: 'Conta 2',
        dueDate: '2026-05-11',
        accountId: checking.body.account.id,
      },
    });

    // Lote reserve de 400 + 300 = 700 > 600 da Caixinha -> 409 all-or-nothing (0 reservas gravadas!)
    const failedReserveBatch = await user.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'reserve',
        transactionIds: [tx1.body.transaction.id, tx2.body.transaction.id],
        billsPocketAccountId: pocket.body.account.id,
      },
    });
    expect(failedReserveBatch.status).toBe(409);
    expect(failedReserveBatch.body.error.code).toBe('POCKET_INSUFFICIENT_FREE_BALANCE');
    expect(failedReserveBatch.body.error.stateMutated).toBe(false);
    expect((await connection.db.select({ value: count() }).from(expenseReservations))[0]?.value).toBe(0);

    // Lote settle com 1 ID inexistente -> 422 all-or-nothing (tx1 permanece pending!)
    const failedSettleBatch = await user.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>('/api/v1/transactions/batch', {
      method: 'POST',
      body: {
        action: 'settle',
        transactionIds: [tx1.body.transaction.id, crypto.randomUUID()],
        accountId: checking.body.account.id,
        paidDate: '2026-05-12',
      },
    });
    expect(failedSettleBatch.status).toBe(422);
    expect(failedSettleBatch.body.error.stateMutated).toBe(false);
    const [tx1AfterFail] = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, tx1.body.transaction.id));
    expect(tx1AfterFail?.status).toBe('pending');

    // Lote settle valido com Idempotency-Key -> quita ambos e replay retorna identico
    const batchKey = crypto.randomUUID();
    const okBatch = await user.requestJson<{ processedCount: number; transactions: Array<{ status: string }> }>(
      '/api/v1/transactions/batch',
      {
        method: 'POST',
        idempotencyKey: batchKey,
        body: {
          action: 'settle',
          transactionIds: [tx1.body.transaction.id, tx2.body.transaction.id],
          accountId: checking.body.account.id,
          paidDate: '2026-05-12',
        },
      },
    );
    expect(okBatch.status).toBe(200);
    expect(okBatch.body.processedCount).toBe(2);
    expect(okBatch.body.transactions.every((t) => t.status === 'paid')).toBe(true);

    const replayBatch = await user.requestJson('/api/v1/transactions/batch', {
      method: 'POST',
      idempotencyKey: batchKey,
      body: {
        action: 'settle',
        transactionIds: [tx1.body.transaction.id, tx2.body.transaction.id],
        accountId: checking.body.account.id,
        paidDate: '2026-05-12',
      },
    });
    expect(replayBatch.status).toBe(200);
    expect(replayBatch.body).toEqual(okBatch.body);
  });
});
