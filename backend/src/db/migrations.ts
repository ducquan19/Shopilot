import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";

import { createDrizzleClient } from "./client.ts";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Arbitrary constant key of the Postgres advisory lock that serializes migrations. */
const MIGRATION_LOCK_KEY = 721_009;

/**
 * Apply pending migrations. Processes starting together (several server instances, or test
 * files run in parallel) take turns through an advisory lock instead of racing on `CREATE`.
 */
export async function runMigrations(pool: Pool): Promise<void> {
  const lock = await pool.connect();
  try {
    await lock.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    await migrate(createDrizzleClient(pool), { migrationsFolder });
  } finally {
    await lock.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]).catch(() => undefined);
    lock.release();
  }
}
