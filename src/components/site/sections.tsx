 
import { Picture } from "./picture";
import type { CSSProperties, ReactNode } from "react";
import type { ImageValue } from "@/lib/content/fields";
import {
  type PublicItem,
  listPosts,
  listPublished,
  listUpcomingEvents,
} from "@/lib/content/public";
import { type Section, needsLightText } from "@/lib/content/sections";
import { siteLanguage } from "@/lib/site/locale";

/** The language whose content the page lists. Undefined lists every language. */
const shown = () => siteLanguage().locale || undefined;
import { DonateSection, NewsletterSection } from "./forms";
import { SmartLink, container } from "./frame";
import { Band, ButtonLink, SectionHeading, cardBox, cardGrid, displayHeading } from "./parts";
import { ContactDetails, EventCard, PostCard, ProgramCard, TestimonialCard } from "./cards";
import { Prose } from "./prose";

/**
 * One component per kind of section. The names match the list in
 * src/lib/content/sections.ts. Each receives the values an editor filled in,
 * already checked, as `props`.
 */

type Props = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const image = (value: unknown): ImageValue => {
  const v = value as Partial<ImageValue> | undefined;
  return { src: text(v?.src), alt: text(v?.alt) };
};
const list = (value: unknown) => (Array.isArray(value) ? (value as Props[]) : []);
const count = (value: unknown, fallback: number) =>
  typeof value === "number" && value > 0 ? Math.floor(value) : fallback;

