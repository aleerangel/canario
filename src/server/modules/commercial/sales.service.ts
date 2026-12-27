import { and, desc, eq, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import {
  assertAmortizationWithinRemaining,
  assertSaleTotalCoversPaid,
  calculateRemainingAmountCents,
  calculateSaleLineTotalCents,
  calculateSaleTotalCents,
  deriveSaleStatus,
  isFiadoOverdue,
  type CatalogItemType,
} from '../../../domain/commercial';
import type {
  CreateSaleAmortizationInput,
  CreateSaleInput,
  DeleteSaleAmortizationResponse,
  DeleteSaleResponse,
  ListSalesQuery,
  SaleAmortizationDto,
  SaleAmortizationResponse,
  SaleDto,
  SaleItemDto,
  SaleItemInput,
  SaleResponse,
  SalesResponse,
  UpdateSaleInput,
} from '../../../domain/contracts/commercial';
import {
  getMonthBounds,
  getTodayInSaoPaulo,
  resolvePaidTimestamp,
} from '../../../domain/date';
import { AppError } from '../../../domain/errors';
import type { Database } from '../../db/client';
import {
  executeIdempotentTransaction,
  type DbExecutor,
  type IdempotentResult,
} from '../../db/idempotency';
import {
  accounts,
  catalogItems,
  categories,
  clients,
  saleAmortizations,
  saleItems,
  sales,
  transactions,
  type SaleRow,
} from '../../db/schema/index';

export const CREATE_SALE_OPERATION = 'commercial.sales.create';
export const UPDATE_SALE_OPERATION = 'commercial.sales.update';
export const DELETE_SALE_OPERATION = 'commercial.sales.delete';
export const CREATE_SALE_AMORTIZATION_OPERATION = 'commercial.sales.amortizations.create';
export const DELETE_SALE_AMORTIZATION_OPERATION = 'commercial.sales.amortizations.delete';

interface ResolvedSaleItem {
  catalogItemId: string | null;
  itemNameSnapshot: string;
  itemTypeSnapshot: CatalogItemType;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

function buildSaleDescription(clientName: string, items: readonly ResolvedSaleItem[]): string {
  const first = items[0];
  if (!first) {
    return `Venda — ${clientName}`;
  }
  if (items.length === 1) {
    return `Venda: ${first.itemNameSnapshot} — ${clientName}`;
  }
  return `Venda (${items.length} itens) — ${clientName}`;
}

async function resolveSaleItemsForTx(
  tx: DbExecutor,
  userId: string,
  rawItems: readonly SaleItemInput[],
): Promise<ResolvedSaleItem[]> {
  const catalogIds = Array.from(
    new Set(
      rawItems
        .map((item) => item.catalogItemId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  );

  const catalogById = new Map<
    string,
    { id: string; name: string; itemType: CatalogItemType; defaultPriceCents: number }
  >();

  if (catalogIds.length > 0) {
    const rows = await tx
      .select({
        id: catalogItems.id,
        name: catalogItems.name,
        itemType: catalogItems.itemType,
        defaultPriceCents: catalogItems.defaultPriceCents,
      })
      .from(catalogItems)
      .where(and(eq(catalogItems.userId, userId), inArray(catalogItems.id, catalogIds)));

    for (const row of rows) {
      catalogById.set(row.id, row);
    }

    for (const requestedId of catalogIds) {
      if (!catalogById.has(requestedId)) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Um ou mais itens do catalogo nao foram encontrados. Nenhum registro foi alterado.',
          stateMutated: false,
          details: {
            fieldErrors: {
              items: ['Item do catalogo nao encontrado.'],
            },
          },
        });
      }
    }
  }

  return rawItems.map((raw, index) => {
    const catalog = raw.catalogItemId ? catalogById.get(raw.catalogItemId) : undefined;
    const itemNameSnapshot = raw.itemName?.trim() || catalog?.name;
    const itemTypeSnapshot = raw.itemType ?? catalog?.itemType;
    const unitPriceCents = raw.unitPriceCents ?? catalog?.defaultPriceCents;

    if (!itemNameSnapshot) {
      throw new AppError({
        code: 'VALIDATION_ERROR',
        message: 'Nome do item e obrigatorio quando nao vinculado ao catalogo.',
        stateMutated: false,
        details: {
          fieldErrors: {
            [`items.${index}.itemName`]: ['Informe o nome do item.'],
          },
        },
      });
    }

    if (!itemTypeSnapshot) {
      throw new AppError({
        code: 'VALIDATION_ERROR',
        message: 'Tipo do item (produto ou servico) e obrigatorio.',
        stateMutated: false,
        details: {
          fieldErrors: {
            [`items.${index}.itemType`]: ['Informe o tipo do item (product ou service).'],
          },
        },
      });
    }

    if (unitPriceCents === undefined) {
      throw new AppError({
        code: 'VALIDATION_ERROR',
        message: 'Preco unitario do item e obrigatorio.',
        stateMutated: false,
        details: {
          fieldErrors: {
            [`items.${index}.unitPriceCents`]: ['Informe o preco unitario em centavos.'],
          },
        },
      });
    }

    const lineTotalCents = calculateSaleLineTotalCents(raw.quantity, unitPriceCents);

    return {
      catalogItemId: catalog ? catalog.id : null,
      itemNameSnapshot,
      itemTypeSnapshot,
      quantity: raw.quantity,
      unitPriceCents,
      lineTotalCents,
    };
  });
}

async function assertOwnedClient(
  tx: DbExecutor,
  userId: string,
  clientId: string,
): Promise<{ id: string; name: string }> {
  const rows = await tx
    .select({ id: clients.id, name: clients.name })
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.userId, userId)))
    .limit(1);

  const client = rows[0];
  if (!client) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Cliente nao encontrado. Nenhum registro foi alterado.',
      stateMutated: false,
      details: { fieldErrors: { clientId: ['Cliente nao encontrado.'] } },
    });
  }
  return client;
}

