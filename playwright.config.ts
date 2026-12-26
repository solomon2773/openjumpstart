import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: a real browser walks through setup, invitations and
 * permissions against a real database.
 *
 * They need a PostgreSQL database that is safe to empty, named in
 * E2E_DATABASE_URL. Its name must end in "_test" (see tests/e2e/global-setup.ts).
 * Run `npm run build` first.
 */
const port = Number(process.env.E2E_PORT ?? 3000);
const baseURL = `http://localhost:${port}`;

export const E2E_SETUP_TOKEN = "e2e-setup-code-not-a-real-secret";
export const E2E_FAKE_STRIPE = "http://127.0.0.1:4010";
export const E2E_FAKE_PAYPAL = "http://127.0.0.1:4011";
/** A stand-in for the search engines' IndexNow address. */
export const E2E_FAKE_INDEXNOW = "http://127.0.0.1:4013";
/** A stand-in AI service for the built-in chat tests. */
export const E2E_FAKE_AI = "http://127.0.0.1:4012";
/** A stand-in for an existing website, for the "Copy a site" tests. */
export const E2E_FAKE_SITE = "http://127.0.0.1:4014";
/** A second stand-in, built the way the sites of app builders often are. */
export const E2E_FAKE_SITE_2 = "http://127.0.0.1:4016";
/** A stand-in for a private service that the copier must never reach. */
export const E2E_PRIVATE_SERVICE = "http://127.0.0.1:4015";
/** Uploaded test pictures go to a throwaway folder, emptied before each run. */
export const E2E_MEDIA_DIR = path.join(os.tmpdir(), "openjumpstart-e2e-media");

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  // The steps build on each other, so run them in order in one worker.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Set E2E_BROWSER_CHANNEL=chrome to use an installed Chrome.
        channel: process.env.E2E_BROWSER_CHANNEL || undefined,
      },
    },
  ],
  webServer: {
    command: "npm start",
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      SITE_URL: baseURL,
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "",
      // Fixed values for tests only. Real sites set their own secrets.
      AUTH_SECRET: "e2e-only-secret-e2e-only-secret-e2e-only",
      SETUP_TOKEN: E2E_SETUP_TOKEN,
      MEDIA_DIR: E2E_MEDIA_DIR,
      // Stand-ins for Stripe and PayPal, started by the donation tests.
      STRIPE_API_BASE: E2E_FAKE_STRIPE,
      PAYPAL_API_BASE: E2E_FAKE_PAYPAL,
      INDEXNOW_ENDPOINT: `${E2E_FAKE_INDEXNOW}/indexnow`,
      // The copier refuses private addresses. Only these two stand-ins are let through.
      IMPORT_ALLOW_HOSTS: [E2E_FAKE_SITE, E2E_FAKE_SITE_2].map((site) => new URL(site).host).join(","),
      IMPORT_PAUSE_MS: "0",
    },
  },
});
