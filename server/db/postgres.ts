import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

let pool: Pool | null = null;

export function getPostgresPool(): Pool | null {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;

  if (!pool) {
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
}

export async function initPostgresSchema(): Promise<boolean> {
  const pgPool = getPostgresPool();
  if (!pgPool) return false;

  const schemaPath = path.resolve(import.meta.dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  await pgPool.query(sql);
  return true;
}
