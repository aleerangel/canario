import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  CatalogItemResponse,
  CatalogItemsResponse,
  ClientDetailResponse,
  ClientResponse,
  ClientsResponse,
  CommercialOverviewResponse,
  DeleteCatalogItemResponse,
  DeleteClientResponse,
  DeleteSaleAmortizationResponse,
  DeleteSaleResponse,
  SaleAmortizationResponse,
  SaleResponse,
  SalesResponse,
} from '../../src/domain/contracts/commercial';
import type { ErrorEnvelope } from '../../src/domain/errors';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { sales, transactions } from '../../src/server/db/schema/index';
import {
  acquireIntegrationDbLock,
  createAuthenticatedTestUser,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

describe('MOD-007 — Comercial Enxuto, Fiados e Raio-X Comercial (Postgres 16 real)', () => {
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

  async function seedAccount(
    requestJson: Awaited<ReturnType<typeof createAuthenticatedTestUser>>['requestJson'],
    name = 'Conta Corrente Principal',
  ): Promise<string> {
    const res = await requestJson<{ account: { id: string } }>('/api/v1/accounts', {
      method: 'POST',
      body: {
        name,
        role: 'operational',
        initialBalanceCents: 100_000,
      },
    });
    expect(res.status).toBe(201);
    return res.body.account.id;
  }

  it('executa CRUD completo de catalogo com idempotencia, VERSION_CONFLICT e inativacao segura quando usado em venda', async () => {
    const { requestJson } = await createAuthenticatedTestUser(connection.db, {
      email: 'comercial-cat@canario.test',
      name: 'Titular Catalogo',
    });

    const idemKey = crypto.randomUUID();
    const create1 = await requestJson<CatalogItemResponse>('/api/v1/commercial/catalog', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: {
        name: 'Consultoria Estrategica',
        itemType: 'service',
        defaultPriceCents: 35_000,
      },
    });
    expect(create1.status).toBe(201);
    expect(create1.body.item.version).toBe(1);
    expect(create1.body.item.active).toBe(true);

    // Replay idempotente
    const createReplay = await requestJson<CatalogItemResponse>('/api/v1/commercial/catalog', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: {
        name: 'Consultoria Estrategica',
        itemType: 'service',
        defaultPriceCents: 35_000,
      },
    });
    expect(createReplay.status).toBe(201);
    expect(createReplay.body.item.id).toBe(create1.body.item.id);

    const itemId = create1.body.item.id;

    // Update valido
    const updated = await requestJson<CatalogItemResponse>(`/api/v1/commercial/catalog/${itemId}`, {
      method: 'PATCH',
      body: {
        expectedVersion: 1,
        defaultPriceCents: 40_000,
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.item.version).toBe(2);
    expect(updated.body.item.defaultPriceCents).toBe(40_000);

    // VERSION_CONFLICT
    const conflict = await requestJson<ErrorEnvelope>(`/api/v1/commercial/catalog/${itemId}`, {
      method: 'PATCH',
      body: {
        expectedVersion: 1,
        name: 'Tentativa Obsoleta',
      },
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('VERSION_CONFLICT');
    expect(conflict.body.error.stateMutated).toBe(false);

    // Criar outro item sem uso e excluir fisicamente
    const unused = await requestJson<CatalogItemResponse>('/api/v1/commercial/catalog', {
      method: 'POST',
      body: {
        name: 'Item Temporario',
        itemType: 'product',
        defaultPriceCents: 5_000,
      },
    });
    const deletedUnused = await requestJson<DeleteCatalogItemResponse>(
      `/api/v1/commercial/catalog/${unused.body.item.id}?expectedVersion=1`,
      { method: 'DELETE' },
    );
    expect(deletedUnused.status).toBe(200);
    expect(deletedUnused.body.deactivated).toBe(false);

    // Vincular primeiro item a uma venda e tentar excluir -> deve inativar (deactivated: true)
    const accountId = await seedAccount(requestJson);
    const clientRes = await requestJson<ClientResponse>('/api/v1/commercial/clients', {
      method: 'POST',
      body: { name: 'Cliente Teste' },
    });
    const saleRes = await requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: clientRes.body.client.id,
        paymentMode: 'cash',
        saleDate: '2026-05-10',
        accountId,
        items: [{ catalogItemId: itemId, quantity: 1 }],
      },
    });
    expect(saleRes.status).toBe(201);
    expect(saleRes.body.sale.totalAmountCents).toBe(40_000);

    const deactivated = await requestJson<DeleteCatalogItemResponse>(
      `/api/v1/commercial/catalog/${itemId}?expectedVersion=2`,
      { method: 'DELETE' },
    );
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.deactivated).toBe(true);

    const activeList = await requestJson<CatalogItemsResponse>('/api/v1/commercial/catalog');
    expect(activeList.body.items).toHaveLength(0);

    const allList = await requestJson<CatalogItemsResponse>(
      '/api/v1/commercial/catalog?includeInactive=true',
    );
    expect(allList.body.items).toHaveLength(1);
    expect(allList.body.items[0]?.active).toBe(false);
  });

  it('garante isolamento user_id, ficha completa de cliente e arquivamento seguro com vendas', async () => {
    const userA = await createAuthenticatedTestUser(connection.db, {
      email: 'user-a@canario.test',
      name: 'Usuario A',
    });
    const userB = await createAuthenticatedTestUser(connection.db, {
      email: 'user-b@canario.test',
      name: 'Usuario B',
    });

    const accountA = await seedAccount(userA.requestJson);

    const createdClient = await userA.requestJson<ClientResponse>('/api/v1/commercial/clients', {
      method: 'POST',
      body: {
        name: 'Ana Paula',
        phone: '11988887777',
        notes: 'Cliente recorrente',
      },
    });
    expect(createdClient.status).toBe(201);
    const clientId = createdClient.body.client.id;

    // Usuario B nao pode listar nem ver ficha do cliente de A
    const listB = await userB.requestJson<ClientsResponse>('/api/v1/commercial/clients');
    expect(listB.body.clients).toHaveLength(0);

    const detailB = await userB.requestJson<ErrorEnvelope>(`/api/v1/commercial/clients/${clientId}`);
    expect(detailB.status).toBe(422);

    // Criar 1 venda a vista (R$ 100) e 1 fiado (R$ 200) com amortizacao parcial (R$ 60)
    await userA.requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId,
        paymentMode: 'cash',
        saleDate: '2026-05-05',
        accountId: accountA,
        items: [{ itemName: 'Corte', itemType: 'service', quantity: 1, unitPriceCents: 10_000 }],
      },
    });

    const fiadoRes = await userA.requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId,
        paymentMode: 'credit_fiado',
        saleDate: '2026-05-06',
        dueDate: '2026-05-20',
        items: [{ itemName: 'Pacote Mensal', itemType: 'service', quantity: 1, unitPriceCents: 20_000 }],
      },
    });
    await userA.requestJson<SaleAmortizationResponse>(
      `/api/v1/commercial/sales/${fiadoRes.body.sale.id}/amortizations`,
      {
        method: 'POST',
        body: {
          accountId: accountA,
          amountCents: 6_000,
          paidDate: '2026-05-08',
        },
      },
    );

    const detailA = await userA.requestJson<ClientDetailResponse>(
      `/api/v1/commercial/clients/${clientId}`,
    );
    expect(detailA.status).toBe(200);
    expect(detailA.body.client.salesCount).toBe(2);
    expect(detailA.body.client.totalReceivedCents).toBe(16_000);
    expect(detailA.body.client.openFiadoCents).toBe(14_000);
    expect(detailA.body.client.openFiadoCount).toBe(1);
    expect(detailA.body.sales).toHaveLength(2);

    // Excluir cliente com vendas deve arquivar (archived: true) preservando historico
    const delRes = await userA.requestJson<DeleteClientResponse>(
      `/api/v1/commercial/clients/${clientId}?expectedVersion=1`,
      { method: 'DELETE' },
    );
    expect(delRes.status).toBe(200);
    expect(delRes.body.archived).toBe(true);
  });

  it('mantem atomicidade de vendas a vista com o livro-razao em criacao, edicao e exclusao (BR-007)', async () => {
    const { user, requestJson } = await createAuthenticatedTestUser(connection.db, {
      email: 'cash-sale@canario.test',
      name: 'Titular Venda Vista',
    });

    const accountId = await seedAccount(requestJson);
    const clientRes = await requestJson<ClientResponse>('/api/v1/commercial/clients', {
      method: 'POST',
      body: { name: 'Carlos Lima' },
    });

    const created = await requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: clientRes.body.client.id,
        paymentMode: 'cash',
        saleDate: '2026-05-10',
        accountId,
        items: [
          { itemName: 'Produto X', itemType: 'product', quantity: 2, unitPriceCents: 7_500 },
        ],
      },
    });
    expect(created.status).toBe(201);
    const saleId = created.body.sale.id;
    expect(created.body.sale.status).toBe('paid');
    expect(created.body.sale.totalAmountCents).toBe(15_000);
    expect(created.body.sale.paidAmountCents).toBe(15_000);
    expect(created.body.sale.remainingAmountCents).toBe(0);

    // Transacao gerada no livro-razao
    const txsAfterCreate = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.saleId, saleId));
    expect(txsAfterCreate).toHaveLength(1);
    expect(txsAfterCreate[0]).toMatchObject({
      userId: user.id,
      kind: 'income',
      direction: 'in',
      scope: 'business',
      status: 'paid',
      amountCents: 15_000,
      paidDate: '2026-05-10',
      accountId,
    });

    // Edicao atomica da venda a vista atualiza transacao vinculada
    const edited = await requestJson<SaleResponse>(`/api/v1/commercial/sales/${saleId}`, {
      method: 'PATCH',
      body: {
        expectedVersion: 1,
        saleDate: '2026-05-12',
        items: [
          { itemName: 'Produto X', itemType: 'product', quantity: 3, unitPriceCents: 7_500 },
        ],
      },
    });
    expect(edited.status).toBe(200);
    expect(edited.body.sale.totalAmountCents).toBe(22_500);
    expect(edited.body.sale.paidAmountCents).toBe(22_500);
    expect(edited.body.sale.version).toBe(2);

    const txsAfterEdit = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.saleId, saleId));
    expect(txsAfterEdit).toHaveLength(1);
    expect(txsAfterEdit[0]?.amountCents).toBe(22_500);
    expect(txsAfterEdit[0]?.paidDate).toBe('2026-05-12');

    // Exclusao remove venda e transacao vinculada atomicamente
    const deleted = await requestJson<DeleteSaleResponse>(
      `/api/v1/commercial/sales/${saleId}?expectedVersion=2`,
      { method: 'DELETE' },
    );
    expect(deleted.status).toBe(200);

    const txsAfterDelete = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.saleId, saleId));
    expect(txsAfterDelete).toHaveLength(0);
  });

  it('impõe trava BR-007 (SALE_TOTAL_BELOW_PAID) na API e no banco, alem de amortizacao parcial, total e estorno', async () => {
    const { requestJson } = await createAuthenticatedTestUser(connection.db, {
      email: 'fiado-br007@canario.test',
      name: 'Titular Fiado',
    });

    const accountId = await seedAccount(requestJson);
    const clientRes = await requestJson<ClientResponse>('/api/v1/commercial/clients', {
      method: 'POST',
      body: { name: 'Marcos Souza' },
    });

    // Criar fiado de R$ 200,00
    const created = await requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: clientRes.body.client.id,
        paymentMode: 'credit_fiado',
        saleDate: '2026-05-01',
        dueDate: '2026-05-25',
        items: [
          { itemName: 'Servico Completo', itemType: 'service', quantity: 1, unitPriceCents: 20_000 },
        ],
      },
    });
    expect(created.status).toBe(201);
    const saleId = created.body.sale.id;
    expect(created.body.sale.status).toBe('pending');
    expect(created.body.sale.paidAmountCents).toBe(0);
    expect(created.body.sale.remainingAmountCents).toBe(20_000);

    // Nenhuma transacao criada no livro-razao enquanto fiado nao for amortizado
    const txsBeforeAmort = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.saleId, saleId));
    expect(txsBeforeAmort).toHaveLength(0);

    // Amortizacao parcial de R$ 120,00
    const amort1 = await requestJson<SaleAmortizationResponse>(
      `/api/v1/commercial/sales/${saleId}/amortizations`,
      {
        method: 'POST',
        body: {
          accountId,
          amountCents: 12_000,
          paidDate: '2026-05-10',
          notes: 'Primeira parcela do fiado',
        },
      },
    );
    expect(amort1.status).toBe(201);
    expect(amort1.body.sale.status).toBe('partially_paid');
    expect(amort1.body.sale.paidAmountCents).toBe(12_000);
    expect(amort1.body.sale.remainingAmountCents).toBe(8_000);
    expect(amort1.body.sale.version).toBe(2);

    // Tentativa de reduzir total da venda para R$ 100,00 (< R$ 120,00 pago) -> 409 SALE_TOTAL_BELOW_PAID
    const blockedEdit = await requestJson<ErrorEnvelope>(`/api/v1/commercial/sales/${saleId}`, {
      method: 'PATCH',
      body: {
        expectedVersion: 2,
        items: [
          { itemName: 'Servico Completo', itemType: 'service', quantity: 1, unitPriceCents: 10_000 },
        ],
      },
    });
    expect(blockedEdit.status).toBe(409);
    expect(blockedEdit.body.error.code).toBe('SALE_TOTAL_BELOW_PAID');
    expect(blockedEdit.body.error.stateMutated).toBe(false);
    expect(blockedEdit.body.error.details).toMatchObject({
      newTotalAmountCents: 10_000,
      paidAmountCents: 12_000,
      excessPaidCents: 2_000,
    });

    // Verifica que a constraint CHECK no PostgreSQL 16 tambem bloqueia paid_amount_cents > total_amount_cents
    let dbCheckError: unknown = null;
    try {
      await connection.db.execute(
        sql`UPDATE sales SET total_amount_cents = 10000 WHERE id = ${saleId}::uuid`,
      );
    } catch (error) {
      dbCheckError = error;
    }
    expect(dbCheckError).not.toBeNull();
    const pgCause = (dbCheckError as { cause?: { code?: string; constraint?: string } })?.cause;
    expect(pgCause?.code).toBe('23514');
    expect(pgCause?.constraint).toBe('sales_paid_within_total');

    // Estornar amortizacao de R$ 120,00 -> remove transacao do livro-razao e volta para pending
    const reversed = await requestJson<DeleteSaleAmortizationResponse>(
      `/api/v1/commercial/sales/${saleId}/amortizations/${amort1.body.amortization.id}`,
      { method: 'DELETE' },
    );
    expect(reversed.status).toBe(200);
    expect(reversed.body.sale.status).toBe('pending');
    expect(reversed.body.sale.paidAmountCents).toBe(0);
    expect(reversed.body.sale.remainingAmountCents).toBe(20_000);
    expect(reversed.body.sale.version).toBe(3);

    const txsAfterReverse = await connection.db
      .select()
      .from(transactions)
      .where(eq(transactions.saleId, saleId));
    expect(txsAfterReverse).toHaveLength(0);

    // Agora reduzir o total da venda para R$ 100,00 funciona!
    const reducedSale = await requestJson<SaleResponse>(`/api/v1/commercial/sales/${saleId}`, {
      method: 'PATCH',
      body: {
        expectedVersion: 3,
        items: [
          { itemName: 'Servico Ajustado', itemType: 'service', quantity: 1, unitPriceCents: 10_000 },
        ],
      },
    });
    expect(reducedSale.status).toBe(200);
    expect(reducedSale.body.sale.totalAmountCents).toBe(10_000);
    expect(reducedSale.body.sale.version).toBe(4);

    // Quitar integralmente os R$ 100,00
    const fullAmort = await requestJson<SaleAmortizationResponse>(
      `/api/v1/commercial/sales/${saleId}/amortizations`,
      {
        method: 'POST',
        body: {
          accountId,
          amountCents: 10_000,
          paidDate: '2026-05-15',
        },
      },
    );
    expect(fullAmort.status).toBe(201);
    expect(fullAmort.body.sale.status).toBe('paid');
    expect(fullAmort.body.sale.remainingAmountCents).toBe(0);

    // Tentar amortizar venda ja quitada -> 422 VALIDATION_ERROR
    const extraAmort = await requestJson<ErrorEnvelope>(
      `/api/v1/commercial/sales/${saleId}/amortizations`,
      {
        method: 'POST',
        body: {
          accountId,
          amountCents: 100,
          paidDate: '2026-05-16',
        },
      },
    );
    expect(extraAmort.status).toBe(422);
    expect(extraAmort.body.error.stateMutated).toBe(false);
  });

  it('calcula Raio-X Comercial em regime de caixa com rateio proporcional, despesas liquidas, comparativo e fiados (BR-006, BR-013)', async () => {
    const { requestJson } = await createAuthenticatedTestUser(connection.db, {
      email: 'raiox@canario.test',
      name: 'Titular Raio-X',
    });

    const accountId = await seedAccount(requestJson);
    const secondAccountId = await seedAccount(requestJson, 'Conta Reserva');

    // Catalogo
    const itemA = (
      await requestJson<CatalogItemResponse>('/api/v1/commercial/catalog', {
        method: 'POST',
        body: { name: 'Servico Premium', itemType: 'service', defaultPriceCents: 20_000 },
      })
    ).body.item;
    const itemB = (
      await requestJson<CatalogItemResponse>('/api/v1/commercial/catalog', {
        method: 'POST',
        body: { name: 'Kit Produto', itemType: 'product', defaultPriceCents: 10_000 },
      })
    ).body.item;

    // Clientes
    const client1 = (
      await requestJson<ClientResponse>('/api/v1/commercial/clients', {
        method: 'POST',
        body: { name: 'Beatriz Costa' },
      })
    ).body.client;
    const client2 = (
      await requestJson<ClientResponse>('/api/v1/commercial/clients', {
        method: 'POST',
        body: { name: 'Diego Alves' },
      })
    ).body.client;

    // --- Mes anterior (2026-04): 1 venda a vista de R$ 200,00 ---
    await requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: client1.id,
        paymentMode: 'cash',
        saleDate: '2026-04-15',
        accountId,
        items: [{ catalogItemId: itemA.id, quantity: 1 }],
      },
    });

    // --- Mes alvo (2026-05) ---
    // 1) Venda a vista: R$ 200,00 (Servico Premium) -> client1
    await requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: client1.id,
        paymentMode: 'cash',
        saleDate: '2026-05-05',
        accountId,
        items: [{ catalogItemId: itemA.id, quantity: 1 }],
      },
    });

    // 2) Venda fiado multi-item (R$ 300,00: Servico Premium R$ 200 + Kit Produto R$ 100) -> client2
    //    Amortizacao parcial de R$ 150,00 em 2026-05-12 -> rateio exato: R$ 100,00 Servico Premium + R$ 50,00 Kit Produto
    //    Saldo em aberto: R$ 150,00 (vencido em 2020-01-01 para garantir overdue independente da data atual)
    const fiadoMulti = (
      await requestJson<SaleResponse>('/api/v1/commercial/sales', {
        method: 'POST',
        body: {
          clientId: client2.id,
          paymentMode: 'credit_fiado',
          saleDate: '2026-05-02',
          dueDate: '2020-01-01',
          items: [
            { catalogItemId: itemA.id, quantity: 1 },
            { catalogItemId: itemB.id, quantity: 1 },
          ],
        },
      })
    ).body.sale;

    await requestJson<SaleAmortizationResponse>(
      `/api/v1/commercial/sales/${fiadoMulti.id}/amortizations`,
      {
        method: 'POST',
        body: {
          accountId,
          amountCents: 15_000,
          paidDate: '2026-05-12',
        },
      },
    );

    // 3) Venda fiado sem amortizacao (R$ 100,00, vencimento futuro 2099-12-31) -> NAO entra no faturamento!
    await requestJson<SaleResponse>('/api/v1/commercial/sales', {
      method: 'POST',
      body: {
        clientId: client2.id,
        paymentMode: 'credit_fiado',
        saleDate: '2026-05-14',
        dueDate: '2099-12-31',
        items: [{ catalogItemId: itemB.id, quantity: 1 }],
      },
    });

    // 4) Receita manual comercial (R$ 50,00) -> entra no Faturamento Comercial, NAO entra no Ticket Medio
    await requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'business',
        status: 'paid',
        amountCents: 5_000,
        description: 'Comissao avulsa',
        dueDate: '2026-05-15',
        paidDate: '2026-05-15',
        accountId,
      },
    });

    // 5) Receita pessoal (R$ 400,00) -> compoe Total de Entradas Consolidadas (R$ 800,00), gerando Participacao Comercial = 50%
    await requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'income',
        scope: 'personal',
        status: 'paid',
        amountCents: 40_000,
        description: 'Salario CLT',
        dueDate: '2026-05-05',
        paidDate: '2026-05-05',
        accountId,
      },
    });

    // 6) Despesa comercial (R$ 100,00) + Estorno comercial (R$ 20,00) -> Despesa liquida = R$ 80,00
    await requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'expense',
        scope: 'business',
        status: 'paid',
        amountCents: 10_000,
        description: 'Insumos',
        dueDate: '2026-05-10',
        paidDate: '2026-05-10',
        accountId,
      },
    });
    await requestJson('/api/v1/transactions', {
      method: 'POST',
      body: {
        kind: 'refund',
        scope: 'business',
        status: 'paid',
        amountCents: 2_000,
        description: 'Estorno insumo com defeito',
        dueDate: '2026-05-11',
        paidDate: '2026-05-11',
        accountId,
      },
    });

    // 7) Transferencia interna (R$ 500,00) -> NUNCA entra em faturamento nem despesa (BR-003)
    await requestJson('/api/v1/transfers', {
      method: 'POST',
      body: {
        fromAccountId: accountId,
        toAccountId: secondAccountId,
        amountCents: 50_000,
        date: '2026-05-18',
        description: 'Transferencia interna',
      },
    });

    const overviewRes = await requestJson<CommercialOverviewResponse>(
      '/api/v1/commercial/overview?month=2026-05&evolutionMonths=6',
    );
    expect(overviewRes.status).toBe(200);
    const ov = overviewRes.body;

    expect(ov.month).toBe('2026-05');
    expect(ov.previousMonth).toBe('2026-04');

    // Faturamento: 20_000 (vista) + 15_000 (amortizacao) + 5_000 (manual) = 40_000
    expect(ov.summary.cashSalesRevenueCents).toBe(20_000);
    expect(ov.summary.amortizationsRevenueCents).toBe(15_000);
    expect(ov.summary.manualBusinessIncomeCents).toBe(5_000);
    expect(ov.summary.revenueCents).toBe(40_000);

    // Despesas liquidas: 10_000 - 2_000 = 8_000; Lucro liquido: 32_000
    expect(ov.summary.expensesCents).toBe(8_000);
    expect(ov.summary.netProfitCents).toBe(32_000);

    // Participacao comercial: 40_000 / 80_000 = 50,00% (5000 bps)
    expect(ov.summary.totalConsolidatedIncomeCents).toBe(80_000);
    expect(ov.summary.commercialShareBps).toBe(5000);

    // Ticket medio: (20_000 + 15_000) / 2 vendas com recebimento = 17_500 (exclui receita manual!)
    expect(ov.summary.salesCountWithReceipt).toBe(2);
    expect(ov.summary.averageTicketCents).toBe(17_500);

    // Comparativo vs 2026-04 (revenue 20_000 -> 40_000 = +100% = 10000 bps; netProfit 20_000 -> 32_000 = +60% = 6000 bps)
    expect(ov.summary.comparisonVsPrevious.revenueChangeBps).toBe(10000);
    expect(ov.summary.comparisonVsPrevious.netProfitChangeBps).toBe(6000);
    expect(ov.summary.comparisonVsPrevious.salesCountChangeBps).toBe(10000);

    // Resumo de fiados: 15_000 vencido + 10_000 a vencer = 25_000 total em aberto
    expect(ov.fiadoSummary).toEqual({
      openTotalCents: 25_000,
      openCount: 2,
      overdueTotalCents: 15_000,
      overdueCount: 1,
      upcomingTotalCents: 10_000,
      upcomingCount: 1,
    });

    // Top Clientes (por valor recebido no caixa): Beatriz (20_000), Diego (15_000)
    expect(ov.topClients).toHaveLength(2);
    expect(ov.topClients[0]).toMatchObject({
      clientId: client1.id,
      clientName: 'Beatriz Costa',
      receivedCents: 20_000,
      salesCount: 1,
    });
    expect(ov.topClients[1]).toMatchObject({
      clientId: client2.id,
      clientName: 'Diego Alves',
      receivedCents: 15_000,
      salesCount: 1,
    });

    // Top Itens (rateio proporcional):
    // Servico Premium: 20_000 (vista) + 10_000 (2/3 de 15_000) = 30_000
    // Kit Produto: 5_000 (1/3 de 15_000)
    expect(ov.topItems).toHaveLength(2);
    expect(ov.topItems[0]).toMatchObject({
      catalogItemId: itemA.id,
      name: 'Servico Premium',
      receivedCents: 30_000,
      salesCount: 2,
    });
    expect(ov.topItems[1]).toMatchObject({
      catalogItemId: itemB.id,
      name: 'Kit Produto',
      receivedCents: 5_000,
      salesCount: 1,
    });

    // Evolucao 6 meses
    expect(ov.evolution).toHaveLength(6);
    expect(ov.evolution[4]).toEqual({
      month: '2026-04',
      revenueCents: 20_000,
      expensesCents: 0,
      netProfitCents: 20_000,
      salesCount: 1,
    });
    expect(ov.evolution[5]).toEqual({
      month: '2026-05',
      revenueCents: 40_000,
      expensesCents: 8_000,
      netProfitCents: 32_000,
      salesCount: 2,
    });

    // Filtro de listagem de vendas (open fiado)
    const openSalesRes = await requestJson<SalesResponse>(
      '/api/v1/commercial/sales?status=open&paymentMode=credit_fiado',
    );
    expect(openSalesRes.status).toBe(200);
    expect(openSalesRes.body.sales).toHaveLength(2);

    // Conferencia: tabela sales intacta (zero escrita em GET)
    const salesCountDb = await connection.db
      .select({ count: sql<string>`COUNT(*)` })
      .from(sales);
    expect(Number(salesCountDb[0]?.count)).toBe(4);
  });
});