async function assertOwnedActiveAccount(
  tx: DbExecutor,
  userId: string,
  accountId: string,
): Promise<{ id: string; name: string }> {
  const rows = await tx
    .select({ id: accounts.id, name: accounts.name, archivedAt: accounts.archivedAt })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);

  const account = rows[0];
  if (!account) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Conta informada nao encontrada. Nenhum registro foi alterado.',
      stateMutated: false,
      details: { fieldErrors: { accountId: ['Conta nao encontrada.'] } },
    });
  }

  if (account.archivedAt !== null) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'A conta informada esta arquivada. Selecione uma conta ativa.',
      stateMutated: false,
      details: { fieldErrors: { accountId: ['Conta arquivada nao pode receber lancamentos.'] } },
    });
  }

  return { id: account.id, name: account.name };
}

async function assertOwnedIncomeCategory(
  tx: DbExecutor,
  userId: string,
  categoryId: string | null | undefined,
): Promise<string | null> {
  if (!categoryId) {
    return null;
  }

  const rows = await tx
    .select({ id: categories.id, type: categories.type })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
    .limit(1);

  const category = rows[0];
  if (!category) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Categoria informada nao encontrada. Nenhum registro foi alterado.',
      stateMutated: false,
      details: { fieldErrors: { categoryId: ['Categoria nao encontrada.'] } },
    });
  }

  if (category.type === 'expense') {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Categoria exclusiva de despesa nao pode ser vinculada a uma venda.',
      stateMutated: false,
      details: {
        fieldErrors: {
          categoryId: ['Selecione uma categoria de entrada ou mista (both).'],
        },
      },
    });
  }

  return category.id;
}

