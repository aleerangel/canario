import { z } from 'zod';
import {
  CATALOG_ITEM_TYPES,
  SALE_PAYMENT_MODES,
  SALE_STATUSES,
} from '../commercial';
import { isoDateSchema, yearMonthSchema } from '../date';
import { nonNegativeCentsSchema, positiveCentsSchema } from '../money';

const queryBooleanSchema = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
  }
  return value;
}, z.boolean());

// ---- Catalogo (catalog_items) ----

export const catalogItemTypeSchema = z.enum(CATALOG_ITEM_TYPES);

export const catalogItemDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  itemType: catalogItemTypeSchema,
  defaultPriceCents: nonNegativeCentsSchema,
  active: z.boolean(),
  version: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const listCatalogItemsQuerySchema = z.object({
  includeInactive: queryBooleanSchema.optional().default(false),
  itemType: z.enum(['all', 'product', 'service']).optional().default('all'),
  q: z.string().trim().max(120).optional(),
});

export const createCatalogItemSchema = z.object({
  name: z.string().trim().min(1, 'Nome do item e obrigatorio.').max(120),
  itemType: catalogItemTypeSchema,
  defaultPriceCents: nonNegativeCentsSchema,
  active: z.boolean().optional().default(true),
});

export const updateCatalogItemSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    name: z.string().trim().min(1, 'Nome do item e obrigatorio.').max(120).optional(),
    itemType: catalogItemTypeSchema.optional(),
    defaultPriceCents: nonNegativeCentsSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.itemType !== undefined ||
      data.defaultPriceCents !== undefined ||
      data.active !== undefined,
    {
      message: 'Informe ao menos um campo para atualizar o item do catalogo.',
      path: ['name'],
    },
  );

export const catalogItemsResponseSchema = z.object({
  items: z.array(catalogItemDtoSchema),
});

export const catalogItemResponseSchema = z.object({
  item: catalogItemDtoSchema,
});

export const deleteCatalogItemResponseSchema = z.object({
  deletedId: z.string().uuid(),
  deactivated: z.boolean(),
});

// ---- Clientes (clients) ----

export const clientSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  notes: z.string().nullable(),
  archivedAt: z.string().datetime().nullable(),
  openFiadoCents: nonNegativeCentsSchema,
  overdueFiadoCents: nonNegativeCentsSchema,
  openFiadoCount: z.number().int().nonnegative(),
  totalReceivedCents: nonNegativeCentsSchema,
  salesCount: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const listClientsQuerySchema = z.object({
  includeArchived: queryBooleanSchema.optional().default(false),
  q: z.string().trim().max(120).optional(),
});

