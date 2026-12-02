import "server-only";
import { getDatabase, type DatabaseConnection } from "@netlify/database";

export interface QueryExecutor {
  query: (
    text: string,
    params?: unknown[]
  ) => Promise<{ rows: Record<string, unknown>[] }>;
}

interface PoolClientLike extends QueryExecutor {
  release: () => void;
}

interface PoolLike {
  query: (
    text: string,
    params?: unknown[]
  ) => Promise<{ rows: Record<string, unknown>[] }>;
  connect: () => Promise<PoolClientLike>;
  end?: () => Promise<void>;
}

declare global {
  var __accessHubPgCache:
    | { url: string; conn: DatabaseConnection }
    | undefined;
}

let testConnectionStringOverride: string | undefined;

export function setTestConnectionStringOverride(url: string | undefined): void {
  testConnectionStringOverride = url;
  globalThis.__accessHubPgCache = undefined;
}

export async function closeDbPoolForTests(): Promise<void> {
  const cached = globalThis.__accessHubPgCache;
  globalThis.__accessHubPgCache = undefined;
  testConnectionStringOverride = undefined;
  if (cached) {
    const pool = cached.conn.pool as unknown as PoolLike;
    if (typeof pool.end === "function") {
      await pool.end();
    }
  }
}

export function getDbConnection(): DatabaseConnection {
  const explicitUrl =
    testConnectionStringOverride ||
    process.env.NETLIFY_DB_URL ||
    process.env.DATABASE_URL;

  const cacheKey = explicitUrl || "__netlify_default__";
  if (
    globalThis.__accessHubPgCache &&
    globalThis.__accessHubPgCache.url === cacheKey
  ) {
    return globalThis.__accessHubPgCache.conn;
  }

  const conn = explicitUrl
    ? getDatabase({ connectionString: explicitUrl })
    : getDatabase();

  globalThis.__accessHubPgCache = { url: cacheKey, conn };
  return conn;
}

function getPool(): PoolLike {
  return getDbConnection().pool as unknown as PoolLike;
}

export async function queryRows<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const res = await getPool().query(text, params);
  return res.rows as T[];
}

export async function withTransaction<T>(
  fn: (client: QueryExecutor) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection closed
    }
    throw err;
  } finally {
    client.release();
  }
}
