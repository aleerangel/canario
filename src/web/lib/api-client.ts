import { hc, type InferResponseType } from 'hono/client';
import type { AppType } from '@server/app';
import { sanitizeReturnToPath } from '@domain/auth';
import type {
  CreateCreditCardInput,
  CreateInvoicePaymentInput,
  ListCardInvoicesQuery,
  UpdateCreditCardInput,
} from '@domain/contracts/cards';
import type {
  CategoriesResponse,
  CategoryResponse,
  CreateCategoryInput,
  DeleteCategoryResponse,
  UpdateCategoryInput,
} from '@domain/contracts/categories';
import type {
  CatalogItemResponse,
  CatalogItemsResponse,
  ClientDetailResponse,
  ClientResponse,
  ClientsResponse,
  CommercialOverviewResponse,
  CreateCatalogItemInput,
  CreateClientInput,
  CreateSaleAmortizationInput,
  CreateSaleInput,
  DeleteCatalogItemResponse,
  DeleteClientResponse,
  DeleteSaleAmortizationResponse,
  DeleteSaleResponse,
  SaleAmortizationResponse,
  SaleResponse,
  SalesResponse,
  UpdateCatalogItemInput,
  UpdateClientInput,
  UpdateSaleInput,
} from '@domain/contracts/commercial';
import type { DashboardScope } from '@domain/contracts/dashboard';
import {
  meResponseSchema,
  type MeResponse,
  type UpdatePreferencesInput,
} from '@domain/contracts/me';
import type {
  CreatePushSubscriptionInput,
  NotificationDto,
  NotificationPreferencesDto,
  NotificationsListResponseDto,
  PushSubscriptionDto,
  PushSubscriptionsListResponseDto,
  PushTestResponseDto,
  UpdateNotificationPreferencesInput,
} from '@domain/contracts/notifications';
import type { WrappedResponseDto } from '@domain/contracts/wrapped';
import type {
  AllocationSuggestionsQuery,
  ApplyAllocationsInput,
  ApplyAllocationsResponse,
  CreateBudgetInput,
  CreateRecurrenceInput,
  PlanningOverviewResponseDto,
  UpdateBudgetInput,
  UpdateRecurrenceInput,
} from '@domain/contracts/planning';
import type {
  BatchTransactionsInput,
  CreateTransactionInput,
  DeleteTransactionQuery,
  SettleTransactionInput,
  TransactionsSummaryDto,
  UpdateTransactionInput,
} from '@domain/contracts/transactions';
import type {
  CreateAccountInput,
  CreateReservationInput,
  CreateTransferInput,
  ReconcileAccountInput,
  RecordYieldInput,
  ReservationMutationResponse,
  UpdateAccountInput,
  UpdateReservationInput,
} from '@domain/contracts/wallet';
import {
  errorEnvelopeSchema,
  type ErrorCode,
  type ErrorEnvelope,
} from '@domain/errors';

export class ApiClientError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;
  public readonly stateMutated: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(options: {
    code: ErrorCode;
    httpStatus: number;
    message: string;
    stateMutated?: boolean;
    details?: Record<string, unknown>;
  }) {
    super(options.message);
    this.name = 'ApiClientError';
    this.code = options.code;
    this.httpStatus = options.httpStatus;
    this.stateMutated = options.stateMutated ?? false;
    this.details = options.details;
  }

  public get fieldErrors(): Record<string, string[]> {
    const raw = this.details?.fieldErrors;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
    const result: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (Array.isArray(value)) {
        result[key] = value.filter((item): item is string => typeof item === 'string');
      }
    }
    return result;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  // Fallback determinístico no formato UUID v4 para ambientes sem crypto.randomUUID
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost';
}

