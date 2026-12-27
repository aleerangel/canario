import { and, asc, desc, eq, ilike, isNull, sql } from 'drizzle-orm';
import type {
  CatalogItemDto,
  CatalogItemResponse,
  CatalogItemsResponse,
  ClientDetailResponse,
  ClientResponse,
  ClientsResponse,
  ClientSummaryDto,
  CreateCatalogItemInput,
  CreateClientInput,
  DeleteCatalogItemResponse,
  DeleteClientResponse,
  ListCatalogItemsQuery,
  ListClientsQuery,
  UpdateCatalogItemInput,
  UpdateClientInput,
} from '../../../domain/contracts/commercial';
import { getTodayInSaoPaulo } from '../../../domain/date';
import { AppError } from '../../../domain/errors';
import type { Database } from '../../db/client';
import { executeIdempotentTransaction, type IdempotentResult } from '../../db/idempotency';
import {
  catalogItems,
  clients,
  saleItems,
  sales,
  type CatalogItemRow,
  type ClientRow,
} from '../../db/schema/index';
import { hydrateSalesDtos } from './sales.service';

export const CREATE_CATALOG_ITEM_OPERATION = 'commercial.catalog.create';
export const UPDATE_CATALOG_ITEM_OPERATION = 'commercial.catalog.update';
export const DELETE_CATALOG_ITEM_OPERATION = 'commercial.catalog.delete';

export const CREATE_CLIENT_OPERATION = 'commercial.clients.create';
export const UPDATE_CLIENT_OPERATION = 'commercial.clients.update';
export const DELETE_CLIENT_OPERATION = 'commercial.clients.delete';

export function toCatalogItemDto(row: CatalogItemRow): CatalogItemDto {
  return {
    id: row.id,
    name: row.name,
    itemType: row.itemType,
    defaultPriceCents: row.defaultPriceCents,
    active: row.active,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

interface ClientAggStats {
  openFiadoCents: number;
  overdueFiadoCents: number;
  openFiadoCount: number;
  totalReceivedCents: number;
  salesCount: number;
}

const ZERO_CLIENT_STATS: ClientAggStats = {
  openFiadoCents: 0,
  overdueFiadoCents: 0,
  openFiadoCount: 0,
  totalReceivedCents: 0,
  salesCount: 0,
};

function toClientSummaryDto(row: ClientRow, stats: ClientAggStats = ZERO_CLIENT_STATS): ClientSummaryDto {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    openFiadoCents: stats.openFiadoCents,
    overdueFiadoCents: stats.overdueFiadoCents,
    openFiadoCount: stats.openFiadoCount,
    totalReceivedCents: stats.totalReceivedCents,
    salesCount: stats.salesCount,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ---- Catalogo ----

export async function listCatalogItems(
  db: Database,
  userId: string,
  query: ListCatalogItemsQuery,
): Promise<CatalogItemsResponse> {
  const conditions = [eq(catalogItems.userId, userId)];

  if (!query.includeInactive) {
    conditions.push(eq(catalogItems.active, true));
  }

  if (query.itemType !== 'all') {
    conditions.push(eq(catalogItems.itemType, query.itemType));
  }

  if (query.q && query.q.length > 0) {
    conditions.push(ilike(catalogItems.name, `%${query.q}%`));
  }

  const rows = await db
    .select()
    .from(catalogItems)
    .where(and(...conditions))
    .orderBy(asc(catalogItems.name), asc(catalogItems.id));

  return {
    items: rows.map(toCatalogItemDto),
  };
}

export async function createCatalogItem(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateCatalogItemInput,
  now = new Date(),
): Promise<IdempotentResult<CatalogItemResponse>> {
  return executeIdempotentTransaction<CatalogItemResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: CREATE_CATALOG_ITEM_OPERATION,
      now,
    },
    async (tx) => {
      const [inserted] = await tx
        .insert(catalogItems)
        .values({
          userId,
          name: input.name,
          itemType: input.itemType,
          defaultPriceCents: input.defaultPriceCents,
          active: input.active,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return {
        status: 201,
        body: { item: toCatalogItemDto(inserted!) },
      };
    },
  );
}

export async function updateCatalogItem(
  db: Database,
  userId: string,
  itemId: string,
  idempotencyKey: string,
  input: UpdateCatalogItemInput,
  now = new Date(),
): Promise<IdempotentResult<CatalogItemResponse>> {
  return executeIdempotentTransaction<CatalogItemResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: UPDATE_CATALOG_ITEM_OPERATION,
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(catalogItems)
        .where(and(eq(catalogItems.id, itemId), eq(catalogItems.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Item do catalogo nao encontrado. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { itemId: ['Item do catalogo nao encontrado.'] } },
        });
      }

      if (existing.version !== input.expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Este item do catalogo foi alterado por outra acao. Atualize antes de salvar.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toCatalogItemDto(existing),
          },
        });
      }

      const [updated] = await tx
        .update(catalogItems)
        .set({
          name: input.name ?? existing.name,
          itemType: input.itemType ?? existing.itemType,
          defaultPriceCents: input.defaultPriceCents ?? existing.defaultPriceCents,
          active: input.active ?? existing.active,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(and(eq(catalogItems.id, itemId), eq(catalogItems.userId, userId)))
        .returning();

      return {
        status: 200,
        body: { item: toCatalogItemDto(updated!) },
      };
    },
  );
}

