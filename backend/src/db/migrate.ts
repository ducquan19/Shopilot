import { z } from "zod";

import { createPool } from "./client.ts";
import { runMigrations } from "./migrations.ts";

const databaseUrl = z.string().url().parse(process.env.DATABASE_URL);
const pool = createPool(databaseUrl);

try {
  await runMigrations(pool);
} finally {
  await pool.end();
}
