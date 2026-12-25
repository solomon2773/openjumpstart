import "server-only";
import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { getPool } from "./index";

// Any fixed number works. It only has to be the same for every copy of the
// app that shares a database.
const MIGRATION_LOCK_ID = 7_265_001;

/**
 * Brings the database tables up to date. Safe to run on every start, and
 * safe when several copies of the app start at once: a database lock makes
 * them take turns.
 */
export async function runMigrations(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    try {
      await migrate(drizzle(client), {
        migrationsFolder: path.join(process.cwd(), "drizzle"),
      });
    } finally {
      await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
    }
  } finally {
    client.release();
  }
}
