import type { Metadata } from "next";
import { Card, Notice, PageHeading } from "@/components/ui";
import { mcpResource } from "@/lib/auth";
import { requireUser } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { LEVEL_LABELS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Connect an assistant" };

const STEPS = [
  {
    name: "Claude",
    steps: [
      "Open Settings, then Connectors.",
      "Choose Add custom connector and paste the chat address.",
      "Claude opens this site. Sign in and press Allow.",
    ],
  },
  {
    name: "ChatGPT",
    steps: [
      "Open Settings, then Apps and connectors. Custom connectors may need developer mode turned on, and on a workspace plan an administrator may need to allow them.",
      "Create a connector and paste the chat address.",
      "ChatGPT opens this site. Sign in and press Allow.",
    ],
  },
  {
    name: "Any other assistant",
    steps: [
      "Look for a setting named MCP server, connector or tool, and choose the kind that takes a web address (often called remote or HTTP).",
      "Paste the chat address. No key or password is needed.",
      "The assistant opens this site. Sign in and press Allow.",
    ],
  },
];

/** How a person connects their own AI assistant to the site. */
export default async function ConnectPage() {
  const user = await requireUser();
  const address = mcpResource(getEnv().SITE_URL);

  return (
    <>
      <PageHeading
        title="Connect an assistant"
        lead="Manage the site by chatting with your own AI assistant, such as Claude or ChatGPT. The assistant signs in as you and can do what your level allows, and nothing more."
      />
      {!address ? (
        <Notice tone="bad">
          The chat connection is off because this site does not have a secure (https) address yet.
          It turns on by itself once the site runs on its real address.
        </Notice>
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          <Card className="p-5">
            <label htmlFor="chat-address" className="text-sm font-semibold text-muted">
              Chat address
            </label>
            <input
              id="chat-address"
              readOnly
              value={address}
              className="mt-1.5 w-full rounded-control border border-line bg-tint/60 px-3 py-2.5 font-mono text-[15px]"
            />
            <p className="mt-3 text-sm text-muted">
              This address is not a secret. It only works after someone with an account signs in
              and agrees. You are signed in as {user.email}, level {LEVEL_LABELS[user.role]}.
            </p>
          </Card>
          {STEPS.map((assistant) => (
            <section key={assistant.name}>
              <h2 className="font-display text-lg font-bold">{assistant.name}</h2>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-body">
                {assistant.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          ))}
          <p className="text-sm text-muted">
            Menu names in assistants change from time to time. If a step looks different, search
            the assistant&apos;s help for &quot;custom connector&quot; or &quot;MCP&quot;. Everything
            an assistant does is listed under Activity, marked Chat, with your name. To cut an
            assistant off, a super admin can remove or lower the account it uses, which takes
            effect at once.
          </p>
        </div>
      )}
    </>
  );
}
