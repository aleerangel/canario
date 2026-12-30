import crypto from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import {
  economicIndicators,
  expenseReservations,
  transactions,
} from '../../src/server/db/schema/index';
import type { RecordYieldResponse } from '../../src/server/modules/wallet/service';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('CR-010 — Integracao PostgreSQL 16 (Rendimento CDI opcional e destino atomico em bills_pocket)', () => {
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

  it('permite % CDI opcional em bills_pocket (null por padrao, configuravel e limpavel) mantendo metas bloqueadas', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr010-cdi@canario.test',
      name: 'Titular CDI',
    });

    await connection.db.insert(economicIndicators).values({
      code: 'CDI_ANNUAL',
      rateBps: 1315,
      referenceDate: '2026-05-01',
    });

    // bills_pocket criada sem cdiPercentBps -> null, sem projecao e sem metas (mesmo se enviadas)
    const createdPocket = await user.requestJson<{
      account: {
        id: string;
        version: number;
        cdiPercentBps: number | null;
        cdiProjection: { irRateBps: number; projected12MonthsYieldCents: number } | null;
        targetAmountCents: number | null;
        targetDate: string | null;
        targetMonths: number | null;
      };
    }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Caixinha Contas',
        role: 'bills_pocket',
        initialBalanceCents: 200_000,
        targetAmountCents: 500_000,
        targetDate: '2027-05-01',
        targetMonths: 6,
      },
    });
    expect(createdPocket.status).toBe(201);
    expect(createdPocket.body.account.cdiPercentBps).toBeNull();
    expect(createdPocket.body.account.cdiProjection).toBeNull();
    expect(createdPocket.body.account.targetAmountCents).toBeNull();
    expect(createdPocket.body.account.targetDate).toBeNull();
    expect(createdPocket.body.account.targetMonths).toBeNull();

    // goal_pocket sem cdiPercentBps continua recebendo default 100% (10_000) e aceita metas
    const createdGoal = await user.requestJson<{
      account: {
        cdiPercentBps: number | null;
        targetAmountCents: number | null;
        targetDate: string | null;
      };
    }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Viagem',
        role: 'goal_pocket',
        initialBalanceCents: 100_000,
        targetAmountCents: 500_000,
        targetDate: '2027-12-01',
      },
    });
    expect(createdGoal.status).toBe(201);
    expect(createdGoal.body.account.cdiPercentBps).toBe(10_000);
    expect(createdGoal.body.account.targetAmountCents).toBe(500_000);
    expect(createdGoal.body.account.targetDate).toBe('2027-12-01');

    // Editar bills_pocket definindo 100% CDI -> persiste cdiPercentBps informativo, retorna cdiProjection null (CR-019) e ignora metas
    const updatedWithCdi = await user.requestJson<{
      account: {
        version: number;
        cdiPercentBps: number | null;
        cdiProjection: { irRateBps: number; projected12MonthsYieldCents: number } | null;
        targetAmountCents: number | null;
        targetDate: string | null;
      };
    }>(`/api/v1/accounts/${createdPocket.body.account.id}`, {
      method: 'PATCH',
      body: {
        cdiPercentBps: 10_000,
        targetAmountCents: 900_000,
        targetDate: '2028-01-01',
        expectedVersion: 1,
      },
    });
    expect(updatedWithCdi.status).toBe(200);
    expect(updatedWithCdi.body.account.cdiPercentBps).toBe(10_000);
    expect(updatedWithCdi.body.account.cdiProjection).toBeNull();
    expect(updatedWithCdi.body.account.targetAmountCents).toBeNull();
    expect(updatedWithCdi.body.account.targetDate).toBeNull();

    // Confere em GET /api/v1/wallet que bills_pocket com 100% CDI nao entra em yields.projected (CR-019)
    const walletWithBillsCdi = await user.requestJson<{
      accounts: Array<{ id: string; cdiPercentBps: number | null; cdiProjection: unknown }>;
      yields: { projected: { byAccount: Array<{ accountId: string }> } };
    }>('/api/v1/wallet');
    expect(walletWithBillsCdi.status).toBe(200);
    const billsInWallet = walletWithBillsCdi.body.accounts.find(
      (a) => a.id === createdPocket.body.account.id,
    );
    expect(billsInWallet?.cdiPercentBps).toBe(10_000);
    expect(billsInWallet?.cdiProjection).toBeNull();
    expect(
      walletWithBillsCdi.body.yields.projected.byAccount.some(
        (item) => item.accountId === createdPocket.body.account.id,
      ),
    ).toBe(false);

    // Limpar cdiPercentBps de volta para null
    const clearedCdi = await user.requestJson<{
      account: {
        cdiPercentBps: number | null;
        cdiProjection: unknown;
      };
    }>(`/api/v1/accounts/${createdPocket.body.account.id}`, {
      method: 'PATCH',
      body: {
        cdiPercentBps: null,
        expectedVersion: updatedWithCdi.body.account.version,
      },
    });
    expect(clearedCdi.status).toBe(200);
    expect(clearedCdi.body.account.cdiPercentBps).toBeNull();
    expect(clearedCdi.body.account.cdiProjection).toBeNull();
  });

  it('suporta yield_amount, bank_balance, travas de validacao e destino keep_in_pocket com idempotencia em bills_pocket', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr010-keep@canario.test',
      name: 'Titular Keep',
    });

    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Caixinha Contas',
        role: 'bills_pocket',
        initialBalanceCents: 100_000,
      },
    });
    const pocketId = pocket.body.account.id;

    // Trava bank_balance < saldo atual -> 422 YIELD_BALANCE_BELOW_CURRENT (stateMutated: false)
    const belowRes = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${pocketId}/yield`,
      {
        method: 'POST',
        body: { mode: 'bank_balance', valueCents: 95_000 },
      },
    );
    expect(belowRes.status).toBe(422);
    expect(belowRes.body.error.code).toBe('YIELD_BALANCE_BELOW_CURRENT');
    expect(belowRes.body.error.stateMutated).toBe(false);

    // Trava bank_balance === saldo atual -> 422 VALIDATION_ERROR (stateMutated: false)
    const equalRes = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${pocketId}/yield`,
      {
        method: 'POST',
        body: { mode: 'bank_balance', valueCents: 100_000 },
      },
    );
    expect(equalRes.status).toBe(422);
    expect(equalRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(equalRes.body.error.stateMutated).toBe(false);

    // Zero transacoes gravadas ate aqui
    expect((await connection.db.select({ value: count() }).from(transactions))[0]?.value).toBe(0);

    // Modo yield_amount sem destination (default keep_in_pocket) + replay idempotente
    const key1 = crypto.randomUUID();
    const keep1 = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocketId}/yield`,
      {
        method: 'POST',
        idempotencyKey: key1,
        body: { mode: 'yield_amount', valueCents: 1_500, date: '2026-05-15' },
      },
    );
    expect(keep1.status).toBe(201);
    expect(keep1.body.yieldCents).toBe(1_500);
    expect(keep1.body.previousBalanceCents).toBe(100_000);
    expect(keep1.body.newBalanceCents).toBe(101_500);
    expect(keep1.body.destinationType).toBe('keep_in_pocket');
    expect(keep1.body.pocketFreeBalanceCents).toBe(101_500);
    expect(keep1.body.transfer).toBeNull();
    expect(keep1.body.reservation).toBeNull();
    expect(keep1.body.transaction.kind).toBe('yield');

    const keep1Replay = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocketId}/yield`,
      {
        method: 'POST',
        idempotencyKey: key1,
        body: { mode: 'yield_amount', valueCents: 1_500, date: '2026-05-15' },
      },
    );
    expect(keep1Replay.status).toBe(201);
    expect(keep1Replay.body).toEqual(keep1.body);

    // Modo bank_balance com destino keep_in_pocket explicito
    const keep2 = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocketId}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'bank_balance',
          valueCents: 103_000,
          date: '2026-05-20',
          destination: { type: 'keep_in_pocket' },
        },
      },
    );
    expect(keep2.status).toBe(201);
    expect(keep2.body.yieldCents).toBe(1_500);
    expect(keep2.body.newBalanceCents).toBe(103_000);
    expect(keep2.body.pocketFreeBalanceCents).toBe(103_000);

    expect((await connection.db.select({ value: count() }).from(transactions))[0]?.value).toBe(2);
  });

  it('executa destino transfer atomicamente mesmo com bills_pocket 100% reservada e rejeita destinos invalidos', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr010-transfer@canario.test',
      name: 'Titular Transfer',
    });
    const otherUser = await createAuthenticatedTestUser(connection.db, {
      email: 'cr010-other@canario.test',
      name: 'Outro Usuario',
    });

    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 100_000 },
    });
    const checking = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 50_000 },
    });
    const archivedAcc = await user.requestJson<{ account: { id: string; version: number } }>(
      '/api/v1/accounts',
      {
        method: 'POST',
        body: { name: 'Conta Arquivada', role: 'operational', initialBalanceCents: 0 },
      },
    );
    await user.requestJson(`/api/v1/accounts/${archivedAcc.body.account.id}`, {
      method: 'PATCH',
      body: { archived: true, expectedVersion: archivedAcc.body.account.version },
    });
    const otherUserAcc = await otherUser.requestJson<{ account: { id: string } }>(
      '/api/v1/accounts',
      {
        method: 'POST',
        body: { name: 'Conta Alheia', role: 'operational', initialBalanceCents: 10_000 },
      },
    );

    // Despesa pendente de 100.000 reservada 100% -> bills_pocket fica com freeBalanceCents === 0
    const pendingExpense = await user.requestJson<{ transaction: { id: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 100_000,
          description: 'Aluguel',
          dueDate: '2026-05-25',
          accountId: checking.body.account.id,
        },
      },
    );
    await user.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocket.body.account.id,
        transactionId: pendingExpense.body.transaction.id,
        reservedAmountCents: 100_000,
      },
    });

    // Bloqueia destino igual a origem
    const sameDest = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 2_000,
          destination: { type: 'transfer', destinationAccountId: pocket.body.account.id },
        },
      },
    );
    expect(sameDest.status).toBe(422);
    expect(sameDest.body.error.code).toBe('VALIDATION_ERROR');
    expect(sameDest.body.error.stateMutated).toBe(false);

    // Bloqueia conta destino arquivada
    const archivedDest = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 2_000,
          destination: { type: 'transfer', destinationAccountId: archivedAcc.body.account.id },
        },
      },
    );
    expect(archivedDest.status).toBe(422);
    expect(archivedDest.body.error.stateMutated).toBe(false);

    // Bloqueia conta destino de outro usuario
    const foreignDest = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 2_000,
          destination: { type: 'transfer', destinationAccountId: otherUserAcc.body.account.id },
        },
      },
    );
    expect(foreignDest.status).toBe(422);
    expect(foreignDest.body.error.stateMutated).toBe(false);

    // Nenhum yield ou transfer gravado apos falhas
    const yieldsBefore = await connection.db
      .select({ value: count() })
      .from(transactions)
      .where(eq(transactions.kind, 'yield'));
    expect(yieldsBefore[0]?.value).toBe(0);

    // Transferencia atomica do rendimento mesmo com freeBalanceCents === 0 antes do rendimento
    const transferKey = crypto.randomUUID();
    const yieldTransfer = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        idempotencyKey: transferKey,
        body: {
          mode: 'yield_amount',
          valueCents: 2_500,
          date: '2026-05-20',
          destination: { type: 'transfer', destinationAccountId: checking.body.account.id },
        },
      },
    );
    expect(yieldTransfer.status).toBe(201);
    expect(yieldTransfer.body.yieldCents).toBe(2_500);
    expect(yieldTransfer.body.previousBalanceCents).toBe(100_000);
    expect(yieldTransfer.body.newBalanceCents).toBe(100_000);
    expect(yieldTransfer.body.pocketFreeBalanceCents).toBe(0);
    expect(yieldTransfer.body.destinationType).toBe('transfer');
    expect(yieldTransfer.body.reservation).toBeNull();
    expect(yieldTransfer.body.transfer).not.toBeNull();
    expect(yieldTransfer.body.transfer?.destinationAccountId).toBe(checking.body.account.id);
    expect(yieldTransfer.body.transfer?.outTransaction.direction).toBe('out');
    expect(yieldTransfer.body.transfer?.inTransaction.direction).toBe('in');
    expect(yieldTransfer.body.transfer?.outTransaction.transferGroupId).toBe(
      yieldTransfer.body.transfer?.transferGroupId,
    );
    expect(yieldTransfer.body.transfer?.inTransaction.transferGroupId).toBe(
      yieldTransfer.body.transfer?.transferGroupId,
    );

    // Replay idempotente devolve exatamente a mesma resposta sem duplicar yield nem transfer
    const transferReplay = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        idempotencyKey: transferKey,
        body: {
          mode: 'yield_amount',
          valueCents: 2_500,
          date: '2026-05-20',
          destination: { type: 'transfer', destinationAccountId: checking.body.account.id },
        },
      },
    );
    expect(transferReplay.status).toBe(201);
    expect(transferReplay.body).toEqual(yieldTransfer.body);

    // Confere saldos reais em GET /api/v1/wallet
    const wallet = await user.requestJson<{
      accounts: Array<{
        id: string;
        currentBalanceCents: number;
        reservedTotalCents: number;
        freeBalanceCents: number;
        totalYieldCents: number;
      }>;
    }>('/api/v1/wallet');
    const pocketSummary = wallet.body.accounts.find((a) => a.id === pocket.body.account.id);
    const checkingSummary = wallet.body.accounts.find((a) => a.id === checking.body.account.id);
    expect(pocketSummary?.currentBalanceCents).toBe(100_000);
    expect(pocketSummary?.reservedTotalCents).toBe(100_000);
    expect(pocketSummary?.freeBalanceCents).toBe(0);
    expect(pocketSummary?.totalYieldCents).toBe(2_500);
    expect(checkingSummary?.currentBalanceCents).toBe(52_500);
  });

  it('executa destino apply_reservation para despesa pendente (nova reserva, incremento + excedente livre, idempotencia e bloqueio quando 100% reservada)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr010-res-tx@canario.test',
      name: 'Titular Reserva Despesa',
    });

    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 100_000 },
    });
    const checking = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 50_000 },
    });

    const pendingTx = await user.requestJson<{ transaction: { id: string } }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 50_000,
          description: 'Energia',
          dueDate: '2026-05-25',
          accountId: checking.body.account.id,
        },
      },
    );
    const paidTx = await user.requestJson<{ transaction: { id: string } }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 10_000,
        description: 'Cafe',
        dueDate: '2026-05-10',
        paidDate: '2026-05-10',
        accountId: checking.body.account.id,
      },
    });

    // 1) Nova reserva parcial: rendimento 12.000 aplicado sobre despesa de 50.000
    const firstRes = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 12_000,
          date: '2026-05-15',
          destination: { type: 'apply_reservation', transactionId: pendingTx.body.transaction.id },
        },
      },
    );
    expect(firstRes.status).toBe(201);
    expect(firstRes.body.destinationType).toBe('apply_reservation');
    expect(firstRes.body.newBalanceCents).toBe(112_000);
    expect(firstRes.body.pocketFreeBalanceCents).toBe(100_000);
    expect(firstRes.body.reservation?.appliedCents).toBe(12_000);
    expect(firstRes.body.reservation?.unallocatedRemainderCents).toBe(0);
    expect(firstRes.body.reservation?.targetCoverageStatus).toBe('partially_reserved');
    expect(firstRes.body.reservation?.targetReservedTotalCents).toBe(12_000);
    expect(firstRes.body.reservation?.reservation.version).toBe(1);

    const reservationId = firstRes.body.reservation!.reservation.id;

    // 2) Incremento da reserva parcial existente com excedente: faltam 38.000, rendimento = 50.000 -> aplica 38.000, excedente 12.000 livre
    const secondKey = crypto.randomUUID();
    const secondRes = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        idempotencyKey: secondKey,
        body: {
          mode: 'yield_amount',
          valueCents: 50_000,
          date: '2026-05-20',
          destination: { type: 'apply_reservation', transactionId: pendingTx.body.transaction.id },
        },
      },
    );
    expect(secondRes.status).toBe(201);
    expect(secondRes.body.newBalanceCents).toBe(162_000);
    expect(secondRes.body.pocketFreeBalanceCents).toBe(112_000);
    expect(secondRes.body.reservation?.reservation.id).toBe(reservationId);
    expect(secondRes.body.reservation?.reservation.version).toBe(2);
    expect(secondRes.body.reservation?.reservation.reservedAmountCents).toBe(50_000);
    expect(secondRes.body.reservation?.appliedCents).toBe(38_000);
    expect(secondRes.body.reservation?.unallocatedRemainderCents).toBe(12_000);
    expect(secondRes.body.reservation?.targetCoverageStatus).toBe('reserved');
    expect(secondRes.body.reservation?.targetReservedTotalCents).toBe(50_000);

    // Replay idempotente nao duplica yield nem soma reserva duas vezes
    const secondReplay = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        idempotencyKey: secondKey,
        body: {
          mode: 'yield_amount',
          valueCents: 50_000,
          date: '2026-05-20',
          destination: { type: 'apply_reservation', transactionId: pendingTx.body.transaction.id },
        },
      },
    );
    expect(secondReplay.status).toBe(201);
    expect(secondReplay.body).toEqual(secondRes.body);

    // 3) Despesa ja 100% reservada -> 422 VALIDATION_ERROR (stateMutated: false), sem gravar rendimento
    const alreadyCovered = await user.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>(`/api/v1/accounts/${pocket.body.account.id}/yield`, {
      method: 'POST',
      body: {
        mode: 'yield_amount',
        valueCents: 5_000,
        destination: { type: 'apply_reservation', transactionId: pendingTx.body.transaction.id },
      },
    });
    expect(alreadyCovered.status).toBe(422);
    expect(alreadyCovered.body.error.code).toBe('VALIDATION_ERROR');
    expect(alreadyCovered.body.error.stateMutated).toBe(false);

    // 4) Despesa ja paga -> 422 VALIDATION_ERROR (stateMutated: false)
    const paidTarget = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 5_000,
          destination: { type: 'apply_reservation', transactionId: paidTx.body.transaction.id },
        },
      },
    );
    expect(paidTarget.status).toBe(422);
    expect(paidTarget.body.error.stateMutated).toBe(false);

    // Apenas 2 yields gravados e 1 linha de reserva com 50.000
    const yieldCount = await connection.db
      .select({ value: count() })
      .from(transactions)
      .where(and(eq(transactions.userId, user.user.id), eq(transactions.kind, 'yield')));
    expect(yieldCount[0]?.value).toBe(2);

    const resRows = await connection.db
      .select()
      .from(expenseReservations)
      .where(eq(expenseReservations.userId, user.user.id));
    expect(resRows).toHaveLength(1);
    expect(resRows[0]?.reservedAmountCents).toBe(50_000);
  });

  it('executa destino apply_reservation para fatura de cartao (nova, incremento + excedente e bloqueio quando 100% reservada)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr010-res-inv@canario.test',
      name: 'Titular Reserva Fatura',
    });

    const pocket = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 200_000 },
    });

    const card = await user.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Nubank Ultravioleta',
        limitCents: 500_000,
        closingDay: 10,
        dueDay: 17,
      },
    });

    // Compra no cartao materializa fatura em aberto de 80.000
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 80_000,
        description: 'Supermercado',
        dueDate: '2026-05-05',
        creditCardId: card.body.card.id,
      },
    });

    const cardsList = await user.requestJson<{
      cards: Array<{ id: string; currentInvoice: { id: string | null; remainingCents: number } }>;
    }>('/api/v1/cards');
    const invoiceId = cardsList.body.cards[0]?.currentInvoice.id;
    expect(invoiceId).toBeTruthy();

    // 1) Nova reserva parcial de 30.000 na fatura
    const first = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 30_000,
          date: '2026-05-12',
          destination: { type: 'apply_reservation', invoiceId: invoiceId! },
        },
      },
    );
    expect(first.status).toBe(201);
    expect(first.body.reservation?.appliedCents).toBe(30_000);
    expect(first.body.reservation?.unallocatedRemainderCents).toBe(0);
    expect(first.body.reservation?.targetCoverageStatus).toBe('partially_reserved');
    expect(first.body.reservation?.targetReservedTotalCents).toBe(30_000);
    expect(first.body.pocketFreeBalanceCents).toBe(200_000);

    // 2) Incremento com excedente: faltam 50.000, rendimento = 60.000 -> aplica 50.000, excedente 10.000 livre
    const second = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 60_000,
          date: '2026-05-14',
          destination: { type: 'apply_reservation', invoiceId: invoiceId! },
        },
      },
    );
    expect(second.status).toBe(201);
    expect(second.body.reservation?.reservation.id).toBe(first.body.reservation?.reservation.id);
    expect(second.body.reservation?.reservation.version).toBe(2);
    expect(second.body.reservation?.appliedCents).toBe(50_000);
    expect(second.body.reservation?.unallocatedRemainderCents).toBe(10_000);
    expect(second.body.reservation?.targetCoverageStatus).toBe('reserved');
    expect(second.body.reservation?.targetReservedTotalCents).toBe(80_000);
    expect(second.body.pocketFreeBalanceCents).toBe(210_000);

    // 3) Fatura ja 100% reservada -> 422 VALIDATION_ERROR (stateMutated: false)
    const blocked = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${pocket.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 5_000,
          destination: { type: 'apply_reservation', invoiceId: invoiceId! },
        },
      },
    );
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('VALIDATION_ERROR');
    expect(blocked.body.error.stateMutated).toBe(false);
  });

  it('bloqueia destination diferente de keep_in_pocket em goal_pocket e emergency_reserve e bloqueia yield em operational', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr010-roles@canario.test',
      name: 'Titular Papeis',
    });

    const checking = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Corrente', role: 'operational', initialBalanceCents: 50_000 },
    });
    const goal = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Meta', role: 'goal_pocket', initialBalanceCents: 100_000 },
    });
    const reserve = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Reserva', role: 'emergency_reserve', initialBalanceCents: 300_000 },
    });

    // operational continua bloqueado
    const opYield = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${checking.body.account.id}/yield`,
      {
        method: 'POST',
        body: { mode: 'yield_amount', valueCents: 1_000 },
      },
    );
    expect(opYield.status).toBe(422);
    expect(opYield.body.error.stateMutated).toBe(false);

    // goal_pocket aceita sem destination (retrocompativel)
    const goalKeep = await user.requestJson<RecordYieldResponse>(
      `/api/v1/accounts/${goal.body.account.id}/yield`,
      {
        method: 'POST',
        body: { mode: 'yield_amount', valueCents: 1_000 },
      },
    );
    expect(goalKeep.status).toBe(201);
    expect(goalKeep.body.destinationType).toBe('keep_in_pocket');
    expect(goalKeep.body.pocketFreeBalanceCents).toBeNull();
    expect(goalKeep.body.transfer).toBeNull();
    expect(goalKeep.body.reservation).toBeNull();

    // goal_pocket rejeita destination: transfer
    const goalTransfer = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${goal.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 1_000,
          destination: { type: 'transfer', destinationAccountId: checking.body.account.id },
        },
      },
    );
    expect(goalTransfer.status).toBe(422);
    expect(goalTransfer.body.error.code).toBe('VALIDATION_ERROR');
    expect(goalTransfer.body.error.stateMutated).toBe(false);

    // emergency_reserve rejeita destination: apply_reservation
    const reserveApply = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/accounts/${reserve.body.account.id}/yield`,
      {
        method: 'POST',
        body: {
          mode: 'yield_amount',
          valueCents: 1_000,
          destination: { type: 'apply_reservation', transactionId: crypto.randomUUID() },
        },
      },
    );
    expect(reserveApply.status).toBe(422);
    expect(reserveApply.body.error.code).toBe('VALIDATION_ERROR');
    expect(reserveApply.body.error.stateMutated).toBe(false);

    // Apenas o 1 yield valido do goal_pocket foi gravado
    const yields = await connection.db
      .select({ value: count() })
      .from(transactions)
      .where(eq(transactions.kind, 'yield'));
    expect(yields[0]?.value).toBe(1);
  });
});
