import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Database } from '../db/client';
import {
  accounts,
  creditCardInvoices,
  creditCards,
  invoicePayments,
  saleItems,
  sales,
  transactions,
} from '../db/schema/index';
import type {
  AccountReconciliationItem,
  CardReconciliationItem,
  MigrationPlan,
  ReconciliationReport,
} from './types';

type DbExecutor = Pick<Database, 'select' | 'execute'>;

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (
    result &&
    typeof result === 'object' &&
    'rows' in result &&
    Array.isArray((result as { rows: unknown[] }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

/**
 * Executa os 4 Portoes de Reconciliacao do CR-006 diretamente sobre a transacao SQL ativa,
 * antes do COMMIT. Qualquer violacao gera passed = false e aciona ROLLBACK automatico.
 */
export async function runReconciliationGates(
  executor: DbExecutor,
  targetUserId: string,
  plan: MigrationPlan,
): Promise<ReconciliationReport> {
  const violations: string[] = [];

  // =========================================================================
  // Portao 1 — Saldos por conta (BR-002): diff deve ser exatamente 0 centavos
  // =========================================================================
  const accountBalanceResult = await executor.execute(sql`
    SELECT
      a.id,
      a.role,
      a.initial_balance_cents,
      COALESCE(
        SUM(
          CASE
            WHEN t.direction = 'in' THEN t.amount_cents
            WHEN t.direction = 'out' THEN -t.amount_cents
            ELSE 0
          END
        ),
        0
      )::bigint AS paid_delta_cents
    FROM accounts a
    LEFT JOIN transactions t
      ON t.account_id = a.id
      AND t.user_id = a.user_id
      AND t.status = 'paid'
    WHERE a.user_id = ${targetUserId}::uuid
    GROUP BY a.id, a.role, a.initial_balance_cents
    ORDER BY a.id
  `);

  const actualByAccountId = new Map<
    string,
    { role: string; initialBalanceCents: number; actualBalanceCents: number }
  >();
  for (const row of extractRows<{
    id: string;
    role: string;
    initial_balance_cents: number | string;
    paid_delta_cents: number | string;
  }>(accountBalanceResult)) {
    const initial = Number(row.initial_balance_cents);
    const delta = Number(row.paid_delta_cents);
    actualByAccountId.set(row.id, {
      role: row.role,
      initialBalanceCents: initial,
      actualBalanceCents: initial + delta,
    });
  }

  const accountItems: AccountReconciliationItem[] = [];
  let totalExpectedPatrimonyCents = 0;
  let totalActualPatrimonyCents = 0;

  for (const plannedAcc of plan.accounts) {
    const actual = actualByAccountId.get(plannedAcc.id);
    const actualBalanceCents = actual?.actualBalanceCents ?? 0;
    const diffCents = actualBalanceCents - plannedAcc.expectedLegacyBalanceCents;
    totalExpectedPatrimonyCents += plannedAcc.expectedLegacyBalanceCents;
    totalActualPatrimonyCents += actualBalanceCents;

    accountItems.push({
      accountIdPrefix: plannedAcc.id.slice(0, 8),
      role: plannedAcc.role,
      initialBalanceCents: plannedAcc.initialBalanceCents,
      expectedLegacyBalanceCents: plannedAcc.expectedLegacyBalanceCents,
      actualBalanceCents,
      diffCents,
    });

    if (!actual) {
      violations.push(`Portao 1: conta ${plannedAcc.id.slice(0, 8)} nao encontrada apos carga.`);
    } else if (diffCents !== 0) {
      violations.push(
        `Portao 1: conta ${plannedAcc.id.slice(0, 8)} (${plannedAcc.role}) divergiu em ${diffCents} centavos (esperado=${plannedAcc.expectedLegacyBalanceCents}, atual=${actualBalanceCents}).`,
      );
    }
  }

  const totalDiffCents = totalActualPatrimonyCents - totalExpectedPatrimonyCents;
  const gate1Passed =
    totalDiffCents === 0 &&
    accountItems.every((a) => a.diffCents === 0) &&
    plan.accounts.every((a) => actualByAccountId.has(a.id));

  // =========================================================================
  // Portao 2 — Transferencias (BR-003): 2 pernas (1 out, 1 in), mesmo valor, contas distintas
  // =========================================================================
  const transferRows = await executor
    .select({
      id: transactions.id,
      transferGroupId: transactions.transferGroupId,
      direction: transactions.direction,
      amountCents: transactions.amountCents,
      accountId: transactions.accountId,
      categoryId: transactions.categoryId,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, targetUserId), eq(transactions.kind, 'transfer')));

  const transfersByGroup = new Map<string, typeof transferRows>();
  let orphanTransfersCount = 0;

  for (const row of transferRows) {
    if (!row.transferGroupId) {
      orphanTransfersCount += 1;
      violations.push(`Portao 2: transferencia ${row.id.slice(0, 8)} sem transfer_group_id.`);
      continue;
    }
    if (row.categoryId !== null) {
      violations.push(`Portao 2: transferencia ${row.id.slice(0, 8)} possui category_id nao nulo.`);
    }
    const list = transfersByGroup.get(row.transferGroupId) ?? [];
    list.push(row);
    transfersByGroup.set(row.transferGroupId, list);
  }

  for (const [groupId, legs] of transfersByGroup.entries()) {
    if (legs.length !== 2) {
      orphanTransfersCount += legs.length;
      violations.push(
        `Portao 2: grupo de transferencia ${groupId.slice(0, 8)} possui ${legs.length} pernas (esperado 2).`,
      );
      continue;
    }
    const outLeg = legs.find((l) => l.direction === 'out');
    const inLeg = legs.find((l) => l.direction === 'in');
    if (!outLeg || !inLeg) {
      orphanTransfersCount += legs.length;
      violations.push(
        `Portao 2: grupo de transferencia ${groupId.slice(0, 8)} nao possui 1 perna 'out' e 1 'in'.`,
      );
      continue;
    }
    if (outLeg.amountCents !== inLeg.amountCents) {
      violations.push(
        `Portao 2: grupo ${groupId.slice(0, 8)} possui valores divergentes (out=${outLeg.amountCents}, in=${inLeg.amountCents}).`,
      );
    }
    if (!outLeg.accountId || !inLeg.accountId || outLeg.accountId === inLeg.accountId) {
      violations.push(
        `Portao 2: grupo ${groupId.slice(0, 8)} nao conecta duas contas distintas.`,
      );
    }
  }

  const gate2Passed =
    orphanTransfersCount === 0 &&
    violations.every((v) => !v.startsWith('Portao 2:'));

  // =========================================================================
  // Portao 3 — Faturas e Cartoes (BR-008)
  // =========================================================================
  const cardItemsWithAccountRows = await executor
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, targetUserId),
        isNotNull(transactions.creditCardId),
        isNotNull(transactions.accountId),
      ),
    );
  const cardItemsWithAccountCount = cardItemsWithAccountRows.length;
  if (cardItemsWithAccountCount > 0) {
    violations.push(
      `Portao 3: ${cardItemsWithAccountCount} itens de cartao possuem account_id nao nulo.`,
    );
  }

  const invoiceAuditResult = await executor.execute(sql`
    WITH inv_items AS (
      SELECT
        t.invoice_id,
        COALESCE(
          SUM(
            CASE
              WHEN t.kind = 'expense' THEN t.amount_cents
              WHEN t.kind = 'refund' THEN -t.amount_cents
              ELSE 0
            END
          ),
          0
        )::bigint AS net_cents
      FROM transactions t
      WHERE t.user_id = ${targetUserId}::uuid
        AND t.invoice_id IS NOT NULL
        AND t.kind IN ('expense', 'refund')
      GROUP BY t.invoice_id
    ),
    inv_payments AS (
      SELECT
        ip.invoice_id,
        COALESCE(SUM(ip.amount_cents), 0)::bigint AS paid_cents
      FROM invoice_payments ip
      WHERE ip.user_id = ${targetUserId}::uuid
      GROUP BY ip.invoice_id
    )
    SELECT
      i.id AS invoice_id,
      i.credit_card_id,
      i.billing_month,
      i.status,
      GREATEST(0, COALESCE(it.net_cents, 0))::bigint AS net_cents,
      COALESCE(pm.paid_cents, 0)::bigint AS paid_cents,
      GREATEST(0, GREATEST(0, COALESCE(it.net_cents, 0)) - COALESCE(pm.paid_cents, 0))::bigint AS remaining_cents
    FROM credit_card_invoices i
    LEFT JOIN inv_items it ON it.invoice_id = i.id
    LEFT JOIN inv_payments pm ON pm.invoice_id = i.id
    WHERE i.user_id = ${targetUserId}::uuid
    ORDER BY i.credit_card_id, i.billing_month
  `);

  const cardRows = await executor
    .select({
      id: creditCards.id,
      limitCents: creditCards.limitCents,
    })
    .from(creditCards)
    .where(eq(creditCards.userId, targetUserId));

  const cardSummaryMap = new Map<string, CardReconciliationItem>();
  for (const card of cardRows) {
    cardSummaryMap.set(card.id, {
      cardIdPrefix: card.id.slice(0, 8),
      limitCents: card.limitCents,
      usedLimitCents: 0,
      invoicesPaid: 0,
      invoicesOpen: 0,
      invoicesClosed: 0,
      invoicesPartiallyPaid: 0,
    });
  }

  let paidInvoicesWithRemainingCount = 0;
  let unpaidInvoicesMarkedPaidCount = 0;

  for (const row of extractRows<{
    invoice_id: string;
    credit_card_id: string;
    billing_month: string;
    status: string;
    net_cents: number | string;
    paid_cents: number | string;
    remaining_cents: number | string;
  }>(invoiceAuditResult)) {
    const netCents = Number(row.net_cents);
    const remainingCents = Number(row.remaining_cents);
    const cardSummary = cardSummaryMap.get(row.credit_card_id);
    if (cardSummary) {
      cardSummary.usedLimitCents += remainingCents;
      if (row.status === 'paid') cardSummary.invoicesPaid += 1;
      else if (row.status === 'open') cardSummary.invoicesOpen += 1;
      else if (row.status === 'closed') cardSummary.invoicesClosed += 1;
      else if (row.status === 'partially_paid') cardSummary.invoicesPartiallyPaid += 1;
    }

    if (row.status === 'paid' && remainingCents !== 0) {
      paidInvoicesWithRemainingCount += 1;
      violations.push(
        `Portao 3: fatura ${row.invoice_id.slice(0, 8)} (${row.billing_month}) marcada como 'paid' com remaining=${remainingCents}.`,
      );
    }
    if (row.status !== 'paid' && netCents > 0 && remainingCents === 0) {
      unpaidInvoicesMarkedPaidCount += 1;
      violations.push(
        `Portao 3: fatura ${row.invoice_id.slice(0, 8)} (${row.billing_month}) quitada (remaining=0) mas com status='${row.status}'.`,
      );
    }
  }

  const gate3Passed =
    cardItemsWithAccountCount === 0 &&
    paidInvoicesWithRemainingCount === 0 &&
    unpaidInvoicesMarkedPaidCount === 0;

  // =========================================================================
  // Portao 4 — Comercial (BR-006/007): vendas pagas vs transacoes + sale_items
  // =========================================================================
  const salesSumResult = await executor
    .select({
      totalPaid: sql<string>`COALESCE(SUM(${sales.paidAmountCents}), 0)::bigint`,
    })
    .from(sales)
    .where(eq(sales.userId, targetUserId));
  const totalSalesPaidCents = Number(salesSumResult[0]?.totalPaid ?? 0);

  const saleTxSumResult = await executor
    .select({
      totalPaid: sql<string>`COALESCE(SUM(${transactions.amountCents}), 0)::bigint`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, targetUserId),
        eq(transactions.status, 'paid'),
        isNotNull(transactions.saleId),
      ),
    );
  const totalSaleTransactionsPaidCents = Number(saleTxSumResult[0]?.totalPaid ?? 0);

  if (totalSalesPaidCents !== totalSaleTransactionsPaidCents) {
    violations.push(
      `Portao 4: soma de sales.paid_amount_cents (${totalSalesPaidCents}) diverge da soma de transacoes pagas vinculadas a vendas (${totalSaleTransactionsPaidCents}).`,
    );
  }

  const mismatchedSaleItemsResult = await executor.execute(sql`
    SELECT
      s.id AS sale_id,
      s.total_amount_cents,
      COALESCE(SUM(si.line_total_cents), 0)::bigint AS items_total_cents
    FROM sales s
    INNER JOIN sale_items si ON si.sale_id = s.id AND si.user_id = s.user_id
    WHERE s.user_id = ${targetUserId}::uuid
    GROUP BY s.id, s.total_amount_cents
    HAVING s.total_amount_cents <> COALESCE(SUM(si.line_total_cents), 0)
  `);
  const mismatchedSales = extractRows<{
    sale_id: string;
    total_amount_cents: number | string;
    items_total_cents: number | string;
  }>(mismatchedSaleItemsResult);
  const salesWithMismatchedItemsCount = mismatchedSales.length;

  for (const row of mismatchedSales) {
    violations.push(
      `Portao 4: venda ${row.sale_id.slice(0, 8)} possui total=${row.total_amount_cents} divergente de SUM(sale_items)=${row.items_total_cents}.`,
    );
  }

  const gate4Passed =
    totalSalesPaidCents === totalSaleTransactionsPaidCents &&
    salesWithMismatchedItemsCount === 0;

  // Referencias nao utilizadas diretamente mas importadas para garantir acoplamento com schema
  void accounts;
  void creditCardInvoices;
  void invoicePayments;
  void saleItems;

  return {
    passed: gate1Passed && gate2Passed && gate3Passed && gate4Passed && violations.length === 0,
    violations,
    gate1Accounts: {
      passed: gate1Passed,
      totalExpectedPatrimonyCents,
      totalActualPatrimonyCents,
      totalDiffCents,
      accounts: accountItems,
    },
    gate2Transfers: {
      passed: gate2Passed,
      groupCount: transfersByGroup.size,
      legCount: transferRows.length,
      orphanCount: orphanTransfersCount,
    },
    gate3Cards: {
      passed: gate3Passed,
      cardItemsWithAccountCount,
      paidInvoicesWithRemainingCount,
      unpaidInvoicesMarkedPaidCount,
      cards: [...cardSummaryMap.values()],
    },
    gate4Commercial: {
      passed: gate4Passed,
      totalSalesPaidCents,
      totalSaleTransactionsPaidCents,
      salesWithMismatchedItemsCount,
    },
  };
}

