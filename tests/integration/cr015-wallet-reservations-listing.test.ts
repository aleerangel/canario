import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { walletOverviewResponseSchema } from '../../src/domain/contracts/wallet';
import { addDaysToIsoDate } from '../../src/domain/date';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { getWalletOverview, type WalletOverviewResponse } from '../../src/server/modules/wallet/service';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('CR-015 — Integracao PostgreSQL 16 (GET /api/v1/wallet reservations[] completo)', () => {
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

  it('retorna despesas e faturas (100% e parciais, incluindo fatura parcialmente paga com estorno) com zero escritas em GET, isolamento user_id e suporte a PATCH/DELETE via id/version', async () => {
    const userA = await createAuthenticatedTestUser(connection.db, {
      email: 'cr015-user-a@canario.test',
      name: 'Titular CR-015',
    });
    const userB = await createAuthenticatedTestUser(connection.db, {
      email: 'cr015-user-b@canario.test',
      name: 'Outro Titular',
    });

    const opRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Principal', role: 'operational', initialBalanceCents: 500_000 },
    });
    expect(opRes.status).toBe(201);
    const opId = opRes.body.account.id;

    const pocketRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 300_000 },
    });
    expect(pocketRes.status).toBe(201);
    const pocketId = pocketRes.body.account.id;

    // 1. Despesa 100% reservada (R$ 30,00, vencimento 2026-07-05)
    const txFullRes = await userA.requestJson<{ transaction: { id: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 3_000,
          description: 'TV',
          dueDate: '2026-07-05',
          accountId: opId,
        },
      },
    );
    expect(txFullRes.status).toBe(201);
    const txFullId = txFullRes.body.transaction.id;

    const resTxFull = await userA.requestJson<{ reservation: { id: string; version: number } }>(
      '/api/v1/reservations',
      {
        method: 'POST',
        body: {
          billsPocketAccountId: pocketId,
          transactionId: txFullId,
          reservedAmountCents: 3_000,
        },
      },
    );
    expect(resTxFull.status).toBe(201);

    // 2. Despesa parcialmente reservada (R$ 400,00 de R$ 1.000,00, vencimento 2026-07-10)
    const txPartialRes = await userA.requestJson<{ transaction: { id: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 100_000,
          description: 'Gol',
          dueDate: '2026-07-10',
          accountId: opId,
        },
      },
    );
    expect(txPartialRes.status).toBe(201);
    const txPartialId = txPartialRes.body.transaction.id;

    const resTxPartial = await userA.requestJson<{ reservation: { id: string; version: number } }>(
      '/api/v1/reservations',
      {
        method: 'POST',
        body: {
          billsPocketAccountId: pocketId,
          transactionId: txPartialId,
          reservedAmountCents: 40_000,
        },
      },
    );
    expect(resTxPartial.status).toBe(201);

    // 3. Fatura 100% reservada (Nubank, fecha dia 8, vence dia 15 -> compra em 2026-07-02 cai na fatura 2026-07 com vencimento 2026-07-15)
    const cardNubankRes = await userA.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Nubank',
        limitCents: 500_000,
        closingDay: 8,
        dueDay: 15,
        defaultAccountId: opId,
      },
    });
    expect(cardNubankRes.status).toBe(201);

    const nubankBuy = await userA.requestJson<{ transaction: { id: string; invoiceId: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          amountCents: 50_000,
          description: 'Supermercado',
          dueDate: '2026-07-02',
          creditCardId: cardNubankRes.body.card.id,
        },
      },
    );
    expect(nubankBuy.status).toBe(201);
    const nubankInvoiceId = nubankBuy.body.transaction.invoiceId;

    const resInvFull = await userA.requestJson<{ reservation: { id: string; version: number } }>(
      '/api/v1/reservations',
      {
        method: 'POST',
        body: {
          billsPocketAccountId: pocketId,
          invoiceId: nubankInvoiceId,
          reservedAmountCents: 50_000,
        },
      },
    );
    expect(resInvFull.status).toBe(201);

    // 4. Fatura parcialmente paga + com estorno + parcialmente reservada
    // Inter fecha dia 12, vence dia 20 -> compra R$ 600,00 - estorno R$ 100,00 = liquido R$ 500,00
    // Pagamento parcial R$ 150,00 -> remainingCents = R$ 350,00 (35_000)
    // Reserva parcial R$ 200,00 (20_000) -> uncoveredCents = R$ 150,00 (15_000)
    const cardInterRes = await userA.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Inter',
        limitCents: 500_000,
        closingDay: 12,
        dueDay: 20,
        defaultAccountId: opId,
      },
    });
    expect(cardInterRes.status).toBe(201);

    const interBuy = await userA.requestJson<{ transaction: { id: string; invoiceId: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          amountCents: 60_000,
          description: 'Eletronico',
          dueDate: '2026-07-03',
          creditCardId: cardInterRes.body.card.id,
        },
      },
    );
    expect(interBuy.status).toBe(201);
    const interInvoiceId = interBuy.body.transaction.invoiceId;

    const interRefund = await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        amountCents: 10_000,
        description: 'Estorno parcial Eletronico',
        dueDate: '2026-07-04',
        creditCardId: cardInterRes.body.card.id,
      },
    });
    expect(interRefund.status).toBe(201);

    const interPartialPay = await userA.requestJson(`/api/v1/invoices/${interInvoiceId}/payments`, {
      method: 'POST',
      body: {
        paymentType: 'generic_partial',
        amountCents: 15_000,
        paidDate: '2026-07-10',
      },
    });
    expect(interPartialPay.status).toBe(201);

    const resInvPartial = await userA.requestJson<{
      reservation: { id: string; version: number };
    }>('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketId,
        invoiceId: interInvoiceId,
        reservedAmountCents: 20_000,
      },
    });
    expect(resInvPartial.status).toBe(201);

    // Garante ZERO ESCRITAS no PostgreSQL via transacao READ ONLY (SQLSTATE 25006 se houver escrita)
    const readOnlyOverview = await connection.db.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      return getWalletOverview(tx as unknown as typeof connection.db, userA.user.id, {
        evolutionMonths: 6,
      });
    });

    const parsedReadOnly = walletOverviewResponseSchema.parse(readOnlyOverview);
    expect(parsedReadOnly.reservations).toHaveLength(4);

    // Valida tambem via rota HTTP GET /api/v1/wallet
    const httpWallet = await userA.requestJson<WalletOverviewResponse>('/api/v1/wallet');
    expect(httpWallet.status).toBe(200);
    const wallet = walletOverviewResponseSchema.parse(httpWallet.body);

    const billsPocket = wallet.accounts.find((a) => a.id === pocketId);
    expect(billsPocket).toBeDefined();
    expect(billsPocket!.reservedTotalCents).toBe(3_000 + 40_000 + 50_000 + 20_000);

    // Invariante matematica: soma das reservas da bills_pocket === billsPocket.reservedTotalCents
    const pocketReservations = wallet.reservations.filter(
      (r) => r.billsPocketAccountId === pocketId,
    );
    const sumReserved = pocketReservations.reduce((acc, r) => acc + r.reservedAmountCents, 0);
    expect(sumReserved).toBe(billsPocket!.reservedTotalCents);

    // Verifica ordenacao por dueDate ASC, id ASC e todos os campos de cada item
    expect(wallet.reservations).toEqual([
      {
        id: resTxFull.body.reservation.id,
        billsPocketAccountId: pocketId,
        targetType: 'transaction',
        transactionId: txFullId,
        invoiceId: null,
        description: 'TV',
        dueDate: '2026-07-05',
        targetAmountCents: 3_000,
        reservedAmountCents: 3_000,
        totalReservedCents: 3_000,
        uncoveredCents: 0,
        coverageStatus: 'reserved',
        version: resTxFull.body.reservation.version,
      },
      {
        id: resTxPartial.body.reservation.id,
        billsPocketAccountId: pocketId,
        targetType: 'transaction',
        transactionId: txPartialId,
        invoiceId: null,
        description: 'Gol',
        dueDate: '2026-07-10',
        targetAmountCents: 100_000,
        reservedAmountCents: 40_000,
        totalReservedCents: 40_000,
        uncoveredCents: 60_000,
        coverageStatus: 'partially_reserved',
        version: resTxPartial.body.reservation.version,
      },
      {
        id: resInvFull.body.reservation.id,
        billsPocketAccountId: pocketId,
        targetType: 'invoice',
        transactionId: null,
        invoiceId: nubankInvoiceId,
        description: 'Fatura Nubank (2026-07)',
        dueDate: '2026-07-15',
        targetAmountCents: 50_000,
        reservedAmountCents: 50_000,
        totalReservedCents: 50_000,
        uncoveredCents: 0,
        coverageStatus: 'reserved',
        version: resInvFull.body.reservation.version,
      },
      {
        id: resInvPartial.body.reservation.id,
        billsPocketAccountId: pocketId,
        targetType: 'invoice',
        transactionId: null,
        invoiceId: interInvoiceId,
        description: 'Fatura Inter (2026-07)',
        dueDate: '2026-07-20',
        targetAmountCents: 35_000,
        reservedAmountCents: 20_000,
        totalReservedCents: 20_000,
        uncoveredCents: 15_000,
        coverageStatus: 'partially_reserved',
        version: resInvPartial.body.reservation.version,
      },
    ]);

    // Isolamento user_id: outro usuario nao enxerga reservas de userA
    const walletB = await userB.requestJson<WalletOverviewResponse>('/api/v1/wallet');
    expect(walletB.status).toBe(200);
    expect(walletB.body.reservations).toEqual([]);

    // Fluxo de ajuste (PATCH) e desreserva (DELETE) usando id e version retornados por GET /api/v1/wallet
    const interReservation = wallet.reservations[3]!;
    const patchRes = await userA.requestJson(`/api/v1/reservations/${interReservation.id}`, {
      method: 'PATCH',
      body: {
        reservedAmountCents: 12_000,
        expectedVersion: interReservation.version,
      },
    });
    expect(patchRes.status).toBe(200);

    const tvReservation = wallet.reservations[0]!;
    const deleteRes = await userA.requestJson(
      `/api/v1/reservations/${tvReservation.id}?expectedVersion=${tvReservation.version}`,
      { method: 'DELETE' },
    );
    expect(deleteRes.status).toBe(200);

    const walletAfter = await userA.requestJson<WalletOverviewResponse>('/api/v1/wallet');
    expect(walletAfter.status).toBe(200);
    expect(walletAfter.body.reservations).toHaveLength(3);
    const updatedInter = walletAfter.body.reservations.find((r) => r.id === interReservation.id);
    expect(updatedInter?.reservedAmountCents).toBe(12_000);
    expect(updatedInter?.uncoveredCents).toBe(23_000);
    expect(updatedInter?.version).toBe(interReservation.version + 1);

    const pocketAfter = walletAfter.body.accounts.find((a) => a.id === pocketId)!;
    const sumAfter = walletAfter.body.reservations
      .filter((r) => r.billsPocketAccountId === pocketId)
      .reduce((acc, r) => acc + r.reservedAmountCents, 0);
    expect(sumAfter).toBe(pocketAfter.reservedTotalCents);
    expect(sumAfter).toBe(40_000 + 50_000 + 12_000);
  });

  it('mantem invariante Σ(reservations) === billsPocket.reservedTotalCents mesmo com > 50 transacoes pendentes no banco', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr015-over50@canario.test',
      name: 'Titular Over 50',
    });

    const opRes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 1_000_000 },
    });
    const opId = opRes.body.account.id;

    const pocketRes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 500_000 },
    });
    const pocketId = pocketRes.body.account.id;

    // Cria 65 despesas pendentes com datas crescentes (excedendo o antigo corte de LIMIT 50)
    const createdTxIds: string[] = [];
    for (let i = 0; i < 65; i += 1) {
      const dueDate = addDaysToIsoDate('2026-08-01', i);
      const txRes = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 10_000,
          description: `Despesa Pendente #${i + 1}`,
          dueDate,
          accountId: opId,
        },
      });
      expect(txRes.status).toBe(201);
      createdTxIds.push(txRes.body.transaction.id);
    }

    // Reserva a #1 (100%), a #55 (parcial 60%) e a #65 (100%)
    const r1 = await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketId,
        transactionId: createdTxIds[0],
        reservedAmountCents: 10_000,
      },
    });
    expect(r1.status).toBe(201);

    const r55 = await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketId,
        transactionId: createdTxIds[54],
        reservedAmountCents: 6_000,
      },
    });
    expect(r55.status).toBe(201);

    const r65 = await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketId,
        transactionId: createdTxIds[64],
        reservedAmountCents: 10_000,
      },
    });
    expect(r65.status).toBe(201);

    const walletRes = await user.requestJson<WalletOverviewResponse>('/api/v1/wallet');
    expect(walletRes.status).toBe(200);
    const wallet = walletOverviewResponseSchema.parse(walletRes.body);

    const billsPocket = wallet.accounts.find((a) => a.id === pocketId)!;
    const pocketReservations = wallet.reservations.filter(
      (r) => r.billsPocketAccountId === pocketId,
    );

    expect(pocketReservations).toHaveLength(3);
    expect(pocketReservations.map((r) => r.description)).toEqual([
      'Despesa Pendente #1',
      'Despesa Pendente #55',
      'Despesa Pendente #65',
    ]);
    expect(pocketReservations[1]?.coverageStatus).toBe('partially_reserved');
    expect(pocketReservations[1]?.uncoveredCents).toBe(4_000);

    const sumReserved = pocketReservations.reduce((acc, r) => acc + r.reservedAmountCents, 0);
    expect(sumReserved).toBe(26_000);
    expect(sumReserved).toBe(billsPocket.reservedTotalCents);
  });

  it('calcula totalReservedCents, uncoveredCents e coverageStatus corretamente quando multiplas caixinhas reservam o mesmo alvo', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr015-multi-pocket@canario.test',
      name: 'Titular Multi Pocket',
    });

    const opRes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 200_000 },
    });
    const opId = opRes.body.account.id;

    const pocketARes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha A', role: 'bills_pocket', initialBalanceCents: 100_000 },
    });
    const pocketAId = pocketARes.body.account.id;

    const pocketBRes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha B', role: 'bills_pocket', initialBalanceCents: 100_000 },
    });
    const pocketBId = pocketBRes.body.account.id;

    const txRes = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 100_000,
        description: 'Aluguel',
        dueDate: '2026-09-05',
        accountId: opId,
      },
    });
    const txId = txRes.body.transaction.id;

    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketAId,
        transactionId: txId,
        reservedAmountCents: 40_000,
      },
    });
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketBId,
        transactionId: txId,
        reservedAmountCents: 60_000,
      },
    });

    const walletRes = await user.requestJson<WalletOverviewResponse>('/api/v1/wallet');
    expect(walletRes.status).toBe(200);
    const wallet = walletOverviewResponseSchema.parse(walletRes.body);

    expect(wallet.reservations).toHaveLength(2);
    const itemA = wallet.reservations.find((r) => r.billsPocketAccountId === pocketAId)!;
    const itemB = wallet.reservations.find((r) => r.billsPocketAccountId === pocketBId)!;

    expect(itemA.reservedAmountCents).toBe(40_000);
    expect(itemA.totalReservedCents).toBe(100_000);
    expect(itemA.uncoveredCents).toBe(0);
    expect(itemA.coverageStatus).toBe('reserved');

    expect(itemB.reservedAmountCents).toBe(60_000);
    expect(itemB.totalReservedCents).toBe(100_000);
    expect(itemB.uncoveredCents).toBe(0);
    expect(itemB.coverageStatus).toBe('reserved');

    const accA = wallet.accounts.find((a) => a.id === pocketAId)!;
    const accB = wallet.accounts.find((a) => a.id === pocketBId)!;
    expect(accA.reservedTotalCents).toBe(40_000);
    expect(accB.reservedTotalCents).toBe(60_000);
  });
});
