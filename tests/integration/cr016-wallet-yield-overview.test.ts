import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { walletOverviewResponseSchema } from '../../src/domain/contracts/wallet';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { economicIndicators } from '../../src/server/db/schema/index';
import {
  getWalletOverview,
  type WalletOverviewResponse,
} from '../../src/server/modules/wallet/service';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('CR-016 — Integracao PostgreSQL 16 (GET /api/v1/wallet yields consolidado)', () => {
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

  it('consolida rendimentos realizados (mes/ano em America/Sao_Paulo) e projecoes liquidas por faixa de IR preservando caixinha arquivada e sem escritas em GET', async () => {
    // CDI oficial cacheado deterministico: 14,15% a.a.
    await connection.db.insert(economicIndicators).values({
      code: 'CDI_ANNUAL',
      rateBps: 1415,
      referenceDate: '2026-12-30',
    });

    const userA = await createAuthenticatedTestUser(connection.db, {
      email: 'cr016-user-a@canario.test',
      name: 'Titular CR-016',
    });
    const userB = await createAuthenticatedTestUser(connection.db, {
      email: 'cr016-user-b@canario.test',
      name: 'Outro Titular CR-016',
    });

    // Contas de userA:
    // 1. Operacional (fora de yields.projected)
    const opRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Conta Principal',
        role: 'operational',
        initialBalanceCents: 1_000_000,
      },
    });
    expect(opRes.status).toBe(201);

    // 2. bills_pocket COM % CDI (100% CDI, IR fallback 22,5%)
    const billsWithCdiRes = await userA.requestJson<{ account: { id: string } }>(
      '/api/v1/accounts',
      {
        method: 'POST',
        body: {
          name: 'Caixinha de Contas',
          role: 'bills_pocket',
          initialBalanceCents: 500_000,
          cdiPercentBps: 10_000,
        },
      },
    );
    expect(billsWithCdiRes.status).toBe(201);
    const billsWithCdiId = billsWithCdiRes.body.account.id;

    // 3. bills_pocket SEM % CDI (fora de yields.projected)
    const billsNoCdiRes = await userA.requestJson<{ account: { id: string } }>(
      '/api/v1/accounts',
      {
        method: 'POST',
        body: {
          name: 'Caixinha Contas Sem CDI',
          role: 'bills_pocket',
          initialBalanceCents: 200_000,
          cdiPercentBps: null,
        },
      },
    );
    expect(billsNoCdiRes.status).toBe(201);

    // 4. goal_pocket com prazo > 720 dias (110% CDI, IR 15,0%)
    const goalLongRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Aposentadoria',
        role: 'goal_pocket',
        initialBalanceCents: 1_500_000,
        cdiPercentBps: 11_000,
        targetAmountCents: 5_000_000,
        targetDate: '2029-12-31',
      },
    });
    expect(goalLongRes.status).toBe(201);
    const goalLongId = goalLongRes.body.account.id;

    // 5. emergency_reserve sem targetDate (100% CDI, IR 22,5%)
    const reserveRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Reserva de Emergencia',
        role: 'emergency_reserve',
        initialBalanceCents: 2_000_000,
        cdiPercentBps: 10_000,
      },
    });
    expect(reserveRes.status).toBe(201);
    const reserveId = reserveRes.body.account.id;

    // 6. goal_pocket com saldo zero (fora de yields.projected)
    const goalZeroRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Meta Zerada',
        role: 'goal_pocket',
        initialBalanceCents: 0,
        cdiPercentBps: 10_000,
      },
    });
    expect(goalZeroRes.status).toBe(201);

    // 7. goal_pocket que recebe rendimento em 2026 e depois e arquivada
    const archivedGoalRes = await userA.requestJson<{ account: { id: string; version: number } }>(
      '/api/v1/accounts',
      {
        method: 'POST',
        body: {
          name: 'Viagem Concluida',
          role: 'goal_pocket',
          initialBalanceCents: 800_000,
          cdiPercentBps: 10_000,
        },
      },
    );
    expect(archivedGoalRes.status).toBe(201);
    const archivedGoalId = archivedGoalRes.body.account.id;
    const archivedGoalVersion = archivedGoalRes.body.account.version;

    // Rendimento de outro usuario (nao pode vazar para userA)
    const userBPocketRes = await userB.requestJson<{ account: { id: string } }>(
      '/api/v1/accounts',
      {
        method: 'POST',
        body: {
          name: 'Reserva Outro Usuario',
          role: 'emergency_reserve',
          initialBalanceCents: 1_000_000,
          cdiPercentBps: 10_000,
        },
      },
    );
    expect(userBPocketRes.status).toBe(201);
    const userBYieldRes = await userB.requestJson(
      `/api/v1/accounts/${userBPocketRes.body.account.id}/yield`,
      {
        method: 'POST',
        body: { mode: 'yield_amount', valueCents: 99_999, date: '2026-12-20' },
      },
    );
    expect(userBYieldRes.status).toBe(201);

    // Lancamentos de rendimento em userA:
    // - Ano anterior (2025-12-28): nao deve entrar no ano corrente 2026
    expect(
      (
        await userA.requestJson(`/api/v1/accounts/${reserveId}/yield`, {
          method: 'POST',
          body: { mode: 'yield_amount', valueCents: 50_000, date: '2025-12-28' },
        })
      ).status,
    ).toBe(201);

    // - Mes anterior do mesmo ano (2026-11-15): entra em yearCents de 2026, nao em monthCents de 2026-12
    expect(
      (
        await userA.requestJson(`/api/v1/accounts/${reserveId}/yield`, {
          method: 'POST',
          body: { mode: 'yield_amount', valueCents: 18_000, date: '2026-11-15' },
        })
      ).status,
    ).toBe(201);

    // - Dezembro/2026 (2026-12-31): entra em monthCents e yearCents de 2026-12
    expect(
      (
        await userA.requestJson(`/api/v1/accounts/${reserveId}/yield`, {
          method: 'POST',
          body: { mode: 'yield_amount', valueCents: 20_500, date: '2026-12-31' },
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await userA.requestJson(`/api/v1/accounts/${goalLongId}/yield`, {
          method: 'POST',
          body: { mode: 'yield_amount', valueCents: 15_250, date: '2026-12-10' },
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await userA.requestJson(`/api/v1/accounts/${billsWithCdiId}/yield`, {
          method: 'POST',
          body: {
            mode: 'yield_amount',
            valueCents: 4_250,
            date: '2026-12-20',
            destination: { type: 'keep_in_pocket' },
          },
        })
      ).status,
    ).toBe(201);

    // Rendimentos na caixinha que sera arquivada (novembro + dezembro/2026)
    expect(
      (
        await userA.requestJson(`/api/v1/accounts/${archivedGoalId}/yield`, {
          method: 'POST',
          body: { mode: 'yield_amount', valueCents: 7_000, date: '2026-11-20' },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await userA.requestJson(`/api/v1/accounts/${archivedGoalId}/yield`, {
          method: 'POST',
          body: { mode: 'yield_amount', valueCents: 3_000, date: '2026-12-05' },
        })
      ).status,
    ).toBe(201);

    // Arquivar a caixinha "Viagem Concluida"
    const archiveRes = await userA.requestJson(`/api/v1/accounts/${archivedGoalId}`, {
      method: 'PATCH',
      body: { archived: true, expectedVersion: archivedGoalVersion },
    });
    expect(archiveRes.status).toBe(200);

    // Fronteira de virada de ano em America/Sao_Paulo:
    // 2027-01-01T01:00:00.000Z === 2026-12-31 22:00 BRT (ainda Dezembro/2026!)
    const yearBoundaryBrt = new Date('2027-01-01T01:00:00.000Z');
    const overview2026 = await getWalletOverview(
      connection.db,
      userA.user.id,
      { evolutionMonths: 6 },
      yearBoundaryBrt,
    );

    expect(walletOverviewResponseSchema.parse(overview2026)).toEqual(overview2026);
    expect(overview2026.yields.referenceMonth).toBe('2026-12');
    expect(overview2026.yields.referenceYear).toBe(2026);

    // Realizado 2026-12: 20_500 + 15_250 + 4_250 + 3_000 (arquivada) = 43_000
    expect(overview2026.yields.realized.monthCents).toBe(43_000);
    // Realizado ano 2026: (18_000 + 20_500) + 15_250 + 4_250 + (7_000 + 3_000) = 68_000
    expect(overview2026.yields.realized.yearCents).toBe(68_000);
    expect(overview2026.yields.realized.byAccount).toEqual([
      {
        accountId: reserveId,
        accountName: 'Reserva de Emergencia',
        accountRole: 'emergency_reserve',
        isArchived: false,
        monthCents: 20_500,
        yearCents: 38_500,
      },
      {
        accountId: goalLongId,
        accountName: 'Aposentadoria',
        accountRole: 'goal_pocket',
        isArchived: false,
        monthCents: 15_250,
        yearCents: 15_250,
      },
      {
        accountId: archivedGoalId,
        accountName: 'Viagem Concluida',
        accountRole: 'goal_pocket',
        isArchived: true,
        monthCents: 3_000,
        yearCents: 10_000,
      },
      {
        accountId: billsWithCdiId,
        accountName: 'Caixinha de Contas',
        accountRole: 'bills_pocket',
        isArchived: false,
        monthCents: 4_250,
        yearCents: 4_250,
      },
    ]);

    // bills_pocket com saldo alto e % CDI configurado retorna cdiProjection: null,
    // mas preserva cdiPercentBps e totalYieldCents (CR-019, BR-009)
    const billsAccountSummary = overview2026.accounts.find((acc) => acc.id === billsWithCdiId);
    expect(billsAccountSummary).toBeDefined();
    expect(billsAccountSummary?.cdiPercentBps).toBe(10_000);
    expect(billsAccountSummary?.cdiProjection).toBeNull();
    expect(billsAccountSummary?.totalYieldCents).toBe(4_250);

    // Projecoes: somente as 2 caixinhas ativas elegiveis (goal_pocket e emergency_reserve) com % CDI e saldo > 0
    // (exclui bills_pocket mesmo com % CDI e saldo alto, Conta Principal operational,
    // Caixinha Contas Sem CDI, Meta Zerada e Viagem Concluida arquivada — CR-019)
    expect(overview2026.yields.projected.eligibleAccountsCount).toBe(2);
    const projectedIds = overview2026.yields.projected.byAccount.map((a) => a.accountId);
    expect(projectedIds).toHaveLength(2);
    expect(projectedIds).toContain(reserveId);
    expect(projectedIds).toContain(goalLongId);
    expect(projectedIds).not.toContain(billsWithCdiId);
    expect(projectedIds).not.toContain(archivedGoalId);

    // Faixas distintas de IR regressivo preservadas individualmente (BR-009)
    const byIdProjected = new Map(
      overview2026.yields.projected.byAccount.map((item) => [item.accountId, item]),
    );
    expect(byIdProjected.get(reserveId)?.irRateBps).toBe(2250);
    expect(byIdProjected.get(goalLongId)?.irRateBps).toBe(1500);
    expect(byIdProjected.get(billsWithCdiId)).toBeUndefined();

    // Paridade exata ao centavo com account.cdiProjection
    const eligibleSummaries = overview2026.accounts.filter(
      (acc) => acc.cdiProjection !== null && acc.currentBalanceCents > 0,
    );
    expect(eligibleSummaries).toHaveLength(2);
    const expectedNextMonth = eligibleSummaries.reduce(
      (sum, acc) => sum + acc.cdiProjection!.projectedNextMonthYieldCents,
      0,
    );
    const expectedNext12Months = eligibleSummaries.reduce(
      (sum, acc) => sum + acc.cdiProjection!.projected12MonthsYieldCents,
      0,
    );
    const expectedEligibleBalance = eligibleSummaries.reduce(
      (sum, acc) => sum + Math.max(0, acc.currentBalanceCents),
      0,
    );
    expect(overview2026.yields.projected.nextMonthCents).toBe(expectedNextMonth);
    expect(overview2026.yields.projected.next12MonthsCents).toBe(expectedNext12Months);
    expect(overview2026.yields.projected.eligibleBalanceCents).toBe(expectedEligibleBalance);

    // 3 horas e 5 minutos depois: 2027-01-01T03:05:00.000Z === 2027-01-01 00:05 BRT (virou o ano!)
    const nextYearBrt = new Date('2027-01-01T03:05:00.000Z');
    const overview2027 = await getWalletOverview(
      connection.db,
      userA.user.id,
      { evolutionMonths: 6 },
      nextYearBrt,
    );
    expect(walletOverviewResponseSchema.parse(overview2027)).toEqual(overview2027);
    expect(overview2027.yields.referenceMonth).toBe('2027-01');
    expect(overview2027.yields.referenceYear).toBe(2027);
    expect(overview2027.yields.realized.monthCents).toBe(0);
    expect(overview2027.yields.realized.yearCents).toBe(0);
    expect(overview2027.yields.realized.byAccount).toEqual([]);
    expect(overview2027.yields.projected.eligibleAccountsCount).toBe(2);

    // Chamada HTTP real GET /api/v1/wallet com validacao Zod e zero escritas SQL
    const beforeCounts = (await connection.db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM transactions) AS tx_count,
        (SELECT COUNT(*)::int FROM accounts) AS acc_count,
        (SELECT COUNT(*)::int FROM idempotency_keys) AS idem_count
    `)) as { rows: Array<{ tx_count: number; acc_count: number; idem_count: number }> };
    const httpRes = await userA.requestJson<WalletOverviewResponse>(
      '/api/v1/wallet?evolutionMonths=6',
      { method: 'GET' },
    );
    expect(httpRes.status).toBe(200);
    expect(walletOverviewResponseSchema.parse(httpRes.body)).toEqual(httpRes.body);

    const afterCounts = (await connection.db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM transactions) AS tx_count,
        (SELECT COUNT(*)::int FROM accounts) AS acc_count,
        (SELECT COUNT(*)::int FROM idempotency_keys) AS idem_count
    `)) as { rows: Array<{ tx_count: number; acc_count: number; idem_count: number }> };
    expect(afterCounts.rows).toEqual(beforeCounts.rows);
  });
});