export async function hydrateSalesDtos(
  executor: DbExecutor,
  userId: string,
  saleRows: readonly SaleRow[],
  todayIsoDate: string,
): Promise<SaleDto[]> {
  if (saleRows.length === 0) {
    return [];
  }

  const saleIds = saleRows.map((row) => row.id);
  const clientIds = Array.from(new Set(saleRows.map((row) => row.clientId)));

  const [clientRows, itemRows, amortRows, cashTxRows] = await Promise.all([
    executor
      .select({ id: clients.id, name: clients.name })
      .from(clients)
      .where(and(eq(clients.userId, userId), inArray(clients.id, clientIds))),
    executor
      .select()
      .from(saleItems)
      .where(and(eq(saleItems.userId, userId), inArray(saleItems.saleId, saleIds))),
    executor
      .select({
        id: saleAmortizations.id,
        saleId: saleAmortizations.saleId,
        accountId: saleAmortizations.accountId,
        accountName: accounts.name,
        amountCents: saleAmortizations.amountCents,
        paidDate: saleAmortizations.paidDate,
        paidAt: saleAmortizations.paidAt,
        notes: saleAmortizations.notes,
        createdAt: saleAmortizations.createdAt,
      })
      .from(saleAmortizations)
      .leftJoin(
        accounts,
        and(eq(accounts.id, saleAmortizations.accountId), eq(accounts.userId, userId)),
      )
      .where(and(eq(saleAmortizations.userId, userId), inArray(saleAmortizations.saleId, saleIds)))
      .orderBy(desc(saleAmortizations.paidDate), desc(saleAmortizations.createdAt)),
    executor
      .select({
        saleId: transactions.saleId,
        accountId: transactions.accountId,
        accountName: accounts.name,
        categoryId: transactions.categoryId,
      })
      .from(transactions)
      .leftJoin(accounts, and(eq(accounts.id, transactions.accountId), eq(accounts.userId, userId)))
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.saleId, saleIds),
          isNull(transactions.saleAmortizationId),
        ),
      ),
  ]);

  const clientNameById = new Map(clientRows.map((c) => [c.id, c.name]));

  const itemsBySaleId = new Map<string, SaleItemDto[]>();
  for (const row of itemRows) {
    const list = itemsBySaleId.get(row.saleId) ?? [];
    list.push({
      id: row.id,
      catalogItemId: row.catalogItemId,
      itemNameSnapshot: row.itemNameSnapshot,
      itemTypeSnapshot: row.itemTypeSnapshot,
      quantity: row.quantity,
      unitPriceCents: row.unitPriceCents,
      lineTotalCents: row.lineTotalCents,
    });
    itemsBySaleId.set(row.saleId, list);
  }

  const amortsBySaleId = new Map<string, SaleAmortizationDto[]>();
  for (const row of amortRows) {
    const list = amortsBySaleId.get(row.saleId) ?? [];
    list.push({
      id: row.id,
      saleId: row.saleId,
      accountId: row.accountId,
      accountName: row.accountName ?? null,
      amountCents: row.amountCents,
      paidDate: row.paidDate,
      paidAt: row.paidAt.toISOString(),
      notes: row.notes,
      createdAt: row.createdAt.toISOString(),
    });
    amortsBySaleId.set(row.saleId, list);
  }

  const cashTxBySaleId = new Map<
    string,
    { accountId: string | null; accountName: string | null; categoryId: string | null }
  >();
  for (const row of cashTxRows) {
    if (row.saleId) {
      cashTxBySaleId.set(row.saleId, {
        accountId: row.accountId,
        accountName: row.accountName ?? null,
        categoryId: row.categoryId,
      });
    }
  }

  return saleRows.map((row) => {
    const cashTx = cashTxBySaleId.get(row.id);
    const remainingAmountCents = calculateRemainingAmountCents(
      row.totalAmountCents,
      row.paidAmountCents,
    );

    return {
      id: row.id,
      clientId: row.clientId,
      clientName: clientNameById.get(row.clientId) ?? 'Cliente',
      paymentMode: row.paymentMode,
      status: row.status,
      saleDate: row.saleDate,
      dueDate: row.dueDate,
      totalAmountCents: row.totalAmountCents,
      paidAmountCents: row.paidAmountCents,
      remainingAmountCents,
      isOverdue: isFiadoOverdue(row.status, row.dueDate, todayIsoDate),
      accountId: cashTx?.accountId ?? null,
      accountName: cashTx?.accountName ?? null,
      categoryId: cashTx?.categoryId ?? null,
      notes: row.notes,
      items: itemsBySaleId.get(row.id) ?? [],
      amortizations: amortsBySaleId.get(row.id) ?? [],
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function listSales(
  db: Database,
  userId: string,
  query: ListSalesQuery,
  now = new Date(),
): Promise<SalesResponse> {
  const todayIsoDate = getTodayInSaoPaulo(now);
  const conditions = [eq(sales.userId, userId)];

  if (query.month) {
    const { startDate, endDate } = getMonthBounds(query.month);
    conditions.push(gte(sales.saleDate, startDate), lte(sales.saleDate, endDate));
  }

  if (query.status === 'open') {
    conditions.push(ne(sales.status, 'paid'));
  } else if (query.status !== 'all') {
    conditions.push(eq(sales.status, query.status));
  }

  if (query.paymentMode !== 'all') {
    conditions.push(eq(sales.paymentMode, query.paymentMode));
  }

  if (query.clientId) {
    conditions.push(eq(sales.clientId, query.clientId));
  }

  const rows = await db
    .select()
    .from(sales)
    .where(and(...conditions))
    .orderBy(desc(sales.saleDate), desc(sales.createdAt));

  let hydrated = await hydrateSalesDtos(db, userId, rows, todayIsoDate);

  if (query.q && query.q.length > 0) {
    const needle = query.q.toLowerCase();
    hydrated = hydrated.filter(
      (sale) =>
        sale.clientName.toLowerCase().includes(needle) ||
        (sale.notes?.toLowerCase().includes(needle) ?? false) ||
        sale.items.some((item) => item.itemNameSnapshot.toLowerCase().includes(needle)),
    );
  }

  return { sales: hydrated };
}

export async function getSaleDetail(
  db: Database,
  userId: string,
  saleId: string,
  now = new Date(),
): Promise<SaleResponse> {
  const todayIsoDate = getTodayInSaoPaulo(now);
  const rows = await db
    .select()
    .from(sales)
    .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
    .limit(1);

  const sale = rows[0];
  if (!sale) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Venda nao encontrada.',
      stateMutated: false,
      details: { fieldErrors: { saleId: ['Venda nao encontrada.'] } },
    });
  }

  const [dto] = await hydrateSalesDtos(db, userId, [sale], todayIsoDate);
  return { sale: dto! };
}

