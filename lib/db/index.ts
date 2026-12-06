import "server-only";

import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema/index";

export type MemoraPgDatabase = NeonDatabase<typeof schema>;

declare global {
  var __memoraPgPool: Pool | undefined;
  var __memoraPgDb: MemoraPgDatabase | undefined;
}

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Check your server environment variables."
    );
  }
  return url;
}

/**
 * Centralized server-only Neon PostgreSQL + Drizzle ORM client.
 * Uses `@neondatabase/serverless` Pool so interactive SQL transactions
 * (`db.transaction(...)`) are supported across serverless and Node runtimes.
 */
export function getDb(): MemoraPgDatabase {
  if (globalThis.__memoraPgDb) {
    return globalThis.__memoraPgDb;
  }

  const pool =
    globalThis.__memoraPgPool ??
    new Pool({
      connectionString: getDatabaseUrl(),
    });

  const db = drizzle(pool, { schema });

  globalThis.__memoraPgPool = pool;
  globalThis.__memoraPgDb = db;

  return db;
}

export const db: MemoraPgDatabase = new Proxy({} as MemoraPgDatabase, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export * from "./schema/index";