export function createRpcClient(customFetch?: typeof fetch) {
  const fetchImpl: typeof fetch = (input, init) => {
    const fn = customFetch ?? globalThis.fetch;
    return fn(input, {
      ...init,
      credentials: 'include',
    });
  };

  return hc<AppType>(getApiBaseUrl(), {
    fetch: fetchImpl,
  });
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  const status = response.status;
  let parsedEnvelope: ErrorEnvelope | null = null;

  try {
    const body: unknown = await response.json();
    const validation = errorEnvelopeSchema.safeParse(body);
    if (validation.success) {
      parsedEnvelope = validation.data;
    }
  } catch {
    // Corpo não-JSON cai no fallback seguro abaixo
  }

  if (parsedEnvelope) {
    return new ApiClientError({
      code: parsedEnvelope.error.code,
      httpStatus: status,
      message: parsedEnvelope.error.message,
      stateMutated: parsedEnvelope.error.stateMutated,
      details: parsedEnvelope.error.details,
    });
  }

  if (status === 401) {
    return new ApiClientError({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Sua sessão expirou. Entre novamente para continuar.',
      stateMutated: false,
    });
  }

  if (status === 403) {
    return new ApiClientError({
      code: 'FORBIDDEN_USER',
      httpStatus: 403,
      message: 'Esta conta Google não tem permissão para acessar o Canário.',
      stateMutated: false,
    });
  }

  return new ApiClientError({
    code: 'INTERNAL_ERROR',
    httpStatus: status,
    message: 'Não foi possível concluir a operação. Nenhum saldo foi alterado.',
    stateMutated: false,
  });
}

export async function fetchMe(customFetch?: typeof fetch): Promise<MeResponse> {
  const client = createRpcClient(customFetch);
  const response = await client.api.v1.me.$get();

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data: unknown = await response.json();
  return meResponseSchema.parse(data);
}

export async function updateMePreferences(
  input: UpdatePreferencesInput,
  options?: { idempotencyKey?: string; fetch?: typeof fetch },
): Promise<MeResponse> {
  const client = createRpcClient(options?.fetch);
  const idempotencyKey = options?.idempotencyKey ?? generateIdempotencyKey();

  const response = await client.api.v1.me.preferences.$patch(
    {
      json: input,
    },
    {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    },
  );

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data: unknown = await response.json();
  return meResponseSchema.parse(data);
}

