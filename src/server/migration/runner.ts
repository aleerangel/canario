import { createDatabase, type Database } from '../db/client';
import {
  accounts,
  catalogItems,
  categories,
  clients,
  creditCardInvoices,
  creditCards,
  invoicePayments,
  notificationPreferences,
  recurrences,
  saleAmortizations,
  saleItems,
  sales,
  transactions,
  users,
} from '../db/schema/index';
import { readLegacyBackupDir } from './reader';
import { runReconciliationGates } from './reconcile';
import { buildMigrationPlan } from './transform';
import type {
  MigrationExecutionResult,
  MigrationPlan,
  PlannedTransaction,
  ReconciliationReport,
  RunLegacyMigrationOptions,
} from './types';

export class MigrationReconciliationError extends Error {
  readonly report: ReconciliationReport;

  constructor(report: ReconciliationReport) {
    super(
      `Reconciliacao ETL falhou (${report.violations.length} violacoes). Transacao revertida (ROLLBACK):\n- ${report.violations.join('\n- ')}`,
    );
    this.name = 'MigrationReconciliationError';
    this.report = report;
  }
}

class DryRunRollbackSentinel extends Error {
  readonly result: MigrationExecutionResult;

  constructor(result: MigrationExecutionResult) {
    super('DRY_RUN_ROLLBACK');
    this.name = 'DryRunRollbackSentinel';
    this.result = result;
  }
}

