import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { SiteFrame } from "@/components/site/frame";
import {
  BlogIndex,
  EventsIndex,
  ItemView,
  ProgramsIndex,
  Welcome,
} from "@/components/site/views";
import { DonatePage } from "@/components/site/donate-page";
import { type PublicItem, getPublicSettings } from "@/lib/content/public";
import { itemData, organizationData, safeJson, websiteData } from "@/lib/seo/documents";
import { getEnv } from "@/lib/env";
import { setSiteLanguage } from "@/lib/site/locale";
import { wordsFor } from "@/lib/site/words";
import { languageLinks, pathOf, resolveRoute } from "@/lib/site/router";

/**
 * Every public page comes through here.
 *
 * The first visit to an address renders the whole page before answering,
 * so visitors and crawlers always get complete HTML and the right status
 * (200, 308 or 404). After that it is served from memory until something
 * is published.
 */
type Props = { params: Promise<{ path?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const segments = (await params).path ?? [];
  if (segments[0] === BUILD_CHECK) return {};
  const resolved = await resolveRoute(segments);
  const { route, locale, plan } = resolved;
  const [site, search, languages] = await Promise.all([
    getPublicSettings("site", locale),
    getPublicSettings("search"),
    languageLinks(resolved),
  ]);
  const base = getEnv().SITE_URL.replace(/\/$/, "");
  const url = `${base}${pathOf(segments) === "/" ? "" : pathOf(segments)}`;

  const w = wordsFor(locale);
  let title = "";
  let description = site.tagline;
  let picture = "";
  let hidden = false;
  if (route.kind === "item") {
    const { data, type, slug } = route.item;
    title = type === "page" && slug === "" ? "" : data.title;
    description = data.description || description;
    picture = (data.image as { src?: string } | undefined)?.src ?? "";
    hidden = data.noindex === true;
  } else if (route.kind === "blog") {
    title = route.category ? route.category.name : w.blog;
    description = route.category?.description || description;
  } else if (route.kind === "events") title = w.events;
  else if (route.kind === "programs") title = w.programs;
  else if (route.kind === "donate") title = w.donate;
  else if (route.kind === "not_found") {
    return { title: { absolute: `${w.pageNotFound} · ${site.name}` }, robots: { index: false } };
  }

  const fullTitle = title
    ? `${title} · ${site.name}`
    : site.tagline
      ? `${site.name}: ${site.tagline}`
      : site.name;
  const images = picture
    ? [picture.startsWith("/") ? `${base}${picture}` : picture]
    : undefined;
  return {
    title: { absolute: fullTitle },
    description: description || undefined,
    alternates: {
      canonical: url,
      // The same page in the site's other languages, for search engines.
      ...(languages.filter((language) => language.exact).length > 1
        ? {
            languages: {
              ...Object.fromEntries(languages.filter((language) => language.exact).map((language) => [language.code, `${base}${language.href === "/" ? "" : language.href}`])),
              ...(languages.some((language) => language.exact && language.code === plan.main)
                ? { "x-default": `${base}${languages.find((language) => language.code === plan.main)!.href.replace(/^\/$/, "")}` }
                : {}),
            },
          }
        : {}),
      types: {
        "application/atom+xml": `${base}/feed.xml`,
        // The same page as plain Markdown, which AI assistants read easily.
        ...(route.kind === "item" && !hidden && search.visible
          ? { "text/markdown": `${base}${pathOf(segments) === "/" ? "/index" : pathOf(segments)}.md` }
          : {}),
      },
    },
    robots:
      hidden || route.kind === "welcome" || !search.visible ? { index: false, follow: false } : undefined,
    verification: {
      ...(search.googleVerification ? { google: search.googleVerification } : {}),
      ...(search.bingVerification ? { other: { "msvalidate.01": search.bingVerification } } : {}),
    },
    openGraph: {
      title: title || site.name,
      description: description || undefined,
      url,
      siteName: site.name,
      locale,
      type: route.kind === "item" && route.item.type === "post" ? "article" : "website",
      images,
    },
    twitter: { card: images ? "summary_large_image" : "summary" },
  };
}

/**
 * Next.js wants at least one address to try while building. This one is
 * never looked up in the database, so the build still needs no database.
 * Every real address is rendered on its first visit and then remembered.
 */
const BUILD_CHECK = "__build-check";

export function generateStaticParams() {
  return [{ path: [BUILD_CHECK] }];
}

export default async function SitePage({ params }: Props) {
  const segments = (await params).path ?? [];
  if (segments[0] === BUILD_CHECK) notFound();
  const resolved = await resolveRoute(segments);
  const { route, locale, plan, rest } = resolved;
  if (route.kind === "not_found") notFound();
  if (route.kind === "redirect") {
    if (route.lasting) permanentRedirect(route.to);
    redirect(route.to);
  }
  // Everything drawn below reads the page's language from here.
  setSiteLanguage(plan, locale, await languageLinks(resolved));
  return (
    <SiteFrame>
      <StructuredData segments={segments} home={rest.length === 0} locale={locale} item={route.kind === "item" ? route.item : null} />
      {route.kind === "item" ? (
        <ItemView
          type={route.item.type}
          slug={route.item.slug}
          data={route.item.data}
          publishedAt={route.item.publishedAt}
        />
      ) : route.kind === "blog" ? (
        <BlogIndex category={route.category} />
      ) : route.kind === "events" ? (
        <EventsIndex />
      ) : route.kind === "programs" ? (
        <ProgramsIndex />
      ) : route.kind === "donate" ? (
        <DonatePage />
      ) : (
        <Welcome />
      )}
    </SiteFrame>
  );
}

/**
 * Facts about the page in the form search engines and AI assistants read
 * (schema.org): who runs the site, and what this article, event or list of
 * questions is.
 */
async function StructuredData({ segments, home, locale, item }: { segments: string[]; home: boolean; locale: string; item: PublicItem | null }) {
  const [site, search] = await Promise.all([getPublicSettings("site", locale), getPublicSettings("search")]);
  const base = getEnv().SITE_URL.replace(/\/$/, "");
  const path = pathOf(segments);
  const blocks: unknown[] = [];
  if (home) {
    blocks.push(
      organizationData({
        name: site.name,
        url: base,
        kind: search.kind,
        tagline: site.tagline,
        logo: site.logo.src,
        email: site.email,
        phone: site.phone,
        address: site.address,
        social: site.social.map((profile) => profile.href).filter((href) => href.startsWith("https://")),
      }),
      websiteData({ name: site.name, url: base }),
    );
  }
  if (item) {
    blocks.push(
      ...itemData({
        site: base,
        siteName: site.name,
        type: item.type,
        url: `${base}${path === "/" ? "" : path}` || base,
        data: item.data,
        publishedAt: item.createdAt,
        updatedAt: item.publishedAt,
      }),
    );
  }
  return blocks.map((block, index) => (
    <script key={index} type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson(block) }} />
  ));
}
