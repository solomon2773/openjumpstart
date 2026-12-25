/**
 * Runs once when the server starts.
 *
 * It updates the database tables, so installing or upgrading the app needs
 * no separate database step. Set DATABASE_AUTO_MIGRATE=false to turn this
 * off and run `npm run db:migrate` yourself.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.DATABASE_AUTO_MIGRATE === "false") return;
  // During `next build` there is no database to talk to.
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { runMigrations } = await import("@/lib/db/migrate");
  await runMigrations();
  console.log("openjumpstart: database is up to date.");
}