export async function createSale(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateSaleInput,
  now = new Date(),
): Promise<IdempotentResult<SaleResponse>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction<SaleResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: CREATE_SALE_OPERATION,
      now,
    },
    async (tx) => {
      const client = await assertOwnedClient(tx, userId, input.clientId);
      const categoryId = await assertOwnedIncomeCategory(tx, userId, input.categoryId);
      const resolvedItems = await resolveSaleItemsForTx(tx, userId, input.items);
      const totalAmountCents = calculateSaleTotalCents(resolvedItems);

      let paidAmountCents = 0;
      let accountId: string | null = null;

      if (input.paymentMode === 'cash') {
        const account = await assertOwnedActiveAccount(tx, userId, input.accountId!);
        accountId = account.id;
        paidAmountCents = totalAmountCents;
      } else {
        const initialPaymentCents = input.initialPaymentCents ?? 0;
        if (initialPaymentCents > totalAmountCents) {
          throw new AppError({
            code: 'VALIDATION_ERROR',
            message:
              'O sinal inicial nao pode exceder o valor total da venda. Nenhum registro foi alterado.',
            stateMutated: false,
            details: {
              fieldErrors: {
                initialPaymentCents: ['Sinal inicial excede o valor total da venda.'],
              },
            },
          });
        }
        if (initialPaymentCents > 0) {
          const account = await assertOwnedActiveAccount(tx, userId, input.accountId!);
          accountId = account.id;
          paidAmountCents = initialPaymentCents;
        }
      }

      const status = deriveSaleStatus(totalAmountCents, paidAmountCents);

      const [insertedSale] = await tx
        .insert(sales)
        .values({
          userId,
          clientId: client.id,
          paymentMode: input.paymentMode,
          status,
          saleDate: input.saleDate,
          dueDate: input.paymentMode === 'credit_fiado' ? input.dueDate! : null,
          totalAmountCents,
          paidAmountCents,
          notes: input.notes ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const saleRow = insertedSale!;

      await tx.insert(saleItems).values(
        resolvedItems.map((item) => ({
          userId,
          saleId: saleRow.id,
          catalogItemId: item.catalogItemId,
          itemNameSnapshot: item.itemNameSnapshot,
          itemTypeSnapshot: item.itemTypeSnapshot,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          lineTotalCents: item.lineTotalCents,
        })),
      );

      if (input.paymentMode === 'cash') {
        const { paidAt, paidDate } = resolvePaidTimestamp(input.saleDate, now);
        await tx.insert(transactions).values({
          userId,
          kind: 'income',
          direction: 'in',
          scope: 'business',
          status: 'paid',
          amountCents: totalAmountCents,
          description: buildSaleDescription(client.name, resolvedItems),
          notes: input.notes ?? null,
          dueDate: input.saleDate,
          paidAt,
          paidDate,
          accountId: accountId!,
          categoryId,
          saleId: saleRow.id,
          saleAmortizationId: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
      } else if (paidAmountCents > 0 && accountId) {
        const { paidAt, paidDate } = resolvePaidTimestamp(input.saleDate, now);
        const [insertedAmort] = await tx
          .insert(saleAmortizations)
          .values({
            userId,
            saleId: saleRow.id,
            accountId,
            amountCents: paidAmountCents,
            paidDate,
            paidAt,
            notes: 'Entrada inicial da venda fiado',
            createdAt: now,
          })
          .returning();

        await tx.insert(transactions).values({
          userId,
          kind: 'income',
          direction: 'in',
          scope: 'business',
          status: 'paid',
          amountCents: paidAmountCents,
          description: `Amortizacao Fiado — ${client.name}`,
          notes: 'Entrada inicial da venda fiado',
          dueDate: input.dueDate ?? input.saleDate,
          paidAt,
          paidDate,
          accountId,
          categoryId,
          saleId: saleRow.id,
          saleAmortizationId: insertedAmort!.id,
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
      }

      const [dto] = await hydrateSalesDtos(tx, userId, [saleRow], todayIsoDate);

      return {
        status: 201,
        body: { sale: dto! },
      };
    },
  );
}

export async function updateSale(
  db: Database,
  userId: string,
  saleId: string,
  idempotencyKey: string,
  input: UpdateSaleInput,
  now = new Date(),
): Promise<IdempotentResult<SaleResponse>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction<SaleResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: UPDATE_SALE_OPERATION,
      now,
    },
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
        .for('update')
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Venda nao encontrada. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { saleId: ['Venda nao encontrada.'] } },
        });
      }

      if (existing.version !== input.expectedVersion) {
        const [snapshot] = await hydrateSalesDtos(tx, userId, [existing], todayIsoDate);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Esta venda foi alterada por outra acao. Atualize antes de salvar.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: snapshot,
          },
        });
      }

      const nextClientId = input.clientId ?? existing.clientId;
      const client = await assertOwnedClient(tx, userId, nextClientId);

      const nextSaleDate = input.saleDate ?? existing.saleDate;
      const nextDueDate =
        existing.paymentMode === 'credit_fiado'
          ? (input.dueDate === undefined ? existing.dueDate : input.dueDate)
          : null;

      if (existing.paymentMode === 'credit_fiado' && !nextDueDate) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Vendas fiado exigem data de vencimento. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { dueDate: ['Informe a data de vencimento do fiado.'] } },
        });
      }

      const nextNotes = input.notes === undefined ? existing.notes : input.notes;

      let resolvedItems: ResolvedSaleItem[] | null = null;
      let nextTotalAmountCents = existing.totalAmountCents;

      if (input.items !== undefined) {
        resolvedItems = await resolveSaleItemsForTx(tx, userId, input.items);
        nextTotalAmountCents = calculateSaleTotalCents(resolvedItems);
      }

      let nextPaidAmountCents = existing.paidAmountCents;
      if (existing.paymentMode === 'cash') {
        nextPaidAmountCents = nextTotalAmountCents;
      } else {
        // Trava BR-007: impede reduzir total da venda fiado abaixo do valor ja amortizado
        assertSaleTotalCoversPaid(nextTotalAmountCents, existing.paidAmountCents);
      }

      const nextStatus = deriveSaleStatus(nextTotalAmountCents, nextPaidAmountCents);

      const [updatedSale] = await tx
        .update(sales)
        .set({
          clientId: nextClientId,
          saleDate: nextSaleDate,
          dueDate: nextDueDate,
          totalAmountCents: nextTotalAmountCents,
          paidAmountCents: nextPaidAmountCents,
          status: nextStatus,
          notes: nextNotes,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
        .returning();

      if (resolvedItems !== null) {
        await tx
          .delete(saleItems)
          .where(and(eq(saleItems.userId, userId), eq(saleItems.saleId, saleId)));

        await tx.insert(saleItems).values(
          resolvedItems.map((item) => ({
            userId,
            saleId,
            catalogItemId: item.catalogItemId,
            itemNameSnapshot: item.itemNameSnapshot,
            itemTypeSnapshot: item.itemTypeSnapshot,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents,
            lineTotalCents: item.lineTotalCents,
          })),
        );
      }

      if (existing.paymentMode === 'cash') {
        const cashTxRows = await tx
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.saleId, saleId),
              isNull(transactions.saleAmortizationId),
            ),
          )
          .limit(1);

        const cashTx = cashTxRows[0];
        const targetAccountId =
          input.accountId !== undefined && input.accountId !== null
            ? (await assertOwnedActiveAccount(tx, userId, input.accountId)).id
            : cashTx?.accountId;

        const targetCategoryId =
          input.categoryId !== undefined
            ? await assertOwnedIncomeCategory(tx, userId, input.categoryId)
            : (cashTx?.categoryId ?? null);

        const itemsForDesc: ResolvedSaleItem[] =
          resolvedItems ??
          (await tx
            .select()
            .from(saleItems)
            .where(and(eq(saleItems.userId, userId), eq(saleItems.saleId, saleId))));

        const { paidAt, paidDate } = resolvePaidTimestamp(nextSaleDate, now);

        if (cashTx) {
          await tx
            .update(transactions)
            .set({
              amountCents: nextTotalAmountCents,
              description: buildSaleDescription(client.name, itemsForDesc),
              notes: nextNotes,
              dueDate: nextSaleDate,
              paidAt,
              paidDate,
              accountId: targetAccountId ?? cashTx.accountId,
              categoryId: targetCategoryId,
              version: cashTx.version + 1,
              updatedAt: now,
            })
            .where(and(eq(transactions.id, cashTx.id), eq(transactions.userId, userId)));
        }
      }

      const [dto] = await hydrateSalesDtos(tx, userId, [updatedSale!], todayIsoDate);

      return {
        status: 200,
        body: { sale: dto! },
      };
    },
  );
}

