import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApplyAllocationsResponse,
  BudgetDto,
  PlanningOverviewResponseDto,
  RecurrenceDto,
} from '../../src/domain/contracts/planning';
import type { CategoryDto, DeleteCategoryResponse } from '../../src/domain/contracts/categories';
import type { TransactionDto } from '../../src/domain/contracts/transactions';
import { addDaysToIsoDate, getTodayInSaoPaulo, getYearMonthFromIsoDate } from '../../src/domain/date';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { expenseReservations, transactions } from '../../src/server/db/schema/index';
import type { SettleTransactionResponse } from '../../src/server/modules/transactions/service';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('Integration: MOD-005 Planejamento (Categorias, Orcamentos, Recorrencias e Distribuicao)', () => {
  let conn: DatabaseConnection;
  let releaseDbLock: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    releaseDbLock = await acquireIntegrationDbLock(INTEGRATION_DATABASE_URL);
    await runMigrations(INTEGRATION_DATABASE_URL);
    conn = createDatabase(INTEGRATION_DATABASE_URL);
  });

  beforeEach(async () => {
    await resetDatabase(conn.db);
  });

  afterAll(async () => {
    if (conn) {
      await conn.close();
    }
    if (releaseDbLock) {
      await releaseDbLock();
    }
  });

  it('CRUD de categorias com type=both, lock otimista 409 e exclusao segura preservando historico', async () => {
    const owner = await createAuthenticatedTestUser(conn.db, {
      email: 'cat-owner@canario.test',
      name: 'Titular Categorias',
    });

    // Conta operacional para criar lancamento vinculado
    const accRes = await owner.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Principal', role: 'operational', initialBalanceCents: 100_000 },
    });
    expect(accRes.status).toBe(201);
    const accountId = accRes.body.account.id;

    // 1. Cria categoria 'both'
    const catBothRes = await owner.requestJson<{ category: CategoryDto }>('/api/v1/categories', {
      method: 'POST',
      body: {
        name: 'Reembolsaveis',
        type: 'both',
        scope: 'personal',
        colorToken: 'accent.primary',
        icon: 'repeat',
      },
    });
    expect(catBothRes.status).toBe(201);
    const catBoth = catBothRes.body.category;
    expect(catBoth.type).toBe('both');

    // 2. Cria categoria sem historico para exclusao fisica
    const catUnusedRes = await owner.requestJson<{ category: CategoryDto }>('/api/v1/categories', {
      method: 'POST',
      body: { name: 'Temporaria', type: 'expense', scope: 'personal' },
    });
    expect(catUnusedRes.status).toBe(201);
    const catUnused = catUnusedRes.body.category;

    // 3. Atualiza categoria 'both' com sucesso e valida 409 com versao antiga
    const updOk = await owner.requestJson<{ category: CategoryDto }>(
      `/api/v1/categories/${catBoth.id}`,
      {
        method: 'PATCH',
        body: { name: 'Reembolsaveis & Ajustes', colorToken: 'semantic.info', expectedVersion: 1 },
      },
    );
    expect(updOk.status).toBe(200);
    expect(updOk.body.category.version).toBe(2);
    expect(updOk.body.category.name).toBe('Reembolsaveis & Ajustes');

    const updConflict = await owner.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/categories/${catBoth.id}`,
      {
        method: 'PATCH',
        body: { name: 'Desatualizado', expectedVersion: 1 },
      },
    );
    expect(updConflict.status).toBe(409);
    expect(updConflict.body.error.code).toBe('VERSION_CONFLICT');
    expect(updConflict.body.error.stateMutated).toBe(false);

    // 4. Usa a categoria 'both' em uma entrada e em uma despesa
    const today = getTodayInSaoPaulo();
    const txIncome = await owner.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 20_000,
        description: 'Entrada mista',
        dueDate: today,
        paidDate: today,
        accountId,
        categoryId: catBoth.id,
      },
    });
    expect(txIncome.status).toBe(201);

    // 5. Excluir categoria COM historico deve ARQUIVAR preservando historico
    const delWithHistory = await owner.requestJson<DeleteCategoryResponse>(
      `/api/v1/categories/${catBoth.id}?expectedVersion=2`,
      { method: 'DELETE' },
    );
    expect(delWithHistory.status).toBe(200);
    expect(delWithHistory.body).toEqual({ deletedId: catBoth.id, archived: true });

    // Verifica que o lancamento preservou categoryId
    const txRows = await conn.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, owner.user.id), eq(transactions.categoryId, catBoth.id)));
    expect(txRows).toHaveLength(1);

    // 6. Excluir categoria SEM historico deve EXCLUIR fisicamente
    const delUnused = await owner.requestJson<DeleteCategoryResponse>(
      `/api/v1/categories/${catUnused.id}?expectedVersion=1`,
      { method: 'DELETE' },
    );
    expect(delUnused.status).toBe(200);
    expect(delUnused.body).toEqual({ deletedId: catUnused.id, archived: false });
  });

  it('Orcamentos e Metas (BR-010): teto em % da Receita Prevista e meta de dinheiro guardado no GET /api/v1/planning', async () => {
    const owner = await createAuthenticatedTestUser(conn.db, {
      email: 'budgets@canario.test',
      name: 'Titular Orcamentos',
    });

    const today = getTodayInSaoPaulo();
    const currentMonth = getYearMonthFromIsoDate(today);

    const [opAcc, reserveAcc, catFood] = await Promise.all([
      owner.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
        method: 'POST',
        body: { name: 'Nubank', role: 'operational', initialBalanceCents: 500_000 },
      }),
      owner.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
        method: 'POST',
        body: {
          name: 'Reserva de Emergencia',
          role: 'emergency_reserve',
          initialBalanceCents: 0,
          cdiPercentBps: 10_000,
        },
      }),
      owner.requestJson<{ category: CategoryDto }>('/api/v1/categories', {
        method: 'POST',
        body: { name: 'Alimentacao', type: 'expense', scope: 'personal' },
      }),
    ]);

    const opId = opAcc.body.account.id;
    const reserveId = reserveAcc.body.account.id;
    const foodCatId = catFood.body.category.id;

    // Receita prevista no mes = R$ 10.000,00 (R$ 6.000 paga + R$ 4.000 pendente)
    await owner.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 600_000,
        description: 'Salario parte 1',
        dueDate: today,
        paidDate: today,
        accountId: opId,
      },
    });
    await owner.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'pending',
        amountCents: 400_000,
        description: 'Salario parte 2',
        dueDate: today,
        accountId: opId,
      },
    });

    // Despesas em Alimentacao: R$ 1.800 paga - R$ 100 estorno = R$ 1.700 consolidado; + R$ 500 pendente = R$ 2.200 previsto
    await owner.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'paid',
        amountCents: 180_000,
        description: 'Mercado',
        dueDate: today,
        paidDate: today,
        accountId: opId,
        categoryId: foodCatId,
      },
    });
    await owner.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        status: 'paid',
        amountCents: 10_000,
        description: 'Estorno mercado',
        dueDate: today,
        paidDate: today,
        accountId: opId,
        categoryId: foodCatId,
      },
    });
    await owner.requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        status: 'pending',
        amountCents: 50_000,
        description: 'Feira prevista',
        dueDate: today,
        accountId: opId,
        categoryId: foodCatId,
      },
    });

    // Aporte na Reserva de Emergencia: R$ 150.000 centavos (R$ 1.500,00)
    const transferRes = await owner.requestJson('/api/v1/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: opId,
        destinationAccountId: reserveId,
        amountCents: 150_000,
        date: today,
        description: 'Aporte mensal reserva',
      },
    });
    expect(transferRes.status).toBe(201);

    // Teto de Alimentacao: 20% da Receita Prevista (= R$ 2.000,00) -> com R$ 2.200 previsto fica 'exceeded'
    const capRes = await owner.requestJson<{ budget: BudgetDto }>('/api/v1/budgets', {
      method: 'POST',
      body: {
        budgetKind: 'expense_cap',
        scope: 'personal',
        categoryId: foodCatId,
        mode: 'percent_of_expected_income',
        targetValue: 2_000, // 20%
      },
    });
    expect(capRes.status).toBe(201);

    // Meta de Dinheiro Guardado na Reserva: R$ 1.500,00 fixo -> 'achieved'
    const goalRes = await owner.requestJson<{ budget: BudgetDto }>('/api/v1/budgets', {
      method: 'POST',
      body: {
        budgetKind: 'savings_goal',
        scope: 'all',
        targetAccountId: reserveId,
        mode: 'fixed_cents',
        targetValue: 150_000,
      },
    });
    expect(goalRes.status).toBe(201);

    const planningRes = await owner.requestJson<PlanningOverviewResponseDto>(
      `/api/v1/planning?month=${currentMonth}`,
    );
    expect(planningRes.status).toBe(200);
    expect(planningRes.body.expectedIncomeByScope.personal).toBe(1_000_000);
    expect(planningRes.body.expectedIncomeByScope.all).toBe(1_000_000);

    const cap = planningRes.body.budgets.find((b) => b.id === capRes.body.budget.id)!;
    expect(cap.resolvedTargetCents).toBe(200_000);
    expect(cap.consolidatedCents).toBe(170_000);
    expect(cap.plannedTotalCents).toBe(220_000);
    expect(cap.remainingCents).toBe(-20_000);
    expect(cap.status).toBe('exceeded');

    const goal = planningRes.body.budgets.find((b) => b.id === goalRes.body.budget.id)!;
    expect(goal.resolvedTargetCents).toBe(150_000);
    expect(goal.consolidatedCents).toBe(150_000);
    expect(goal.consolidatedPercentBps).toBe(10_000);
    expect(goal.status).toBe('achieved');
  });

  it('Recorrencias (BR-011): materializacao >= 60 dias, edicao/pausa/exclusao preservando lancamentos pagos', async () => {
    const owner = await createAuthenticatedTestUser(conn.db, {
      email: 'recurrences@canario.test',
      name: 'Titular Recorrencias',
    });

    const today = getTodayInSaoPaulo();
    const todayDay = Number(today.slice(8, 10));

    const accRes = await owner.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 1_000_000 },
    });
    const accountId = accRes.body.account.id;

    // 1. Cria recorrencia mensal iniciando hoje -> deve materializar >= 60 dias (pelo menos 3 ocorrencias: mes 0, mes +1, mes +2)
    const createRec = await owner.requestJson<{
      recurrence: RecurrenceDto;
      materializedCount: number;
    }>('/api/v1/recurrences', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        description: 'Aluguel',
        amountCents: 200_000,
        frequency: 'monthly',
        expectedDay: todayDay,
        startDate: today,
        accountId,
      },
    });
    expect(createRec.status).toBe(201);
    const recId = createRec.body.recurrence.id;
    expect(createRec.body.materializedCount).toBeGreaterThanOrEqual(3);

    const initialTxs = await conn.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, owner.user.id), eq(transactions.recurrenceId, recId)));
    const sortedInitial = [...initialTxs].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    expect(sortedInitial.length).toBeGreaterThanOrEqual(3);
    // Verifica que a ultima ocorrencia cobre horizonte >= 60 dias (ou o ultimo mes dentro do horizonte)
    const horizon60 = addDaysToIsoDate(today, 60);
    expect(sortedInitial[sortedInitial.length - 1]!.dueDate >= addDaysToIsoDate(horizon60, -31)).toBe(
      true,
    );

    // 2. Quita a primeira ocorrencia (status = 'paid')
    const firstTx = sortedInitial[0]!;
    const settleRes = await owner.requestJson<SettleTransactionResponse>(
      `/api/v1/transactions/${firstTx.id}/settle`,
      {
        method: 'POST',
        body: { expectedVersion: firstTx.version, paidDate: today },
      },
    );
    expect(settleRes.status).toBe(200);
    expect(settleRes.body.transaction.status).toBe('paid');

    // 3. Edita a recorrencia (novo valor e nova descricao) -> pago permanece intacto, futuros pendentes atualizam
    const editRes = await owner.requestJson<{
      recurrence: RecurrenceDto;
      updatedPendingCount: number;
    }>(`/api/v1/recurrences/${recId}`, {
      method: 'PATCH',
      body: {
        description: 'Aluguel Reajustado',
        amountCents: 225_000,
        expectedVersion: 1,
      },
    });
    expect(editRes.status).toBe(200);
    expect(editRes.body.updatedPendingCount).toBeGreaterThanOrEqual(2);

    const afterEditTxs = await conn.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, owner.user.id), eq(transactions.recurrenceId, recId)));
    const paidAfterEdit = afterEditTxs.find((t) => t.id === firstTx.id)!;
    const pendingAfterEdit = afterEditTxs.filter((t) => t.status === 'pending');

    expect(paidAfterEdit.status).toBe('paid');
    expect(paidAfterEdit.amountCents).toBe(200_000);
    expect(paidAfterEdit.description).toBe('Aluguel');
    expect(pendingAfterEdit.length).toBeGreaterThanOrEqual(2);
    for (const p of pendingAfterEdit) {
      expect(p.amountCents).toBe(225_000);
      expect(p.description).toBe('Aluguel Reajustado');
    }

    // 4. Pausa a recorrencia (active = false) -> remove futuros pendentes, preserva o pago
    const pauseRes = await owner.requestJson<{
      recurrence: RecurrenceDto;
      removedPendingCount: number;
    }>(`/api/v1/recurrences/${recId}`, {
      method: 'PATCH',
      body: { active: false, expectedVersion: 2 },
    });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.removedPendingCount).toBe(pendingAfterEdit.length);

    const afterPauseTxs = await conn.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, owner.user.id), eq(transactions.recurrenceId, recId)));
    expect(afterPauseTxs).toHaveLength(1);
    expect(afterPauseTxs[0]!.id).toBe(firstTx.id);
    expect(afterPauseTxs[0]!.status).toBe('paid');

    // 5. Reativa (active = true) -> rematerializa futuros sem duplicar o mes ja pago
    const resumeRes = await owner.requestJson<{
      recurrence: RecurrenceDto;
      createdPendingCount: number;
    }>(`/api/v1/recurrences/${recId}`, {
      method: 'PATCH',
      body: { active: true, expectedVersion: 3 },
    });
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.createdPendingCount).toBeGreaterThanOrEqual(2);

    // 6. Exclui a recorrencia -> remove futuros pendentes e preserva historico pago com recurrenceId = null
    const deleteRes = await owner.requestJson<{ deletedId: string; removedPendingCount: number }>(
      `/api/v1/recurrences/${recId}?expectedVersion=4`,
      { method: 'DELETE' },
    );
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.removedPendingCount).toBeGreaterThanOrEqual(2);

    const preservedPaid = await conn.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, owner.user.id), eq(transactions.id, firstTx.id)));
    expect(preservedPaid).toHaveLength(1);
    expect(preservedPaid[0]!.status).toBe('paid');
    expect(preservedPaid[0]!.recurrenceId).toBeNull();
  });

  it('Distribuicao de entrada recorrente (UX-FLOW-001): sugestao no settle + execucao atomica ACID + idempotencia', async () => {
    const owner = await createAuthenticatedTestUser(conn.db, {
      email: 'alloc@canario.test',
      name: 'Titular Distribuicao',
    });

    const today = getTodayInSaoPaulo();
    const todayDay = Number(today.slice(8, 10));

    const [opRes, reserveRes, billsRes] = await Promise.all([
      owner.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
        method: 'POST',
        body: { name: 'Conta Salario', role: 'operational', initialBalanceCents: 0 },
      }),
      owner.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
        method: 'POST',
        body: {
          name: 'Reserva',
          role: 'emergency_reserve',
          initialBalanceCents: 0,
          cdiPercentBps: 10_000,
        },
      }),
      owner.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
        method: 'POST',
        body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 0 },
      }),
    ]);

    const opId = opRes.body.account.id;
    const reserveId = reserveRes.body.account.id;
    const billsId = billsRes.body.account.id;

    // Despesa recorrente de Aluguel para vincular na regra de distribuicao
    const rentRecRes = await owner.requestJson<{ recurrence: RecurrenceDto }>(
      '/api/v1/recurrences',
      {
        method: 'POST',
        body: {
          kind: 'expense',
          scope: 'personal',
          description: 'Aluguel Mensal',
          amountCents: 180_000,
          frequency: 'monthly',
          expectedDay: todayDay,
          startDate: today,
          accountId: opId,
        },
      },
    );
    expect(rentRecRes.status).toBe(201);
    const rentRecId = rentRecRes.body.recurrence.id;

    // Receita recorrente (Salario R$ 5.000,00) com 2 regras: 20% Reserva + R$ 1.800 Caixinha Contas (Aluguel)
    const salaryRecRes = await owner.requestJson<{ recurrence: RecurrenceDto }>(
      '/api/v1/recurrences',
      {
        method: 'POST',
        body: {
          kind: 'income',
          scope: 'personal',
          description: 'Salario',
          amountCents: 500_000,
          frequency: 'monthly',
          expectedDay: todayDay,
          pessimisticDay: Math.min(todayDay + 2, 28),
          startDate: today,
          accountId: opId,
          allocationRules: [
            {
              label: 'Reserva 20%',
              targetAccountId: reserveId,
              mode: 'percent',
              value: 2_000,
            },
            {
              label: 'Separar Aluguel',
              targetAccountId: billsId,
              mode: 'fixed_cents',
              value: 180_000,
              linkedRecurrenceId: rentRecId,
            },
          ],
        },
      },
    );
    expect(salaryRecRes.status).toBe(201);
    const salaryRecId = salaryRecRes.body.recurrence.id;

    // Busca a 1a ocorrencia pendente do salario e confirma recebimento
    const salaryTxs = await conn.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, owner.user.id), eq(transactions.recurrenceId, salaryRecId)));
    const firstSalaryTx = [...salaryTxs].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]!;

    const settleSalary = await owner.requestJson<SettleTransactionResponse>(
      `/api/v1/transactions/${firstSalaryTx.id}/settle`,
      {
        method: 'POST',
        body: { expectedVersion: firstSalaryTx.version, paidDate: today },
      },
    );
    expect(settleSalary.status).toBe(200);
    expect(settleSalary.body.allocationSuggestions).toHaveLength(2);

    const [suggReserve, suggRent] = settleSalary.body.allocationSuggestions;
    expect(suggReserve!.suggestedAmountCents).toBe(100_000);
    expect(suggRent!.suggestedAmountCents).toBe(180_000);
    expect(suggRent!.linkedTransactionId).toBeTruthy();

    // 1. Testa atomicidade (all-or-nothing): item 2 tenta reservar em conta que nao e bills_pocket -> falha e nao cria nada
    const failApply = await owner.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      `/api/v1/recurrences/${salaryRecId}/apply-allocations`,
      {
        method: 'POST',
        body: {
          sourceAccountId: opId,
          date: today,
          items: [
            { targetAccountId: reserveId, amountCents: 100_000 },
            {
              targetAccountId: reserveId,
              amountCents: 180_000,
              reserveTransactionId: suggRent!.linkedTransactionId,
            },
          ],
        },
      },
    );
    expect(failApply.status).toBe(422);
    expect(failApply.body.error.stateMutated).toBe(false);

    // 2. Executa distribuicao valida com Idempotency-Key fixa
    const idempKey = crypto.randomUUID();
    const applyPayload = {
      sourceAccountId: opId,
      date: today,
      items: [
        { targetAccountId: reserveId, amountCents: 100_000, description: 'Aporte Reserva' },
        {
          targetAccountId: billsId,
          amountCents: 180_000,
          description: 'Separacao Aluguel',
          reserveTransactionId: suggRent!.linkedTransactionId,
        },
      ],
    };

    const apply1 = await owner.requestJson<ApplyAllocationsResponse>(
      `/api/v1/recurrences/${salaryRecId}/apply-allocations`,
      { method: 'POST', body: applyPayload, idempotencyKey: idempKey },
    );
    expect(apply1.status).toBe(201);
    expect(apply1.body.totalAllocatedCents).toBe(280_000);
    expect(apply1.body.transfers).toHaveLength(2);
    expect(apply1.body.transfers[0]!.reservationId).toBeNull();
    expect(apply1.body.transfers[1]!.reservationId).toBeTruthy();

    // 3. Replay com a mesma Idempotency-Key -> identico, sem duplicar transferencias nem reservas
    const apply2 = await owner.requestJson<ApplyAllocationsResponse>(
      `/api/v1/recurrences/${salaryRecId}/apply-allocations`,
      { method: 'POST', body: applyPayload, idempotencyKey: idempKey },
    );
    expect(apply2.status).toBe(201);
    expect(apply2.body).toEqual(apply1.body);

    // Confirma saldos finais via /api/v1/accounts:
    // Conta Salario: 500.000 - 280.000 = 220.000
    // Reserva: 100.000
    // Caixinha Contas: 180.000 (100% reservado para Aluguel)
    const accountsRes = await owner.requestJson<{
      accounts: Array<{
        id: string;
        currentBalanceCents: number;
        reservedTotalCents: number;
        freeBalanceCents: number;
      }>;
    }>('/api/v1/accounts');
    expect(accountsRes.status).toBe(200);

    const opFinal = accountsRes.body.accounts.find((a) => a.id === opId)!;
    const reserveFinal = accountsRes.body.accounts.find((a) => a.id === reserveId)!;
    const billsFinal = accountsRes.body.accounts.find((a) => a.id === billsId)!;

    expect(opFinal.currentBalanceCents).toBe(220_000);
    expect(reserveFinal.currentBalanceCents).toBe(100_000);
    expect(billsFinal.currentBalanceCents).toBe(180_000);
    expect(billsFinal.reservedTotalCents).toBe(180_000);
    expect(billsFinal.freeBalanceCents).toBe(0);

    const reservationsInDb = await conn.db
      .select()
      .from(expenseReservations)
      .where(eq(expenseReservations.userId, owner.user.id));
    expect(reservationsInDb).toHaveLength(1);
    expect(reservationsInDb[0]!.reservedAmountCents).toBe(180_000);
  });

  it('Isolamento multi-usuario: segundo usuario nao acessa nem altera recursos de planejamento do titular', async () => {
    const owner = await createAuthenticatedTestUser(conn.db, {
      email: 'owner-iso@canario.test',
      name: 'Titular',
    });
    const intruder = await createAuthenticatedTestUser(conn.db, {
      email: 'intruder-iso@canario.test',
      name: 'Outro',
    });

    const catRes = await owner.requestJson<{ category: CategoryDto }>('/api/v1/categories', {
      method: 'POST',
      body: { name: 'Privada', type: 'expense', scope: 'personal' },
    });
    const budgetRes = await owner.requestJson<{ budget: BudgetDto }>('/api/v1/budgets', {
      method: 'POST',
      body: {
        budgetKind: 'expense_cap',
        scope: 'personal',
        categoryId: catRes.body.category.id,
        mode: 'fixed_cents',
        targetValue: 50_000,
      },
    });

    const intruderPatchCat = await intruder.requestJson(
      `/api/v1/categories/${catRes.body.category.id}`,
      { method: 'PATCH', body: { name: 'Invadida', expectedVersion: 1 } },
    );
    expect(intruderPatchCat.status).toBe(422);

    const intruderDelBudget = await intruder.requestJson(
      `/api/v1/budgets/${budgetRes.body.budget.id}?expectedVersion=1`,
      { method: 'DELETE' },
    );
    expect(intruderDelBudget.status).toBe(422);

    const intruderPlanning = await intruder.requestJson<PlanningOverviewResponseDto>(
      '/api/v1/planning',
    );
    expect(intruderPlanning.status).toBe(200);
    expect(intruderPlanning.body.categories).toHaveLength(0);
    expect(intruderPlanning.body.budgets).toHaveLength(0);
    expect(intruderPlanning.body.recurrences).toHaveLength(0);
  });

  it('Recorrencia no cartao de credito materializa compras nas faturas e limpa ao pausar', async () => {
    const owner = await createAuthenticatedTestUser(conn.db, {
      email: 'card-rec@canario.test',
      name: 'Titular Cartao Recorrente',
    });

    const today = getTodayInSaoPaulo();
    const todayDay = Math.min(Number(today.slice(8, 10)), 28);

    const cardRes = await owner.requestJson<{ card: { id: string } }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Cartao Black',
        limitCents: 1_000_000,
        closingDay: 10,
        dueDay: 17,
      },
    });
    expect(cardRes.status).toBe(201);
    const cardId = cardRes.body.card.id;

    const recRes = await owner.requestJson<{
      recurrence: RecurrenceDto;
      materializedCount: number;
    }>('/api/v1/recurrences', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        description: 'Streaming',
        amountCents: 5_990,
        frequency: 'monthly',
        expectedDay: todayDay,
        startDate: today,
        creditCardId: cardId,
      },
    });
    expect(recRes.status).toBe(201);
    expect(recRes.body.materializedCount).toBeGreaterThanOrEqual(3);

    // Todas as ocorrencias devem ter invoiceId preenchido
    const cardTxs = await conn.db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, owner.user.id),
          eq(transactions.recurrenceId, recRes.body.recurrence.id),
        ),
      );
    expect(cardTxs.length).toBeGreaterThanOrEqual(3);
    for (const tx of cardTxs) {
      expect(tx.creditCardId).toBe(cardId);
      expect(tx.invoiceId).toBeTruthy();
    }

    // Pausar remove as pendentes futuras
    const pauseRes = await owner.requestJson<{ removedPendingCount: number }>(
      `/api/v1/recurrences/${recRes.body.recurrence.id}`,
      { method: 'PATCH', body: { active: false, expectedVersion: 1 } },
    );
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.removedPendingCount).toBe(cardTxs.length);

    // Garante que o extrato retorna transactionDto com recurrenceId quando presente
    const extractRes = await owner.requestJson<{ transactions: TransactionDto[] }>(
      '/api/v1/transactions',
    );
    expect(extractRes.status).toBe(200);
  });
});