export function isLocalDatabaseUrl(databaseUrl: string): boolean {
  try {
    const parsed = new URL(databaseUrl);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function assertProductionSafety(
  databaseUrl: string,
  confirmProduction: boolean = false,
): void {
  if (!isLocalDatabaseUrl(databaseUrl) && !confirmProduction) {
    throw new Error(
      'DATABASE_URL nao aponta para localhost/127.0.0.1. Passe --confirm-production explicitamente para operar em banco remoto.',
    );
  }
}

function toTransactionInsertRow(targetUserId: string, item: PlannedTransaction) {
  return {
    id: item.id,
    userId: targetUserId,
    kind: item.kind,
    direction: item.direction,
    scope: item.scope,
    status: item.status,
    amountCents: item.amountCents,
    description: item.description,
    notes: item.notes,
    dueDate: item.dueDate,
    pessimisticDueDate: null,
    paidAt: item.paidAt,
    paidDate: item.paidDate,
    accountId: item.accountId,
    creditCardId: item.creditCardId,
    invoiceId: item.invoiceId,
    categoryId: item.categoryId,
    transferGroupId: item.transferGroupId,
    installmentGroupId: item.installmentGroupId,
    installmentNumber: item.installmentNumber,
    installmentTotal: item.installmentTotal,
    recurrenceId: item.recurrenceId,
    recurrenceOccurrenceDate: item.recurrenceOccurrenceDate,
    saleId: item.saleId,
    saleAmortizationId: item.saleAmortizationId,
    invoicePaymentId: item.invoicePaymentId,
    version: 1,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/**
 * Executa um MigrationPlan em uma unica transacao SQL ACID (BEGIN ... COMMIT ou ROLLBACK em dry-run).
 * Totalmente idempotente via ON CONFLICT DO UPDATE em todas as entidades.
 */
export async function executeMigrationPlan(
  db: Database,
  plan: MigrationPlan,
  options: { dryRun?: boolean } = {},
): Promise<MigrationExecutionResult> {
  const dryRun = Boolean(options.dryRun);

  try {
    return await db.transaction(async (tx) => {
      const now = new Date();

      // 1. users (lookup/upsert por email — nunca assume users.id == legacy_user_id)
      const [userRow] = await tx
        .insert(users)
        .values({
          email: plan.user.email,
          name: plan.user.name,
          businessModeEnabled: plan.user.businessModeEnabled,
          businessDisplayName: plan.user.businessDisplayName,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: {
            businessModeEnabled: plan.user.businessModeEnabled,
            businessDisplayName: plan.user.businessDisplayName,
            updatedAt: now,
          },
        })
        .returning({ id: users.id });

      const targetUserId = userRow!.id;

      // 1b. notification_preferences
      if (plan.notificationPreferences) {
        const pref = plan.notificationPreferences;
        await tx
          .insert(notificationPreferences)
          .values({
            userId: targetUserId,
            upcomingExpenseEnabled: pref.upcomingExpenseEnabled,
            upcomingExpenseDays: pref.upcomingExpenseDays,
            invoiceAlertsEnabled: pref.invoiceAlertsEnabled,
            invoiceDaysBefore: pref.invoiceDaysBefore,
            fiadoAlertsEnabled: pref.fiadoAlertsEnabled,
            fiadoDaysBefore: pref.fiadoDaysBefore,
            overdueIncomeEnabled: pref.overdueIncomeEnabled,
            pushEnabled: pref.pushEnabled,
            version: 1,
            updatedAt: pref.updatedAt,
          })
          .onConflictDoUpdate({
            target: notificationPreferences.userId,
            set: {
              upcomingExpenseEnabled: pref.upcomingExpenseEnabled,
              upcomingExpenseDays: pref.upcomingExpenseDays,
              invoiceAlertsEnabled: pref.invoiceAlertsEnabled,
              invoiceDaysBefore: pref.invoiceDaysBefore,
              fiadoAlertsEnabled: pref.fiadoAlertsEnabled,
              fiadoDaysBefore: pref.fiadoDaysBefore,
              overdueIncomeEnabled: pref.overdueIncomeEnabled,
              pushEnabled: pref.pushEnabled,
              updatedAt: pref.updatedAt,
            },
          });
      }

      // 2. accounts
      for (const acc of plan.accounts) {
        await tx
          .insert(accounts)
          .values({
            id: acc.id,
            userId: targetUserId,
            name: acc.name,
            role: acc.role,
            initialBalanceCents: acc.initialBalanceCents,
            cdiPercentBps: acc.cdiPercentBps,
            targetAmountCents: acc.targetAmountCents,
            version: 1,
            createdAt: acc.createdAt,
            updatedAt: acc.updatedAt,
          })
          .onConflictDoUpdate({
            target: accounts.id,
            set: {
              userId: targetUserId,
              name: acc.name,
              role: acc.role,
              initialBalanceCents: acc.initialBalanceCents,
              cdiPercentBps: acc.cdiPercentBps,
              targetAmountCents: acc.targetAmountCents,
              updatedAt: acc.updatedAt,
            },
          });
      }

      // 3. credit_cards
      for (const card of plan.creditCards) {
        await tx
          .insert(creditCards)
          .values({
            id: card.id,
            userId: targetUserId,
            name: card.name,
            limitCents: card.limitCents,
            closingDay: card.closingDay,
            dueDay: card.dueDay,
            defaultAccountId: card.defaultAccountId,
            version: 1,
            createdAt: card.createdAt,
            updatedAt: card.updatedAt,
          })
          .onConflictDoUpdate({
            target: creditCards.id,
            set: {
              userId: targetUserId,
              name: card.name,
              limitCents: card.limitCents,
              closingDay: card.closingDay,
              dueDay: card.dueDay,
              defaultAccountId: card.defaultAccountId,
              updatedAt: card.updatedAt,
            },
          });
      }

      // 4. credit_card_invoices
      for (const inv of plan.invoices) {
        await tx
          .insert(creditCardInvoices)
          .values({
            id: inv.id,
            userId: targetUserId,
            creditCardId: inv.creditCardId,
            billingMonth: inv.billingMonth,
            closingDate: inv.closingDate,
            dueDate: inv.dueDate,
            status: inv.status,
            version: 1,
            createdAt: inv.createdAt,
            updatedAt: inv.updatedAt,
          })
          .onConflictDoUpdate({
            target: creditCardInvoices.id,
            set: {
              userId: targetUserId,
              creditCardId: inv.creditCardId,
              billingMonth: inv.billingMonth,
              closingDate: inv.closingDate,
              dueDate: inv.dueDate,
              status: inv.status,
              updatedAt: inv.updatedAt,
            },
          });
      }

      // 5. categories
      for (const cat of plan.categories) {
        await tx
          .insert(categories)
          .values({
            id: cat.id,
            userId: targetUserId,
            name: cat.name,
            type: cat.type,
            scope: cat.scope,
            colorToken: cat.colorToken,
            icon: cat.icon,
            version: 1,
            createdAt: cat.createdAt,
            updatedAt: cat.updatedAt,
          })
          .onConflictDoUpdate({
            target: categories.id,
            set: {
              userId: targetUserId,
              name: cat.name,
              type: cat.type,
              scope: cat.scope,
              colorToken: cat.colorToken,
              icon: cat.icon,
              updatedAt: cat.updatedAt,
            },
          });
      }

      // 6. recurrences
      for (const rec of plan.recurrences) {
        await tx
          .insert(recurrences)
          .values({
            id: rec.id,
            userId: targetUserId,
            kind: rec.kind,
            scope: rec.scope,
            description: rec.description,
            amountCents: rec.amountCents,
            frequency: rec.frequency,
            expectedDay: rec.expectedDay,
            pessimisticDay: rec.pessimisticDay,
            startDate: rec.startDate,
            accountId: rec.accountId,
            creditCardId: rec.creditCardId,
            categoryId: rec.categoryId,
            active: rec.active,
            allocationRules: [],
            version: 1,
            createdAt: rec.createdAt,
            updatedAt: rec.updatedAt,
          })
          .onConflictDoUpdate({
            target: recurrences.id,
            set: {
              userId: targetUserId,
              kind: rec.kind,
              scope: rec.scope,
              description: rec.description,
              amountCents: rec.amountCents,
              frequency: rec.frequency,
              expectedDay: rec.expectedDay,
              pessimisticDay: rec.pessimisticDay,
              startDate: rec.startDate,
              accountId: rec.accountId,
              creditCardId: rec.creditCardId,
              categoryId: rec.categoryId,
              active: rec.active,
              updatedAt: rec.updatedAt,
            },
          });
      }

      // 7. catalog_items e clients
      for (const item of plan.catalogItems) {
        await tx
          .insert(catalogItems)
          .values({
            id: item.id,
            userId: targetUserId,
            name: item.name,
            itemType: item.itemType,
            defaultPriceCents: item.defaultPriceCents,
            active: item.active,
            version: 1,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          })
          .onConflictDoUpdate({
            target: catalogItems.id,
            set: {
              userId: targetUserId,
              name: item.name,
              itemType: item.itemType,
              defaultPriceCents: item.defaultPriceCents,
              active: item.active,
              updatedAt: item.updatedAt,
            },
          });
      }

      for (const client of plan.clients) {
        await tx
          .insert(clients)
          .values({
            id: client.id,
            userId: targetUserId,
            name: client.name,
            phone: client.phone,
            notes: client.notes,
            version: 1,
            createdAt: client.createdAt,
            updatedAt: client.updatedAt,
          })
          .onConflictDoUpdate({
            target: clients.id,
            set: {
              userId: targetUserId,
              name: client.name,
              phone: client.phone,
              notes: client.notes,
              updatedAt: client.updatedAt,
            },
          });
      }

      // 8. sales, sale_items e sale_amortizations
      for (const sale of plan.sales) {
        await tx
          .insert(sales)
          .values({
            id: sale.id,
            userId: targetUserId,
            clientId: sale.clientId,
            paymentMode: sale.paymentMode,
            status: sale.status,
            saleDate: sale.saleDate,
            dueDate: sale.dueDate,
            totalAmountCents: sale.totalAmountCents,
            paidAmountCents: sale.paidAmountCents,
            notes: sale.notes,
            version: 1,
            createdAt: sale.createdAt,
            updatedAt: sale.updatedAt,
          })
          .onConflictDoUpdate({
            target: sales.id,
            set: {
              userId: targetUserId,
              clientId: sale.clientId,
              paymentMode: sale.paymentMode,
              status: sale.status,
              saleDate: sale.saleDate,
              dueDate: sale.dueDate,
              totalAmountCents: sale.totalAmountCents,
              paidAmountCents: sale.paidAmountCents,
              notes: sale.notes,
              updatedAt: sale.updatedAt,
            },
          });
      }

      for (const item of plan.saleItems) {
        await tx
          .insert(saleItems)
          .values({
            id: item.id,
            userId: targetUserId,
            saleId: item.saleId,
            catalogItemId: item.catalogItemId,
            itemNameSnapshot: item.itemNameSnapshot,
            itemTypeSnapshot: item.itemTypeSnapshot,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents,
            lineTotalCents: item.lineTotalCents,
          })
          .onConflictDoUpdate({
            target: saleItems.id,
            set: {
              userId: targetUserId,
              saleId: item.saleId,
              catalogItemId: item.catalogItemId,
              itemNameSnapshot: item.itemNameSnapshot,
              itemTypeSnapshot: item.itemTypeSnapshot,
              quantity: item.quantity,
              unitPriceCents: item.unitPriceCents,
              lineTotalCents: item.lineTotalCents,
            },
          });
      }

      for (const amort of plan.saleAmortizations) {
        await tx
          .insert(saleAmortizations)
          .values({
            id: amort.id,
            userId: targetUserId,
            saleId: amort.saleId,
            accountId: amort.accountId,
            amountCents: amort.amountCents,
            paidDate: amort.paidDate,
            paidAt: amort.paidAt,
            notes: amort.notes,
            createdAt: amort.createdAt,
          })
          .onConflictDoUpdate({
            target: saleAmortizations.id,
            set: {
              userId: targetUserId,
              saleId: amort.saleId,
              accountId: amort.accountId,
              amountCents: amort.amountCents,
              paidDate: amort.paidDate,
              paidAt: amort.paidAt,
              notes: amort.notes,
            },
          });
      }

      // 9a. transactions de caixa (cashTx) de pagamento de fatura — antes de invoice_payments
      for (const cashTx of plan.cashTransactions) {
        const row = toTransactionInsertRow(targetUserId, cashTx);
        await tx
          .insert(transactions)
          .values(row)
          .onConflictDoUpdate({
            target: transactions.id,
            set: {
              userId: row.userId,
              kind: row.kind,
              direction: row.direction,
              scope: row.scope,
              status: row.status,
              amountCents: row.amountCents,
              description: row.description,
              notes: row.notes,
              dueDate: row.dueDate,
              paidAt: row.paidAt,
              paidDate: row.paidDate,
              accountId: row.accountId,
              creditCardId: row.creditCardId,
              invoiceId: row.invoiceId,
              categoryId: row.categoryId,
              updatedAt: row.updatedAt,
            },
          });
      }

      // 9b. invoice_payments — referenciam cashTx.id
      for (const payment of plan.invoicePayments) {
        await tx
          .insert(invoicePayments)
          .values({
            id: payment.id,
            userId: targetUserId,
            invoiceId: payment.invoiceId,
            accountId: payment.accountId,
            transactionId: payment.transactionId,
            paymentType: payment.paymentType,
            amountCents: payment.amountCents,
            paidDate: payment.paidDate,
            paidAt: payment.paidAt,
          })
          .onConflictDoUpdate({
            target: invoicePayments.id,
            set: {
              userId: targetUserId,
              invoiceId: payment.invoiceId,
              accountId: payment.accountId,
              transactionId: payment.transactionId,
              paymentType: payment.paymentType,
              amountCents: payment.amountCents,
              paidDate: payment.paidDate,
              paidAt: payment.paidAt,
            },
          });
      }

      // 9c. transactions legadas saneadas — podem referenciar invoice_payments.id, sales.id, etc.
      for (const legacyTx of plan.legacyTransactions) {
        const row = toTransactionInsertRow(targetUserId, legacyTx);
        await tx
          .insert(transactions)
          .values(row)
          .onConflictDoUpdate({
            target: transactions.id,
            set: {
              userId: row.userId,
              kind: row.kind,
              direction: row.direction,
              scope: row.scope,
              status: row.status,
              amountCents: row.amountCents,
              description: row.description,
              notes: row.notes,
              dueDate: row.dueDate,
              paidAt: row.paidAt,
              paidDate: row.paidDate,
              accountId: row.accountId,
              creditCardId: row.creditCardId,
              invoiceId: row.invoiceId,
              categoryId: row.categoryId,
              transferGroupId: row.transferGroupId,
              installmentGroupId: row.installmentGroupId,
              installmentNumber: row.installmentNumber,
              installmentTotal: row.installmentTotal,
              recurrenceId: row.recurrenceId,
              recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
              saleId: row.saleId,
              saleAmortizationId: row.saleAmortizationId,
              invoicePaymentId: row.invoicePaymentId,
              updatedAt: row.updatedAt,
            },
          });
      }

      // 10. Portoes automaticos de reconciliacao antes do COMMIT
      const reconciliation = await runReconciliationGates(tx, targetUserId, plan);
      if (!reconciliation.passed) {
        throw new MigrationReconciliationError(reconciliation);
      }

      const result: MigrationExecutionResult = {
        dryRun,
        committed: !dryRun,
        legacyUserIdPrefix: plan.user.legacyUserId.slice(0, 8),
        targetUserIdPrefix: targetUserId.slice(0, 8),
        discardedUsersCount: plan.discardedUsersCount,
        counts: {
          accounts: plan.accounts.length,
          creditCards: plan.creditCards.length,
          invoices: plan.invoices.length,
          invoicePayments: plan.invoicePayments.length,
          categories: plan.categories.length,
          recurrences: plan.recurrences.length,
          catalogItems: plan.catalogItems.length,
          clients: plan.clients.length,
          sales: plan.sales.length,
          saleItems: plan.saleItems.length,
          saleAmortizations: plan.saleAmortizations.length,
          transactions: plan.cashTransactions.length + plan.legacyTransactions.length,
        },
        reconciliation,
      };

      if (dryRun) {
        throw new DryRunRollbackSentinel(result);
      }

      return result;
    });
  } catch (error: unknown) {
    if (error instanceof DryRunRollbackSentinel) {
      return error.result;
    }
    throw error;
  }
}

export async function runLegacyMigration(
  options: RunLegacyMigrationOptions,
): Promise<MigrationExecutionResult> {
  assertProductionSafety(options.databaseUrl, options.confirmProduction);

  const backup = await readLegacyBackupDir(options.backupDir);
  const plan = buildMigrationPlan(backup, options.targetEmail, {
    legacyUserId: options.legacyUserId,
    defaultCardAccountId: options.defaultCardAccountId,
    referenceDate: options.referenceDate,
  });

  const conn = createDatabase(options.databaseUrl);
  try {
    return await executeMigrationPlan(conn.db, plan, { dryRun: options.dryRun });
  } finally {
    await conn.close();
  }
}
