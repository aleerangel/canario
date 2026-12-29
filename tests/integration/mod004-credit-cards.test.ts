import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  CreditCardSummaryDto,
  InvoiceDetailResponseDto,
  InvoiceSummaryDto,
} from '../../src/domain/contracts/cards';
import type { DashboardResponseDto } from '../../src/domain/contracts/dashboard';
import type { TransactionDto } from '../../src/domain/contracts/transactions';
import type { ReservationMutationResponse } from '../../src/domain/contracts/wallet';
import { addDaysToIsoDate, getTodayInSaoPaulo, getYearMonthFromIsoDate } from '../../src/domain/date';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import type { PayInvoiceResponse } from '../../src/server/modules/cards/service';
import { getDashboardOverview } from '../../src/server/modules/dashboard/service';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('MOD-004 — Integracao PostgreSQL 16 (Cartoes, Faturas, Pagamentos, Reservas e Dashboard)', () => {
  let connection: DatabaseConnection;
  let releaseLock: () => Promise<void>;

  beforeAll(async () => {
    releaseLock = await acquireIntegrationDbLock(INTEGRATION_DATABASE_URL);
    await runMigrations(INTEGRATION_DATABASE_URL);
    connection = createDatabase(INTEGRATION_DATABASE_URL);
  });

  beforeEach(async () => {
    await resetDatabase(connection.db);
  });

  afterAll(async () => {
    await connection?.close();
    await releaseLock?.();
  });

  it('executa CRUD de cartoes com Idempotency-Key, lock otimista 409, validacao de conta operacional e isolamento user_id', async () => {
    const titular = await createAuthenticatedTestUser(connection.db, {
      email: 'cartoes-a@canario.test',
      name: 'Titular Cartoes',
    });
    const outro = await createAuthenticatedTestUser(connection.db, {
      email: 'cartoes-b@canario.test',
      name: 'Outro Usuario',
    });

    const accOp = await titular.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Nubank Conta', role: 'operational', initialBalanceCents: 200_000 },
    });
    const accGoal = await titular.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Meta Viagem', role: 'goal_pocket', initialBalanceCents: 100_000 },
    });

    // Rejeita goal_pocket como defaultAccountId (BR-008)
    const badCard = await titular.requestJson<{ error: { code: string; stateMutated: boolean } }>(
      '/api/v1/cards',
      {
        method: 'POST',
        body: {
          name: 'Cartao Invalido',
          limitCents: 500_000,
          closingDay: 8,
          dueDay: 15,
          defaultAccountId: accGoal.body.account.id,
        },
      },
    );
    expect(badCard.status).toBe(422);
    expect(badCard.body.error.stateMutated).toBe(false);

    // Criacao idempotente (BR-012)
    const idemKey = crypto.randomUUID();
    const create1 = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: {
        name: 'Nubank Ultravioleta',
        limitCents: 800_000,
        closingDay: 8,
        dueDay: 15,
        defaultAccountId: accOp.body.account.id,
      },
    });
    expect(create1.status).toBe(201);

    const createReplay = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: {
        name: 'Nubank Ultravioleta',
        limitCents: 800_000,
        closingDay: 8,
        dueDay: 15,
        defaultAccountId: accOp.body.account.id,
      },
    });
    expect(createReplay.status).toBe(201);
    expect(createReplay.body.card.id).toBe(create1.body.card.id);

    // Isolamento user_id
    const otherList = await outro.requestJson<{ cards: CreditCardSummaryDto[] }>('/api/v1/cards');
    expect(otherList.status).toBe(200);
    expect(otherList.body.cards).toHaveLength(0);

    // Lock otimista 409 VERSION_CONFLICT
    const patchOk = await titular.requestJson<{ card: CreditCardSummaryDto }>(
      `/api/v1/cards/${create1.body.card.id}`,
      {
        method: 'PATCH',
        body: { limitCents: 900_000, expectedVersion: 1 },
      },
    );
    expect(patchOk.status).toBe(200);
    expect(patchOk.body.card.version).toBe(2);

    const patchConflict = await titular.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>(`/api/v1/cards/${create1.body.card.id}`, {
      method: 'PATCH',
      body: { limitCents: 950_000, expectedVersion: 1 },
    });
    expect(patchConflict.status).toBe(409);
    expect(patchConflict.body.error.code).toBe('VERSION_CONFLICT');
    expect(patchConflict.body.error.stateMutated).toBe(false);

    // Exclusao fisica quando sem compras/faturas
    const deleted = await titular.requestJson<{ deleted: boolean; archived: boolean }>(
      `/api/v1/cards/${create1.body.card.id}?expectedVersion=2`,
      { method: 'DELETE' },
    );
    expect(deleted.status).toBe(200);
    expect(deleted.body).toMatchObject({ deleted: true, archived: false });
  });

  it('lanca compra parcelada (resto na 1a parcela), estorno e preserva compras ao alterar closing_day/due_day (BR-008)', async () => {
    const titular = await createAuthenticatedTestUser(connection.db, {
      email: 'parcelado@canario.test',
      name: 'Titular Parcelado',
    });

    const cardRes = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Inter Black',
        limitCents: 500_000,
        closingDay: 10,
        dueDay: 18,
      },
    });
    const cardId = cardRes.body.card.id;

    // Compra de R$ 100,00 em 3x no dia 05/05/2026 (< closingDay 10 -> 2026-05, 2026-06, 2026-07)
    const purchase = await titular.requestJson<{
      transaction: TransactionDto;
      transactions: TransactionDto[];
    }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 10_000,
        description: 'Teclado Mecanico',
        dueDate: '2026-05-05',
        creditCardId: cardId,
        installmentsCount: 3,
      },
    });

    expect(purchase.status).toBe(201);
    expect(purchase.body.transactions).toHaveLength(3);
    expect(purchase.body.transactions.map((t) => t.amountCents)).toEqual([3_334, 3_333, 3_333]);
    expect(purchase.body.transactions.map((t) => t.dueDate)).toEqual([
      '2026-05-18',
      '2026-06-18',
      '2026-07-18',
    ]);

    const firstInvoiceId = purchase.body.transactions[0]!.invoiceId!;

    // Estorno de R$ 10,00 na mesma competencia (2026-05)
    const refund = await titular.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'personal',
        amountCents: 1_000,
        description: 'Cashback Teclado',
        dueDate: '2026-05-06',
        creditCardId: cardId,
      },
    });
    expect(refund.status).toBe(201);
    expect(refund.body.transaction.invoiceId).toBe(firstInvoiceId);

    // Altera closingDay e dueDay do cartao -> faturas existentes DEVEM permanecer intactas (zero perda de compra)
    const editedCard = await titular.requestJson<{ card: CreditCardSummaryDto }>(
      `/api/v1/cards/${cardId}`,
      {
        method: 'PATCH',
        body: { closingDay: 25, dueDay: 5, expectedVersion: 1 },
      },
    );
    expect(editedCard.status).toBe(200);
    // Limite usado = (3334 - 1000) + 3333 + 3333 = 9000
    expect(editedCard.body.card.usedLimitCents).toBe(9_000);
    expect(editedCard.body.card.availableLimitCents).toBe(491_000);

    const invoicesRes = await titular.requestJson<{ invoices: InvoiceSummaryDto[] }>(
      `/api/v1/cards/${cardId}/invoices`,
    );
    expect(invoicesRes.status).toBe(200);
    expect(invoicesRes.body.invoices).toHaveLength(3);

    const mayInvoice = invoicesRes.body.invoices.find((i) => i.billingMonth === '2026-05')!;
    expect(mayInvoice.dueDate).toBe('2026-05-18');
    expect(mayInvoice.grossExpensesCents).toBe(3_334);
    expect(mayInvoice.refundsCents).toBe(1_000);
    expect(mayInvoice.netTotalCents).toBe(2_334);
    expect(mayInvoice.remainingCents).toBe(2_334);

    // Excluir todas as parcelas via scope=all_installments
    const delAll = await titular.requestJson<{ deletedIds: string[] }>(
      `/api/v1/transactions/${purchase.body.transactions[0]!.id}?scope=all_installments&expectedVersion=1`,
      { method: 'DELETE' },
    );
    expect(delAll.status).toBe(200);
    expect(delAll.body.deletedIds).toHaveLength(3);
  });

  it('executa pagamentos specific_items, generic_partial e full sem duplicidade, preservando paid_at e usando conta operacional padrao', async () => {
    const titular = await createAuthenticatedTestUser(connection.db, {
      email: 'pagamentos@canario.test',
      name: 'Titular Pagamentos',
    });

    const accOp = await titular.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Corrente', role: 'operational', initialBalanceCents: 100_000 },
    });
    const opAccountId = accOp.body.account.id;

    const cardRes = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'XP Visa Infinite',
        limitCents: 300_000,
        closingDay: 10,
        dueDay: 18,
      },
    });
    const cardId = cardRes.body.card.id;

    // 2 compras: A = R$ 100,00 e B = R$ 200,00 -> total R$ 300,00
    const buyA = await titular.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 10_000,
        description: 'Supermercado',
        dueDate: '2026-06-03',
        creditCardId: cardId,
      },
    });
    const buyB = await titular.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 20_000,
        description: 'Farmacia',
        dueDate: '2026-06-04',
        creditCardId: cardId,
      },
    });

    const invoiceId = buyA.body.transaction.invoiceId!;

    // 1) Quita item A (R$ 100,00) sem informar accountId -> usa conta operacional padrao (BR-008)
    const payItemA = await titular.requestJson<PayInvoiceResponse>(
      `/api/v1/invoices/${invoiceId}/payments`,
      {
        method: 'POST',
        body: {
          paymentType: 'specific_items',
          itemIds: [buyA.body.transaction.id],
          paidDate: '2026-06-10',
        },
      },
    );
    expect(payItemA.status).toBe(201);
    expect(payItemA.body.payment.accountId).toBe(opAccountId);
    expect(payItemA.body.payment.amountCents).toBe(10_000);
    expect(payItemA.body.invoice.status).toBe('partially_paid');
    expect(payItemA.body.invoice.remainingCents).toBe(20_000);

    // 2) Pagamento parcial generico de R$ 50,00 com Idempotency-Key
    const partialKey = crypto.randomUUID();
    const payPartial = await titular.requestJson<PayInvoiceResponse>(
      `/api/v1/invoices/${invoiceId}/payments`,
      {
        method: 'POST',
        idempotencyKey: partialKey,
        body: {
          paymentType: 'generic_partial',
          amountCents: 5_000,
          paidDate: '2026-06-12',
        },
      },
    );
    expect(payPartial.status).toBe(201);
    expect(payPartial.body.invoice.paidTotalCents).toBe(15_000);
    expect(payPartial.body.invoice.remainingCents).toBe(15_000);

    // Replay idempotente nao duplica
    const payPartialReplay = await titular.requestJson<PayInvoiceResponse>(
      `/api/v1/invoices/${invoiceId}/payments`,
      {
        method: 'POST',
        idempotencyKey: partialKey,
        body: {
          paymentType: 'generic_partial',
          amountCents: 5_000,
          paidDate: '2026-06-12',
        },
      },
    );
    expect(payPartialReplay.status).toBe(201);
    expect(payPartialReplay.body.payment.id).toBe(payPartial.body.payment.id);

    // 3) Quitacao integral (full) cobra EXATAMENTE os R$ 150,00 restantes (zero duplicidade!)
    const payFull = await titular.requestJson<PayInvoiceResponse>(
      `/api/v1/invoices/${invoiceId}/payments`,
      {
        method: 'POST',
        body: {
          paymentType: 'full',
          paidDate: '2026-06-18',
        },
      },
    );
    expect(payFull.status).toBe(201);
    expect(payFull.body.payment.amountCents).toBe(15_000);
    expect(payFull.body.invoice.status).toBe('paid');
    expect(payFull.body.invoice.paidTotalCents).toBe(30_000);
    expect(payFull.body.invoice.remainingCents).toBe(0);

    // Verifica detalhe da fatura: item A preservou paidDate 2026-06-10 e item B ficou com 2026-06-18
    const detail = await titular.requestJson<InvoiceDetailResponseDto>(
      `/api/v1/invoices/${invoiceId}`,
    );
    expect(detail.status).toBe(200);
    expect(detail.body.payments).toHaveLength(3);
    expect(detail.body.card.usedLimitCents).toBe(0);
    expect(detail.body.card.availableLimitCents).toBe(300_000);

    const itemA = detail.body.items.find((i) => i.id === buyA.body.transaction.id)!;
    const itemB = detail.body.items.find((i) => i.id === buyB.body.transaction.id)!;
    expect(itemA.paidDate).toBe('2026-06-10');
    expect(itemB.paidDate).toBe('2026-06-18');

    // Saldo final da conta operacional: 100_000 - (10_000 + 5_000 + 15_000) = 70_000
    const accList = await titular.requestJson<{
      accounts: Array<{ id: string; currentBalanceCents: number }>;
    }>('/api/v1/accounts');
    const opFinal = accList.body.accounts.find((a) => a.id === opAccountId)!;
    expect(opFinal.currentBalanceCents).toBe(70_000);
  });

  it('integra reservas de fatura na Caixinha de Contas (BR-004) e consolida Dashboard sem escrita e sem dupla contagem', async () => {
    const titular = await createAuthenticatedTestUser(connection.db, {
      email: 'dashboard-cards@canario.test',
      name: 'Titular Dashboard Cartoes',
    });

    const today = getTodayInSaoPaulo(new Date());
    const currentMonth = getYearMonthFromIsoDate(today);
    const dueSoonDay = Math.min(28, Math.max(2, Number(today.slice(8, 10))));
    const closingDay = dueSoonDay > 5 ? dueSoonDay - 4 : 1;

    const opAcc = await titular.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Conta Principal', role: 'operational', initialBalanceCents: 100_000 },
    });
    const pocketAcc = await titular.requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: { name: 'Caixinha Contas', role: 'bills_pocket', initialBalanceCents: 40_000 },
    });

    const card1 = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Cartao Vence Hoje',
        limitCents: 200_000,
        closingDay,
        dueDay: dueSoonDay,
        defaultAccountId: opAcc.body.account.id,
      },
    });
    const card2 = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Cartao Vence Depois',
        limitCents: 300_000,
        closingDay: 1,
        dueDay: 28,
        defaultAccountId: opAcc.body.account.id,
      },
    });

    // Compra no Cartao 1 para entrar na fatura que vence hoje (ou muito proximo)
    const purchaseDate1 = addDaysToIsoDate(today, -15);
    const tx1 = await titular.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 50_000,
        description: 'Compra Cartao 1',
        dueDate: purchaseDate1,
        creditCardId: card1.body.card.id,
      },
    });
    const invoice1Id = tx1.body.transaction.invoiceId!;

    // Compra no Cartao 2
    const tx2 = await titular.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 20_000,
        description: 'Compra Cartao 2',
        dueDate: `${currentMonth}-02`,
        creditCardId: card2.body.card.id,
      },
    });
    expect(tx2.status).toBe(201);

    // Reserva R$ 300,00 (30_000) da Caixinha de Contas para a fatura 1
    const resCreate = await titular.requestJson<ReservationMutationResponse>('/api/v1/reservations', {
      method: 'POST',
      body: {
        billsPocketAccountId: pocketAcc.body.account.id,
        invoiceId: invoice1Id,
        reservedAmountCents: 30_000,
      },
    });
    expect(resCreate.status).toBe(201);
    expect(resCreate.body.transactionCoverageStatus).toBe('partially_reserved');
    expect(resCreate.body.pocketFreeBalanceCents).toBe(10_000);

    // Bloqueia reserva que excede saldo livre da caixinha (BR-004 -> 409)
    const resOverflowReal = await titular.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>(`/api/v1/reservations/${resCreate.body.reservation.id}`, {
      method: 'PATCH',
      body: {
        reservedAmountCents: 45_000,
        expectedVersion: 1,
      },
    });
    expect(resOverflowReal.status).toBe(409);
    expect(resOverflowReal.body.error.code).toBe('POCKET_INSUFFICIENT_FREE_BALANCE');
    expect(resOverflowReal.body.error.stateMutated).toBe(false);

    // Dashboard em transacao READ ONLY (zero escrita em GET!)
    const dashboard = await connection.db.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      return getDashboardOverview(
        tx as unknown as typeof connection.db,
        titular.user.id,
        { month: currentMonth, scope: 'all', evolutionMonths: 6 },
        new Date(),
      );
    });

    const dashDto: DashboardResponseDto = dashboard;
    expect(dashDto.walletCards).toHaveLength(2);
    // Ordenado pelo proximo vencimento (BR-013)
    expect(dashDto.walletCards[0]!.dueDate <= dashDto.walletCards[1]!.dueDate).toBe(true);
    const card1Summary = dashDto.walletCards.find((c) => c.cardId === card1.body.card.id)!;
    expect(card1Summary.currentInvoiceCents).toBe(50_000);
    expect(card1Summary.reservedCents).toBe(30_000);
    expect(card1Summary.uncoveredCents).toBe(20_000);
    expect(card1Summary.coverageStatus).toBe('partially_reserved');

    // Livre para Gastar: 100_000 operacional - (50_000 - 30_000 descoberto inv1) - (20_000 inv2) = 60_000
    expect(dashDto.freeToSpend.freeCents).toBe(60_000);
    expect(dashDto.radar.some((r) => r.invoiceId === invoice1Id && r.coverageStatus === 'partially_reserved')).toBe(
      true,
    );

    // Paga R$ 300,00 pela bills_pocket -> consome a reserva atomicamente (BR-004)
    const payFromPocket = await titular.requestJson<PayInvoiceResponse>(
      `/api/v1/invoices/${invoice1Id}/payments`,
      {
        method: 'POST',
        body: {
          paymentType: 'generic_partial',
          accountId: pocketAcc.body.account.id,
          amountCents: 30_000,
          paidDate: today,
        },
      },
    );
    expect(payFromPocket.status).toBe(201);
    expect(payFromPocket.body.consumedReservationCents).toBe(30_000);
    expect(payFromPocket.body.invoice.remainingCents).toBe(20_000);

    // Paga restante (R$ 200,00) pela conta operacional
    const payRest = await titular.requestJson<PayInvoiceResponse>(
      `/api/v1/invoices/${invoice1Id}/payments`,
      {
        method: 'POST',
        body: {
          paymentType: 'full',
          accountId: opAcc.body.account.id,
          paidDate: today,
        },
      },
    );
    expect(payRest.status).toBe(201);
    expect(payRest.body.invoice.status).toBe('paid');

    // Dashboard Consolidado: R$ 500,00 (30_000 + 20_000), ZERO dupla contagem!
    const dashAfter = await titular.requestJson<DashboardResponseDto>(
      `/api/v1/dashboard?month=${currentMonth}&scope=all&evolutionMonths=6`,
    );
    expect(dashAfter.status).toBe(200);
    expect(dashAfter.body.monthlySummary.consolidated.expenseCents).toBe(50_000);
  });

  it('persiste e resolve visualTheme (automatico, override manual, PATCH exclusivo, reset para null, rejeicao 422 e paridade com dashboard — CR-012)', async () => {
    const titular = await createAuthenticatedTestUser(connection.db, {
      email: 'temas-cartoes@canario.test',
      name: 'Titular Temas',
    });

    // 1. Criacao automatica (visualTheme omitido -> null, inferencia por nome)
    const autoCardRes = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Mercado Pago',
        limitCents: 400_000,
        closingDay: 8,
        dueDay: 15,
      },
    });
    expect(autoCardRes.status).toBe(201);
    expect(autoCardRes.body.card.visualTheme).toBeNull();
    expect(autoCardRes.body.card.resolvedVisualTheme).toBe('blue');

    // 2. Criacao com override manual explicito
    const manualCardRes = await titular.requestJson<{ card: CreditCardSummaryDto }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Nubank Ultravioleta',
        limitCents: 900_000,
        closingDay: 10,
        dueDay: 18,
        visualTheme: 'teal',
      },
    });
    expect(manualCardRes.status).toBe(201);
    expect(manualCardRes.body.card.visualTheme).toBe('teal');
    expect(manualCardRes.body.card.resolvedVisualTheme).toBe('teal');

    // 3. Rejeicao 422 para tema invalido (POST e PATCH)
    const invalidCreate = await titular.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>('/api/v1/cards', {
      method: 'POST',
      body: {
        name: 'Cartao Invalido',
        limitCents: 100_000,
        closingDay: 5,
        dueDay: 12,
        visualTheme: 'neon-pink',
      },
    });
    expect(invalidCreate.status).toBe(422);
    expect(invalidCreate.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidCreate.body.error.stateMutated).toBe(false);

    const invalidPatch = await titular.requestJson<{
      error: { code: string; stateMutated: boolean };
    }>(`/api/v1/cards/${autoCardRes.body.card.id}`, {
      method: 'PATCH',
      body: {
        visualTheme: 'invalid-theme',
        expectedVersion: 1,
      },
    });
    expect(invalidPatch.status).toBe(422);
    expect(invalidPatch.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidPatch.body.error.stateMutated).toBe(false);

    // 4. PATCH alterando exclusivamente visualTheme (automatico -> override manual)
    const patchToManual = await titular.requestJson<{ card: CreditCardSummaryDto }>(
      `/api/v1/cards/${autoCardRes.body.card.id}`,
      {
        method: 'PATCH',
        body: {
          visualTheme: 'gold',
          expectedVersion: 1,
        },
      },
    );
    expect(patchToManual.status).toBe(200);
    expect(patchToManual.body.card.version).toBe(2);
    expect(patchToManual.body.card.visualTheme).toBe('gold');
    expect(patchToManual.body.card.resolvedVisualTheme).toBe('gold');

    // 5. PATCH resetando visualTheme para null (volta ao modo automatico)
    const patchBackToAuto = await titular.requestJson<{ card: CreditCardSummaryDto }>(
      `/api/v1/cards/${manualCardRes.body.card.id}`,
      {
        method: 'PATCH',
        body: {
          visualTheme: null,
          expectedVersion: 1,
        },
      },
    );
    expect(patchBackToAuto.status).toBe(200);
    expect(patchBackToAuto.body.card.version).toBe(2);
    expect(patchBackToAuto.body.card.visualTheme).toBeNull();
    expect(patchBackToAuto.body.card.resolvedVisualTheme).toBe('purple');

    // 6. Compra no cartao para validar tambem invoiceDetailResponseSchema.card
    const txRes = await titular.requestJson<{ transaction: TransactionDto }>('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'personal',
        amountCents: 15_000,
        description: 'Compra Teste Tema',
        dueDate: '2026-06-05',
        creditCardId: autoCardRes.body.card.id,
      },
    });
    expect(txRes.status).toBe(201);
    const invDetail = await titular.requestJson<InvoiceDetailResponseDto>(
      `/api/v1/invoices/${txRes.body.transaction.invoiceId!}`,
    );
    expect(invDetail.status).toBe(200);
    expect(invDetail.body.card.visualTheme).toBe('gold');
    expect(invDetail.body.card.resolvedVisualTheme).toBe('gold');

    // 7. Paridade exata entre GET /api/v1/cards e GET /api/v1/dashboard
    const [cardsRes, dashRes] = await Promise.all([
      titular.requestJson<{ cards: CreditCardSummaryDto[] }>('/api/v1/cards'),
      titular.requestJson<DashboardResponseDto>('/api/v1/dashboard?scope=all&evolutionMonths=6'),
    ]);
    expect(cardsRes.status).toBe(200);
    expect(dashRes.status).toBe(200);

    for (const card of cardsRes.body.cards) {
      const dashCard = dashRes.body.walletCards.find((w) => w.cardId === card.id);
      expect(dashCard).toBeDefined();
      expect(dashCard?.visualTheme).toBe(card.visualTheme);
      expect(dashCard?.resolvedVisualTheme).toBe(card.resolvedVisualTheme);
    }
  });
});
