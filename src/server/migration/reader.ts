import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  LegacyAccount,
  LegacyAuthUser,
  LegacyBackupData,
  LegacyBusinessProfile,
  LegacyCategory,
  LegacyClient,
  LegacyCreditCard,
  LegacyNotificationPreferences,
  LegacyProduct,
  LegacyRecurrence,
  LegacySale,
  LegacySaleAmortization,
  LegacySaleItem,
  LegacyTransaction,
} from './types';

async function readJsonArrayFile<T>(
  backupDir: string,
  fileName: string,
  required: boolean,
): Promise<T[]> {
  const filePath = path.join(backupDir, fileName);
  try {
    const content = await fs.readFile(filePath, 'utf8');
    const parsed: unknown = JSON.parse(content);
    if (!Array.isArray(parsed)) {
      throw new Error(`Arquivo de backup ${fileName} deve conter um array JSON.`);
    }
    return parsed as T[];
  } catch (error: unknown) {
    const isNotFound =
      error instanceof Error &&
      'code' in error &&
      (error as NodeJS.ErrnoException).code === 'ENOENT';
    if (isNotFound && !required) {
      return [];
    }
    if (isNotFound && required) {
      throw new Error(`Arquivo obrigatorio nao encontrado no diretorio de backup: ${fileName}`);
    }
    throw error;
  }
}

/**
 * Carrega os arquivos JSON exportados do banco legado a partir de um diretorio local.
 * Nao grava nem modifica nenhum arquivo no diretorio de origem (estritamente somente-leitura).
 */
export async function readLegacyBackupDir(backupDir: string): Promise<LegacyBackupData> {
  const resolvedDir = path.resolve(backupDir);
  const stat = await fs.stat(resolvedDir).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Diretorio de backup invalido ou inexistente: ${resolvedDir}`);
  }

  const [
    authUsers,
    businessProfiles,
    notificationPreferences,
    accounts,
    creditCards,
    categories,
    recurrences,
    products,
    clients,
    sales,
    saleItems,
    saleAmortizations,
    transactions,
  ] = await Promise.all([
    readJsonArrayFile<LegacyAuthUser>(resolvedDir, 'auth_users.json', true),
    readJsonArrayFile<LegacyBusinessProfile>(resolvedDir, 'business_profiles.json', false),
    readJsonArrayFile<LegacyNotificationPreferences>(
      resolvedDir,
      'user_notification_preferences.json',
      false,
    ),
    readJsonArrayFile<LegacyAccount>(resolvedDir, 'accounts.json', true),
    readJsonArrayFile<LegacyCreditCard>(resolvedDir, 'credit_cards.json', false),
    readJsonArrayFile<LegacyCategory>(resolvedDir, 'categories.json', false),
    readJsonArrayFile<LegacyRecurrence>(resolvedDir, 'recurrences.json', false),
    readJsonArrayFile<LegacyProduct>(resolvedDir, 'products.json', false),
    readJsonArrayFile<LegacyClient>(resolvedDir, 'clients.json', false),
    readJsonArrayFile<LegacySale>(resolvedDir, 'sales.json', false),
    readJsonArrayFile<LegacySaleItem>(resolvedDir, 'sale_items.json', false),
    readJsonArrayFile<LegacySaleAmortization>(resolvedDir, 'sale_amortizations.json', false),
    readJsonArrayFile<LegacyTransaction>(resolvedDir, 'transactions.json', true),
  ]);

  return {
    authUsers,
    businessProfiles,
    notificationPreferences,
    accounts,
    creditCards,
    categories,
    recurrences,
    products,
    clients,
    sales,
    saleItems,
    saleAmortizations,
    transactions,
  };
}
