import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseConnection } from '../../src/server/db/client';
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
} from '../../src/server/db/schema/index';
import {
  assertProductionSafety,
  buildMigrationPlan,
  executeMigrationPlan,
  formatReconciliationReport,
  runLegacyMigration,
  type LegacyBackupData,
} from '../../src/server/migration/index';
import {
  acquireIntegrationDbLock,
  INTEGRATION_DATABASE_URL,
  resetDatabase,
} from './helpers/db-harness';

// UUIDs 100% sinteticos/anonimizados (zero PII)
const TITULAR_LEGACY_ID = '10000000-0000-4000-8000-000000000001';
const OTHER_USER_LEGACY_ID = '10000000-0000-4000-8000-000000000002';
const TITULAR_EMAIL = 'titular-sintetico@canario.test';
const OTHER_EMAIL = 'outro-usuario@canario.test';

const ACC_OPERATIONAL_ID = '20000000-0000-4000-8000-000000000001';
const ACC_BILLS_ID = '20000000-0000-4000-8000-000000000002';
const ACC_GOAL_ID = '20000000-0000-4000-8000-000000000003';
const ACC_RESERVE_ID = '20000000-0000-4000-8000-000000000004';
const ACC_OTHER_USER_ID = '20000000-0000-4000-8000-000000000099';

const CARD_MAIN_ID = '30000000-0000-4000-8000-000000000001';
const CARD_CLOSING29_ID = '30000000-0000-4000-8000-000000000002';
const CARD_OTHER_USER_ID = '30000000-0000-4000-8000-000000000099';

const CAT_SALARY_ID = '40000000-0000-4000-8000-000000000001';
const CAT_FOOD_ID = '40000000-0000-4000-8000-000000000002';
const CAT_OTHER_USER_ID = '40000000-0000-4000-8000-000000000099';

const REC_INTERNET_ID = '50000000-0000-4000-8000-000000000001';
const PROD_SERVICE_ID = '60000000-0000-4000-8000-000000000001';
const CLIENT_ALPHA_ID = '70000000-0000-4000-8000-000000000001';
const CLIENT_OTHER_USER_ID = '70000000-0000-4000-8000-000000000099';

const SALE_CASH_ID = '80000000-0000-4000-8000-000000000001';
const SALE_FIADO_ID = '80000000-0000-4000-8000-000000000002';
const SALE_ITEM_1_ID = '81000000-0000-4000-8000-000000000001';
const SALE_ITEM_2_ID = '81000000-0000-4000-8000-000000000002';
const SALE_AMORT_1_ID = '82000000-0000-4000-8000-000000000001';

const TX_INCOME_TZ_BOUNDARY_ID = '90000000-0000-4000-8000-000000000001';
const TX_TRANSFER_OUT_ID = '90000000-0000-4000-8000-000000000002';
const TX_TRANSFER_IN_ID = '90000000-0000-4000-8000-000000000003';
const TX_ADJUSTMENT_ID = '90000000-0000-4000-8000-000000000004';
const TX_YIELD_OP_ID = '90000000-0000-4000-8000-000000000005';
const TX_YIELD_BILLS_ID = '90000000-0000-4000-8000-000000000006';
const TX_YIELD_GOAL_ID = '90000000-0000-4000-8000-000000000007';
const TX_YIELD_RESERVE_ID = '90000000-0000-4000-8000-000000000008';
const TX_CARD_PAID_1_ID = '90000000-0000-4000-8000-000000000009';
const TX_CARD_PAID_2_ID = '90000000-0000-4000-8000-000000000010';
const TX_CARD_OPEN_ID = '90000000-0000-4000-8000-000000000011';
const TX_CARD29_PAID_ID = '90000000-0000-4000-8000-000000000012';
const TX_SALE_CASH_ID = '90000000-0000-4000-8000-000000000013';
const TX_SALE_AMORT_ID = '90000000-0000-4000-8000-000000000014';
const TX_REC_PAID_ID = '90000000-0000-4000-8000-000000000015';
const TX_REC_PENDING_ID = '90000000-0000-4000-8000-000000000016';
const TX_OTHER_USER_ID = '90000000-0000-4000-8000-000000000099';

