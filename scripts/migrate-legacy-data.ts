import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatReconciliationReport } from '../src/server/migration/reconcile';
import {
  MigrationReconciliationError,
  runLegacyMigration,
} from '../src/server/migration/runner';

export interface ParsedCliArgs {
  backupDir: string | null;
  targetEmail: string | null;
  legacyUserId: string | undefined;
  defaultCardAccountId: string | undefined;
  databaseUrl: string | null;
  dryRun: boolean;
  confirmProduction: boolean;
  referenceDate: string | undefined;
}

export function parseMigrationCliArgs(argv: readonly string[]): ParsedCliArgs {
  let backupDir: string | null = null;
  let targetEmail: string | null = null;
  let legacyUserId: string | undefined;
  let defaultCardAccountId: string | undefined;
  let databaseUrl: string | null = null;
  let dryRun = false;
  let confirmProduction = false;
  let referenceDate: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--backup-dir') {
      backupDir = argv[i + 1] ?? null;
      i += 1;
    } else if (arg.startsWith('--backup-dir=')) {
      backupDir = arg.slice('--backup-dir='.length);
    } else if (arg === '--target-email') {
      targetEmail = argv[i + 1] ?? null;
      i += 1;
    } else if (arg.startsWith('--target-email=')) {
      targetEmail = arg.slice('--target-email='.length);
    } else if (arg === '--legacy-user-id') {
      legacyUserId = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--legacy-user-id=')) {
      legacyUserId = arg.slice('--legacy-user-id='.length);
    } else if (arg === '--default-card-account-id') {
      defaultCardAccountId = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--default-card-account-id=')) {
      defaultCardAccountId = arg.slice('--default-card-account-id='.length);
    } else if (arg === '--database-url') {
      databaseUrl = argv[i + 1] ?? null;
      i += 1;
    } else if (arg.startsWith('--database-url=')) {
      databaseUrl = arg.slice('--database-url='.length);
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--confirm-production') {
      confirmProduction = true;
    } else if (arg === '--reference-date') {
      referenceDate = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--reference-date=')) {
      referenceDate = arg.slice('--reference-date='.length);
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        [
          'Uso: tsx scripts/migrate-legacy-data.ts --backup-dir <path> [--target-email <email>] [--legacy-user-id <uuid>] [--database-url <url>] [--dry-run] [--confirm-production]',
          '',
          'Opcoes:',
          '  --backup-dir <path>               Diretorio contendo os arquivos JSON do backup legado (obrigatorio)',
          '  --target-email <email>            E-mail do titular (fallback: ALLOWED_USER_EMAIL)',
          '  --legacy-user-id <uuid>           UUID do titular no backup legado (opcional; default: lookup em auth_users.json)',
          '  --default-card-account-id <uuid>  Conta operacional padrao para os cartoes (opcional)',
          '  --database-url <url>              URL Postgres destino (fallback: DATABASE_URL)',
          '  --dry-run                         Executa carga + reconciliacao e reverte via ROLLBACK ao final',
          '  --confirm-production              Obrigatorio quando DATABASE_URL nao for localhost/127.0.0.1',
          '  --reference-date <date>           Data de referencia YYYY-MM-DD para status de faturas (opcional)',
        ].join('\n'),
      );
      process.exit(0);
    } else {
      throw new Error(`Argumento CLI desconhecido: ${arg}`);
    }
  }

  return {
    backupDir,
    targetEmail,
    legacyUserId,
    defaultCardAccountId,
    databaseUrl,
    dryRun,
    confirmProduction,
    referenceDate,
  };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  (async () => {
    const parsed = parseMigrationCliArgs(process.argv.slice(2));
    const databaseUrl = parsed.databaseUrl ?? process.env.DATABASE_URL ?? '';
    const targetEmail = parsed.targetEmail ?? process.env.ALLOWED_USER_EMAIL ?? '';

    if (!parsed.backupDir) {
      throw new Error('Flag obrigatoria ausente: --backup-dir <path>.');
    }
    if (!targetEmail) {
      throw new Error('Informe --target-email <email> ou defina ALLOWED_USER_EMAIL.');
    }
    if (!databaseUrl) {
      throw new Error('Informe --database-url <url> ou defina a variavel de ambiente DATABASE_URL.');
    }

    const result = await runLegacyMigration({
      backupDir: parsed.backupDir,
      databaseUrl,
      targetEmail,
      legacyUserId: parsed.legacyUserId,
      defaultCardAccountId: parsed.defaultCardAccountId,
      dryRun: parsed.dryRun,
      confirmProduction: parsed.confirmProduction,
      referenceDate: parsed.referenceDate,
    });

    console.log('');
    console.log(
      `Modo: ${result.dryRun ? 'DRY-RUN (ROLLBACK executado)' : 'COMMIT EXECUTADO'} | Titular: ${result.legacyUserIdPrefix}... -> ${result.targetUserIdPrefix}... | Usuarios descartados: ${result.discardedUsersCount}`,
    );
    console.log(
      `Contagens: accounts=${result.counts.accounts}, cards=${result.counts.creditCards}, invoices=${result.counts.invoices}, invoice_payments=${result.counts.invoicePayments}, categories=${result.counts.categories}, recurrences=${result.counts.recurrences}, catalog_items=${result.counts.catalogItems}, clients=${result.counts.clients}, sales=${result.counts.sales}, sale_items=${result.counts.saleItems}, sale_amortizations=${result.counts.saleAmortizations}, transactions=${result.counts.transactions}`,
    );
    console.log('');
    console.log(formatReconciliationReport(result.reconciliation));
  })().catch((error: unknown) => {
    if (error instanceof MigrationReconciliationError) {
      console.error(formatReconciliationReport(error.report));
      console.error(`\nERRO: ${error.message}`);
      process.exit(1);
    }
    console.error('Falha no pipeline ETL:', error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
