import pg from 'pg';
import { loadEnv } from '../config/env.js';

const { Pool } = pg;

let pool = null;

export function getPool() {
  if (pool) return pool;
  const env = loadEnv();
  const isLocal = /localhost|127\.0\.0\.1|postgres:5432/.test(env.DATABASE_URL);
  const needsSsl = !isLocal && !env.DATABASE_URL.includes('sslmode=disable');

  pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: env.NODE_ENV === 'production' ? 5 : 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000,
    ssl: needsSsl ? { rejectUnauthorized: false } : false
  });
  return pool;
}

export async function query(text, params = []) {
  return getPool().query(text, params);
}

export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
