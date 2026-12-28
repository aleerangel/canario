import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CatalogItemsResponse,
  ClientDetailResponse,
  ClientsResponse,
  CommercialOverviewResponse,
  CreateCatalogItemInput,
  CreateClientInput,
  CreateSaleAmortizationInput,
  CreateSaleInput,
  SaleResponse,
  SalesResponse,
  UpdateCatalogItemInput,
  UpdateClientInput,
  UpdateSaleInput,
} from '@domain/contracts/commercial';
import {
  createCatalogItem,
  createClient,
  createSale,
  createSaleAmortization,
  deleteCatalogItem,
  deleteClient,
  deleteSale,
  deleteSaleAmortization,
  fetchCatalogItems,
  fetchClientDetail,
  fetchClients,
  fetchCommercialOverview,
  fetchSaleDetail,
  fetchSales,
  updateCatalogItem,
  updateClient,
  updateSale,
  type FetchCatalogItemsParams,
  type FetchClientsParams,
  type FetchCommercialOverviewParams,
  type FetchSalesParams,
} from '@web/lib/api-client';
import { WALLET_QUERY_KEYS } from '@web/features/wallet/use-wallet';

export const COMMERCIAL_QUERY_KEYS = {
  all: ['commercial'] as const,
  overview: (params: FetchCommercialOverviewParams) =>
    ['commercial', 'overview', params] as const,
  sales: (params: FetchSalesParams) => ['commercial', 'sales', params] as const,
  saleDetail: (id: string) => ['commercial', 'sales', id] as const,
  clients: (params: FetchClientsParams) => ['commercial', 'clients', params] as const,
  clientDetail: (id: string) => ['commercial', 'clients', id] as const,
  catalog: (params: FetchCatalogItemsParams) =>
    ['commercial', 'catalog', params] as const,
};

function invalidateCommercialAndFinancialQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  void queryClient.invalidateQueries({ queryKey: COMMERCIAL_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: ['transactions'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.accounts });
  void queryClient.invalidateQueries({ queryKey: ['planning'] });
}

export function useCommercialOverviewQuery(
  params: FetchCommercialOverviewParams,
  options?: { enabled?: boolean },
) {
  return useQuery<CommercialOverviewResponse>({
    queryKey: COMMERCIAL_QUERY_KEYS.overview(params),
    queryFn: () => fetchCommercialOverview(params),
    enabled: options?.enabled ?? true,
  });
}

export function useSalesQuery(
  params: FetchSalesParams = {},
  options?: { enabled?: boolean },
) {
  return useQuery<SalesResponse>({
    queryKey: COMMERCIAL_QUERY_KEYS.sales(params),
    queryFn: () => fetchSales(params),
    enabled: options?.enabled ?? true,
  });
}

export function useSaleDetailQuery(
  id: string | null,
  options?: { enabled?: boolean },
) {
  return useQuery<SaleResponse>({
    queryKey: COMMERCIAL_QUERY_KEYS.saleDetail(id ?? ''),
    queryFn: () => fetchSaleDetail(id!),
    enabled: Boolean(id) && (options?.enabled ?? true),
  });
}

export function useClientsQuery(
  params: FetchClientsParams = {},
  options?: { enabled?: boolean },
) {
  return useQuery<ClientsResponse>({
    queryKey: COMMERCIAL_QUERY_KEYS.clients(params),
    queryFn: () => fetchClients(params),
    enabled: options?.enabled ?? true,
  });
}

export function useClientDetailQuery(
  id: string | null,
  options?: { enabled?: boolean },
) {
  return useQuery<ClientDetailResponse>({
    queryKey: COMMERCIAL_QUERY_KEYS.clientDetail(id ?? ''),
    queryFn: () => fetchClientDetail(id!),
    enabled: Boolean(id) && (options?.enabled ?? true),
  });
}

export function useCatalogItemsQuery(
  params: FetchCatalogItemsParams = {},
  options?: { enabled?: boolean },
) {
  return useQuery<CatalogItemsResponse>({
    queryKey: COMMERCIAL_QUERY_KEYS.catalog(params),
    queryFn: () => fetchCatalogItems(params),
    enabled: options?.enabled ?? true,
  });
}

// ---- Mutações de Catálogo ----

export function useCreateCatalogItemMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateCatalogItemInput;
      idempotencyKey?: string;
    }) => createCatalogItem(input, { idempotencyKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMMERCIAL_QUERY_KEYS.all });
    },
  });
}

export function useUpdateCatalogItemMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateCatalogItemInput;
      idempotencyKey?: string;
    }) => updateCatalogItem(id, input, { idempotencyKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMMERCIAL_QUERY_KEYS.all });
    },
  });
}

export function useDeleteCatalogItemMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      expectedVersion,
      idempotencyKey,
    }: {
      id: string;
      expectedVersion: number;
      idempotencyKey?: string;
    }) => deleteCatalogItem(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMMERCIAL_QUERY_KEYS.all });
    },
  });
}

// ---- Mutações de Clientes ----

export function useCreateClientMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateClientInput;
      idempotencyKey?: string;
    }) => createClient(input, { idempotencyKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMMERCIAL_QUERY_KEYS.all });
    },
  });
}

export function useUpdateClientMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateClientInput;
      idempotencyKey?: string;
    }) => updateClient(id, input, { idempotencyKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMMERCIAL_QUERY_KEYS.all });
    },
  });
}

export function useDeleteClientMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      expectedVersion,
      idempotencyKey,
    }: {
      id: string;
      expectedVersion: number;
      idempotencyKey?: string;
    }) => deleteClient(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMMERCIAL_QUERY_KEYS.all });
    },
  });
}

// ---- Mutações de Vendas e Amortizações ----

export function useCreateSaleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateSaleInput;
      idempotencyKey?: string;
    }) => createSale(input, { idempotencyKey }),
    onSuccess: () => invalidateCommercialAndFinancialQueries(queryClient),
  });
}

export function useUpdateSaleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateSaleInput;
      idempotencyKey?: string;
    }) => updateSale(id, input, { idempotencyKey }),
    onSuccess: () => invalidateCommercialAndFinancialQueries(queryClient),
  });
}

export function useDeleteSaleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      expectedVersion,
      idempotencyKey,
    }: {
      id: string;
      expectedVersion: number;
      idempotencyKey?: string;
    }) => deleteSale(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => invalidateCommercialAndFinancialQueries(queryClient),
  });
}

export function useCreateSaleAmortizationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      saleId,
      input,
      idempotencyKey,
    }: {
      saleId: string;
      input: CreateSaleAmortizationInput;
      idempotencyKey?: string;
    }) => createSaleAmortization(saleId, input, { idempotencyKey }),
    onSuccess: () => invalidateCommercialAndFinancialQueries(queryClient),
  });
}

export function useDeleteSaleAmortizationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      saleId,
      amortizationId,
      idempotencyKey,
    }: {
      saleId: string;
      amortizationId: string;
      idempotencyKey?: string;
    }) => deleteSaleAmortization(saleId, amortizationId, { idempotencyKey }),
    onSuccess: () => invalidateCommercialAndFinancialQueries(queryClient),
  });
}
