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

export async function loadStateFromPostgres<T>(): Promise<T | null> {
  const pgPool = getPostgresPool();
  if (!pgPool) return null;

  const result = await pgPool.query<{ payload: T }>(
    'SELECT payload FROM app_state WHERE id = $1 LIMIT 1',
    ['primary'],
  );
  return result.rows[0]?.payload ?? null;
}

export async function saveStateToPostgres<T>(state: T): Promise<void> {
  const pgPool = getPostgresPool();
  if (!pgPool) return;

  await pgPool.query(
    `INSERT INTO app_state (id, payload, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (id)
     DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
    ['primary', JSON.stringify(state)],
  );
}