export const createClientSchema = z.object({
  name: z.string().trim().min(1, 'Nome do cliente e obrigatorio.').max(120),
  phone: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const updateClientSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    name: z.string().trim().min(1, 'Nome do cliente e obrigatorio.').max(120).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    archived: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.notes !== undefined ||
      data.archived !== undefined,
    {
      message: 'Informe ao menos um campo para atualizar o cliente.',
      path: ['name'],
    },
  );

export const clientsResponseSchema = z.object({
  clients: z.array(clientSummaryDtoSchema),
});

export const clientResponseSchema = z.object({
  client: clientSummaryDtoSchema,
});

export const deleteClientResponseSchema = z.object({
  deletedId: z.string().uuid(),
  archived: z.boolean(),
});

// ---- Vendas e Amortizacoes (sales, sale_items, sale_amortizations) ----

export const salePaymentModeSchema = z.enum(SALE_PAYMENT_MODES);
export const saleStatusSchema = z.enum(SALE_STATUSES);

export const saleItemInputSchema = z.object({
  catalogItemId: z.string().uuid().nullable().optional(),
  itemName: z.string().trim().min(1, 'Nome do item e obrigatorio.').max(120).optional(),
  itemType: catalogItemTypeSchema.optional(),
  quantity: z.number().int().positive('Quantidade deve ser maior que zero.'),
  unitPriceCents: nonNegativeCentsSchema.optional(),
});

export const saleItemDtoSchema = z.object({
  id: z.string().uuid(),
  catalogItemId: z.string().uuid().nullable(),
  itemNameSnapshot: z.string(),
  itemTypeSnapshot: catalogItemTypeSchema,
  quantity: z.number().int().positive(),
  unitPriceCents: nonNegativeCentsSchema,
  lineTotalCents: nonNegativeCentsSchema,
});

export const saleAmortizationDtoSchema = z.object({
  id: z.string().uuid(),
  saleId: z.string().uuid(),
  accountId: z.string().uuid(),
  accountName: z.string().nullable(),
  amountCents: positiveCentsSchema,
  paidDate: isoDateSchema,
  paidAt: z.string().datetime(),
  notes: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export const saleDtoSchema = z.object({
  id: z.string().uuid(),
  clientId: z.string().uuid(),
  clientName: z.string(),
  paymentMode: salePaymentModeSchema,
  status: saleStatusSchema,
  saleDate: isoDateSchema,
  dueDate: isoDateSchema.nullable(),
  totalAmountCents: positiveCentsSchema,
  paidAmountCents: nonNegativeCentsSchema,
  remainingAmountCents: nonNegativeCentsSchema,
  isOverdue: z.boolean(),
  accountId: z.string().uuid().nullable(),
  accountName: z.string().nullable(),
  categoryId: z.string().uuid().nullable(),
  notes: z.string().nullable(),
  items: z.array(saleItemDtoSchema),
  amortizations: z.array(saleAmortizationDtoSchema),
  version: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const listSalesQuerySchema = z.object({
  month: yearMonthSchema.optional(),
  status: z.enum(['all', 'open', 'paid', 'partially_paid', 'pending']).optional().default('all'),
  paymentMode: z.enum(['all', 'cash', 'credit_fiado']).optional().default('all'),
  clientId: z.string().uuid().optional(),
  q: z.string().trim().max(120).optional(),
});

export const createSaleSchema = z
  .object({
    clientId: z.string().uuid('Selecione um cliente valido.'),
    paymentMode: salePaymentModeSchema,
    saleDate: isoDateSchema,
    dueDate: isoDateSchema.nullable().optional(),
    accountId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    initialPaymentCents: nonNegativeCentsSchema.optional().default(0),
    notes: z.string().trim().max(500).nullable().optional(),
    items: z.array(saleItemInputSchema).min(1, 'Informe ao menos um item na venda.'),
  })
  .superRefine((data, ctx) => {
    if (data.paymentMode === 'cash') {
      if (!data.accountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['accountId'],
          message: 'Selecione a conta de recebimento para vendas a vista.',
        });
      }
    } else {
      if (!data.dueDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dueDate'],
          message: 'Informe a data de vencimento para vendas fiado.',
        });
      }
      if (data.initialPaymentCents > 0 && !data.accountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['accountId'],
          message: 'Selecione a conta de recebimento para o sinal inicial do fiado.',
        });
      }
    }
  });

export const updateSaleSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    clientId: z.string().uuid('Selecione um cliente valido.').optional(),
    saleDate: isoDateSchema.optional(),
    dueDate: isoDateSchema.nullable().optional(),
    accountId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    items: z.array(saleItemInputSchema).min(1, 'Informe ao menos um item na venda.').optional(),
  })
  .refine(
    (data) =>
      data.clientId !== undefined ||
      data.saleDate !== undefined ||
      data.dueDate !== undefined ||
      data.accountId !== undefined ||
      data.categoryId !== undefined ||
      data.notes !== undefined ||
      data.items !== undefined,
    {
      message: 'Informe ao menos um campo para atualizar a venda.',
      path: ['items'],
    },
  );

