import "server-only";
import { z } from "zod";

/**
 * Settings read from environment variables.
 *
 * They are read the first time they are needed, not when the file is loaded,
 * so the app can be built (for example into a Docker image) without them.
 */
const schema = z.object({
  SITE_URL: z.url(),
  DATABASE_URL: z.string().min(1),
  /** The certificate authority of the database server, as PEM text. */
  DATABASE_CA_CERT: z.string().optional(),
  AUTH_SECRET: z
    .string()
    .min(32, "AUTH_SECRET must be at least 32 characters long"),
  SETUP_TOKEN: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  // Where uploaded pictures are kept: a folder, or an S3-compatible bucket.
  MEDIA_STORAGE: z.enum(["local", "s3"]).default("local"),
  MEDIA_DIR: z.string().min(1).default("./data/media"),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ENDPOINT: z.url().optional(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional(),
  DATABASE_AUTO_MIGRATE: z.enum(["true", "false"]).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

function emptyToUndefined(value: string | undefined) {
  return value === undefined || value.trim() === "" ? undefined : value;
}

export function getEnv(): Env {
  if (cached) return cached;
  const raw = Object.fromEntries(
    Object.keys(schema.shape).map((key) => [
      key,
      emptyToUndefined(process.env[key]),
    ]),
  );
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `openjumpstart is missing required settings. Check your .env file:\n${problems}`,
    );
  }
  if (parsed.data.MEDIA_STORAGE === "s3" && !parsed.data.S3_BUCKET) {
    throw new Error("openjumpstart: MEDIA_STORAGE is s3, so S3_BUCKET must be set too.");
  }
  cached = parsed.data;
  return cached;
}

export type SocialProvider = "google" | "github";

/** Which outside sign-in services the site owner has set up. */
export function enabledSocialProviders(): SocialProvider[] {
  const env = getEnv();
  const providers: SocialProvider[] = [];
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) providers.push("google");
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) providers.push("github");
  return providers;
}
