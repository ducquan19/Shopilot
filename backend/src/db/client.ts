import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export function createPool(connectionString: string): Pool {
  return new Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
}

export function createDrizzleClient(pool: Pool) {
  return drizzle(pool);
}
