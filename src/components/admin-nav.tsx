"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string };

export function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-row flex-wrap gap-1 md:flex-col">
      {items.map((item) => {
        const current =
          item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={
              current
                ? "rounded-control bg-ink px-3.5 py-2.5 font-semibold text-white"
                : "rounded-control px-3.5 py-2.5 font-medium text-ink hover:bg-tint"
            }
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
