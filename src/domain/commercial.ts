import { AppError } from './errors';
import { assertNonNegativeCents, assertPositiveCents } from './money';

export const CATALOG_ITEM_TYPES = ['product', 'service'] as const;
export type CatalogItemType = (typeof CATALOG_ITEM_TYPES)[number];

export const SALE_PAYMENT_MODES = ['cash', 'credit_fiado'] as const;
export type SalePaymentMode = (typeof SALE_PAYMENT_MODES)[number];

export const SALE_STATUSES = ['paid', 'partially_paid', 'pending'] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

export interface SaleLineCalculationInput {
  quantity: number;
  unitPriceCents: number;
}

export interface SaleItemAllocationInput {
  key: string;
  catalogItemId: string | null;
  name: string;
  itemType: CatalogItemType;
  quantity: number;
  lineTotalCents: number;
}

export interface SaleItemAllocatedAmount extends SaleItemAllocationInput {
  allocatedReceivedCents: number;
}

/**
 * Calcula o total de uma linha de venda em centavos inteiros (BR-001).
 */
export function calculateSaleLineTotalCents(quantity: number, unitPriceCents: number): number {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Quantidade do item deve ser um inteiro positivo.',
      stateMutated: false,
      details: { fieldErrors: { quantity: ['Quantidade deve ser maior que zero.'] } },
    });
  }

  assertNonNegativeCents(unitPriceCents, 'unitPriceCents');

  const total = quantity * unitPriceCents;
  if (!Number.isSafeInteger(total)) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Valor total do item excede o limite numerico seguro.',
      stateMutated: false,
    });
  }

  return total;
}

/**
 * Soma o total de uma venda a partir de seus itens (BR-001, DB-001).
 */
export function calculateSaleTotalCents(items: readonly SaleLineCalculationInput[]): number {
  if (items.length === 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'A venda deve conter pelo menos um item.',
      stateMutated: false,
      details: { fieldErrors: { items: ['Informe ao menos um item na venda.'] } },
    });
  }

  let total = 0;
  for (const item of items) {
    total += calculateSaleLineTotalCents(item.quantity, item.unitPriceCents);
  }

  assertPositiveCents(total, 'totalAmountCents');
  return total;
}

/**
 * Deriva o status canonico da venda a partir de total e valor ja pago (PRD-002).
 */
export function deriveSaleStatus(totalAmountCents: number, paidAmountCents: number): SaleStatus {
  assertPositiveCents(totalAmountCents, 'totalAmountCents');
  assertNonNegativeCents(paidAmountCents, 'paidAmountCents');

  if (paidAmountCents > totalAmountCents) {
    throw new AppError({
      code: 'SALE_TOTAL_BELOW_PAID',
      message:
        'O total da venda nao pode ser menor que o valor ja pago. Estorne as amortizacoes excedentes antes de reduzir a venda.',
      stateMutated: false,
      details: {
        totalAmountCents,
        paidAmountCents,
        excessPaidCents: paidAmountCents - totalAmountCents,
      },
    });
  }

  if (paidAmountCents === 0) {
    return 'pending';
  }

  if (paidAmountCents === totalAmountCents) {
    return 'paid';
  }

  return 'partially_paid';
}

/**
 * Calcula o saldo em aberto (fiado restante) de uma venda.
 */
export function calculateRemainingAmountCents(
  totalAmountCents: number,
  paidAmountCents: number,
): number {
  assertPositiveCents(totalAmountCents, 'totalAmountCents');
  assertNonNegativeCents(paidAmountCents, 'paidAmountCents');
  return Math.max(0, totalAmountCents - paidAmountCents);
}

/**
 * Trava canonica BR-007: impede reduzir o total de uma venda abaixo do valor ja amortizado.
 */
export function assertSaleTotalCoversPaid(
  newTotalAmountCents: number,
  paidAmountCents: number,
): void {
  assertPositiveCents(newTotalAmountCents, 'totalAmountCents');
  assertNonNegativeCents(paidAmountCents, 'paidAmountCents');

  if (newTotalAmountCents < paidAmountCents) {
    throw new AppError({
      code: 'SALE_TOTAL_BELOW_PAID',
      message:
        'O novo total da venda e menor que o valor ja amortizado. Estorne as amortizacoes excedentes antes de reduzir a venda. Nenhum registro foi alterado.',
      stateMutated: false,
      details: {
        newTotalAmountCents,
        paidAmountCents,
        excessPaidCents: paidAmountCents - newTotalAmountCents,
      },
    });
  }
}

/**
 * Valida que uma amortizacao nao ultrapasse o saldo restante da venda.
 */
