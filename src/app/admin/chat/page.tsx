import type { Metadata } from "next";
import Link from "next/link";
import { Chat } from "@/components/admin/chat";
import { NoAccess } from "@/components/no-access";
import { Notice, PageHeading } from "@/components/ui";
import { getAssistantModel } from "@/lib/assistant/model";
import { requireUser, userCan } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Chat" };

/** The built-in chat: manage the site by asking for changes in plain words. */
export default async function ChatPage() {
  const user = await requireUser();
  if (!(await userCan(user, "assistant.use"))) return <NoAccess />;
  const [assistant, canSetUp] = await Promise.all([getAssistantModel(), userCan(user, "settings.manage")]);
  return (
    <>
      <PageHeading
        title="Chat"
        lead="Manage the site by asking for what you want. The assistant can do what your level allows, and nothing more."
      />
      {assistant.ready ? (
        <Chat assistantName="Assistant" personName={user.name || "You"} />
      ) : (
        <Notice tone="bad">
          {assistant.problem}{" "}
          {canSetUp ? (
            <Link href="/admin/settings/assistant" className="underline">
              Open the built-in chat settings
            </Link>
          ) : (
            "Ask an admin to set it up."
          )}
        </Notice>
      )}
      <p className="text-sm text-muted">
        Prefer your own assistant, such as Claude or ChatGPT?{" "}
        <Link href="/admin/connect" className="underline">
          Connect it to the site
        </Link>
        .
      </p>
    </>
  );
}