function Hero({ props }: { props: Props }) {
  const picture = image(props.image);
  const centered = props.layout === "center" || !picture.src;
  return (
    <section className="bg-tint">
      <div
        className={`${container} flex flex-wrap items-center gap-12 py-16 md:pt-[72px] md:pb-20 ${centered ? "justify-center text-center" : ""}`}
      >
        <div
          className={`flex min-w-0 flex-[1_1_460px] flex-col gap-6 ${centered ? "max-w-3xl items-center" : "items-start"}`}
        >
          {text(props.eyebrow) ? (
            <p className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-semibold tracking-wide text-body uppercase">
              {text(props.eyebrow)}
            </p>
          ) : null}
          <h1 className="font-display text-[clamp(38px,5vw,64px)] leading-[1.06] font-extrabold tracking-tight">
            {text(props.heading)}
          </h1>
          {text(props.text) ? (
            <p className="max-w-xl text-[19px] text-body">{text(props.text)}</p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={text(props.primaryHref)} label={text(props.primaryLabel)} />
            <ButtonLink
              href={text(props.secondaryHref)}
              label={text(props.secondaryLabel)}
              variant="outline"
            />
          </div>
        </div>
        {centered ? null : (
          <div className="min-w-0 flex-[1_1_400px]">
            <Picture
              value={picture}
              eager
              className="block h-auto w-full rounded-card border border-line"
            />
          </div>
        )}
      </div>
    </section>
  );
}

function TextSection({ props }: { props: Props }) {
  return (
    <Band narrow>
      <div className="flex flex-col gap-5">
        {text(props.heading) ? <h2 className={displayHeading}>{text(props.heading)}</h2> : null}
        <Prose markdown={text(props.body)} />
      </div>
    </Band>
  );
}

function ImageText({ props }: { props: Props }) {
  const left = props.imageSide === "left";
  return (
    <Band>
      <div className={`flex flex-wrap items-center gap-12 ${left ? "flex-row-reverse" : ""}`}>
        <div className="flex min-w-0 flex-[1_1_420px] flex-col items-start gap-5">
          {text(props.heading) ? <h2 className={displayHeading}>{text(props.heading)}</h2> : null}
          <Prose markdown={text(props.body)} />
          <ButtonLink href={text(props.buttonHref)} label={text(props.buttonLabel)} />
        </div>
        <div className="min-w-0 flex-[1_1_400px]">
          <Picture
            value={image(props.image)}
            className="block h-auto w-full rounded-card border border-line"
          />
        </div>
      </div>
    </Band>
  );
}

function Cards({ props }: { props: Props }) {
  return (
    <Band tone="tint">
      <SectionHeading heading={text(props.heading)} intro={text(props.intro)} />
      <div className={cardGrid}>
        {list(props.items).map((item, index) => (
          <article key={index} className={cardBox}>
            <Picture value={image(item.image)} className="aspect-[3/2] w-full object-cover" />
            <div className="flex flex-1 flex-col gap-2 p-6">
              <h3 className="font-display text-xl font-bold">{text(item.title)}</h3>
              {text(item.text) ? <p className="text-body">{text(item.text)}</p> : null}
              {text(item.href) && text(item.linkLabel) ? (
                <SmartLink href={text(item.href)} className="mt-auto pt-2 font-semibold underline">
                  {text(item.linkLabel)}
                </SmartLink>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </Band>
  );
}

function Stats({ props }: { props: Props }) {
  return (
    <Band>
      <SectionHeading heading={text(props.heading)} />
      <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {list(props.items).map((item, index) => (
          <div key={index} className="flex flex-col-reverse gap-1 rounded-card border border-line p-6">
            <dt className="text-body">{text(item.label)}</dt>
            <dd className="font-display text-4xl font-extrabold">{text(item.value)}</dd>
          </div>
        ))}
      </dl>
    </Band>
  );
}

function CallToAction({ props }: { props: Props }) {
  const tone = text(props.tone) || "accent";
  const colors = {
    accent: "bg-accent text-on-accent",
    dark: "bg-ink text-on-ink",
    tint: "bg-tint text-ink",
  }[tone as "accent" | "dark" | "tint"] ?? "bg-accent text-on-accent";
  return (
    <section className={colors}>
      <div className={`${container} flex flex-col items-center gap-5 py-16 text-center`}>
        <h2 className={displayHeading}>{text(props.heading)}</h2>
        {text(props.text) ? <p className="max-w-2xl text-lg opacity-90">{text(props.text)}</p> : null}
        <ButtonLink
          href={text(props.buttonHref)}
          label={text(props.buttonLabel)}
          variant={tone === "tint" ? "dark" : "light"}
        />
      </div>
    </section>
  );
}

function Faq({ props }: { props: Props }) {
  return (
    <Band narrow>
      <SectionHeading heading={text(props.heading)} />
      <div className="flex flex-col gap-3">
        {list(props.items).map((item, index) => (
          <details key={index} className="rounded-card border border-line bg-surface px-6 py-4">
            <summary className="cursor-pointer text-lg font-semibold">{text(item.question)}</summary>
            <Prose markdown={text(item.answer)} className="pt-3" />
          </details>
        ))}
      </div>
    </Band>
  );
}

function Quote({ props }: { props: Props }) {
  return (
    <Band tone="tint" narrow>
      <TestimonialCard
        quote={text(props.quote)}
        name={text(props.name)}
        role={text(props.role)}
        image={image(props.image)}
        large
      />
    </Band>
  );
}

function Gallery({ props }: { props: Props }) {
  return (
    <Band>
      <SectionHeading heading={text(props.heading)} />
      <div className={cardGrid}>
        {list(props.items).map((item, index) => (
          <figure key={index} className="flex flex-col gap-2">
            <Picture
              value={image(item.image)}
              className="aspect-[3/2] w-full rounded-card border border-line object-cover"
            />
            {text(item.caption) ? (
              <figcaption className="text-sm text-muted">{text(item.caption)}</figcaption>
            ) : null}
          </figure>
        ))}
      </div>
    </Band>
  );
}

function Listing({
  heading,
  intro,
  items,
  empty,
  more,
  render,
  tone = "plain",
}: {
  heading: string;
  intro?: string;
  items: PublicItem[];
  empty: string;
  more?: { href: string; label: string };
  render: (item: PublicItem) => ReactNode;
  tone?: "plain" | "tint";
}) {
  return (
    <Band tone={tone}>
      <SectionHeading heading={heading} intro={intro} />
      {items.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <div className={cardGrid}>{items.map(render)}</div>
      )}
      {more && items.length > 0 ? (
        <div>
          <ButtonLink href={more.href} label={more.label} variant="outline" />
        </div>
      ) : null}
    </Band>
  );
}

async function Posts({ props }: { props: Props }) {
  const category = text(props.category);
  const posts = (await listPosts(category || undefined, shown())).slice(0, count(props.count, 3));
  return (
    <Listing
      heading={text(props.heading)}
      items={posts}
      empty="No posts yet."
      more={{ href: category ? `/blog/category/${category}` : "/blog", label: "All posts" }}
      render={(post) => <PostCard key={post.id} post={post} />}
    />
  );
}

async function Events({ props }: { props: Props }) {
  const events = (await listUpcomingEvents(shown())).slice(0, count(props.count, 3));
  return (
    <Listing
      heading={text(props.heading)}
      items={events}
      empty="No upcoming events right now."
      more={{ href: "/events", label: "All events" }}
      render={(event) => <EventCard key={event.id} event={event} />}
    />
  );
}

async function Programs({ props }: { props: Props }) {
  const programs = (await listPublished("program", shown())).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  return (
    <Listing
      tone="tint"
      heading={text(props.heading)}
      intro={text(props.intro)}
      items={programs}
      empty="Programs will appear here."
      render={(program) => <ProgramCard key={program.id} program={program} />}
    />
  );
}

async function Testimonials({ props }: { props: Props }) {
  const testimonials = (await listPublished("testimonial", shown())).slice(0, count(props.count, 3));
  return (
    <Listing
      tone="tint"
      heading={text(props.heading)}
      items={testimonials}
      empty="Testimonials will appear here."
      render={(item) => (
        <TestimonialCard
          key={item.id}
          quote={text(item.data.quote)}
          name={item.data.title}
          role={text(item.data.role)}
          image={image(item.data.image)}
        />
      )}
    />
  );
}

function Contact({ props }: { props: Props }) {
  return (
    <Band narrow>
      <SectionHeading heading={text(props.heading)} intro={text(props.text)} />
      <ContactDetails />
    </Band>
  );
}

const COMPONENTS: Record<string, (input: { props: Props }) => ReactNode | Promise<ReactNode>> = {
  hero: Hero,
  text: TextSection,
  image_text: ImageText,
  cards: Cards,
  stats: Stats,
  cta: CallToAction,
  faq: Faq,
  quote: Quote,
  gallery: Gallery,
  posts: Posts,
  events: Events,
  programs: Programs,
  testimonials: Testimonials,
  donate: DonateSection,
  newsletter: NewsletterSection,
  contact: Contact,
};

export function RenderSections({ sections }: { sections: Section[] }) {
  return sections.map((section) => {
    const Component = COMPONENTS[section.type];
    // A section type this version does not know is skipped, not an error.
    if (!Component) return null;
    const design = section.design ?? {};
    const custom = design.background === "custom" && /^#[0-9a-f]{6}$/i.test(design.color ?? "");
    return (
      <div
        key={section.id}
        id={design.anchor || undefined}
        className="sec scroll-mt-24"
        data-section={section.id}
        data-bg={custom || (design.background && design.background !== "custom") ? design.background : undefined}
        data-ink={custom ? (needsLightText(design.color!) ? "light" : "dark") : undefined}
        data-align={design.align || undefined}
        data-width={design.width || undefined}
        data-space={design.space || undefined}
        style={custom ? ({ "--sec-bg": design.color } as CSSProperties) : undefined}
      >
        <Component props={section.props} />
      </div>
    );
  });
}
