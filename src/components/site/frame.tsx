/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { getPublicSettings } from "@/lib/content/public";
import type { LinkItem } from "@/lib/settings/definitions";
import { isRightToLeft } from "@/lib/site/languages";
import { local, siteLanguage, words } from "@/lib/site/locale";
import { themeVariables } from "@/lib/theme";

/**
 * A link that works for both pages on this site and other websites. A
 * link to a page of this site stays in the language of the page it is on.
 */
export function SmartLink({
  href: given,
  className,
  children,
  current,
  lang,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  /** Marks the link to the page the visitor is on. */
  current?: boolean;
  /** The language the link leads to, when that differs from the page's. */
  lang?: string;
}) {
  const href = lang ? given : local(given);
  if (href.startsWith("/")) {
    return (
      <Link href={href} className={className} aria-current={current ? "page" : undefined} hrefLang={lang} lang={lang}>
        {children}
      </Link>
    );
  }
  const external = /^https?:\/\//i.test(href);
  return (
    <a href={href} className={className} rel={external ? "noopener noreferrer" : undefined}>
      {children}
    </a>
  );
}

export const container = "mx-auto w-full max-w-[1200px] px-6";

function NavLinks({ items, className }: { items: LinkItem[]; className: string }) {
  return items.map((item) => (
    <SmartLink key={`${item.href}-${item.label}`} href={item.href} className={className}>
      {item.label}
    </SmartLink>
  ));
}

/** The header and footer around every public page. */
export async function SiteFrame({ children }: { children: ReactNode }) {
  const { locale, alternates } = siteLanguage();
  const w = words();
  const [site, menus, theme] = await Promise.all([
    getPublicSettings("site", locale || undefined),
    getPublicSettings("menus", locale || undefined),
    getPublicSettings("theme"),
  ]);
  return (
    <div
      style={themeVariables(theme) as CSSProperties}
      className="site-theme flex flex-1 flex-col"
      lang={locale || undefined}
      dir={locale && isRightToLeft(locale) ? "rtl" : undefined}
    >
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-control focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
      >
        {w.skip}
      </a>
      <header className="border-b border-line-soft bg-surface">
        <div
          className={`${container} flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-3.5`}
        >
          <Link href={local("/")} className="flex items-center gap-3">
            {site.logo.src ? (
              <img
                src={site.logo.src}
                alt={site.logo.alt || site.name}
                className="block h-11 w-auto"
              />
            ) : (
              <span className="font-display text-xl font-extrabold tracking-tight">
                {site.name}
              </span>
            )}
          </Link>
          <nav aria-label={w.navMain} className="flex flex-wrap items-center gap-x-7 gap-y-1">
            <NavLinks
              items={menus.header}
              className="py-2.5 text-base font-medium text-ink hover:text-muted"
            />
            {menus.buttonLabel && menus.buttonHref ? (
              <SmartLink
                href={menus.buttonHref}
                className="rounded-control bg-accent px-[22px] py-[11px] text-base font-semibold text-on-accent hover:brightness-95"
              >
                {menus.buttonLabel}
              </SmartLink>
            ) : null}
          </nav>
          {alternates.length > 1 ? (
            // Each language is named in that language, so its speakers recognize it.
            <nav aria-label={w.navLanguage} className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
              {alternates.map((language) => (
                <SmartLink
                  key={language.code}
                  href={language.href}
                  lang={language.code}
                  current={language.current}
                  className={`rounded-full px-3 py-1.5 font-semibold ${language.current ? "bg-ink text-on-ink" : "text-ink hover:bg-tint"}`}
                >
                  {language.name}
                </SmartLink>
              ))}
            </nav>
          ) : null}
        </div>
      </header>
      <main id="content" className="flex-1">
        {children}
      </main>
      <footer className="border-t border-line-soft bg-ink text-white">
        <div className={`${container} flex flex-col gap-8 py-12`}>
          <div className="flex flex-wrap justify-between gap-8">
            <div className="flex max-w-md flex-col gap-2">
              <p className="font-display text-xl font-extrabold">{site.name}</p>
              {site.tagline ? <p className="text-white/80">{site.tagline}</p> : null}
              {site.address ? (
                <p className="whitespace-pre-line text-white/80">{site.address}</p>
              ) : null}
              {site.email ? (
                <a href={`mailto:${site.email}`} className="text-white underline">
                  {site.email}
                </a>
              ) : null}
              {site.phone ? <p className="text-white/80">{site.phone}</p> : null}
            </div>
            {menus.footer.length > 0 ? (
              <nav aria-label={w.navFooter} className="flex flex-col gap-2">
                <NavLinks items={menus.footer} className="text-white hover:underline" />
              </nav>
            ) : null}
            {site.social.length > 0 ? (
              <nav aria-label={w.navSocial} className="flex flex-col gap-2">
                <NavLinks items={site.social} className="text-white hover:underline" />
              </nav>
            ) : null}
          </div>
          <p className="border-t border-white/20 pt-6 text-sm text-white/70">
            {site.legal ? `${site.legal} ` : ""}
            Built with{" "}
            <a href="https://github.com/solomon2773/openjumpstart" className="underline">
              openjumpstart
            </a>
            .
          </p>
        </div>
      </footer>
    </div>
  );
}