function buildSyntheticLegacyBackup(): LegacyBackupData {
  return {
    authUsers: [
      {
        id: TITULAR_LEGACY_ID,
        email: TITULAR_EMAIL,
        user_metadata: { full_name: 'Titular Sintetico' },
      },
      {
        id: OTHER_USER_LEGACY_ID,
        email: OTHER_EMAIL,
        user_metadata: { full_name: 'Usuario Descartado' },
      },
    ],
    businessProfiles: [
      {
        user_id: TITULAR_LEGACY_ID,
        has_business: true,
        business_name: 'Oficina Sintetica',
      },
      {
        user_id: OTHER_USER_LEGACY_ID,
        has_business: true,
        business_name: 'Empresa Outro Usuario',
      },
    ],
    notificationPreferences: [
      {
        user_id: TITULAR_LEGACY_ID,
        notify_bills: true,
        notify_credits: true,
        notify_days_before: [1, 3],
        updated_at: '2026-12-20T12:00:00.000Z',
      },
    ],
    accounts: [
      {
        id: ACC_OPERATIONAL_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Conta Corrente Sintetica',
        account_role: 'operational',
        initial_balance: 500.0,
        yield_rate: 115, // Deve virar NULL em operational
        emergency_target_amount: 0,
        created_at: '2026-10-01T12:00:00.000Z',
      },
      {
        id: ACC_BILLS_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Caixinha Contas Sintetica',
        account_role: 'pocket_bills',
        initial_balance: 0,
        yield_rate: 120, // 12000 bps preservado em bills_pocket (CR-010)
        emergency_target_amount: 0,
        created_at: '2026-10-02T12:00:00.000Z',
      },
      {
        id: ACC_GOAL_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Caixinha Objetivo Sintetica',
        account_role: 'pocket_goal',
        initial_balance: 100.0,
        yield_rate: 120, // 12000 bps em goal_pocket
        emergency_target_amount: 1000.0,
        created_at: '2026-10-03T12:00:00.000Z',
      },
      {
        id: ACC_RESERVE_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Reserva Sintetica',
        account_role: 'emergency_reserve',
        initial_balance: 200.0,
        yield_rate: 110, // 11000 bps em emergency_reserve
        emergency_target_amount: 5000.0,
        created_at: '2026-10-04T12:00:00.000Z',
      },
      {
        id: ACC_OTHER_USER_ID,
        user_id: OTHER_USER_LEGACY_ID,
        name: 'Conta Outro Usuario',
        account_role: 'operational',
        initial_balance: 9999.99,
      },
    ],
    creditCards: [
      {
        id: CARD_MAIN_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Cartao Principal',
        credit_limit: 5000.0,
        closing_day: 25,
        due_day: 5,
        created_at: '2026-10-01T12:00:00.000Z',
      },
      {
        id: CARD_CLOSING29_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Cartao Dia 29',
        credit_limit: 2000.0,
        closing_day: 29,
        due_day: 4,
        created_at: '2026-10-01T12:00:00.000Z',
      },
      {
        id: CARD_OTHER_USER_ID,
        user_id: OTHER_USER_LEGACY_ID,
        name: 'Cartao Outro Usuario',
        credit_limit: 1000.0,
        closing_day: 10,
        due_day: 20,
      },
    ],
    categories: [
      {
        id: CAT_SALARY_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Receita Geral',
        type: 'income',
        scope: 'personal',
        color: 'emerald',
        icon: 'wallet',
      },
      {
        id: CAT_FOOD_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Alimentacao',
        type: 'expense',
        scope: 'personal',
        color: 'amber',
        icon: 'utensils',
      },
      {
        id: CAT_OTHER_USER_ID,
        user_id: OTHER_USER_LEGACY_ID,
        name: 'Categoria Outro Usuario',
        type: 'expense',
        scope: 'personal',
      },
    ],
    recurrences: [
      {
        id: REC_INTERNET_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Internet Fibra',
        amount: 99.9,
        frequency: 'monthly',
        due_day: 15,
        account_id: ACC_OPERATIONAL_ID,
        category_id: CAT_FOOD_ID,
        is_active: true,
        created_at: '2026-10-05T12:00:00.000Z',
      },
    ],
    products: [
      {
        id: PROD_SERVICE_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Servico Tecnico',
        type: 'service',
        sale_price: 150.0,
        is_active: true,
      },
    ],
    clients: [
      {
        id: CLIENT_ALPHA_ID,
        user_id: TITULAR_LEGACY_ID,
        name: 'Cliente Alpha',
        phone: '11999990000',
        notes: 'Cliente sintetico',
      },
      {
        id: CLIENT_OTHER_USER_ID,
        user_id: OTHER_USER_LEGACY_ID,
        name: 'Cliente Descartado',
      },
    ],
    sales: [
      {
        id: SALE_CASH_ID,
        user_id: TITULAR_LEGACY_ID,
        client_id: CLIENT_ALPHA_ID,
        payment_method: 'cash',
        status: 'paid',
        sale_date: '2026-11-10T14:00:00.000Z',
        due_date: null,
        total_amount: 150.0,
        paid_amount: 150.0,
        transaction_id: TX_SALE_CASH_ID,
      },
      {
        id: SALE_FIADO_ID,
        user_id: TITULAR_LEGACY_ID,
        client_id: CLIENT_ALPHA_ID,
        payment_method: 'on_credit',
        status: 'paid',
        sale_date: '2026-12-04T20:00:00.000Z',
        due_date: null, // Deve ser preenchido com sale_date em America/Sao_Paulo ('2026-12-04')
        total_amount: 300.0,
        paid_amount: 300.0,
      },
    ],
    saleItems: [
      {
        id: SALE_ITEM_1_ID,
        sale_id: SALE_CASH_ID,
        product_id: PROD_SERVICE_ID,
        product_name: 'Servico Tecnico',
        quantity: 1,
        unit_price: 150.0,
      },
      {
        id: SALE_ITEM_2_ID,
        sale_id: SALE_FIADO_ID,
        product_id: PROD_SERVICE_ID,
        product_name: 'Servico Tecnico',
        quantity: 2,
        unit_price: 150.0,
      },
    ],
    saleAmortizations: [
      {
        id: SALE_AMORT_1_ID,
        user_id: TITULAR_LEGACY_ID,
        sale_id: SALE_FIADO_ID,
        account_id: ACC_OPERATIONAL_ID,
        transaction_id: TX_SALE_AMORT_ID,
        amount: 300.0,
        amortized_at: '2026-12-10T15:00:00.000Z',
        notes: 'Quitacao integral fiado',
      },
    ],
    transactions: [
      // 1. Receita com cruzamento de fronteira mensal UTC -> America/Sao_Paulo (Nov UTC -> Out SP)
      {
        id: TX_INCOME_TZ_BOUNDARY_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'personal',
        description: 'Receita fronteira TZ',
        notes: '[PAGAMENTO_ADIANTADO] Nota util preservada',
        amount: 30.0,
        due_date: '2026-10-31',
        is_paid: true,
        paid_at: '2026-11-01T00:01:14.375Z',
        account_id: ACC_OPERATIONAL_ID,
        category_id: CAT_SALARY_ID,
      },
      // 2. Par de transferencias (operational -> bills_pocket)
      {
        id: TX_TRANSFER_OUT_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Transferencia para contas',
        notes: '[Transferência] Conta Corrente -> Caixinha Contas',
        amount: 200.0,
        due_date: '2026-12-05',
        is_paid: true,
        paid_at: '2026-12-05T14:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
        category_id: CAT_FOOD_ID, // Deve ser limpo para NULL
      },
      {
        id: TX_TRANSFER_IN_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'personal',
        description: 'Transferencia para contas',
        notes: '[Transferência] Conta Corrente -> Caixinha Contas',
        amount: 200.0,
        due_date: '2026-12-05',
        is_paid: true,
        paid_at: '2026-12-05T14:00:00.000Z',
        account_id: ACC_BILLS_ID,
        category_id: CAT_SALARY_ID, // Deve ser limpo para NULL
      },
      // 3. Ajuste de saldo
      {
        id: TX_ADJUSTMENT_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Ajuste reconciliacao',
        notes: '[Ajuste de Saldo] diferenca centavos',
        amount: 1.43,
        due_date: '2026-11-25',
        is_paid: true,
        paid_at: '2026-11-25T16:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
        category_id: CAT_FOOD_ID, // Deve ser limpo para NULL
      },
      // 4. Rendimentos em todos os 4 papeis de conta
      {
        id: TX_YIELD_OP_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'personal',
        description: 'Rendimento operacional',
        notes: '[Rendimento] diario',
        amount: 2.5,
        due_date: '2026-12-10',
        is_paid: true,
        paid_at: '2026-12-10T10:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
      },
      {
        id: TX_YIELD_BILLS_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'personal',
        description: 'Rendimento contas',
        notes: '[Rendimento] caixinha contas',
        amount: 1.5,
        due_date: '2026-12-10',
        is_paid: true,
        paid_at: '2026-12-10T10:00:00.000Z',
        account_id: ACC_BILLS_ID,
      },
      {
        id: TX_YIELD_GOAL_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'personal',
        description: 'Rendimento objetivo',
        notes: '[Rendimento] caixinha objetivo',
        amount: 0.97,
        due_date: '2026-12-10',
        is_paid: true,
        paid_at: '2026-12-10T10:00:00.000Z',
        account_id: ACC_GOAL_ID,
      },
      {
        id: TX_YIELD_RESERVE_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'personal',
        description: 'Rendimento reserva',
        notes: '[Rendimento] reserva',
        amount: 1.2,
        due_date: '2026-12-10',
        is_paid: true,
        paid_at: '2026-12-10T10:00:00.000Z',
        account_id: ACC_RESERVE_ID,
      },
      // 5. Itens de cartao pagos no legado (misturavam account_id + credit_card_id)
      // 2 itens na mesma fatura (2026-12) pagos no mesmo dia -> 1 invoice_payment + 1 cashTx
      {
        id: TX_CARD_PAID_1_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Mercado Parcela 1/2',
        amount: 120.0,
        due_date: '2026-12-05',
        is_paid: true,
        paid_at: '2026-12-05T18:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
        credit_card_id: CARD_MAIN_ID,
        category_id: CAT_FOOD_ID,
        current_installment: 1,
        total_installments: 2,
      },
      {
        id: TX_CARD_PAID_2_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Farmacia',
        amount: 80.0,
        due_date: '2026-12-05',
        is_paid: true,
        paid_at: '2026-12-05T19:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
        credit_card_id: CARD_MAIN_ID,
        category_id: CAT_FOOD_ID,
      },
      // Item futuro em aberto no cartao principal (2027-01)
      {
        id: TX_CARD_OPEN_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Mercado Parcela 2/2',
        amount: 120.0,
        due_date: '2027-01-05',
        is_paid: false,
        paid_at: null,
        account_id: null,
        credit_card_id: CARD_MAIN_ID,
        category_id: CAT_FOOD_ID,
        current_installment: 2,
        total_installments: 2,
      },
      // Item pago no cartao com closing_day = 29 (fatura 2026-12)
      {
        id: TX_CARD29_PAID_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Assinatura Cartao 29',
        amount: 50.0,
        due_date: '2026-12-04',
        is_paid: true,
        paid_at: '2026-12-04T15:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
        credit_card_id: CARD_CLOSING29_ID,
        category_id: CAT_FOOD_ID,
      },
      // 6. Transacoes comerciais (venda a vista + amortizacao de fiado)
      {
        id: TX_SALE_CASH_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'business',
        description: 'Venda a vista #1',
        amount: 150.0,
        due_date: '2026-11-10',
        is_paid: true,
        paid_at: '2026-11-10T14:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
      },
      {
        id: TX_SALE_AMORT_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'income',
        scope: 'business',
        description: 'Amortizacao fiado #1',
        amount: 300.0,
        due_date: '2026-12-10',
        is_paid: true,
        paid_at: '2026-12-10T15:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
      },
      // 7. Recorrencias (paga em nov + pendente em dez -> start_date = 2026-11-15)
      {
        id: TX_REC_PAID_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Internet Fibra',
        amount: 99.9,
        due_date: '2026-11-15',
        is_paid: true,
        paid_at: '2026-11-15T12:00:00.000Z',
        account_id: ACC_OPERATIONAL_ID,
        category_id: CAT_FOOD_ID,
        recurrence_id: REC_INTERNET_ID,
      },
      {
        id: TX_REC_PENDING_ID,
        user_id: TITULAR_LEGACY_ID,
        type: 'expense',
        scope: 'personal',
        description: 'Internet Fibra',
        amount: 99.9,
        due_date: '2026-12-15',
        is_paid: false,
        paid_at: null,
        account_id: ACC_OPERATIONAL_ID,
        category_id: CAT_FOOD_ID,
        recurrence_id: REC_INTERNET_ID,
      },
      // 8. Transacao de outro usuario (deve ser 100% descartada)
      {
        id: TX_OTHER_USER_ID,
        user_id: OTHER_USER_LEGACY_ID,
        type: 'income',
        scope: 'personal',
        description: 'Receita Outro Usuario',
        amount: 5000.0,
        due_date: '2026-12-01',
        is_paid: true,
        paid_at: '2026-12-01T12:00:00.000Z',
        account_id: ACC_OTHER_USER_ID,
      },
    ],
  };
}