export async function deleteSale(
  db: Database,
  userId: string,
  saleId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<DeleteSaleResponse>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction<DeleteSaleResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: DELETE_SALE_OPERATION,
      now,
    },
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
        .for('update')
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Venda nao encontrada. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { saleId: ['Venda nao encontrada.'] } },
        });
      }

      if (existing.version !== expectedVersion) {
        const [snapshot] = await hydrateSalesDtos(tx, userId, [existing], todayIsoDate);
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Esta venda foi alterada por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: snapshot,
          },
        });
      }

      // ON DELETE CASCADE remove atomicamente sale_items, sale_amortizations e transactions vinculadas (BR-007)
      await tx.delete(sales).where(and(eq(sales.id, saleId), eq(sales.userId, userId)));

      return {
        status: 200,
        body: { deletedId: saleId },
      };
    },
  );
}

export async function createSaleAmortization(
  db: Database,
  userId: string,
  saleId: string,
  idempotencyKey: string,
  input: CreateSaleAmortizationInput,
  now = new Date(),
): Promise<IdempotentResult<SaleAmortizationResponse>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction<SaleAmortizationResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: CREATE_SALE_AMORTIZATION_OPERATION,
      now,
    },
    async (tx) => {
      const saleRows = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
        .for('update')
        .limit(1);

      const sale = saleRows[0];
      if (!sale) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Venda nao encontrada. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { saleId: ['Venda nao encontrada.'] } },
        });
      }

      const remainingAmountCents = calculateRemainingAmountCents(
        sale.totalAmountCents,
        sale.paidAmountCents,
      );
      assertAmortizationWithinRemaining(input.amountCents, remainingAmountCents);

      const account = await assertOwnedActiveAccount(tx, userId, input.accountId);
      const categoryId = await assertOwnedIncomeCategory(tx, userId, input.categoryId);
      const client = await assertOwnedClient(tx, userId, sale.clientId);

      const { paidAt, paidDate } = resolvePaidTimestamp(input.paidDate, now);

      const [insertedAmort] = await tx
        .insert(saleAmortizations)
        .values({
          userId,
          saleId: sale.id,
          accountId: account.id,
          amountCents: input.amountCents,
          paidDate,
          paidAt,
          notes: input.notes ?? null,
          createdAt: now,
        })
        .returning();

      const amort = insertedAmort!;

      await tx.insert(transactions).values({
        userId,
        kind: 'income',
        direction: 'in',
        scope: 'business',
        status: 'paid',
        amountCents: input.amountCents,
        description: `Amortizacao Fiado — ${client.name}`,
        notes: input.notes ?? null,
        dueDate: sale.dueDate ?? paidDate,
        paidAt,
        paidDate,
        accountId: account.id,
        categoryId,
        saleId: sale.id,
        saleAmortizationId: amort.id,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });

      const nextPaidAmountCents = sale.paidAmountCents + input.amountCents;
      const nextStatus = deriveSaleStatus(sale.totalAmountCents, nextPaidAmountCents);

      const [updatedSale] = await tx
        .update(sales)
        .set({
          paidAmountCents: nextPaidAmountCents,
          status: nextStatus,
          version: sale.version + 1,
          updatedAt: now,
        })
        .where(and(eq(sales.id, sale.id), eq(sales.userId, userId)))
        .returning();

      const [saleDto] = await hydrateSalesDtos(tx, userId, [updatedSale!], todayIsoDate);

      return {
        status: 201,
        body: {
          sale: saleDto!,
          amortization: {
            id: amort.id,
            saleId: amort.saleId,
            accountId: amort.accountId,
            accountName: account.name,
            amountCents: amort.amountCents,
            paidDate: amort.paidDate,
            paidAt: amort.paidAt.toISOString(),
            notes: amort.notes,
            createdAt: amort.createdAt.toISOString(),
          },
        },
      };
    },
  );
}