export async function logoutSession(customFetch?: typeof fetch): Promise<void> {
  const client = createRpcClient(customFetch);
  const response = await client.api.v1.auth.logout.$post();

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export function getGoogleLoginUrl(returnTo?: string | null): string {
  const safePath = sanitizeReturnToPath(returnTo, '/painel');
  return `/api/v1/auth/google?returnTo=${encodeURIComponent(safePath)}`;
}

// ============================================================================
// Tipos inferidos via Hono RPC (AppType) — zero import runtime de src/server/**
// ============================================================================

type RpcClient = ReturnType<typeof createRpcClient>;

export type DashboardOverviewResponse = InferResponseType<
  RpcClient['api']['v1']['dashboard']['$get'],
  200
>;
export type WalletOverviewResponse = InferResponseType<RpcClient['api']['v1']['wallet']['$get'], 200>;
export type AccountsListResponse = InferResponseType<RpcClient['api']['v1']['accounts']['$get'], 200>;
export type AccountMutationResponse = InferResponseType<RpcClient['api']['v1']['accounts']['$post']>;
export type ReconcileAccountResponse = InferResponseType<
  RpcClient['api']['v1']['accounts'][':id']['reconcile']['$post']
>;
export type RecordYieldResponse = InferResponseType<
  RpcClient['api']['v1']['accounts'][':id']['yield']['$post']
>;
export type TransferMutationResponse = InferResponseType<
  RpcClient['api']['v1']['transfers']['$post']
>;
type RawTransactionsListResponse = InferResponseType<
  RpcClient['api']['v1']['transactions']['$get'],
  200
>;
export type TransactionsListResponse = Omit<
  RawTransactionsListResponse,
  'totalCount' | 'summary'
> & {
  totalCount?: number;
  summary?: TransactionsSummaryDto;
};
export type CreateTransactionResponse = InferResponseType<
  RpcClient['api']['v1']['transactions']['$post']
>;
export type UpdateTransactionResponse = InferResponseType<
  RpcClient['api']['v1']['transactions'][':id']['$patch']
>;
export type DeleteTransactionResponse = InferResponseType<
  RpcClient['api']['v1']['transactions'][':id']['$delete']
>;
export type SettleTransactionResponse = InferResponseType<
  RpcClient['api']['v1']['transactions'][':id']['settle']['$post']
>;
export type BatchTransactionsResponse = InferResponseType<
  RpcClient['api']['v1']['transactions']['batch']['$post']
>;
export type CardsListResponse = InferResponseType<RpcClient['api']['v1']['cards']['$get'], 200>;
export type CardMutationResponse = InferResponseType<RpcClient['api']['v1']['cards']['$post']>;
export type UpdateCardResponse = InferResponseType<
  RpcClient['api']['v1']['cards'][':id']['$patch']
>;
export type DeleteCardResponse = InferResponseType<
  RpcClient['api']['v1']['cards'][':id']['$delete']
>;
export type CardInvoicesListResponse = InferResponseType<
  RpcClient['api']['v1']['cards'][':id']['invoices']['$get'],
  200
>;
export type InvoiceDetailResponse = InferResponseType<
  RpcClient['api']['v1']['invoices'][':id']['$get'],
  200
>;
export type PayInvoiceResponse = InferResponseType<
  RpcClient['api']['v1']['invoices'][':id']['payments']['$post']
>;
export type BudgetMutationResponse = InferResponseType<
  RpcClient['api']['v1']['budgets']['$post']
>;
export type DeleteBudgetResponse = InferResponseType<
  RpcClient['api']['v1']['budgets'][':id']['$delete']
>;
export type RecurrenceMutationResponse = InferResponseType<
  RpcClient['api']['v1']['recurrences']['$post']
>;
export type DeleteRecurrenceResponse = InferResponseType<
  RpcClient['api']['v1']['recurrences'][':id']['$delete']
>;
export type RecurrenceAllocationSuggestionsResponse = InferResponseType<
  RpcClient['api']['v1']['recurrences'][':id']['allocation-suggestions']['$get'],
  200
>;

export interface MutationRequestOptions {
  idempotencyKey?: string;
  fetch?: typeof fetch;
}

async function rpcJsonRequest(
  url: URL,
  init: {
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    query?: Record<string, string>;
    json?: unknown;
    options?: MutationRequestOptions;
    customFetch?: typeof fetch;
  },
): Promise<Response> {
  const target = new URL(url.toString());
  if (init.query) {
    for (const [key, value] of Object.entries(init.query)) {
      target.searchParams.set(key, value);
    }
  }

  const headers: Record<string, string> = {};
  if (init.method !== 'GET') {
    headers['Idempotency-Key'] = init.options?.idempotencyKey ?? generateIdempotencyKey();
  }
  if (init.json !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const fetchImpl = init.options?.fetch ?? init.customFetch ?? globalThis.fetch;
  const response = await fetchImpl(target.toString(), {
    method: init.method,
    credentials: 'include',
    headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return response;
}

// ---- Categorias ----

export async function fetchCategories(
  query?: {
    scope?: 'all' | 'personal' | 'business';
    type?: 'all' | 'income' | 'expense' | 'both';
    includeArchived?: boolean;
  },
  customFetch?: typeof fetch,
): Promise<CategoriesResponse> {
  const client = createRpcClient(customFetch);
  const queryParams: Record<string, string> = {};
  if (query?.scope) queryParams.scope = query.scope;
  if (query?.type) queryParams.type = query.type;
  if (query?.includeArchived !== undefined) {
    queryParams.includeArchived = query.includeArchived ? 'true' : 'false';
  }

  const response = await rpcJsonRequest(client.api.v1.categories.$url(), {
    method: 'GET',
    query: queryParams,
    customFetch,
  });
  return (await response.json()) as CategoriesResponse;
}

export async function createCategory(
  input: CreateCategoryInput,
  options?: MutationRequestOptions,
): Promise<CategoryResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.categories.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as CategoryResponse;
}

export async function updateCategory(
  id: string,
  input: UpdateCategoryInput,
  options?: MutationRequestOptions,
): Promise<CategoryResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.categories[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as CategoryResponse;
}

export async function deleteCategory(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<DeleteCategoryResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.categories[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as DeleteCategoryResponse;
}

// ---- Planejamento, Orçamentos, Recorrências e Distribuição (MOD-005) ----

export interface FetchPlanningParams {
  month?: string;
  scope?: 'all' | 'personal' | 'business';
  includeArchivedCategories?: boolean;
  includeInactive?: boolean;
}

export async function fetchPlanningOverview(
  params: FetchPlanningParams = {},
  customFetch?: typeof fetch,
): Promise<PlanningOverviewResponseDto> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.month) query.month = params.month;
  if (params.scope) query.scope = params.scope;
  if (params.includeArchivedCategories !== undefined) {
    query.includeArchivedCategories = params.includeArchivedCategories ? 'true' : 'false';
  }
  if (params.includeInactive !== undefined) {
    query.includeInactive = params.includeInactive ? 'true' : 'false';
  }

  const response = await rpcJsonRequest(client.api.v1.planning.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as PlanningOverviewResponseDto;
}

export async function createBudget(
  input: CreateBudgetInput,
  options?: MutationRequestOptions,
): Promise<BudgetMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.budgets.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as BudgetMutationResponse;
}

export async function updateBudget(
  id: string,
  input: UpdateBudgetInput,
  options?: MutationRequestOptions,
): Promise<BudgetMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.budgets[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as BudgetMutationResponse;
}

export async function deleteBudget(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<DeleteBudgetResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.budgets[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as DeleteBudgetResponse;
}

export async function createRecurrence(
  input: CreateRecurrenceInput,
  options?: MutationRequestOptions,
): Promise<RecurrenceMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.recurrences.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as RecurrenceMutationResponse;
}

export async function updateRecurrence(
  id: string,
  input: UpdateRecurrenceInput,
  options?: MutationRequestOptions,
): Promise<RecurrenceMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.recurrences[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as RecurrenceMutationResponse;
}

export async function deleteRecurrence(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<DeleteRecurrenceResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.recurrences[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as DeleteRecurrenceResponse;
}

export async function fetchRecurrenceAllocationSuggestions(
  recurrenceId: string,
  query?: AllocationSuggestionsQuery,
  customFetch?: typeof fetch,
): Promise<RecurrenceAllocationSuggestionsResponse> {
  const client = createRpcClient(customFetch);
  const queryParams: Record<string, string> = {};
  if (query?.amountCents !== undefined) {
    queryParams.amountCents = String(query.amountCents);
  }
  if (query?.sourceAccountId) {
    queryParams.sourceAccountId = query.sourceAccountId;
  }

  const response = await rpcJsonRequest(
    client.api.v1.recurrences[':id']['allocation-suggestions'].$url({
      param: { id: recurrenceId },
    }),
    {
      method: 'GET',
      query: queryParams,
      customFetch,
    },
  );
  return (await response.json()) as RecurrenceAllocationSuggestionsResponse;
}

export async function applyRecurrenceAllocations(
  recurrenceId: string,
  input: ApplyAllocationsInput,
  options?: MutationRequestOptions,
): Promise<ApplyAllocationsResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.recurrences[':id']['apply-allocations'].$url({
      param: { id: recurrenceId },
    }),
    {
      method: 'POST',
      json: input,
      options,
    },
  );
  return (await response.json()) as ApplyAllocationsResponse;
}

// ---- Painel Principal e Motor Analítico (MOD-006) ----

export interface FetchDashboardParams {
  month?: string;
  scope?: DashboardScope;
  evolutionMonths?: 6 | 12;
}

export async function fetchDashboardOverview(
  params: FetchDashboardParams = {},
  customFetch?: typeof fetch,
): Promise<DashboardOverviewResponse> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.month) query.month = params.month;
  if (params.scope) query.scope = params.scope;
  if (params.evolutionMonths !== undefined) {
    query.evolutionMonths = String(params.evolutionMonths);
  }

  const response = await rpcJsonRequest(client.api.v1.dashboard.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as DashboardOverviewResponse;
}

