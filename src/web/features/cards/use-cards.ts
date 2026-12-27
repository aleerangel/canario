import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateCreditCardInput,
  CreateInvoicePaymentInput,
  UpdateCreditCardInput,
} from '@domain/contracts/cards';
import {
  createCard,
  deleteCard,
  fetchCardInvoices,
  fetchCards,
  fetchInvoiceDetail,
  payInvoice,
  updateCard,
  type CardInvoicesListResponse,
  type CardsListResponse,
  type InvoiceDetailResponse,
} from '@web/lib/api-client';
import { WALLET_QUERY_KEYS } from '@web/features/wallet/use-wallet';

export const CARDS_QUERY_KEYS = {
  all: ['cards'] as const,
  list: ['cards', 'list'] as const,
  invoices: (cardId: string, month?: string) =>
    ['cards', 'invoices', cardId, month ?? 'all'] as const,
  invoiceDetail: (invoiceId: string) => ['cards', 'invoice-detail', invoiceId] as const,
};

export function useCardsQuery(options?: { enabled?: boolean }) {
  return useQuery<CardsListResponse>({
    queryKey: CARDS_QUERY_KEYS.list,
    queryFn: () => fetchCards(),
    enabled: options?.enabled ?? true,
  });
}

export function useCardInvoicesQuery(
  cardId: string | null,
  month?: string,
  options?: { enabled?: boolean },
) {
  return useQuery<CardInvoicesListResponse>({
    queryKey: CARDS_QUERY_KEYS.invoices(cardId ?? '', month),
    queryFn: () => fetchCardInvoices(cardId!, month ? { month } : undefined),
    enabled: Boolean(cardId) && (options?.enabled ?? true),
  });
}

export function useInvoiceDetailQuery(
  invoiceId: string | null,
  options?: { enabled?: boolean },
) {
  return useQuery<InvoiceDetailResponse>({
    queryKey: CARDS_QUERY_KEYS.invoiceDetail(invoiceId ?? ''),
    queryFn: () => fetchInvoiceDetail(invoiceId!),
    enabled: Boolean(invoiceId) && (options?.enabled ?? true),
  });
}

function invalidateAfterCardChange(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: CARDS_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: WALLET_QUERY_KEYS.accounts });
  void queryClient.invalidateQueries({ queryKey: ['transactions'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

export function useCreateCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateCreditCardInput;
      idempotencyKey?: string;
    }) => createCard(input, { idempotencyKey }),
    onSuccess: () => invalidateAfterCardChange(queryClient),
  });
}

export function useUpdateCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      idempotencyKey,
    }: {
      id: string;
      input: UpdateCreditCardInput;
      idempotencyKey?: string;
    }) => updateCard(id, input, { idempotencyKey }),
    onSuccess: () => invalidateAfterCardChange(queryClient),
  });
}

export function useDeleteCardMutation() {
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
    }) => deleteCard(id, expectedVersion, { idempotencyKey }),
    onSuccess: () => invalidateAfterCardChange(queryClient),
  });
}

export function usePayInvoiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      invoiceId,
      input,
      idempotencyKey,
    }: {
      invoiceId: string;
      input: CreateInvoicePaymentInput;
      idempotencyKey?: string;
    }) => payInvoice(invoiceId, input, { idempotencyKey }),
    onSuccess: () => invalidateAfterCardChange(queryClient),
  });
}