function formatBrl(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, '0');
  return `${sign}R$ ${reais.toLocaleString('pt-BR')},${centavos}`;
}

/**
 * Formata o relatorio de reconciliacao em texto plano sem PII
 * (apenas prefixos de UUID, papeis, contagens e valores).
 */
export function formatReconciliationReport(report: ReconciliationReport): string {
  const lines: string[] = [
    '=== RELATORIO DE RECONCILIACAO ETL (CR-006) ===',
    `Status geral: ${report.passed ? 'APROVADO (0 violacoes)' : `REPROVADO (${report.violations.length} violacoes)`}`,
    '',
    `[Portao 1 - Saldos por Conta] ${report.gate1Accounts.passed ? 'OK' : 'FALHOU'}`,
    `  Patrimonio esperado: ${formatBrl(report.gate1Accounts.totalExpectedPatrimonyCents)} | Atual: ${formatBrl(report.gate1Accounts.totalActualPatrimonyCents)} | Divergencia: ${report.gate1Accounts.totalDiffCents} centavos`,
  ];

  for (const acc of report.gate1Accounts.accounts) {
    lines.push(
      `  - ${acc.accountIdPrefix}... (${acc.role}): inicial=${formatBrl(acc.initialBalanceCents)}, esperado=${formatBrl(acc.expectedLegacyBalanceCents)}, atual=${formatBrl(acc.actualBalanceCents)}, diff=${acc.diffCents}c`,
    );
  }

  lines.push(
    '',
    `[Portao 2 - Transferencias] ${report.gate2Transfers.passed ? 'OK' : 'FALHOU'}`,
    `  Grupos pareados: ${report.gate2Transfers.groupCount} | Pernas: ${report.gate2Transfers.legCount} | Orfas: ${report.gate2Transfers.orphanCount}`,
    '',
    `[Portao 3 - Cartoes e Faturas] ${report.gate3Cards.passed ? 'OK' : 'FALHOU'}`,
    `  Itens de cartao com account_id: ${report.gate3Cards.cardItemsWithAccountCount} | Faturas pagas c/ saldo: ${report.gate3Cards.paidInvoicesWithRemainingCount} | Quitadas c/ status incorreto: ${report.gate3Cards.unpaidInvoicesMarkedPaidCount}`,
  );

  for (const card of report.gate3Cards.cards) {
    lines.push(
      `  - ${card.cardIdPrefix}...: limite=${formatBrl(card.limitCents)}, usado=${formatBrl(card.usedLimitCents)}, faturas(paid=${card.invoicesPaid}, open=${card.invoicesOpen}, closed=${card.invoicesClosed}, partial=${card.invoicesPartiallyPaid})`,
    );
  }

  lines.push(
    '',
    `[Portao 4 - Comercial] ${report.gate4Commercial.passed ? 'OK' : 'FALHOU'}`,
    `  SUM(sales.paid_amount_cents): ${formatBrl(report.gate4Commercial.totalSalesPaidCents)} | SUM(txs comerciais pagas): ${formatBrl(report.gate4Commercial.totalSaleTransactionsPaidCents)} | Vendas c/ sale_items divergentes: ${report.gate4Commercial.salesWithMismatchedItemsCount}`,
  );

  if (report.violations.length > 0) {
    lines.push('', 'Violacoes detectadas:');
    for (const v of report.violations) {
      lines.push(`  * ${v}`);
    }
  }

  return lines.join('\n');
}

