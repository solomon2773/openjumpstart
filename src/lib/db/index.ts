import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;
/** The handle passed to the function given to `db.transaction(...)`. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// Reuse one connection pool across hot reloads in development.
const globalForDb = globalThis as unknown as {
  openjumpstartPool?: Pool;
  openjumpstartDb?: Database;
};

export function getPool(): Pool {
  if (!globalForDb.openjumpstartPool) {
    const env = getEnv();
    globalForDb.openjumpstartPool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      // Managed databases often sign their certificate with their own
      // authority (Amazon RDS does). Naming it here encrypts the connection
      // and checks that the server is the real one. Leave "sslmode" out of
      // DATABASE_URL when this is set, because it would take priority.
      ...(env.DATABASE_CA_CERT
        ? { ssl: { ca: env.DATABASE_CA_CERT.replace(/\\n/g, "\n"), rejectUnauthorized: true } }
        : {}),
    });
  }
  return globalForDb.openjumpstartPool;
}

export function getDb(): Database {
  if (!globalForDb.openjumpstartDb) {
    globalForDb.openjumpstartDb = drizzle(getPool(), { schema });
  }
  return globalForDb.openjumpstartDb;
}

export { schema };
