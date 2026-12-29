import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { AdminNav, type NavItem } from "@/components/admin-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { requireUser, userCan } from "@/lib/auth/session";
import { LEVEL_LABELS } from "@/lib/permissions";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin · openjumpstart" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Loading…</p>}>
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}

async function AdminFrame({ children }: { children: ReactNode }) {
  const user = await requireUser();

  const [draft, publish, design, people, activity, donations, mailingList, settings, chat, copySite] = await Promise.all([
    userCan(user, "content.draft"),
    userCan(user, "content.publish"),
    userCan(user, "design.edit"),
    userCan(user, "users.manage"),
    userCan(user, "activity.view"),
    userCan(user, "donations.view"),
    userCan(user, "mailing_list.view"),
    userCan(user, "settings.manage"),
    userCan(user, "assistant.use"),
    userCan(user, "site.import"),
  ]);
  const items: NavItem[] = [{ href: "/admin", label: "Dashboard" }];
  if (chat) items.push({ href: "/admin/chat", label: "Chat" });
  if (draft) {
    items.push(
      { href: "/admin/content/page", label: "Pages" },
      { href: "/admin/content/post", label: "Blog posts" },
    );
    if (publish) items.push({ href: "/admin/categories", label: "Blog categories" });
    items.push({ href: "/admin/media", label: "Pictures" });
    items.push(
      { href: "/admin/content/event", label: "Events" },
      { href: "/admin/content/program", label: "Programs" },
      { href: "/admin/content/testimonial", label: "Testimonials" },
      { href: "/admin/content/project", label: "Donation projects" },
    );
  }
  if (design) {
    items.push(
      { href: "/admin/settings/theme", label: "Design" },
      { href: "/admin/settings/menus", label: "Menus" },
      { href: "/admin/settings/site", label: "Site details" },
      { href: "/admin/settings/languages", label: "Languages" },
      { href: "/admin/settings/search", label: "Search engines and AI" },
    );
  }
  if (donations) items.push({ href: "/admin/donations", label: "Donations" });
  if (settings) {
    items.push(
      { href: "/admin/settings/donations", label: "Donation settings" },
      { href: "/admin/settings/assistant", label: "Built-in chat" },
    );
  }
  if (mailingList) items.push({ href: "/admin/subscribers", label: "Mailing list" });
  if (copySite) items.push({ href: "/admin/import", label: "Copy a site" });
  items.push({ href: "/admin/connect", label: "Connect an assistant" });
  if (people) items.push({ href: "/admin/users", label: "People" });
  items.push({ href: "/admin/permissions", label: "Permission levels" });
  if (activity) items.push({ href: "/admin/activity", label: "Activity" });

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="flex flex-col gap-5 border-b border-line-soft bg-surface p-4 md:w-64 md:shrink-0 md:border-r md:border-b-0 md:p-5">
        <Link href="/" className="px-2 font-display text-lg font-extrabold tracking-tight">
          openjumpstart
        </Link>
        <AdminNav items={items} />
        <div className="mt-auto flex flex-col gap-3 border-t border-line-soft px-2 pt-4">
          <p className="text-sm">
            <span className="block font-semibold break-words">{user.name}</span>
            <span className="block break-all text-muted">{user.email}</span>
            <span className="block text-muted">{LEVEL_LABELS[user.role]}</span>
          </p>
          <SignOutButton />
        </div>
      </aside>
      <main className="min-w-0 flex-1 bg-tint p-5 md:p-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}