// ---- Carteira, Contas, Caixinhas, Reservas e Transferências (MOD-003) ----

export async function fetchWalletOverview(
  evolutionMonths: 6 | 12 = 6,
  customFetch?: typeof fetch,
): Promise<WalletOverviewResponse> {
  const client = createRpcClient(customFetch);
  const response = await rpcJsonRequest(client.api.v1.wallet.$url(), {
    method: 'GET',
    query: { evolutionMonths: String(evolutionMonths) },
    customFetch,
  });
  return (await response.json()) as WalletOverviewResponse;
}

export async function fetchAccounts(customFetch?: typeof fetch): Promise<AccountsListResponse> {
  const client = createRpcClient(customFetch);
  const response = await client.api.v1.accounts.$get();
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as AccountsListResponse;
}

export async function createAccount(
  input: CreateAccountInput,
  options?: MutationRequestOptions,
): Promise<AccountMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.accounts.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as AccountMutationResponse;
}

export async function updateAccount(
  id: string,
  input: UpdateAccountInput,
  options?: MutationRequestOptions,
): Promise<AccountMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.accounts[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as AccountMutationResponse;
}

export async function deleteAccount(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<{ deleted?: boolean; archived?: boolean }> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.accounts[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as { deleted?: boolean; archived?: boolean };
}

export async function reconcileAccount(
  id: string,
  input: ReconcileAccountInput,
  options?: MutationRequestOptions,
): Promise<ReconcileAccountResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.accounts[':id'].reconcile.$url({ param: { id } }),
    {
      method: 'POST',
      json: input,
      options,
    },
  );
  return (await response.json()) as ReconcileAccountResponse;
}

