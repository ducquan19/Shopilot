import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";

import { createDrizzleClient } from "./client.ts";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

export async function runMigrations(pool: Pool): Promise<void> {
  await migrate(createDrizzleClient(pool), { migrationsFolder });
}