export const createSaleAmortizationSchema = z.object({
  accountId: z.string().uuid('Selecione uma conta valida para o recebimento.'),
  amountCents: positiveCentsSchema,
  paidDate: isoDateSchema,
  categoryId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const salesResponseSchema = z.object({
  sales: z.array(saleDtoSchema),
});

export const saleResponseSchema = z.object({
  sale: saleDtoSchema,
});

export const clientDetailResponseSchema = z.object({
  client: clientSummaryDtoSchema,
  sales: z.array(saleDtoSchema),
});

export const deleteSaleResponseSchema = z.object({
  deletedId: z.string().uuid(),
});

export const saleAmortizationResponseSchema = z.object({
  sale: saleDtoSchema,
  amortization: saleAmortizationDtoSchema,
});

export const deleteSaleAmortizationResponseSchema = z.object({
  deletedAmortizationId: z.string().uuid(),
  sale: saleDtoSchema,
});

// ---- Raio-X Comercial (BR-006, BR-013, REQ-013) ----

export const commercialOverviewQuerySchema = z.object({
  month: yearMonthSchema.optional(),
  evolutionMonths: z
    .preprocess((val) => (val === undefined ? 6 : Number(val)), z.union([z.literal(6), z.literal(12)]))
    .optional()
    .default(6),
});

export const commercialTopClientDtoSchema = z.object({
  clientId: z.string().uuid(),
  clientName: z.string(),
  receivedCents: nonNegativeCentsSchema,
  salesCount: z.number().int().nonnegative(),
  shareBps: z.number().int().nonnegative(),
});

export const commercialTopItemDtoSchema = z.object({
  catalogItemId: z.string().uuid().nullable(),
  name: z.string(),
  itemType: catalogItemTypeSchema,
  receivedCents: nonNegativeCentsSchema,
  quantitySold: z.number().int().nonnegative(),
  salesCount: z.number().int().nonnegative(),
  shareBps: z.number().int().nonnegative(),
});

export const commercialEvolutionPointDtoSchema = z.object({
  month: yearMonthSchema,
  revenueCents: nonNegativeCentsSchema,
  expensesCents: z.number().int(),
  netProfitCents: z.number().int(),
  salesCount: z.number().int().nonnegative(),
});

export const commercialOverviewResponseSchema = z.object({
  month: yearMonthSchema,
  previousMonth: yearMonthSchema,
  summary: z.object({
    revenueCents: nonNegativeCentsSchema,
    cashSalesRevenueCents: nonNegativeCentsSchema,
    amortizationsRevenueCents: nonNegativeCentsSchema,
    manualBusinessIncomeCents: nonNegativeCentsSchema,
    expensesCents: z.number().int(),
    netProfitCents: z.number().int(),
    commercialShareBps: z.number().int().nullable(),
    totalConsolidatedIncomeCents: nonNegativeCentsSchema,
    averageTicketCents: nonNegativeCentsSchema,
    salesCountWithReceipt: z.number().int().nonnegative(),
    comparisonVsPrevious: z.object({
      revenueChangeBps: z.number().int().nullable(),
      netProfitChangeBps: z.number().int().nullable(),
      salesCountChangeBps: z.number().int().nullable(),
    }),
  }),
  fiadoSummary: z.object({
    openTotalCents: nonNegativeCentsSchema,
    openCount: z.number().int().nonnegative(),
    overdueTotalCents: nonNegativeCentsSchema,
    overdueCount: z.number().int().nonnegative(),
    upcomingTotalCents: nonNegativeCentsSchema,
    upcomingCount: z.number().int().nonnegative(),
  }),
  topClients: z.array(commercialTopClientDtoSchema),
  topItems: z.array(commercialTopItemDtoSchema),
  evolution: z.array(commercialEvolutionPointDtoSchema),
});

export type CatalogItemDto = z.infer<typeof catalogItemDtoSchema>;
export type ListCatalogItemsQuery = z.infer<typeof listCatalogItemsQuerySchema>;
export type CreateCatalogItemInput = z.infer<typeof createCatalogItemSchema>;
export type UpdateCatalogItemInput = z.infer<typeof updateCatalogItemSchema>;
export type CatalogItemsResponse = z.infer<typeof catalogItemsResponseSchema>;
export type CatalogItemResponse = z.infer<typeof catalogItemResponseSchema>;
export type DeleteCatalogItemResponse = z.infer<typeof deleteCatalogItemResponseSchema>;

export type ClientSummaryDto = z.infer<typeof clientSummaryDtoSchema>;
export type ListClientsQuery = z.infer<typeof listClientsQuerySchema>;
export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
export type ClientsResponse = z.infer<typeof clientsResponseSchema>;
export type ClientResponse = z.infer<typeof clientResponseSchema>;
export type ClientDetailResponse = z.infer<typeof clientDetailResponseSchema>;
export type DeleteClientResponse = z.infer<typeof deleteClientResponseSchema>;

export type SaleItemInput = z.infer<typeof saleItemInputSchema>;
export type SaleItemDto = z.infer<typeof saleItemDtoSchema>;
export type SaleAmortizationDto = z.infer<typeof saleAmortizationDtoSchema>;
export type SaleDto = z.infer<typeof saleDtoSchema>;
export type ListSalesQuery = z.infer<typeof listSalesQuerySchema>;
export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type UpdateSaleInput = z.infer<typeof updateSaleSchema>;
export type CreateSaleAmortizationInput = z.infer<typeof createSaleAmortizationSchema>;
export type SalesResponse = z.infer<typeof salesResponseSchema>;
export type SaleResponse = z.infer<typeof saleResponseSchema>;
export type DeleteSaleResponse = z.infer<typeof deleteSaleResponseSchema>;
export type SaleAmortizationResponse = z.infer<typeof saleAmortizationResponseSchema>;
export type DeleteSaleAmortizationResponse = z.infer<typeof deleteSaleAmortizationResponseSchema>;

export type CommercialOverviewQuery = z.infer<typeof commercialOverviewQuerySchema>;
export type CommercialTopClientDto = z.infer<typeof commercialTopClientDtoSchema>;
export type CommercialTopItemDto = z.infer<typeof commercialTopItemDtoSchema>;
export type CommercialEvolutionPointDto = z.infer<typeof commercialEvolutionPointDtoSchema>;
export type CommercialOverviewResponse = z.infer<typeof commercialOverviewResponseSchema>;
