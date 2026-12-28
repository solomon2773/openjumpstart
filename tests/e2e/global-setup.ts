import { rm } from "node:fs/promises";
import { E2E_MEDIA_DIR } from "../../playwright.config";
import pg from "pg";

/**
 * Empties the test database before the run, so every run starts from a
 * site with no accounts. Refuses to touch a database whose name does not
 * end in "_test", so a mistake in the settings cannot wipe a real site.
 */
export default async function globalSetup() {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) {
    throw new Error("Set E2E_DATABASE_URL to a PostgreSQL database that is safe to empty.");
  }
  const databaseName = new URL(url).pathname.replace(/^\//, "");
  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to empty "${databaseName}". The end-to-end test database name must end in "_test".`,
    );
  }

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      `truncate table users, invitations, permission_settings, activity_log, rate_limits,
         verifications, content_items, preview_drafts, categories, redirects, site_settings,
         site_settings_versions, oauth_clients, jwks, media, subscribers, secrets, donations, imports cascade`,
    );
  } finally {
    await client.end();
  }
  await rm(E2E_MEDIA_DIR, { recursive: true, force: true });
}
