import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

export type Database = PostgresJsDatabase<typeof schema>;

/** Creates a Drizzle client plus the raw sql handle (needed to close the pool / run migrations). */
export function createDb(databaseUrl: string): { db: Database; sql: postgres.Sql } {
  const sql = postgres(databaseUrl, { max: 10 });
  const db = drizzle(sql, { schema });
  return { db, sql };
}