export async function deleteCatalogItem(
  db: Database,
  userId: string,
  itemId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<DeleteCatalogItemResponse>> {
  return executeIdempotentTransaction<DeleteCatalogItemResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: DELETE_CATALOG_ITEM_OPERATION,
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(catalogItems)
        .where(and(eq(catalogItems.id, itemId), eq(catalogItems.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Item do catalogo nao encontrado. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { itemId: ['Item do catalogo nao encontrado.'] } },
        });
      }

      if (existing.version !== expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Este item do catalogo foi alterado por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toCatalogItemDto(existing),
          },
        });
      }

      const [usageRow] = await tx
        .select({ count: sql<string>`COUNT(*)` })
        .from(saleItems)
        .where(and(eq(saleItems.userId, userId), eq(saleItems.catalogItemId, itemId)));

      const hasHistory = Number(usageRow?.count ?? 0) > 0;

      if (hasHistory) {
        await tx
          .update(catalogItems)
          .set({
            active: false,
            version: existing.version + 1,
            updatedAt: now,
          })
          .where(and(eq(catalogItems.id, itemId), eq(catalogItems.userId, userId)));

        return {
          status: 200,
          body: {
            deletedId: itemId,
            deactivated: true,
          },
        };
      }

      await tx
        .delete(catalogItems)
        .where(and(eq(catalogItems.id, itemId), eq(catalogItems.userId, userId)));

      return {
        status: 200,
        body: {
          deletedId: itemId,
          deactivated: false,
        },
      };
    },
  );
}

// ---- Clientes ----

export async function listClients(
  db: Database,
  userId: string,
  query: ListClientsQuery,
  now = new Date(),
): Promise<ClientsResponse> {
  const todayIsoDate = getTodayInSaoPaulo(now);
  const conditions = [eq(clients.userId, userId)];

  if (!query.includeArchived) {
    conditions.push(isNull(clients.archivedAt));
  }

  if (query.q && query.q.length > 0) {
    conditions.push(ilike(clients.name, `%${query.q}%`));
  }

  const [clientRows, statsRows] = await Promise.all([
    db
      .select()
      .from(clients)
      .where(and(...conditions))
      .orderBy(asc(clients.name), asc(clients.id)),
    db
      .select({
        clientId: sales.clientId,
        openFiadoCents: sql<string>`COALESCE(SUM(CASE WHEN ${sales.status} <> 'paid' THEN (${sales.totalAmountCents} - ${sales.paidAmountCents}) ELSE 0 END), 0)`,
        overdueFiadoCents: sql<string>`COALESCE(SUM(CASE WHEN ${sales.status} <> 'paid' AND ${sales.dueDate} < ${todayIsoDate}::date THEN (${sales.totalAmountCents} - ${sales.paidAmountCents}) ELSE 0 END), 0)`,
        openFiadoCount: sql<string>`COUNT(*) FILTER (WHERE ${sales.status} <> 'paid')`,
        totalReceivedCents: sql<string>`COALESCE(SUM(${sales.paidAmountCents}), 0)`,
        salesCount: sql<string>`COUNT(*)`,
      })
      .from(sales)
      .where(eq(sales.userId, userId))
      .groupBy(sales.clientId),
  ]);

  const statsByClientId = new Map<string, ClientAggStats>();
  for (const row of statsRows) {
    statsByClientId.set(row.clientId, {
      openFiadoCents: Number(row.openFiadoCents),
      overdueFiadoCents: Number(row.overdueFiadoCents),
      openFiadoCount: Number(row.openFiadoCount),
      totalReceivedCents: Number(row.totalReceivedCents),
      salesCount: Number(row.salesCount),
    });
  }

  return {
    clients: clientRows.map((row) => toClientSummaryDto(row, statsByClientId.get(row.id))),
  };
}

