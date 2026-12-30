import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  dashboardResponseSchema,
  type DashboardResponseDto,
} from '../../src/domain/contracts/dashboard';
import {
  addDaysToIsoDate,
  addMonthsToYearMonth,
  getTodayInSaoPaulo,
  getYearMonthFromIsoDate,
} from '../../src/domain/date';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { getDashboardOverview } from '../../src/server/modules/dashboard/service';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('MOD-006 — Integracao PostgreSQL 16 (GET /api/v1/dashboard)', () => {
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

  it('consolida payload completo, respeita blocos globais vs filtrados por scope, abate estornos/reservas e exclui movimentos neutros', async () => {
    const userA = await createAuthenticatedTestUser(connection.db, {
      email: 'dashboard-a@canario.test',
      name: 'Titular Dashboard A',
    });
    const userB = await createAuthenticatedTestUser(connection.db, {
      email: 'dashboard-b@canario.test',
      name: 'Titular Dashboard B',
    });

    const today = getTodayInSaoPaulo();
    const currentMonth = getYearMonthFromIsoDate(today);
    const prevMonth = addMonthsToYearMonth(currentMonth, -1);
    const overdueDate = addDaysToIsoDate(today, -2);
    const futureDay5 = addDaysToIsoDate(today, 5);
    const futureDay12 = addDaysToIsoDate(today, 12);
    const beyond60d = addDaysToIsoDate(today, 65);
    const prevMonthPaidDate = `${prevMonth}-15`;

    // 1. Contas do usuario A (operacional + caixinha de contas + meta)
    const opRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Principal', role: 'operational', initialBalanceCents: 200_000 },
    });
    const billsRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 100_000 },
    });
    const goalRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Caixinha Casamento',
        role: 'goal_pocket',
        initialBalanceCents: 500_000,
        cdiPercentBps: 10_000,
      },
    });

    const opId = opRes.body.account.id;
    const billsId = billsRes.body.account.id;
    const goalId = goalRes.body.account.id;

    // 2. Categorias do usuario A
    const catFoodRes = await userA.requestJson<{ category: { id: string } }>('/api/v1/categories', {
      method: 'POST',
      body: {
        name: 'Alimentacao',
        type: 'expense',
        scope: 'personal',
        colorToken: 'accent.amber',
      },
    });
    const catSalaryRes = await userA.requestJson<{ category: { id: string } }>(
      '/api/v1/categories',
      {
        method: 'POST',
        body: { name: 'Salario', type: 'income', scope: 'personal', colorToken: 'semantic.positive' },
      },
    );
    const catBizRevRes = await userA.requestJson<{ category: { id: string } }>(
      '/api/v1/categories',
      {
        method: 'POST',
        body: { name: 'Servicos', type: 'income', scope: 'business', colorToken: 'accent.sky' },
      },
    );
    const catBizExpRes = await userA.requestJson<{ category: { id: string } }>(
      '/api/v1/categories',
      {
        method: 'POST',
        body: { name: 'Insumos', type: 'expense', scope: 'business', colorToken: 'semantic.danger' },
      },
    );

    const catFoodId = catFoodRes.body.category.id;
    const catSalaryId = catSalaryRes.body.category.id;
    const catBizRevId = catBizRevRes.body.category.id;
    const catBizExpId = catBizExpRes.body.category.id;

    // 3. Lancamentos consolidados no mes atual (personal + business + refund)
    // Entrada pessoal paga: R$ 5.000
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 500_000,
        description: 'Salario Mensal',
        dueDate: today,
        paidDate: today,
        accountId: opId,
        categoryId: catSalaryId,
      },
    });
    // Despesa pessoal paga: R$ 1.200
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 120_000,
        description: 'Supermercado',
        dueDate: today,
        paidDate: today,
        accountId: opId,
        categoryId: catFoodId,
      },
    });
    // Estorno pessoal pago: R$ 200 (abate Alimentacao para R$ 1.000 sem inflar receitas!)
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        status: 'paid',
        amountCents: 20_000,
        description: 'Estorno Supermercado',
        dueDate: today,
        paidDate: today,
        accountId: opId,
        categoryId: catFoodId,
      },
    });
    // Entrada comercial paga: R$ 3.000
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'business',
        status: 'paid',
        amountCents: 300_000,
        description: 'Consultoria Cliente X',
        dueDate: today,
        paidDate: today,
        accountId: opId,
        categoryId: catBizRevId,
      },
    });
    // Despesa comercial paga: R$ 500
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'business',
        status: 'paid',
        amountCents: 50_000,
        description: 'Software SaaS',
        dueDate: today,
        paidDate: today,
        accountId: opId,
        categoryId: catBizExpId,
      },
    });

    // Lancamento consolidado no mes anterior para validar evolution
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 400_000,
        description: 'Salario Mes Anterior',
        dueDate: prevMonthPaidDate,
        paidDate: prevMonthPaidDate,
        accountId: opId,
        categoryId: catSalaryId,
      },
    });

    // Movimentacoes neutras (BR-003): transferencia + rendimento na caixinha meta
    // Nunca podem entrar em monthlySummary, categoriesBreakdown ou evolution
    const transferRes = await userA.requestJson('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: opId,
        destinationAccountId: goalId,
        amountCents: 50_000,
        date: today,
        description: 'Aporte Casamento',
      },
    });
    expect(transferRes.status).toBe(201);

    const yieldRes = await userA.requestJson(`/api/v1/accounts/${goalId}/yield`, {
      method: 'POST',
      body: {
        mode: 'yield_amount',
        valueCents: 5_000,
        date: today,
      },
    });
    expect(yieldRes.status).toBe(201);

    // 4. Pendencias (hoje/atrasadas + futuras 60d + fora de 60d) e reservas
    // Despesa pessoal atrasada (R$ 400) -> aparece em todayPendingCard, radar e S0 de freeToSpend
    const overdueTxRes = await userA.requestJson<{ transactions: Array<{ id: string }> }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 40_000,
          description: 'Internet Atrasada',
          dueDate: overdueDate,
          accountId: opId,
          categoryId: catFoodId,
        },
      },
    );
    // Despesa comercial vencendo hoje (R$ 600), 100% reservada na Caixinha de Contas
    const todayBizTxRes = await userA.requestJson<{ transactions: Array<{ id: string }> }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'business',
          status: 'pending',
          amountCents: 60_000,
          description: 'Fornecedor Hoje',
          dueDate: today,
          accountId: opId,
          categoryId: catBizExpId,
        },
      },
    );
    // Despesa pessoal futura dia +5 (R$ 500), parcialmente reservada (R$ 200 -> descoberto R$ 300)
    const futurePersonalTxRes = await userA.requestJson<{ transactions: Array<{ id: string }> }>(
      '/api/v1/transactions',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          status: 'pending',
          amountCents: 50_000,
          description: 'Condominio',
          dueDate: futureDay5,
          accountId: opId,
          categoryId: catFoodId,
        },
      },
    );
    // Despesa futura fora da janela de 60d (dia +65) -> nao entra em freeToSpend nem radar
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 900_000,
        description: 'Viagem Distante',
        dueDate: beyond60d,
        accountId: opId,
        categoryId: catFoodId,
      },
    });
    // Receita futura confiavel dia +12 (R$ 100)
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'business',
        status: 'pending',
        amountCents: 10_000,
        description: 'Manutencao Programada',
        dueDate: futureDay12,
        accountId: opId,
        categoryId: catBizRevId,
      },
    });

    // Reservas na Caixinha de Contas:
    // - Fornecedor Hoje: 60_000 (100% reserved)
    // - Condominio: 20_000 (partially_reserved, descoberto 30_000)
    const todayBizTxId = todayBizTxRes.body.transactions[0]!.id;
    const futurePersonalTxId = futurePersonalTxRes.body.transactions[0]!.id;
    const overdueTxId = overdueTxRes.body.transactions[0]!.id;

    await userA.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: billsId,
        transactionId: todayBizTxId,
        reservedAmountCents: 60_000,
      },
    });
    await userA.requestJson('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: billsId,
        transactionId: futurePersonalTxId,
        reservedAmountCents: 20_000,
      },
    });

    // 5. Dados de outro usuario (userB) para garantir isolamento estrito por user_id
    const opBRes = await userB.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Usuario B', role: 'operational', initialBalanceCents: 9_999_900 },
    });
    await userB.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 777_700,
        description: 'Despesa Secreta B',
        dueDate: overdueDate,
        accountId: opBRes.body.account.id,
      },
    });

    // ---- Consulta 1: scope=all, evolutionMonths=6 ----
    const resAll = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=all&evolutionMonths=6`,
    );
    expect(resAll.status).toBe(200);
    const dashAll = dashboardResponseSchema.parse(resAll.body);

    // Sem vazamento do usuario B
    expect(JSON.stringify(dashAll)).not.toContain('Despesa Secreta B');
    expect(JSON.stringify(dashAll)).not.toContain('Conta Usuario B');

    // Campos de Fatias 3 e 4 corretamente omitidos/vazios
    expect(dashAll.walletCards).toEqual([]);
    expect(dashAll.monthlySummary.savingsGoalProgress).toBeUndefined();
    for (const cat of dashAll.categoriesBreakdown.expenses) {
      expect(cat.budgetAlert).toBeUndefined();
    }

    // Saldo operacional esperado da Conta Principal:
    // 200_000 (inicial) + 500_000 (sal) - 120_000 (sup) + 20_000 (estorno) + 300_000 (biz)
    // - 50_000 (saas) + 400_000 (sal mes ant) - 50_000 (transfer p/ meta) = 1_200_000
    // (Caixinha Contas 100_000 e Meta 555_000 NAO entram!)
    expect(dashAll.freeToSpend.operationalTotalCents).toBe(1_200_000);
    // Despesas descobertas na janela 60d:
    // - Internet Atrasada: 40_000 (unreserved)
    // - Fornecedor Hoje: 60_000 - 60_000 = 0 (reserved)
    // - Condominio: 50_000 - 20_000 = 30_000 (partially_reserved)
    // - Viagem Distante (dia +65): fora dos 60d
    expect(dashAll.freeToSpend.upcomingUncoveredCents).toBe(70_000);
    expect(dashAll.freeToSpend.freeCents).toBe(1_130_000);
    expect(dashAll.freeToSpend.deficitCents).toBe(0);
    expect(dashAll.freeToSpend.curve60d).toHaveLength(61);

    // todayPendingCard (global): Internet Atrasada + Fornecedor Hoje
    expect(dashAll.todayPendingCard.count).toBe(2);
    expect(dashAll.todayPendingCard.overdueCount).toBe(1);
    expect(dashAll.todayPendingCard.items.map((i) => i.id)).toEqual([overdueTxId, todayBizTxId]);
    expect(dashAll.todayPendingCard.items[0]?.isOverdue).toBe(true);
    expect(dashAll.todayPendingCard.items[0]?.accountName).toBe('Conta Principal');
    expect(dashAll.todayPendingCard.items[1]?.coverageStatus).toBe('reserved');

    // monthlySummary (scope=all):
    // Consolidado: income = 500_000 + 300_000 = 800_000; expense = (120_000 - 20_000) + 50_000 = 150_000
    // Balance = 650_000; savingsRateBps = round(650_000 / 800_000 * 10_000) = 8125
    expect(dashAll.monthlySummary.consolidated).toEqual({
      incomeCents: 800_000,
      expenseCents: 150_000,
      balanceCents: 650_000,
      savingsRateBps: 8125,
    });

    // categoriesBreakdown (scope=all):
    expect(dashAll.categoriesBreakdown.incomes).toHaveLength(2);
    expect(dashAll.categoriesBreakdown.incomes[0]?.name).toBe('Salario');
    expect(dashAll.categoriesBreakdown.incomes[0]?.consolidatedCents).toBe(500_000);
    expect(dashAll.categoriesBreakdown.incomes[1]?.name).toBe('Servicos');
    expect(dashAll.categoriesBreakdown.incomes[1]?.consolidatedCents).toBe(300_000);

    expect(dashAll.categoriesBreakdown.expenses).toHaveLength(2);
    const foodCat = dashAll.categoriesBreakdown.expenses.find((c) => c.name === 'Alimentacao');
    const bizCat = dashAll.categoriesBreakdown.expenses.find((c) => c.name === 'Insumos');
    // Alimentacao consolidado liquido: 120_000 - 20_000 = 100_000
    expect(foodCat?.consolidatedCents).toBe(100_000);
    expect(bizCat?.consolidatedCents).toBe(50_000);

    // evolution (6 pontos terminando em currentMonth)
    expect(dashAll.evolution).toHaveLength(6);
    expect(dashAll.evolution[5]).toEqual({
      month: currentMonth,
      incomeCents: 800_000,
      expenseCents: 150_000,
      balanceCents: 650_000,
    });
    expect(dashAll.evolution[4]).toEqual({
      month: prevMonth,
      incomeCents: 400_000,
      expenseCents: 0,
      balanceCents: 400_000,
    });

    // radar (scope=all): 3 despesas pendentes nos proximos 60d com status de cobertura corretos
    expect(dashAll.radar).toHaveLength(3);
    expect(dashAll.radar.find((r) => r.id === overdueTxId)?.coverageStatus).toBe('unreserved');
    expect(dashAll.radar.find((r) => r.id === todayBizTxId)).toMatchObject({
      coverageStatus: 'reserved',
      reservedCents: 60_000,
      uncoveredCents: 0,
    });
    expect(dashAll.radar.find((r) => r.id === futurePersonalTxId)).toMatchObject({
      coverageStatus: 'partially_reserved',
      reservedCents: 20_000,
      uncoveredCents: 30_000,
    });

    // ---- Consulta 2: scope=business, evolutionMonths=12 ----
    const resBiz = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=business&evolutionMonths=12`,
    );
    expect(resBiz.status).toBe(200);
    const dashBiz = dashboardResponseSchema.parse(resBiz.body);

    // Blocos globais DEVEM permanecer 100% identicos apesar do filtro scope=business!
    expect(dashBiz.todayPendingCard).toEqual(dashAll.todayPendingCard);
    expect(dashBiz.freeToSpend).toEqual(dashAll.freeToSpend);
    expect(dashBiz.walletCards).toEqual([]);

    // Blocos filtrados reagem a scope=business
    expect(dashBiz.monthlySummary.consolidated).toEqual({
      incomeCents: 300_000,
      expenseCents: 50_000,
      balanceCents: 250_000,
      savingsRateBps: 8333,
    });
    expect(dashBiz.categoriesBreakdown.incomes.map((c) => c.name)).toEqual(['Servicos']);
    expect(dashBiz.categoriesBreakdown.expenses.map((c) => c.name)).toEqual(['Insumos']);
    expect(dashBiz.evolution).toHaveLength(12);
    expect(dashBiz.evolution[10]?.incomeCents).toBe(0); // salario do mes anterior era personal
    expect(dashBiz.radar).toHaveLength(1);
    expect(dashBiz.radar[0]?.id).toBe(todayBizTxId);

    // ---- Consulta 3: scope=personal ----
    const resPersonal = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=personal&evolutionMonths=6`,
    );
    expect(resPersonal.status).toBe(200);
    const dashPersonal = dashboardResponseSchema.parse(resPersonal.body);

    expect(dashPersonal.todayPendingCard).toEqual(dashAll.todayPendingCard);
    expect(dashPersonal.freeToSpend).toEqual(dashAll.freeToSpend);
    expect(dashPersonal.monthlySummary.consolidated).toEqual({
      incomeCents: 500_000,
      expenseCents: 100_000,
      balanceCents: 400_000,
      savingsRateBps: 8000,
    });
    expect(dashPersonal.radar.map((r) => r.id)).toEqual([overdueTxId, futurePersonalTxId]);
  });

  it('garante zero escritas em leitura (transacao READ ONLY no PostgreSQL) e detecta deficit futuro', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'readonly-dashboard@canario.test',
      name: 'Titular ReadOnly',
    });

    const today = getTodayInSaoPaulo();
    const currentMonth = getYearMonthFromIsoDate(today);
    const futureDay10 = addDaysToIsoDate(today, 10);

    const opRes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 100_000 },
    });
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 180_000,
        description: 'Financiamento Imovel',
        dueDate: futureDay10,
        accountId: opRes.body.account.id,
      },
    });

    // Executa o servico dentro de uma transacao estritamente READ ONLY no Postgres:
    // qualquer INSERT/UPDATE/DELETE causaria erro imediato do SGBD (SQLSTATE 25006).
    const readOnlyResult = await connection.db.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      return getDashboardOverview(tx as unknown as typeof connection.db, user.user.id, {
        month: currentMonth,
        scope: 'all',
        evolutionMonths: 6,
      });
    });

    const parsed = dashboardResponseSchema.parse(readOnlyResult);
    expect(parsed.freeToSpend.freeCents).toBe(0);
    expect(parsed.freeToSpend.deficitCents).toBe(80_000);
    expect(parsed.freeToSpend.bottleneckDate).toBe(futureDay10);
    expect(parsed.freeToSpend.bottleneckLabel).toBe('Financiamento Imovel');

    // Valida tambem resposta 422 para query invalida na rota HTTP
    const badRes = await user.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      '/api/v1/dashboard?month=2026-99&scope=invalid',
    );
    expect(badRes.status).toBe(422);
    expect(badRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(badRes.body.error.stateMutated).toBe(false);
  });

  it('projeta visualTheme e resolvedVisualTheme em walletCards com paridade exata a /api/v1/cards (CR-012)', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'dashboard-card-themes@canario.test',
      name: 'Titular Temas Dashboard',
    });

    const cardAuto = await user.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Itaú Personnalité',
        limitCents: 600_000,
        closingDay: 8,
        dueDay: 15,
      },
    });
    const cardManual = await user.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Cartão Principal',
        limitCents: 300_000,
        closingDay: 10,
        dueDay: 20,
        visualTheme: 'green',
      },
    });
    expect(cardAuto.status).toBe(201);
    expect(cardManual.status).toBe(201);

    const [cardsRes, dashRes] = await Promise.all([
      user.requestJson<{
        cards: Array<{ id: string; visualTheme: string | null; resolvedVisualTheme: string }>;
      }>('/api/v1/cards'),
      user.requestJson<DashboardResponseDto>('/api/v1/dashboard?scope=all&evolutionMonths=6'),
    ]);

    expect(cardsRes.status).toBe(200);
    expect(dashRes.status).toBe(200);
    const parsedDash = dashboardResponseSchema.parse(dashRes.body);
    expect(parsedDash.walletCards).toHaveLength(2);

    const dashAuto = parsedDash.walletCards.find((w) => w.cardId === cardAuto.body.card.id);
    const dashManual = parsedDash.walletCards.find((w) => w.cardId === cardManual.body.card.id);
    expect(dashAuto?.visualTheme).toBeNull();
    expect(dashAuto?.resolvedVisualTheme).toBe('navy');
    expect(dashManual?.visualTheme).toBe('green');
    expect(dashManual?.resolvedVisualTheme).toBe('green');

    for (const card of cardsRes.body.cards) {
      const dashCard = parsedDash.walletCards.find((w) => w.cardId === card.id);
      expect(dashCard?.visualTheme).toBe(card.visualTheme);
      expect(dashCard?.resolvedVisualTheme).toBe(card.resolvedVisualTheme);
    }
  });

  it('popula monthlySummary.savingsGoalProgress com metas savings_goal ativas e omite em scope=business ou sem meta ativa (CR-020)', async () => {
    const userA = await createAuthenticatedTestUser(connection.db, {
      email: 'dashboard-savings-a@canario.test',
      name: 'Titular Metas A',
    });
    const userB = await createAuthenticatedTestUser(connection.db, {
      email: 'dashboard-savings-b@canario.test',
      name: 'Titular Metas B',
    });

    const today = getTodayInSaoPaulo();
    const currentMonth = getYearMonthFromIsoDate(today);

    // Contas do usuario A: operacional + caixinha de meta + reserva de emergencia
    const opRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Principal', role: 'operational', initialBalanceCents: 1_000_000 },
    });
    const goalPocketRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Caixinha Viagem',
        role: 'goal_pocket',
        initialBalanceCents: 0,
        cdiPercentBps: 10_000,
      },
    });
    const emergencyRes = await userA.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Reserva de Emergencia',
        role: 'emergency_reserve',
        initialBalanceCents: 0,
        cdiPercentBps: 10_000,
      },
    });

    const opId = opRes.body.account.id;
    const goalPocketId = goalPocketRes.body.account.id;
    const emergencyId = emergencyRes.body.account.id;

    // Receitas no mes atual: R$ 6.000 pessoal (paga) + R$ 4.000 comercial (pendente no mes)
    // Receita prevista: personal = 600_000, all = 1_000_000
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 600_000,
        description: 'Salario',
        dueDate: today,
        paidDate: today,
        accountId: opId,
      },
    });
    await userA.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'business',
        status: 'pending',
        amountCents: 400_000,
        description: 'Projeto PJ',
        dueDate: today,
        accountId: opId,
      },
    });

    // Aportes no mes: R$ 400 na Caixinha Viagem + R$ 300 na Reserva de Emergencia (total 70_000)
    // + Rendimento de R$ 50 na Caixinha Viagem (NAO conta como aporte, BR-010/BR-003)
    await userA.requestJson('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: opId,
        destinationAccountId: goalPocketId,
        amountCents: 40_000,
        date: today,
        description: 'Aporte Viagem',
      },
    });
    await userA.requestJson('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: opId,
        destinationAccountId: emergencyId,
        amountCents: 30_000,
        date: today,
        description: 'Aporte Reserva',
      },
    });
    await userA.requestJson(`/api/v1/accounts/${goalPocketId}/yield`, {
      method: 'POST',
      body: {
        mode: 'yield_amount',
        valueCents: 5_000,
        date: today,
      },
    });

    // Meta ativa de outro usuario (userB) nao pode vazar para userA
    const userBBudgetRes = await userB.requestJson('/api/v1/budgets', {
      method: 'POST',
      body: {
        budgetKind: 'savings_goal',
        scope: 'all',
        targetAccountId: null,
        mode: 'fixed_cents',
        targetValue: 500_000,
        active: true,
      },
    });
    expect(userBBudgetRes.status).toBe(201);

    // Meta inativa do userA nao deve popular savingsGoalProgress
    const inactiveBudgetRes = await userA.requestJson('/api/v1/budgets', {
      method: 'POST',
      body: {
        budgetKind: 'savings_goal',
        scope: 'all',
        targetAccountId: null,
        mode: 'fixed_cents',
        targetValue: 100_000,
        active: false,
      },
    });
    expect(inactiveBudgetRes.status).toBe(201);

    const dashWithoutActiveRes = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=all&evolutionMonths=6`,
    );
    expect(dashWithoutActiveRes.status).toBe(200);
    expect(
      dashboardResponseSchema.parse(dashWithoutActiveRes.body).monthlySummary.savingsGoalProgress,
    ).toBeUndefined();

    // 1. Cria meta especifica ativa na Caixinha Viagem (R$ 1.000,00 fixo)
    const specificGoalRes = await userA.requestJson('/api/v1/budgets', {
      method: 'POST',
      body: {
        budgetKind: 'savings_goal',
        scope: 'personal',
        targetAccountId: goalPocketId,
        mode: 'fixed_cents',
        targetValue: 100_000,
        active: true,
      },
    });
    expect(specificGoalRes.status).toBe(201);

    // Deve considerar apenas o aporte da Caixinha Viagem (40_000), ignorando Reserva (30_000) e yield (5_000)
    const dashSpecificRes = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=personal&evolutionMonths=6`,
    );
    expect(dashSpecificRes.status).toBe(200);
    const dashSpecific = dashboardResponseSchema.parse(dashSpecificRes.body);
    expect(dashSpecific.monthlySummary.savingsGoalProgress).toEqual({
      targetCents: 100_000,
      achievedCents: 40_000,
      percentBps: 4_000,
    });

    // 2. Adiciona meta global percentual (10% da receita mensal prevista) -> combina com a especifica
    // sem duplicar os aportes da Caixinha Viagem!
    const globalPercentGoalRes = await userA.requestJson('/api/v1/budgets', {
      method: 'POST',
      body: {
        budgetKind: 'savings_goal',
        scope: 'all',
        targetAccountId: null,
        mode: 'percent_of_expected_income',
        targetValue: 1_000, // 10%
        active: true,
      },
    });
    expect(globalPercentGoalRes.status).toBe(201);

    // Em scope=all: receita prevista = 1_000_000 -> 10% = 100_000 + fixa 100_000 = 200_000
    // Aportes totais (sem duplicar Caixinha Viagem) = 40_000 + 30_000 = 70_000 -> 3500 bps (35%)
    const dashAllRes = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=all&evolutionMonths=6`,
    );
    expect(dashAllRes.status).toBe(200);
    const dashAll = dashboardResponseSchema.parse(dashAllRes.body);
    expect(dashAll.monthlySummary.savingsGoalProgress).toEqual({
      targetCents: 200_000,
      achievedCents: 70_000,
      percentBps: 3_500,
    });

    // Em scope=personal: receita prevista = 600_000 -> 10% = 60_000 + fixa 100_000 = 160_000
    // Aportes totais = 70_000 -> round(70_000 / 160_000 * 10_000) = 4375 bps
    const dashPersonalRes = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=personal&evolutionMonths=6`,
    );
    expect(dashPersonalRes.status).toBe(200);
    const dashPersonal = dashboardResponseSchema.parse(dashPersonalRes.body);
    expect(dashPersonal.monthlySummary.savingsGoalProgress).toEqual({
      targetCents: 160_000,
      achievedCents: 70_000,
      percentBps: 4_375,
    });

    // Em scope=business: savingsGoalProgress DEVE ser omitido (undefined) mesmo havendo metas ativas
    const dashBizRes = await userA.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=business&evolutionMonths=6`,
    );
    expect(dashBizRes.status).toBe(200);
    const dashBiz = dashboardResponseSchema.parse(dashBizRes.body);
    expect(dashBiz.monthlySummary.savingsGoalProgress).toBeUndefined();

    // Garante zero escritas no PostgreSQL com metas ativas (transacao READ ONLY)
    const readOnlyResult = await connection.db.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      return getDashboardOverview(tx as unknown as typeof connection.db, userA.user.id, {
        month: currentMonth,
        scope: 'all',
        evolutionMonths: 6,
      });
    });
    expect(
      dashboardResponseSchema.parse(readOnlyResult).monthlySummary.savingsGoalProgress,
    ).toEqual({
      targetCents: 200_000,
      achievedCents: 70_000,
      percentBps: 3_500,
    });
  });
});