export async function deleteSaleAmortization(
  db: Database,
  userId: string,
  saleId: string,
  amortizationId: string,
  idempotencyKey: string,
  now = new Date(),
): Promise<IdempotentResult<DeleteSaleAmortizationResponse>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction<DeleteSaleAmortizationResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: DELETE_SALE_AMORTIZATION_OPERATION,
      now,
    },
    async (tx) => {
      const saleRows = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
        .for('update')
        .limit(1);

      const sale = saleRows[0];
      if (!sale) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Venda nao encontrada. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { saleId: ['Venda nao encontrada.'] } },
        });
      }

      const amortRows = await tx
        .select()
        .from(saleAmortizations)
        .where(
          and(
            eq(saleAmortizations.id, amortizationId),
            eq(saleAmortizations.saleId, saleId),
            eq(saleAmortizations.userId, userId),
          ),
        )
        .limit(1);

      const amort = amortRows[0];
      if (!amort) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Amortizacao nao encontrada para esta venda. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { amortizationId: ['Amortizacao nao encontrada.'] } },
        });
      }

      // ON DELETE CASCADE estorna atomicamente a transacao de entrada vinculada (BR-007)
      await tx
        .delete(saleAmortizations)
        .where(
          and(
            eq(saleAmortizations.id, amortizationId),
            eq(saleAmortizations.userId, userId),
          ),
        );

      const remainingSumRows = await tx
        .select({
          totalPaid: sql<string>`COALESCE(SUM(${saleAmortizations.amountCents}), 0)`,
        })
        .from(saleAmortizations)
        .where(and(eq(saleAmortizations.saleId, saleId), eq(saleAmortizations.userId, userId)));

      const nextPaidAmountCents = Number(remainingSumRows[0]?.totalPaid ?? 0);
      const nextStatus = deriveSaleStatus(sale.totalAmountCents, nextPaidAmountCents);

      const [updatedSale] = await tx
        .update(sales)
        .set({
          paidAmountCents: nextPaidAmountCents,
          status: nextStatus,
          version: sale.version + 1,
          updatedAt: now,
        })
        .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
        .returning();

      const [saleDto] = await hydrateSalesDtos(tx, userId, [updatedSale!], todayIsoDate);

      return {
        status: 200,
        body: {
          deletedAmortizationId: amortizationId,
          sale: saleDto!,
        },
      };
    },
  );
}
