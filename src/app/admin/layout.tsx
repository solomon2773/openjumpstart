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

  const items: NavItem[] = [{ href: "/admin", label: "Dashboard" }];
  if (await userCan(user, "users.manage")) {
    items.push({ href: "/admin/users", label: "People" });
  }
  items.push({ href: "/admin/permissions", label: "Permission levels" });
  if (await userCan(user, "activity.view")) {
    items.push({ href: "/admin/activity", label: "Activity" });
  }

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
