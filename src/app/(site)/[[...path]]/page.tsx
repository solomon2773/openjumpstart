import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { SiteFrame } from "@/components/site/frame";
import {
  BlogIndex,
  EventsIndex,
  ItemView,
  ProgramsIndex,
  Welcome,
} from "@/components/site/views";
import { DonatePage } from "@/components/site/donate-page";
import { getPublicSettings } from "@/lib/content/public";
import { getEnv } from "@/lib/env";
import { pathOf, resolveRoute } from "@/lib/site/router";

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
  const [route, site] = await Promise.all([resolveRoute(segments), getPublicSettings("site")]);
  const base = getEnv().SITE_URL;
  const url = `${base}${pathOf(segments) === "/" ? "" : pathOf(segments)}`;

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
    title = route.category ? route.category.name : "Blog";
    description = route.category?.description || description;
  } else if (route.kind === "events") title = "Events";
  else if (route.kind === "programs") title = "Programs";
  else if (route.kind === "donate") title = "Donate";
  else if (route.kind === "not_found") {
    return { title: { absolute: `Page not found · ${site.name}` }, robots: { index: false } };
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
    alternates: { canonical: url },
    robots: hidden || route.kind === "welcome" ? { index: false, follow: false } : undefined,
    openGraph: {
      title: title || site.name,
      description: description || undefined,
      url,
      siteName: site.name,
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
  const route = await resolveRoute(segments);
  if (route.kind === "not_found") notFound();
  if (route.kind === "redirect") permanentRedirect(route.to);
  return (
    <SiteFrame>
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
