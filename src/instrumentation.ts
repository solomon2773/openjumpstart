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
  startClock();
}

const ONE_MINUTE = 60_000;
const globalForClock = globalThis as unknown as { openjumpstartClock?: NodeJS.Timeout };

/**
 * Once a minute the app calls its own clock address, which publishes the
 * drafts whose scheduled time has come. With several copies of the app
 * running, each one checks; publishing locks the row, so a draft is still
 * published only once.
 */
function startClock() {
  if (globalForClock.openjumpstartClock) return;
  const secret = process.env.AUTH_SECRET;
  if (!secret) return;
  const tick = async () => {
    try {
      const { clockToken } = await import("@/lib/clock");
      const port = process.env.PORT ?? "3000";
      await fetch(`http://127.0.0.1:${port}/api/internal/clock`, {
        method: "POST",
        headers: { authorization: `Bearer ${await clockToken(secret)}` },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      console.error("openjumpstart: the once-a-minute check failed.", error);
    }
  };
  globalForClock.openjumpstartClock = setInterval(tick, ONE_MINUTE);
  // The timer must not keep the server alive when it is asked to stop.
  globalForClock.openjumpstartClock.unref();
}
