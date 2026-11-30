import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().url(),
  AI_SERVICES_URL: z.string().url().default("http://localhost:8000"),
  INTERNAL_TOKEN: z.string().min(32),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** Fixed demo account (F02, listed in the user guide). Unset = no fixed demo account. */
  DEMO_EMAIL: z.string().email().optional(),
  DEMO_PASSWORD: z.string().min(8).optional(),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(env);
}