export async function recordAccountYield(
  id: string,
  input: RecordYieldInput,
  options?: MutationRequestOptions,
): Promise<RecordYieldResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.accounts[':id'].yield.$url({ param: { id } }),
    {
      method: 'POST',
      json: input,
      options,
    },
  );
  return (await response.json()) as RecordYieldResponse;
}

export async function createTransfer(
  input: CreateTransferInput,
  options?: MutationRequestOptions,
): Promise<TransferMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.transfers.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as TransferMutationResponse;
}

export async function createReservation(
  input: CreateReservationInput,
  options?: MutationRequestOptions,
): Promise<ReservationMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.reservations.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as ReservationMutationResponse;
}

export async function updateReservation(
  id: string,
  input: UpdateReservationInput,
  options?: MutationRequestOptions,
): Promise<ReservationMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.reservations[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as ReservationMutationResponse;
}

export async function deleteReservation(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<{ deleted: true; pocketFreeBalanceCents?: number }> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.reservations[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as { deleted: true; pocketFreeBalanceCents?: number };
}

// ---- Extrato e Lançamentos (MOD-002) ----

export interface FetchTransactionsParams {
  month?: string;
  scope?: 'all' | 'personal' | 'business';
  status?: 'all' | 'pending' | 'paid';
  kind?: string;
  accountId?: string;
  creditCardId?: string;
  invoiceId?: string;
  categoryId?: string;
  q?: string;
  cursor?: string;
  limit?: number;
}

export async function fetchTransactions(
  params: FetchTransactionsParams = {},
  customFetch?: typeof fetch,
): Promise<TransactionsListResponse> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.month) query.month = params.month;
  if (params.scope && params.scope !== 'all') query.scope = params.scope;
  if (params.status && params.status !== 'all') query.status = params.status;
  if (params.kind) query.kind = params.kind;
  if (params.accountId) query.accountId = params.accountId;
  if (params.creditCardId) query.creditCardId = params.creditCardId;
  if (params.invoiceId) query.invoiceId = params.invoiceId;
  if (params.categoryId) query.categoryId = params.categoryId;
  if (params.q && params.q.trim().length > 0) query.q = params.q.trim();
  if (params.cursor) query.cursor = params.cursor;
  if (params.limit !== undefined) query.limit = String(params.limit);

  const response = await rpcJsonRequest(client.api.v1.transactions.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as TransactionsListResponse;
}

export async function createTransaction(
  input: CreateTransactionInput,
  options?: MutationRequestOptions,
): Promise<CreateTransactionResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.transactions.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as CreateTransactionResponse;
}

export async function updateTransaction(
  id: string,
  input: UpdateTransactionInput,
  options?: MutationRequestOptions,
): Promise<UpdateTransactionResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.transactions[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as UpdateTransactionResponse;
}

export async function deleteTransaction(
  id: string,
  query: DeleteTransactionQuery,
  options?: MutationRequestOptions,
): Promise<DeleteTransactionResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.transactions[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: {
        scope: query.scope,
        expectedVersion: String(query.expectedVersion),
      },
      options,
    },
  );
  return (await response.json()) as DeleteTransactionResponse;
}

export async function settleTransaction(
  id: string,
  input: SettleTransactionInput,
  options?: MutationRequestOptions,
): Promise<SettleTransactionResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.transactions[':id'].settle.$url({ param: { id } }),
    {
      method: 'POST',
      json: input,
      options,
    },
  );
  return (await response.json()) as SettleTransactionResponse;
}

