/**
 * Minimal, dependency-light migration runner.
 * Applies every *.sql file in ./migrations once, in filename order, tracked in
 * the `_migrations` table. Idempotent — safe to run on every container start.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { loadConfig } from "../config.ts";

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "migrations");

export async function runMigrations(databaseUrl: string): Promise<void> {
  const sql = postgres(databaseUrl, { max: 1 });
  try {
    await sql`CREATE TABLE IF NOT EXISTS _migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`;

    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const [already] = await sql`SELECT 1 FROM _migrations WHERE name = ${file}`;
      if (already) continue;

      const ddl = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(ddl);
        await tx`INSERT INTO _migrations (name) VALUES (${file})`;
      });
      console.log(`[migrate] applied ${file}`);
    }
    console.log("[migrate] up to date");
  } finally {
    await sql.end();
  }
}

// Allow `bun run src/db/migrate.ts` as a standalone step.
if (import.meta.main) {
  const config = loadConfig();
  await runMigrations(config.DATABASE_URL);
}
