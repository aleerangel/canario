import { describe, expect, it } from 'vitest';
import { parseMigrationCliArgs } from '../../../scripts/migrate-legacy-data';
import {
  assertProductionSafety,
  isLocalDatabaseUrl,
} from '../../../src/server/migration/runner';
import {
  classifyLegacyTransaction,
  cleanLegacyNotes,
  mapAccountRole,
  toCents,
  toSaoPauloIsoDate,
} from '../../../src/server/migration/transform';
import { uuidv5 } from '../../../src/server/migration/uuidv5';

describe('server/migration — helpers puros do ETL CR-006', () => {
  it('gera UUID v5 deterministico valido segundo RFC 4122', () => {
    const a = uuidv5('invoice:card-1:2026-12');
    const b = uuidv5('invoice:card-1:2026-12');
    const c = uuidv5('invoice:card-1:2027-01');

    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('converte valores em reais para centavos inteiros e datas UTC para America/Sao_Paulo', () => {
    expect(toCents(592.88)).toBe(59_288);
    expect(toCents('1377.97')).toBe(137_797);
    expect(toCents(0)).toBe(0);
    expect(toCents(null)).toBe(0);

    // Cruzamento de fronteira mensal UTC -> America/Sao_Paulo (BR-001)
    expect(toSaoPauloIsoDate('2026-11-01T00:01:14.375Z')).toBe('2026-10-31');
    expect(toSaoPauloIsoDate('2026-12-04')).toBe('2026-12-04');
  });

  it('mapeia account_role do legado para papeis canonicos do Canario 1.0', () => {
    expect(
      mapAccountRole({ id: '1', user_id: 'u', name: 'A', account_role: 'operational' }),
    ).toBe('operational');
    expect(
      mapAccountRole({ id: '2', user_id: 'u', name: 'B', account_role: 'pocket_bills' }),
    ).toBe('bills_pocket');
    expect(
      mapAccountRole({ id: '3', user_id: 'u', name: 'C', account_role: 'pocket_goal' }),
    ).toBe('goal_pocket');
    expect(
      mapAccountRole({ id: '4', user_id: 'u', name: 'D', account_role: 'emergency_reserve' }),
    ).toBe('emergency_reserve');
    expect(
      mapAccountRole({ id: '5', user_id: 'u', name: 'E', is_emergency_reserve: true }),
    ).toBe('emergency_reserve');
  });

  it('classifica transacoes legadas e limpa tags tecnicas de notes (BR-003)', () => {
    expect(
      classifyLegacyTransaction({
        id: 'tx1',
        user_id: 'u',
        type: 'expense',
        description: 'Transf',
        notes: '[Transferência] Conta A -> Conta B',
        amount: 100,
        due_date: '2026-12-01',
      }),
    ).toEqual({ kind: 'transfer', direction: 'out', clearCategory: true });

    expect(
      classifyLegacyTransaction({
        id: 'tx2',
        user_id: 'u',
        type: 'income',
        description: 'Ajuste',
        notes: '[Ajuste de Saldo] Reconciliacao manual',
        amount: 1.44,
        due_date: '2026-12-01',
      }),
    ).toEqual({ kind: 'balance_adjustment', direction: 'in', clearCategory: true });

    expect(
      classifyLegacyTransaction({
        id: 'tx3',
        user_id: 'u',
        type: 'income',
        description: 'CDI',
        notes: '[Rendimento] 120% CDI',
        amount: 2.5,
        due_date: '2026-12-01',
      }),
    ).toEqual({ kind: 'yield', direction: 'in', clearCategory: true });

    expect(
      classifyLegacyTransaction({
        id: 'tx4',
        user_id: 'u',
        type: 'income',
        description: 'Reembolso avulso',
        notes: 'Troco de compra',
        amount: 15,
        due_date: '2026-12-01',
      }),
    ).toEqual({ kind: 'income', direction: 'in', clearCategory: false });

    expect(cleanLegacyNotes('[Transferência] A -> B')).toBeNull();
    expect(cleanLegacyNotes('[Ajuste de Saldo] manual')).toBeNull();
    expect(cleanLegacyNotes('[Rendimento] diario')).toBeNull();
    expect(cleanLegacyNotes('[PAGAMENTO_ADIANTADO]')).toBeNull();
    expect(cleanLegacyNotes('Observacao util [PAGAMENTO_ADIANTADO]')).toBe('Observacao util');
  });

  it('valida trava de seguranca --confirm-production e parse de argumentos CLI', () => {
    expect(isLocalDatabaseUrl('postgres://canario:canario@localhost:5432/canario_dev')).toBe(true);
    expect(isLocalDatabaseUrl('postgres://canario:canario@127.0.0.1:5432/canario_dev')).toBe(true);
    expect(
      isLocalDatabaseUrl('postgres://user:pass@ep-cool-pooler.sa-east-1.aws.neon.tech/neondb'),
    ).toBe(false);

    expect(() =>
      assertProductionSafety(
        'postgres://user:pass@ep-cool-pooler.sa-east-1.aws.neon.tech/neondb',
        false,
      ),
    ).toThrow(/--confirm-production/);

    expect(() =>
      assertProductionSafety(
        'postgres://user:pass@ep-cool-pooler.sa-east-1.aws.neon.tech/neondb',
        true,
      ),
    ).not.toThrow();

    expect(() =>
      assertProductionSafety('postgres://canario:canario@localhost:5432/canario_dev', false),
    ).not.toThrow();

    expect(
      parseMigrationCliArgs([
        '--backup-dir',
        '/tmp/fake-backup',
        '--target-email=titular@exemplo.test',
        '--dry-run',
        '--confirm-production',
      ]),
    ).toMatchObject({
      backupDir: '/tmp/fake-backup',
      targetEmail: 'titular@exemplo.test',
      dryRun: true,
      confirmProduction: true,
      referenceDate: undefined,
    });
  });
});