export async function batchTransactions(
  input: BatchTransactionsInput,
  options?: MutationRequestOptions,
): Promise<BatchTransactionsResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.transactions.batch.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as BatchTransactionsResponse;
}

// ---- Cartões de Crédito, Faturas e Pagamentos (MOD-004) ----

export async function fetchCards(customFetch?: typeof fetch): Promise<CardsListResponse> {
  const client = createRpcClient(customFetch);
  const response = await rpcJsonRequest(client.api.v1.cards.$url(), {
    method: 'GET',
    customFetch,
  });
  return (await response.json()) as CardsListResponse;
}

export async function createCard(
  input: CreateCreditCardInput,
  options?: MutationRequestOptions,
): Promise<CardMutationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.cards.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as CardMutationResponse;
}

export async function updateCard(
  id: string,
  input: UpdateCreditCardInput,
  options?: MutationRequestOptions,
): Promise<UpdateCardResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.cards[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as UpdateCardResponse;
}

export async function deleteCard(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<DeleteCardResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.cards[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as DeleteCardResponse;
}

export async function fetchCardInvoices(
  cardId: string,
  query?: ListCardInvoicesQuery,
  customFetch?: typeof fetch,
): Promise<CardInvoicesListResponse> {
  const client = createRpcClient(customFetch);
  const queryParams: Record<string, string> = {};
  if (query?.month) {
    queryParams.month = query.month;
  }
  const response = await rpcJsonRequest(
    client.api.v1.cards[':id'].invoices.$url({ param: { id: cardId } }),
    {
      method: 'GET',
      query: queryParams,
      customFetch,
    },
  );
  return (await response.json()) as CardInvoicesListResponse;
}

export async function fetchInvoiceDetail(
  invoiceId: string,
  customFetch?: typeof fetch,
): Promise<InvoiceDetailResponse> {
  const client = createRpcClient(customFetch);
  const response = await rpcJsonRequest(
    client.api.v1.invoices[':id'].$url({ param: { id: invoiceId } }),
    {
      method: 'GET',
      customFetch,
    },
  );
  return (await response.json()) as InvoiceDetailResponse;
}

export async function payInvoice(
  invoiceId: string,
  input: CreateInvoicePaymentInput,
  options?: MutationRequestOptions,
): Promise<PayInvoiceResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.invoices[':id'].payments.$url({ param: { id: invoiceId } }),
    {
      method: 'POST',
      json: input,
      options,
    },
  );
  return (await response.json()) as PayInvoiceResponse;
}

// ---- Comercial Enxuto: Raio-X, Vendas, Fiados, Clientes e Catálogo (MOD-007) ----

export interface FetchCommercialOverviewParams {
  month?: string;
  evolutionMonths?: 6 | 12;
}

export async function fetchCommercialOverview(
  params: FetchCommercialOverviewParams = {},
  customFetch?: typeof fetch,
): Promise<CommercialOverviewResponse> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.month) query.month = params.month;
  if (params.evolutionMonths !== undefined) {
    query.evolutionMonths = String(params.evolutionMonths);
  }

  const response = await rpcJsonRequest(client.api.v1.commercial.overview.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as CommercialOverviewResponse;
}

export interface FetchCatalogItemsParams {
  includeInactive?: boolean;
  itemType?: 'all' | 'product' | 'service';
  q?: string;
}

export async function fetchCatalogItems(
  params: FetchCatalogItemsParams = {},
  customFetch?: typeof fetch,
): Promise<CatalogItemsResponse> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.includeInactive !== undefined) {
    query.includeInactive = params.includeInactive ? 'true' : 'false';
  }
  if (params.itemType && params.itemType !== 'all') {
    query.itemType = params.itemType;
  }
  if (params.q && params.q.trim().length > 0) {
    query.q = params.q.trim();
  }

  const response = await rpcJsonRequest(client.api.v1.commercial.catalog.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as CatalogItemsResponse;
}

export async function createCatalogItem(
  input: CreateCatalogItemInput,
  options?: MutationRequestOptions,
): Promise<CatalogItemResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.commercial.catalog.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as CatalogItemResponse;
}