export async function getClientDetail(
  db: Database,
  userId: string,
  clientId: string,
  now = new Date(),
): Promise<ClientDetailResponse> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  const clientRows = await db
    .select()
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.userId, userId)))
    .limit(1);

  const clientRow = clientRows[0];
  if (!clientRow) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Cliente nao encontrado.',
      stateMutated: false,
      details: { fieldErrors: { clientId: ['Cliente nao encontrado.'] } },
    });
  }

  const [statsRows, saleRows] = await Promise.all([
    db
      .select({
        openFiadoCents: sql<string>`COALESCE(SUM(CASE WHEN ${sales.status} <> 'paid' THEN (${sales.totalAmountCents} - ${sales.paidAmountCents}) ELSE 0 END), 0)`,
        overdueFiadoCents: sql<string>`COALESCE(SUM(CASE WHEN ${sales.status} <> 'paid' AND ${sales.dueDate} < ${todayIsoDate}::date THEN (${sales.totalAmountCents} - ${sales.paidAmountCents}) ELSE 0 END), 0)`,
        openFiadoCount: sql<string>`COUNT(*) FILTER (WHERE ${sales.status} <> 'paid')`,
        totalReceivedCents: sql<string>`COALESCE(SUM(${sales.paidAmountCents}), 0)`,
        salesCount: sql<string>`COUNT(*)`,
      })
      .from(sales)
      .where(and(eq(sales.userId, userId), eq(sales.clientId, clientId))),
    db
      .select()
      .from(sales)
      .where(and(eq(sales.userId, userId), eq(sales.clientId, clientId)))
      .orderBy(desc(sales.saleDate), desc(sales.createdAt)),
  ]);

  const rawStats = statsRows[0];
  const stats: ClientAggStats = rawStats
    ? {
        openFiadoCents: Number(rawStats.openFiadoCents),
        overdueFiadoCents: Number(rawStats.overdueFiadoCents),
        openFiadoCount: Number(rawStats.openFiadoCount),
        totalReceivedCents: Number(rawStats.totalReceivedCents),
        salesCount: Number(rawStats.salesCount),
      }
    : ZERO_CLIENT_STATS;

  const hydratedSales = await hydrateSalesDtos(db, userId, saleRows, todayIsoDate);

  return {
    client: toClientSummaryDto(clientRow, stats),
    sales: hydratedSales,
  };
}

export async function createClient(
  db: Database,
  userId: string,
  idempotencyKey: string,
  input: CreateClientInput,
  now = new Date(),
): Promise<IdempotentResult<ClientResponse>> {
  return executeIdempotentTransaction<ClientResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: CREATE_CLIENT_OPERATION,
      now,
    },
    async (tx) => {
      const [inserted] = await tx
        .insert(clients)
        .values({
          userId,
          name: input.name,
          phone: input.phone ?? null,
          notes: input.notes ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return {
        status: 201,
        body: { client: toClientSummaryDto(inserted!, ZERO_CLIENT_STATS) },
      };
    },
  );
}