export function assertAmortizationWithinRemaining(
  amountCents: number,
  remainingAmountCents: number,
): void {
  assertPositiveCents(amountCents, 'amountCents');
  assertNonNegativeCents(remainingAmountCents, 'remainingAmountCents');

  if (remainingAmountCents === 0) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Esta venda ja esta totalmente quitada. Nenhum registro foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          amountCents: ['A venda nao possui saldo em aberto para amortizar.'],
        },
      },
    });
  }

  if (amountCents > remainingAmountCents) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message:
        'O valor da amortizacao excede o saldo em aberto da venda. Nenhum registro foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          amountCents: ['Informe um valor menor ou igual ao saldo restante da venda.'],
        },
        amountCents,
        remainingAmountCents,
      },
    });
  }
}

/**
 * Determina se uma venda fiado esta vencida na data de referencia em America/Sao_Paulo.
 */
export function isFiadoOverdue(
  status: SaleStatus,
  dueDate: string | null,
  todayIsoDate: string,
): boolean {
  return status !== 'paid' && dueDate !== null && dueDate < todayIsoDate;
}

/**
 * Rateia proporcionalmente o valor recebido no caixa entre os itens de uma venda (BR-006),
 * usando metodo do maior resto para preservar 100% da soma em centavos inteiros.
 */
export function allocateReceivedAcrossSaleItems(
  receivedCents: number,
  items: readonly SaleItemAllocationInput[],
): SaleItemAllocatedAmount[] {
  assertNonNegativeCents(receivedCents, 'receivedCents');

  if (items.length === 0 || receivedCents === 0) {
    return items.map((item) => ({
      ...item,
      allocatedReceivedCents: 0,
    }));
  }

  const totalLineCents = items.reduce((acc, item) => acc + item.lineTotalCents, 0);
  if (totalLineCents <= 0) {
    return items.map((item) => ({
      ...item,
      allocatedReceivedCents: 0,
    }));
  }

  if (receivedCents === totalLineCents) {
    return items.map((item) => ({
      ...item,
      allocatedReceivedCents: item.lineTotalCents,
    }));
  }

  const shares = items.map((item, index) => {
    const numerator = receivedCents * item.lineTotalCents;
    const base = Math.floor(numerator / totalLineCents);
    const remainder = numerator % totalLineCents;
    return { index, base, remainder };
  });

  let allocatedSum = shares.reduce((acc, share) => acc + share.base, 0);
  const diff = receivedCents - allocatedSum;

  if (diff > 0) {
    const sortedByRemainder = [...shares].sort((a, b) => {
      if (b.remainder !== a.remainder) {
        return b.remainder - a.remainder;
      }
      return a.index - b.index;
    });

    for (let i = 0; i < diff; i += 1) {
      const target = sortedByRemainder[i];
      if (target) {
        target.base += 1;
        allocatedSum += 1;
      }
    }
  }

  return items.map((item, index) => ({
    ...item,
    allocatedReceivedCents: shares[index]!.base,
  }));
}

/**
 * Ticket Medio (BR-006): Faturamento de Vendas Recebido no Periodo / Quantidade de Vendas com Recebimento no Periodo.
 */
export function calculateAverageTicketCents(
  salesRevenueCents: number,
  salesCountWithReceipt: number,
): number {
  assertNonNegativeCents(salesRevenueCents, 'salesRevenueCents');
  if (!Number.isSafeInteger(salesCountWithReceipt) || salesCountWithReceipt <= 0) {
    return 0;
  }
  return Math.round(salesRevenueCents / salesCountWithReceipt);
}

/**
 * Participacao Comercial em basis points (BR-006): Faturamento Comercial / Total de Entradas Consolidadas.
 * Retorna null quando Total de Entradas Consolidadas = 0.
 */
export function calculateCommercialShareBps(
  commercialRevenueCents: number,
  totalConsolidatedIncomeCents: number,
): number | null {
  assertNonNegativeCents(commercialRevenueCents, 'commercialRevenueCents');
  assertNonNegativeCents(totalConsolidatedIncomeCents, 'totalConsolidatedIncomeCents');

  if (totalConsolidatedIncomeCents === 0) {
    return null;
  }

  return Math.round((commercialRevenueCents / totalConsolidatedIncomeCents) * 10_000);
}

/**
 * Comparativo percentual em basis points vs. periodo anterior (BR-013).
 * Retorna null quando o valor anterior e zero (sinalizando ausencia de base).
 */
export function calculatePeriodComparisonBps(
  currentValue: number,
  previousValue: number,
): number | null {
  if (!Number.isFinite(currentValue) || !Number.isFinite(previousValue)) {
    return null;
  }

  if (previousValue === 0) {
    return null;
  }

  return Math.round(((currentValue - previousValue) / Math.abs(previousValue)) * 10_000);
}
