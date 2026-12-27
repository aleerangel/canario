import { Pool as NeonPool } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { drizzle as drizzleNodePostgres } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool as PgPool } from 'pg';
import * as schema from './schema/index';

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DatabaseConnection {
  db: Database;
  close: () => Promise<void>;
}

function shouldUseNeonDriver(databaseUrl: string): boolean {
  try {
    const parsed = new URL(databaseUrl);
    return parsed.hostname.endsWith('.neon.tech') || parsed.hostname.includes('neon.tech');
  } catch {
    return false;
  }
}

export function createDatabase(databaseUrl: string): DatabaseConnection {
  if (shouldUseNeonDriver(databaseUrl)) {
    const pool = new NeonPool({ connectionString: databaseUrl });
    const db = drizzleNeon(pool, { schema }) as unknown as Database;
    return {
      db,
      close: async () => {
        await pool.end();
      },
    };
  }

  const pool = new PgPool({ connectionString: databaseUrl });
  const db = drizzleNodePostgres(pool, { schema }) as unknown as Database;
  return {
    db,
    close: async () => {
      await pool.end();
    },
  };
}