export async function updateCatalogItem(
  id: string,
  input: UpdateCatalogItemInput,
  options?: MutationRequestOptions,
): Promise<CatalogItemResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.catalog[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as CatalogItemResponse;
}

export async function deleteCatalogItem(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<DeleteCatalogItemResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.catalog[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as DeleteCatalogItemResponse;
}

export interface FetchClientsParams {
  includeArchived?: boolean;
  q?: string;
}

export async function fetchClients(
  params: FetchClientsParams = {},
  customFetch?: typeof fetch,
): Promise<ClientsResponse> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.includeArchived !== undefined) {
    query.includeArchived = params.includeArchived ? 'true' : 'false';
  }
  if (params.q && params.q.trim().length > 0) {
    query.q = params.q.trim();
  }

  const response = await rpcJsonRequest(client.api.v1.commercial.clients.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as ClientsResponse;
}

export async function fetchClientDetail(
  id: string,
  customFetch?: typeof fetch,
): Promise<ClientDetailResponse> {
  const client = createRpcClient(customFetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.clients[':id'].$url({ param: { id } }),
    {
      method: 'GET',
      customFetch,
    },
  );
  return (await response.json()) as ClientDetailResponse;
}

export async function createClient(
  input: CreateClientInput,
  options?: MutationRequestOptions,
): Promise<ClientResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.commercial.clients.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as ClientResponse;
}

export async function updateClient(
  id: string,
  input: UpdateClientInput,
  options?: MutationRequestOptions,
): Promise<ClientResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.clients[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as ClientResponse;
}

export async function deleteClient(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<DeleteClientResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.clients[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as DeleteClientResponse;
}

export interface FetchSalesParams {
  month?: string;
  status?: 'all' | 'open' | 'paid' | 'partially_paid' | 'pending';
  paymentMode?: 'all' | 'cash' | 'credit_fiado';
  clientId?: string;
  q?: string;
}

export async function fetchSales(
  params: FetchSalesParams = {},
  customFetch?: typeof fetch,
): Promise<SalesResponse> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.month) query.month = params.month;
  if (params.status && params.status !== 'all') query.status = params.status;
  if (params.paymentMode && params.paymentMode !== 'all') {
    query.paymentMode = params.paymentMode;
  }
  if (params.clientId) query.clientId = params.clientId;
  if (params.q && params.q.trim().length > 0) query.q = params.q.trim();

  const response = await rpcJsonRequest(client.api.v1.commercial.sales.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as SalesResponse;
}

export async function fetchSaleDetail(
  id: string,
  customFetch?: typeof fetch,
): Promise<SaleResponse> {
  const client = createRpcClient(customFetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.sales[':id'].$url({ param: { id } }),
    {
      method: 'GET',
      customFetch,
    },
  );
  return (await response.json()) as SaleResponse;
}

export async function createSale(
  input: CreateSaleInput,
  options?: MutationRequestOptions,
): Promise<SaleResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.commercial.sales.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as SaleResponse;
}

export async function updateSale(
  id: string,
  input: UpdateSaleInput,
  options?: MutationRequestOptions,
): Promise<SaleResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.sales[':id'].$url({ param: { id } }),
    {
      method: 'PATCH',
      json: input,
      options,
    },
  );
  return (await response.json()) as SaleResponse;
}

export async function deleteSale(
  id: string,
  expectedVersion: number,
  options?: MutationRequestOptions,
): Promise<DeleteSaleResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.sales[':id'].$url({ param: { id } }),
    {
      method: 'DELETE',
      query: { expectedVersion: String(expectedVersion) },
      options,
    },
  );
  return (await response.json()) as DeleteSaleResponse;
}

export async function createSaleAmortization(
  saleId: string,
  input: CreateSaleAmortizationInput,
  options?: MutationRequestOptions,
): Promise<SaleAmortizationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.sales[':id'].amortizations.$url({ param: { id: saleId } }),
    {
      method: 'POST',
      json: input,
      options,
    },
  );
  return (await response.json()) as SaleAmortizationResponse;
}