export async function updateClient(
  db: Database,
  userId: string,
  clientId: string,
  idempotencyKey: string,
  input: UpdateClientInput,
  now = new Date(),
): Promise<IdempotentResult<ClientResponse>> {
  const todayIsoDate = getTodayInSaoPaulo(now);

  return executeIdempotentTransaction<ClientResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: UPDATE_CLIENT_OPERATION,
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(clients)
        .where(and(eq(clients.id, clientId), eq(clients.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Cliente nao encontrado. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { clientId: ['Cliente nao encontrado.'] } },
        });
      }

      const [statsRow] = await tx
        .select({
          openFiadoCents: sql<string>`COALESCE(SUM(CASE WHEN ${sales.status} <> 'paid' THEN (${sales.totalAmountCents} - ${sales.paidAmountCents}) ELSE 0 END), 0)`,
          overdueFiadoCents: sql<string>`COALESCE(SUM(CASE WHEN ${sales.status} <> 'paid' AND ${sales.dueDate} < ${todayIsoDate}::date THEN (${sales.totalAmountCents} - ${sales.paidAmountCents}) ELSE 0 END), 0)`,
          openFiadoCount: sql<string>`COUNT(*) FILTER (WHERE ${sales.status} <> 'paid')`,
          totalReceivedCents: sql<string>`COALESCE(SUM(${sales.paidAmountCents}), 0)`,
          salesCount: sql<string>`COUNT(*)`,
        })
        .from(sales)
        .where(and(eq(sales.userId, userId), eq(sales.clientId, clientId)));

      const stats: ClientAggStats = statsRow
        ? {
            openFiadoCents: Number(statsRow.openFiadoCents),
            overdueFiadoCents: Number(statsRow.overdueFiadoCents),
            openFiadoCount: Number(statsRow.openFiadoCount),
            totalReceivedCents: Number(statsRow.totalReceivedCents),
            salesCount: Number(statsRow.salesCount),
          }
        : ZERO_CLIENT_STATS;

      if (existing.version !== input.expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Este cliente foi alterado por outra acao. Atualize antes de salvar.',
          stateMutated: false,
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toClientSummaryDto(existing, stats),
          },
        });
      }

      let nextArchivedAt = existing.archivedAt;
      if (input.archived === true) {
        nextArchivedAt = existing.archivedAt ?? now;
      } else if (input.archived === false) {
        nextArchivedAt = null;
      }

      const [updated] = await tx
        .update(clients)
        .set({
          name: input.name ?? existing.name,
          phone: input.phone === undefined ? existing.phone : input.phone,
          notes: input.notes === undefined ? existing.notes : input.notes,
          archivedAt: nextArchivedAt,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(and(eq(clients.id, clientId), eq(clients.userId, userId)))
        .returning();

      return {
        status: 200,
        body: { client: toClientSummaryDto(updated!, stats) },
      };
    },
  );
}

export async function deleteClient(
  db: Database,
  userId: string,
  clientId: string,
  idempotencyKey: string,
  expectedVersion: number,
  now = new Date(),
): Promise<IdempotentResult<DeleteClientResponse>> {
  return executeIdempotentTransaction<DeleteClientResponse>(
    db,
    {
      userId,
      idempotencyKey,
      operationType: DELETE_CLIENT_OPERATION,
      now,
    },
    async (tx) => {
      const rows = await tx
        .select()
        .from(clients)
        .where(and(eq(clients.id, clientId), eq(clients.userId, userId)))
        .for('update')
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError({
          code: 'VALIDATION_ERROR',
          message: 'Cliente nao encontrado. Nenhum registro foi alterado.',
          stateMutated: false,
          details: { fieldErrors: { clientId: ['Cliente nao encontrado.'] } },
        });
      }

      if (existing.version !== expectedVersion) {
        throw new AppError({
          code: 'VERSION_CONFLICT',
          message: 'Este cliente foi alterado por outra acao. Atualize antes de excluir.',
          stateMutated: false,
          details: {
            expectedVersion,
            currentVersion: existing.version,
            serverSnapshot: toClientSummaryDto(existing),
          },
        });
      }

      const [salesCountRow] = await tx
        .select({ count: sql<string>`COUNT(*)` })
        .from(sales)
        .where(and(eq(sales.userId, userId), eq(sales.clientId, clientId)));

      const hasSales = Number(salesCountRow?.count ?? 0) > 0;

      if (hasSales) {
        await tx
          .update(clients)
          .set({
            archivedAt: existing.archivedAt ?? now,
            version: existing.version + 1,
            updatedAt: now,
          })
          .where(and(eq(clients.id, clientId), eq(clients.userId, userId)));

        return {
          status: 200,
          body: {
            deletedId: clientId,
            archived: true,
          },
        };
      }

      await tx.delete(clients).where(and(eq(clients.id, clientId), eq(clients.userId, userId)));

      return {
        status: 200,
        body: {
          deletedId: clientId,
          archived: false,
        },
      };
    },
  );
}
