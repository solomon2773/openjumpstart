import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { getDb, schema } from "@/lib/db";
import { enabledSocialProviders, getEnv } from "@/lib/env";
import { logActivity } from "@/lib/activity";
import { isLevel } from "@/lib/permissions";
import { decideAdmission } from "./admission";
import { COOKIE_PREFIX } from "./constants";
import { getApprovedInvitation } from "./invite-scope";
import {
  findPendingInvitationByEmail,
  findPendingInvitationById,
  markInvitationsAccepted,
} from "./invitations";

export const MIN_PASSWORD_LENGTH = 12;

/** The address assistants connect to, or null when chat cannot be offered. */
export function mcpResource(siteUrl: string): string | null {
  const url = new URL(siteUrl);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  // The standard only allows plain http on the same computer, for testing.
  if (url.protocol !== "https:" && !loopback) return null;
  return `${url.origin}/api/mcp`;
}

/**
 * The plugins behind the chat connection. An assistant such as Claude or
 * ChatGPT sends the person to this site's own sign-in page, the person
 * agrees on a consent page, and the assistant receives a token that is
 * only valid for this site's chat address. It never sees a password.
 */
function chatConnectionPlugins(siteUrl: string) {
  const resource = mcpResource(siteUrl);
  if (!resource) {
    console.warn(
      "openjumpstart: the chat connection is off because SITE_URL is not an https:// address.",
    );
    return [];
  }
  return [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource,
      // Assistants introduce themselves in one of two standard ways. Both
      // are accepted. Introducing itself gives an assistant no access: a
      // person with an account must still sign in and agree.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
    }),
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
  ];
}

/** The pending invitation that entitles this email to an account, if any. */
async function invitationFor(email: string) {
  const approved = getApprovedInvitation();
  if (approved) {
    const invitation = await findPendingInvitationById(approved.invitationId);
    return invitation && invitation.email === email.toLowerCase() ? invitation : null;
  }
  return findPendingInvitationByEmail(email);
}

function createAuth() {
  const env = getEnv();
  const social = enabledSocialProviders();

  return betterAuth({
    appName: "openjumpstart",
    baseURL: env.SITE_URL,
    secret: env.AUTH_SECRET,
    trustedOrigins: [env.SITE_URL],
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      usePlural: true,
      transaction: true,
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    socialProviders: {
      ...(social.includes("google")
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID!,
              clientSecret: env.GOOGLE_CLIENT_SECRET!,
            },
          }
        : {}),
      ...(social.includes("github")
        ? {
            github: {
              clientId: env.GITHUB_CLIENT_ID!,
              clientSecret: env.GITHUB_CLIENT_SECRET!,
            },
          }
        : {}),
    },
    account: {
      // A Google or GitHub sign-in joins an existing account only when that
      // service has verified the email address AND the address is verified
      // here. No service is trusted to skip the first check.
      accountLinking: {
        enabled: true,
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: true,
          defaultValue: "contributor",
          // People can never set their own level through a sign-up form.
          input: false,
        },
      },
      // Invitation only: see src/lib/auth/admission.ts for the rule.
      validateUserInfo: async ({ user, source }) => {
        const email = typeof user.email === "string" ? user.email : undefined;
        const decision = await decideAdmission(
          {
            action: source.action,
            method: source.method,
            email,
            emailVerified: user.emailVerified === true,
          },
          {
            approvedEmail: getApprovedInvitation()?.email,
            hasPendingInvitation: async (address) =>
              (await findPendingInvitationByEmail(address)) !== null,
          },
        );
        if (!decision.allowed) {
          return { error: decision.error, errorDescription: decision.description };
        }
      },
    },
    databaseHooks: {
      user: {
        create: {
          // A second lock on the same door: no invitation, no account. This
          // is also where the invited level is written onto the new account.
          before: async (user) => {
            const invitation = await invitationFor(user.email);
            if (!invitation || !isLevel(invitation.role)) return false;
            return { data: { ...user, role: invitation.role } };
          },
          after: async (user) => {
            await markInvitationsAccepted(user.email, user.id);
            await logActivity({
              actor: { id: user.id, email: user.email },
              channel: "system",
              action: "user.joined",
              summary: `${user.email} accepted an invitation and joined.`,
            });
          },
        },
      },
    },
    rateLimit: {
      enabled: process.env.NODE_ENV === "production",
      storage: "database",
    },
    advanced: {
      cookiePrefix: COOKIE_PREFIX,
    },
    // The token address belongs to the chat connection, not the JWT plugin.
    disabledPaths: ["/token"],
    // nextCookies must stay last.
    plugins: [...chatConnectionPlugins(env.SITE_URL), nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { openjumpstartAuth?: Auth };

/** The sign-in system. Created on first use so builds need no settings. */
export function getAuth(): Auth {
  if (!globalForAuth.openjumpstartAuth) {
    globalForAuth.openjumpstartAuth = createAuth();
  }
  return globalForAuth.openjumpstartAuth;
}