export async function deleteSaleAmortization(
  saleId: string,
  amortizationId: string,
  options?: MutationRequestOptions,
): Promise<DeleteSaleAmortizationResponse> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.commercial.sales[':id'].amortizations[':amortizationId'].$url({
      param: { id: saleId, amortizationId },
    }),
    {
      method: 'DELETE',
      options,
    },
  );
  return (await response.json()) as DeleteSaleAmortizationResponse;
}

// ---- Retrospectiva Mensal Wrapped (REQ-013) ----

export async function fetchWrapped(
  month?: string,
  customFetch?: typeof fetch,
): Promise<WrappedResponseDto> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (month) {
    query.month = month;
  }

  const response = await rpcJsonRequest(client.api.v1.wrapped.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as WrappedResponseDto;
}

// ---- Central de Notificações e Web Push (MOD-008 / REQ-014) ----

export interface FetchNotificationsParams {
  unreadOnly?: boolean;
  limit?: number;
}

export async function fetchNotifications(
  params: FetchNotificationsParams = {},
  customFetch?: typeof fetch,
): Promise<NotificationsListResponseDto> {
  const client = createRpcClient(customFetch);
  const query: Record<string, string> = {};
  if (params.unreadOnly !== undefined) {
    query.unreadOnly = params.unreadOnly ? 'true' : 'false';
  }
  if (params.limit !== undefined) {
    query.limit = String(params.limit);
  }

  const response = await rpcJsonRequest(client.api.v1.notifications.$url(), {
    method: 'GET',
    query,
    customFetch,
  });
  return (await response.json()) as NotificationsListResponseDto;
}

export async function fetchUnreadNotificationsCount(
  customFetch?: typeof fetch,
): Promise<{ unreadCount: number }> {
  const client = createRpcClient(customFetch);
  const response = await rpcJsonRequest(
    client.api.v1.notifications['unread-count'].$url(),
    {
      method: 'GET',
      customFetch,
    },
  );
  return (await response.json()) as { unreadCount: number };
}

export async function markNotificationRead(
  id: string,
  options?: MutationRequestOptions,
): Promise<{ notification: NotificationDto; unreadCount: number }> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.notifications[':id'].read.$url({ param: { id } }),
    {
      method: 'PATCH',
      options,
    },
  );
  return (await response.json()) as { notification: NotificationDto; unreadCount: number };
}

export async function markAllNotificationsRead(
  options?: MutationRequestOptions,
): Promise<{ markedCount: number; unreadCount: number }> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.notifications['read-all'].$url(),
    {
      method: 'POST',
      options,
    },
  );
  return (await response.json()) as { markedCount: number; unreadCount: number };
}

export async function updateNotificationPreferences(
  input: UpdateNotificationPreferencesInput,
  options?: MutationRequestOptions,
): Promise<{ preferences: NotificationPreferencesDto }> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(
    client.api.v1.notifications.preferences.$url(),
    {
      method: 'PUT',
      json: input,
      options,
    },
  );
  return (await response.json()) as { preferences: NotificationPreferencesDto };
}

export async function fetchPushSubscriptions(
  customFetch?: typeof fetch,
): Promise<PushSubscriptionsListResponseDto> {
  const client = createRpcClient(customFetch);
  const response = await rpcJsonRequest(client.api.v1.push.subscriptions.$url(), {
    method: 'GET',
    customFetch,
  });
  return (await response.json()) as PushSubscriptionsListResponseDto;
}

export async function createPushSubscription(
  input: CreatePushSubscriptionInput,
  options?: MutationRequestOptions,
): Promise<{ subscription: PushSubscriptionDto }> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.push.subscriptions.$url(), {
    method: 'POST',
    json: input,
    options,
  });
  return (await response.json()) as { subscription: PushSubscriptionDto };
}

export async function deletePushSubscriptionByEndpoint(
  endpoint: string,
  options?: MutationRequestOptions,
): Promise<{ deleted: boolean }> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.push.subscriptions.$url(), {
    method: 'DELETE',
    query: { endpoint },
    options,
  });
  return (await response.json()) as { deleted: boolean };
}

export async function sendTestPush(
  options?: MutationRequestOptions,
): Promise<PushTestResponseDto> {
  const client = createRpcClient(options?.fetch);
  const response = await rpcJsonRequest(client.api.v1.push.test.$url(), {
    method: 'POST',
    options,
  });
  return (await response.json()) as PushTestResponseDto;
}