async function writeBackupFixtureDir(data: LegacyBackupData): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canario-etl-fixture-'));
  const files: Record<string, unknown> = {
    'auth_users.json': data.authUsers,
    'business_profiles.json': data.businessProfiles,
    'user_notification_preferences.json': data.notificationPreferences,
    'accounts.json': data.accounts,
    'credit_cards.json': data.creditCards,
    'categories.json': data.categories,
    'recurrences.json': data.recurrences,
    'products.json': data.products,
    'clients.json': data.clients,
    'sales.json': data.sales,
    'sale_items.json': data.saleItems,
    'sale_amortizations.json': data.saleAmortizations,
    'transactions.json': data.transactions,
  };

  await Promise.all(
    Object.entries(files).map(([name, payload]) =>
      fs.writeFile(path.join(dir, name), JSON.stringify(payload, null, 2), 'utf8'),
    ),
  );

  return dir;
}

describe('CR-006 — Pipeline ETL de Migracao do Legado (Postgres 16 Docker)', () => {
  let conn: DatabaseConnection;
  let releaseLock: () => Promise<void>;
  let fixtureDir: string;

  beforeAll(async () => {
    releaseLock = await acquireIntegrationDbLock();
    conn = createDatabase(INTEGRATION_DATABASE_URL);
    fixtureDir = await writeBackupFixtureDir(buildSyntheticLegacyBackup());
  });

  beforeEach(async () => {
    await resetDatabase(conn.db);
  });

  afterAll(async () => {
    if (fixtureDir) {
      await fs.rm(fixtureDir, { recursive: true, force: true });
    }
    if (conn) {
      await conn.close();
    }
    if (releaseLock) {
      await releaseLock();
    }
  });

  it('bloqueia execucao em DATABASE_URL remoto sem --confirm-production', () => {
    expect(() =>
      assertProductionSafety('postgres://user:pass@ep-cool.sa-east-1.aws.neon.tech/neondb', false),
    ).toThrow(/--confirm-production/);

    expect(() =>
      assertProductionSafety('postgres://user:pass@ep-cool.sa-east-1.aws.neon.tech/neondb', true),
    ).not.toThrow();

    expect(() =>
      assertProductionSafety('postgres://canario:canario@localhost:5432/canario_dev', false),
    ).not.toThrow();
  });

  it('executa --dry-run completo com 4 portoes aprovados e faz ROLLBACK real deixando o banco vazio', async () => {
    const result = await runLegacyMigration({
      backupDir: fixtureDir,
      databaseUrl: INTEGRATION_DATABASE_URL,
      targetEmail: TITULAR_EMAIL,
      dryRun: true,
      referenceDate: '2026-12-20',
    });

    expect(result.dryRun).toBe(true);
    expect(result.committed).toBe(false);
    expect(result.discardedUsersCount).toBe(1);
    expect(result.reconciliation.passed).toBe(true);
    expect(result.reconciliation.violations).toEqual([]);
    expect(result.reconciliation.gate1Accounts.totalDiffCents).toBe(0);
    expect(result.reconciliation.gate2Transfers.groupCount).toBe(1);
    expect(result.reconciliation.gate3Cards.cardItemsWithAccountCount).toBe(0);
    expect(result.reconciliation.gate4Commercial.salesWithMismatchedItemsCount).toBe(0);

    // Confirmar que o relatorio formatado nao vaza e-mail nem nomes privados
    const formatted = formatReconciliationReport(result.reconciliation);
    expect(formatted).toContain('APROVADO (0 violacoes)');
    expect(formatted).not.toContain(TITULAR_EMAIL);
    expect(formatted).not.toContain('Cliente Alpha');

    // Confirmar ROLLBACK real: banco deve estar 100% vazio
    const remainingUsers = await conn.db.select().from(users);
    const remainingAccounts = await conn.db.select().from(accounts);
    const remainingTxs = await conn.db.select().from(transactions);
    expect(remainingUsers).toHaveLength(0);
    expect(remainingAccounts).toHaveLength(0);
    expect(remainingTxs).toHaveLength(0);
  });

  it('migra todos os casos de borda, preserva UUID OAuth existente em users e garante idempotencia em 2 execucoes', async () => {
    // Simular titular ja criado previamente via Google OAuth no Neon com UUID diferente do legado
    const [existingOAuthUser] = await conn.db
      .insert(users)
      .values({
        email: TITULAR_EMAIL,
        name: 'Titular OAuth Previo',
        businessModeEnabled: false,
      })
      .returning();

    expect(existingOAuthUser!.id).not.toBe(TITULAR_LEGACY_ID);

    // 1a execucao real (COMMIT)
    const run1 = await runLegacyMigration({
      backupDir: fixtureDir,
      databaseUrl: INTEGRATION_DATABASE_URL,
      targetEmail: TITULAR_EMAIL,
      dryRun: false,
      referenceDate: '2026-12-20',
    });

    expect(run1.committed).toBe(true);
    expect(run1.reconciliation.passed).toBe(true);
    expect(run1.targetUserIdPrefix).toBe(existingOAuthUser!.id.slice(0, 8));
    expect(run1.counts).toEqual({
      accounts: 4,
      creditCards: 2,
      invoices: 3, // CARD_MAIN (2026-12 paid, 2027-01 open) + CARD_CLOSING29 (2026-12 paid)
      invoicePayments: 2, // 1 lote consolidado para CARD_MAIN 2026-12 + 1 para CARD_CLOSING29 2026-12
      categories: 2,
      recurrences: 1,
      catalogItems: 1,
      clients: 1,
      sales: 2,
      saleItems: 2,
      saleAmortizations: 1,
      transactions: 18, // 16 do titular + 2 cashTx de pagamento de fatura
    });

    // Verificar perfil comercial + preferencias de notificacao atualizados no user existente
    const [userAfter] = await conn.db
      .select()
      .from(users)
      .where(eq(users.id, existingOAuthUser!.id));
    expect(userAfter!.businessModeEnabled).toBe(true);
    expect(userAfter!.businessDisplayName).toBe('Oficina Sintetica');

    const [notifPref] = await conn.db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, existingOAuthUser!.id));
    expect(notifPref).toMatchObject({
      upcomingExpenseEnabled: true,
      upcomingExpenseDays: 3,
      invoiceAlertsEnabled: true,
      fiadoAlertsEnabled: true,
      pushEnabled: false,
    });

    // Verificar isolamento estrito: nenhum dado de OTHER_USER_LEGACY_ID entrou
    const allAccounts = await conn.db.select().from(accounts);
    expect(allAccounts.map((a) => a.id)).not.toContain(ACC_OTHER_USER_ID);
    const accById = new Map(allAccounts.map((a) => [a.id, a]));
    expect(accById.get(ACC_OPERATIONAL_ID)?.cdiPercentBps).toBeNull();
    expect(accById.get(ACC_BILLS_ID)?.role).toBe('bills_pocket');
    expect(accById.get(ACC_BILLS_ID)?.cdiPercentBps).toBe(12_000);
    expect(accById.get(ACC_GOAL_ID)?.role).toBe('goal_pocket');
    expect(accById.get(ACC_GOAL_ID)?.cdiPercentBps).toBe(12_000);
    expect(accById.get(ACC_GOAL_ID)?.targetAmountCents).toBe(100_000);
    expect(accById.get(ACC_RESERVE_ID)?.cdiPercentBps).toBe(11_000);

    // Verificar cartao com closing_day = 29 preservado e default_account_id = operacional principal
    const allCards = await conn.db.select().from(creditCards);
    const card29 = allCards.find((c) => c.id === CARD_CLOSING29_ID);
    expect(card29?.closingDay).toBe(29);
    expect(card29?.dueDay).toBe(4);
    expect(card29?.defaultAccountId).toBe(ACC_OPERATIONAL_ID);

    // Verificar faturas e pagamentos sintetizados
    const allInvoices = await conn.db.select().from(creditCardInvoices);
    expect(allInvoices).toHaveLength(3);
    const openInvoice = allInvoices.find(
      (i) => i.creditCardId === CARD_MAIN_ID && i.billingMonth === '2027-01',
    );
    expect(openInvoice?.status).toBe('open');
    const paidCard29Invoice = allInvoices.find(
      (i) => i.creditCardId === CARD_CLOSING29_ID && i.billingMonth === '2026-12',
    );
    expect(paidCard29Invoice?.status).toBe('paid');
    expect(paidCard29Invoice?.closingDate).toBe('2026-11-29');

    const allPayments = await conn.db.select().from(invoicePayments);
    expect(allPayments).toHaveLength(2);
    const mainPayment = allPayments.find((p) => p.amountCents === 20_000);
    expect(mainPayment?.paymentType).toBe('full');

    // Verificar fronteira mensal UTC -> America/Sao_Paulo + limpeza de notes
    const allTxs = await conn.db.select().from(transactions);
    const txById = new Map(allTxs.map((t) => [t.id, t]));
    expect(txById.get(TX_INCOME_TZ_BOUNDARY_ID)?.paidDate).toBe('2026-10-31');
    expect(txById.get(TX_INCOME_TZ_BOUNDARY_ID)?.notes).toBe('Nota util preservada');

    // Verificar transferencias pareadas, ajuste e rendimentos sem categoria e sem nota tecnica
    const tOut = txById.get(TX_TRANSFER_OUT_ID)!;
    const tIn = txById.get(TX_TRANSFER_IN_ID)!;
    expect(tOut.kind).toBe('transfer');
    expect(tIn.kind).toBe('transfer');
    expect(tOut.transferGroupId).toBe(tIn.transferGroupId);
    expect(tOut.categoryId).toBeNull();
    expect(tIn.categoryId).toBeNull();
    expect(tOut.notes).toBeNull();

    expect(txById.get(TX_ADJUSTMENT_ID)?.kind).toBe('balance_adjustment');
    expect(txById.get(TX_ADJUSTMENT_ID)?.categoryId).toBeNull();
    expect(txById.get(TX_ADJUSTMENT_ID)?.notes).toBeNull();

    for (const yieldId of [TX_YIELD_OP_ID, TX_YIELD_BILLS_ID, TX_YIELD_GOAL_ID, TX_YIELD_RESERVE_ID]) {
      expect(txById.get(yieldId)?.kind).toBe('yield');
      expect(txById.get(yieldId)?.categoryId).toBeNull();
      expect(txById.get(yieldId)?.notes).toBeNull();
    }

    // Verificar itens de cartao pagos com accountId = NULL e invoicePaymentId preenchido
    expect(txById.get(TX_CARD_PAID_1_ID)?.accountId).toBeNull();
    expect(txById.get(TX_CARD_PAID_1_ID)?.invoicePaymentId).toBe(mainPayment?.id);
    expect(txById.get(TX_CARD_PAID_2_ID)?.accountId).toBeNull();
    expect(txById.get(TX_CARD_PAID_2_ID)?.invoicePaymentId).toBe(mainPayment?.id);
    expect(txById.get(TX_CARD_OPEN_ID)?.accountId).toBeNull();
    expect(txById.get(TX_CARD_OPEN_ID)?.invoicePaymentId).toBeNull();

    // Verificar venda fiado sem due_date saneada e recorrencia com start_date = MIN(due_date)
    const allSales = await conn.db.select().from(sales);
    const fiadoSale = allSales.find((s) => s.id === SALE_FIADO_ID);
    expect(fiadoSale?.paymentMode).toBe('credit_fiado');
    expect(fiadoSale?.dueDate).toBe('2026-12-04');

    const [recRow] = await conn.db.select().from(recurrences);
    expect(recRow?.startDate).toBe('2026-11-15');
    expect(txById.get(TX_REC_PAID_ID)?.recurrenceOccurrenceDate).toBe('2026-11-15');
    expect(txById.get(TX_REC_PENDING_ID)?.recurrenceOccurrenceDate).toBe('2026-12-15');

    // =========================================================================
    // 2a execucao consecutiva -> IDEMPOTENCIA TOTAL (0 linhas novas, 0 diff)
    // =========================================================================
    const countSnapshot1 = await snapshotTableCounts(conn);

    const run2 = await runLegacyMigration({
      backupDir: fixtureDir,
      databaseUrl: INTEGRATION_DATABASE_URL,
      targetEmail: TITULAR_EMAIL,
      dryRun: false,
      referenceDate: '2026-12-20',
    });

    const countSnapshot2 = await snapshotTableCounts(conn);

    expect(run2.committed).toBe(true);
    expect(run2.reconciliation.passed).toBe(true);
    expect(run2.reconciliation.gate1Accounts.totalDiffCents).toBe(0);
    expect(run2.reconciliation.gate1Accounts.totalActualPatrimonyCents).toBe(
      run1.reconciliation.gate1Accounts.totalActualPatrimonyCents,
    );
    expect(countSnapshot2).toEqual(countSnapshot1);
  });

  it('aborta com erro deterministico quando existe transferencia orfa no backup', () => {
    const broken = buildSyntheticLegacyBackup();
    broken.transactions = broken.transactions.filter((t) => t.id !== TX_TRANSFER_IN_ID);

    expect(() =>
      buildMigrationPlan(broken, TITULAR_EMAIL, { referenceDate: '2026-12-20' }),
    ).toThrow(/Transferencia orfa/);
  });

  it('faz ROLLBACK atomico quando o Portao 1 de reconciliacao detecta divergencia de saldo', async () => {
    const plan = buildMigrationPlan(buildSyntheticLegacyBackup(), TITULAR_EMAIL, {
      referenceDate: '2026-12-20',
    });
    // Forcar divergencia artificial de 1 centavo no saldo esperado para validar ROLLBACK
    plan.accounts[0]!.expectedLegacyBalanceCents += 1;

    await expect(executeMigrationPlan(conn.db, plan, { dryRun: false })).rejects.toThrow(
      /Reconciliacao ETL falhou/,
    );

    // Banco deve permanecer completamente vazio apos o ROLLBACK
    const usersAfterRollback = await conn.db.select().from(users);
    const txsAfterRollback = await conn.db.select().from(transactions);
    expect(usersAfterRollback).toHaveLength(0);
    expect(txsAfterRollback).toHaveLength(0);
  });
});

async function snapshotTableCounts(conn: DatabaseConnection): Promise<Record<string, number>> {
  const tables = [
    ['users', users],
    ['notification_preferences', notificationPreferences],
    ['accounts', accounts],
    ['credit_cards', creditCards],
    ['credit_card_invoices', creditCardInvoices],
    ['invoice_payments', invoicePayments],
    ['categories', categories],
    ['recurrences', recurrences],
    ['catalog_items', catalogItems],
    ['clients', clients],
    ['sales', sales],
    ['sale_items', saleItems],
    ['sale_amortizations', saleAmortizations],
    ['transactions', transactions],
  ] as const;

  const counts: Record<string, number> = {};
  for (const [name, table] of tables) {
    const [row] = await conn.db.select({ c: sql<number>`COUNT(*)::int` }).from(table);
    counts[name] = Number(row?.c ?? 0);
  }
  return counts;
}
