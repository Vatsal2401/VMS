import { z } from "zod";

/**
 * Typed, validated environment configuration.
 * Centralising this (single source) means the rest of the app never touches
 * `process.env` directly — it depends on this typed object instead.
 */
const EnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(8),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Collapse repeated detections from one camera within this window into a single alert. */
  DETECTION_COOLDOWN_SECONDS: z.coerce.number().int().nonnegative().default(5),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24 * 7),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
