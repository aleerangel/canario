import { count } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DashboardResponseDto } from '../../src/domain/contracts/dashboard';
import {
  listTransactionsResponseSchema,
  type ListTransactionsResponseDto,
  type TransactionDto,
} from '../../src/domain/contracts/transactions';
import type { WrappedResponseDto } from '../../src/domain/contracts/wrapped';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { idempotencyKeys, transactions } from '../../src/server/db/schema/index';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('CR-007 — Paridade Contabil /extrato x /painel x /retrospectiva (PostgreSQL 16)', () => {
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

  it('garante paridade ao centavo entre /transactions (limit=50), /dashboard e /wrapped em mes com >50 lancamentos, cartao pago/parcial, estorno, neutros e zero escrita em GET', async () => {
    const user = await createAuthenticatedTestUser(connection.db, {
      email: 'cr007-parity@canario.test',
      name: 'Titular CR-007',
    });

    const targetMonth = '2026-12';

    // 1. Contas: operacional + caixinha de meta (para transfer + yield)
    const opRes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Principal', role: 'operational', initialBalanceCents: 1_000_000 },
    });
    const goalRes = await user.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name: 'Reserva Meta',
        role: 'goal_pocket',
        initialBalanceCents: 500_000,
        cdiPercentBps: 10_000,
      },
    });
    const opAccountId = opRes.body.account.id;
    const goalAccountId = goalRes.body.account.id;

    // 2. Categorias
    const catFoodRes = await user.requestJson<{ category: { id: string } }>('/api/v1/categories', {
      method: 'POST',
      body: {
        name: 'Alimentacao',
        type: 'expense',
        scope: 'personal',
        colorToken: 'accent.amber',
      },
    });
    const catBizRes = await user.requestJson<{ category: { id: string } }>('/api/v1/categories', {
      method: 'POST',
      body: {
        name: 'Servicos',
        type: 'both',
        scope: 'business',
        colorToken: 'accent.sky',
      },
    });
    const catFoodId = catFoodRes.body.category.id;
    const catBizId = catBizRes.body.category.id;

    // 3. Dois cartoes de credito:
    //    - Card 1: fatura paga integralmente em 2026-12
    //    - Card 2: fatura aberta com pagamento parcial generico em 2026-12
    const card1Res = await user.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: { name: 'Nubank Ultravioleta', limitCents: 500_000, closingDay: 5, dueDay: 12 },
    });
    const card2Res = await user.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: { name: 'Inter Black', limitCents: 500_000, closingDay: 10, dueDay: 20 },
    });
    const card1Id = card1Res.body.card.id;
    const card2Id = card2Res.body.card.id;

    // Compras no Card 1 (due_date 2026-12-12): R$ 400,00 + R$ 150,00 - estorno R$ 50,00 = R$ 500,00 liquido
    const card1Buy1 = await user.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 40_000,
        description: 'Supermercado Cartao 1',
        dueDate: '2026-12-02',
        creditCardId: card1Id,
        categoryId: catFoodId,
      },
    });
    expect(card1Buy1.status).toBe(201);
    const card1InvoiceId = card1Buy1.body.transaction.invoiceId!;

    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 15_000,
        description: 'Restaurante Cartao 1',
        dueDate: '2026-12-03',
        creditCardId: card1Id,
        categoryId: catFoodId,
      },
    });
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        amountCents: 5_000,
        description: 'Estorno Restaurante Cartao 1',
        dueDate: '2026-12-04',
        creditCardId: card1Id,
        categoryId: catFoodId,
      },
    });

    // Pagamento integral da fatura do Card 1 em 2026-12-12 (R$ 500,00)
    const payCard1 = await user.requestJson(`/api/v1/invoices/${card1InvoiceId}/payments`, {
      method: 'POST',
      body: {
        paymentType: 'full',
        accountId: opAccountId,
        paidDate: '2026-12-12',
      },
    });
    expect(payCard1.status).toBe(201);

    // Compras no Card 2 (due_date 2026-12-20): R$ 320,00 na categoria Alimentacao
    const card2Buy1 = await user.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 32_000,
        description: 'Feira Cartao 2',
        dueDate: '2026-12-05',
        creditCardId: card2Id,
        categoryId: catFoodId,
      },
    });
    expect(card2Buy1.status).toBe(201);
    const card2InvoiceId = card2Buy1.body.transaction.invoiceId!;

    // Pagamento parcial generico de R$ 100,00 no Card 2 em 2026-12-15 -> remainingCents = R$ 220,00
    const payCard2Partial = await user.requestJson(`/api/v1/invoices/${card2InvoiceId}/payments`, {
      method: 'POST',
      body: {
        paymentType: 'generic_partial',
        amountCents: 10_000,
        accountId: opAccountId,
        paidDate: '2026-12-15',
      },
    });
    expect(payCard2Partial.status).toBe(201);

    // 4. Lancamentos bancarios (personal + business, paid + pending, refund)
    //    Receita paga pessoal (R$ 3.500,00)
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 350_000,
        description: 'Salario Dezembro',
        dueDate: '2026-12-01',
        paidDate: '2026-12-01',
        accountId: opAccountId,
      },
    });

    //    Receita paga comercial (R$ 1.250,50)
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'business',
        status: 'paid',
        amountCents: 125_050,
        description: 'Projeto Consultoria',
        dueDate: '2026-12-02',
        paidDate: '2026-12-02',
        accountId: opAccountId,
        categoryId: catBizId,
      },
    });

    //    Receita pendente comercial (R$ 450,00)
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'business',
        status: 'pending',
        amountCents: 45_000,
        description: 'Recebimento Freela Pendente',
        dueDate: '2026-12-28',
        accountId: opAccountId,
        categoryId: catBizId,
      },
    });

    //    Despesa paga comercial (R$ 300,00) + pendente comercial (R$ 80,00)
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'business',
        status: 'paid',
        amountCents: 30_000,
        description: 'Software Comercial',
        dueDate: '2026-12-06',
        paidDate: '2026-12-06',
        accountId: opAccountId,
        categoryId: catBizId,
      },
    });
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'business',
        status: 'pending',
        amountCents: 8_000,
        description: 'Hospedagem Pendente',
        dueDate: '2026-12-27',
        accountId: opAccountId,
        categoryId: catBizId,
      },
    });

    //    Despesa paga pessoal em conta (Alimentacao: R$ 120,00) + estorno em conta (Alimentacao: R$ 20,00)
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 12_000,
        description: 'Padaria Conta',
        dueDate: '2026-12-07',
        paidDate: '2026-12-07',
        accountId: opAccountId,
        categoryId: catFoodId,
      },
    });
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        status: 'paid',
        amountCents: 2_000,
        description: 'Estorno Padaria Conta',
        dueDate: '2026-12-08',
        paidDate: '2026-12-08',
        accountId: opAccountId,
        categoryId: catFoodId,
      },
    });

    //    Despesa pendente pessoal em conta (R$ 150,00)
    await user.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 15_000,
        description: 'Conta de Luz',
        dueDate: '2026-12-26',
        accountId: opAccountId,
      },
    });

    // 5. Movimentos neutros (BR-003): transferencia, ajuste de saldo e rendimento
    const transferRes = await user.requestJson('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: opAccountId,
        destinationAccountId: goalAccountId,
        amountCents: 50_000,
        date: '2026-12-10',
        description: 'Aporte Meta Dezembro',
      },
    });
    expect(transferRes.status).toBe(201);

    const reconcileRes = await user.requestJson(`/api/v1/accounts/${opAccountId}/reconcile`, {
      method: 'POST',
      body: { bankBalanceCents: 1_500_000, confirm: true, date: '2026-12-11' },
    });
    expect(reconcileRes.status).toBe(200);

    const yieldRes = await user.requestJson(`/api/v1/accounts/${goalAccountId}/yield`, {
      method: 'POST',
      body: { mode: 'bank_balance', valueCents: 556_500, date: '2026-12-14' },
    });
    expect(yieldRes.status).toBe(201);

    // 6. Inserir mais 45 lancamentos pagos no mes para garantir > 50 lancamentos (forcando paginacao limit=50)
    const bulkValues = Array.from({ length: 45 }, (_, idx) => {
      const day = String((idx % 20) + 1).padStart(2, '0');
      const isIncome = idx % 3 === 0;
      return {
        userId: user.user.id,
        kind: isIncome ? ('income' as const) : ('expense' as const),
        direction: isIncome ? ('in' as const) : ('out' as const),
        scope: 'personal' as const,
        status: 'paid' as const,
        amountCents: isIncome ? 2_500 + idx * 10 : 1_200 + idx * 5,
        description: `Lancamento Volume ${idx + 1}`,
        dueDate: `2026-12-${day}`,
        paidDate: `2026-12-${day}`,
        paidAt: new Date(`2026-12-${day}T15:00:00.000Z`),
        accountId: opAccountId,
        version: 1,
      };
    });
    await connection.db.insert(transactions).values(bulkValues);

    // Snapshot de contagem de linhas antes dos GETs para provar zero escrita em GET
    const txCountBefore = (await connection.db.select({ value: count() }).from(transactions))[0]!.value;
    const idemCountBefore = (
      await connection.db.select({ value: count() }).from(idempotencyKeys)
    )[0]!.value;

    // 7. Consultas principais: /transactions (limit=50), /dashboard e /wrapped
    const [txAllRes, dashAllRes, wrappedRes] = await Promise.all([
      user.requestJson<ListTransactionsResponseDto>(
        `/api/v1/transactions?month=${targetMonth}&limit=50`,
      ),
      user.requestJson<DashboardResponseDto>(
        `/api/v1/dashboard?month=${targetMonth}&scope=all&evolutionMonths=6`,
      ),
      user.requestJson<WrappedResponseDto>(`/api/v1/wrapped?month=${targetMonth}`),
    ]);

    expect(txAllRes.status).toBe(200);
    expect(dashAllRes.status).toBe(200);
    expect(wrappedRes.status).toBe(200);

    // Valida schema Zod da resposta de /transactions
    expect(() => listTransactionsResponseSchema.parse(txAllRes.body)).not.toThrow();

    // Confirma paginacao real (> 50 lancamentos)
    expect(txAllRes.body.transactions).toHaveLength(50);
    expect(txAllRes.body.nextCursor).not.toBeNull();
    expect(txAllRes.body.totalCount).toBeGreaterThan(50);

    // Pagina ate o fim e confirma que totalCount bate com o numero total de itens paginados
    let collected = txAllRes.body.transactions.length;
    let cursor = txAllRes.body.nextCursor;
    while (cursor) {
      const nextPage = await user.requestJson<ListTransactionsResponseDto>(
        `/api/v1/transactions?month=${targetMonth}&limit=50&cursor=${encodeURIComponent(cursor)}`,
      );
      expect(nextPage.status).toBe(200);
      expect(nextPage.body.totalCount).toBe(txAllRes.body.totalCount);
      expect(nextPage.body.summary).toEqual(txAllRes.body.summary);
      collected += nextPage.body.transactions.length;
      cursor = nextPage.body.nextCursor;
    }
    expect(collected).toBe(txAllRes.body.totalCount);

    // PARIDADE EXATA AO CENTAVO: /transactions x /dashboard (scope=all)
    expect(txAllRes.body.summary.consolidated).toEqual({
      incomeCents: dashAllRes.body.monthlySummary.consolidated.incomeCents,
      expenseCents: dashAllRes.body.monthlySummary.consolidated.expenseCents,
      balanceCents: dashAllRes.body.monthlySummary.consolidated.balanceCents,
    });
    expect(txAllRes.body.summary.planned).toEqual(dashAllRes.body.monthlySummary.planned);

    // PARIDADE EXATA AO CENTAVO: /wrapped x /dashboard (sem dupla contagem de cartao)
    expect(wrappedRes.body.summary.incomeCents).toBe(
      dashAllRes.body.monthlySummary.consolidated.incomeCents,
    );
    expect(wrappedRes.body.summary.expenseCents).toBe(
      dashAllRes.body.monthlySummary.consolidated.expenseCents,
    );
    expect(wrappedRes.body.summary.balanceCents).toBe(
      dashAllRes.body.monthlySummary.consolidated.balanceCents,
    );

    // 8. Paridade por escopo: personal e business
    const [txPersonalRes, dashPersonalRes, txBusinessRes, dashBusinessRes] = await Promise.all([
      user.requestJson<ListTransactionsResponseDto>(
        `/api/v1/transactions?month=${targetMonth}&scope=personal&limit=50`,
      ),
      user.requestJson<DashboardResponseDto>(
        `/api/v1/dashboard?month=${targetMonth}&scope=personal&evolutionMonths=6`,
      ),
      user.requestJson<ListTransactionsResponseDto>(
        `/api/v1/transactions?month=${targetMonth}&scope=business&limit=50`,
      ),
      user.requestJson<DashboardResponseDto>(
        `/api/v1/dashboard?month=${targetMonth}&scope=business&evolutionMonths=6`,
      ),
    ]);

    expect(txPersonalRes.body.summary.consolidated).toEqual({
      incomeCents: dashPersonalRes.body.monthlySummary.consolidated.incomeCents,
      expenseCents: dashPersonalRes.body.monthlySummary.consolidated.expenseCents,
      balanceCents: dashPersonalRes.body.monthlySummary.consolidated.balanceCents,
    });
    expect(txPersonalRes.body.summary.planned).toEqual(dashPersonalRes.body.monthlySummary.planned);

    expect(txBusinessRes.body.summary.consolidated).toEqual({
      incomeCents: dashBusinessRes.body.monthlySummary.consolidated.incomeCents,
      expenseCents: dashBusinessRes.body.monthlySummary.consolidated.expenseCents,
      balanceCents: dashBusinessRes.body.monthlySummary.consolidated.balanceCents,
    });
    expect(txBusinessRes.body.summary.planned).toEqual(dashBusinessRes.body.monthlySummary.planned);

    // 9. Filtros especificos (Modo Itemizado): categoryId e creditCardId
    //    Categoria Alimentacao:
    //      - Card 1 (pago): +40.000 +15.000 -5.000 = 50.000
    //      - Conta (pago): +12.000 -2.000 = 10.000
    //      => Consolidado = 60.000
    //      - Card 2 (pendente): +32.000
    //      => Previsto = 92.000
    const catFilterRes = await user.requestJson<ListTransactionsResponseDto>(
      `/api/v1/transactions?month=${targetMonth}&categoryId=${catFoodId}`,
    );
    expect(catFilterRes.status).toBe(200);
    expect(catFilterRes.body.totalCount).toBe(6);
    expect(catFilterRes.body.summary.consolidated).toEqual({
      incomeCents: 0,
      expenseCents: 60_000,
      balanceCents: -60_000,
    });
    expect(catFilterRes.body.summary.planned).toEqual({
      incomeCents: 0,
      expenseCents: 92_000,
      balanceCents: -92_000,
    });

    //    Cartao 1: +40.000 +15.000 -5.000 = 50.000 (sem zerar e sem duplicar com Pagamento fatura)
    const card1FilterRes = await user.requestJson<ListTransactionsResponseDto>(
      `/api/v1/transactions?month=${targetMonth}&creditCardId=${card1Id}`,
    );
    expect(card1FilterRes.status).toBe(200);
    expect(card1FilterRes.body.totalCount).toBe(3);
    expect(card1FilterRes.body.summary.consolidated).toEqual({
      incomeCents: 0,
      expenseCents: 50_000,
      balanceCents: -50_000,
    });
    expect(card1FilterRes.body.summary.planned).toEqual({
      incomeCents: 0,
      expenseCents: 50_000,
      balanceCents: -50_000,
    });

    //    Garante zero escrita no banco durante todos os GETs
    const txCountAfter = (await connection.db.select({ value: count() }).from(transactions))[0]!.value;
    const idemCountAfter = (
      await connection.db.select({ value: count() }).from(idempotencyKeys)
    )[0]!.value;
    expect(txCountAfter).toBe(txCountBefore);
    expect(idemCountAfter).toBe(idemCountBefore);
  });
});
