 
import { Picture } from "./picture";
import Link from "next/link";
import type { ImageValue } from "@/lib/content/fields";
import {
  listCategories,
  listPastEvents,
  listPosts,
  listPublished,
  listUpcomingEvents,
} from "@/lib/content/public";
import type { ContentData, ContentType } from "@/lib/content/types";
import { EventCard, PostCard, ProgramCard, formatDate, formatDateTime } from "./cards";
import { container } from "./frame";
import { Band, ButtonLink, cardGrid, displayHeading } from "./parts";
import { Prose } from "./prose";
import { RenderSections } from "./sections";

/** The public pages for each kind of content, and the listing pages. */

const text = (value: unknown) => (typeof value === "string" ? value : "");
const image = (value: unknown): ImageValue => {
  const v = value as Partial<ImageValue> | undefined;
  return { src: text(v?.src), alt: text(v?.alt) };
};
const pageTitle =
  "font-display text-[clamp(34px,4.4vw,54px)] leading-[1.08] font-extrabold tracking-tight";

function TitleBand({
  title,
  lead,
  eyebrow,
}: {
  title: string;
  lead?: string;
  eyebrow?: React.ReactNode;
}) {
  return (
    <section className="bg-tint">
      <div className={`${container} flex max-w-[820px] flex-col gap-4 py-14 md:py-16`}>
        {eyebrow ? <div className="text-sm font-semibold text-accent">{eyebrow}</div> : null}
        <h1 className={pageTitle}>{title}</h1>
        {lead ? <p className="text-lg text-body">{lead}</p> : null}
      </div>
    </section>
  );
}

function Cover({ value }: { value: ImageValue }) {
  if (!value.src) return null;
  return (
    <Picture
      value={value}
      eager
      sizes="(min-width: 900px) 800px, 100vw"
      className="block h-auto w-full rounded-card border border-line"
    />
  );
}

function Article({ data, children }: { data: ContentData; children?: React.ReactNode }) {
  return (
    <Band narrow>
      <div className="flex flex-col gap-8">
        <Cover value={image(data.image)} />
        {children}
        <Prose markdown={text(data.body)} />
      </div>
    </Band>
  );
}

async function PostView({ data, publishedAt }: { data: ContentData; publishedAt: string }) {
  const all = await listCategories();
  const mine = all.filter((c) => (data.categories as string[] | undefined)?.includes(c.slug));
  const date = formatDate(text(data.date) || publishedAt);
  return (
    <article>
      <TitleBand
        title={data.title}
        lead={data.description}
        eyebrow={
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <span className="text-muted">
              {date}
              {text(data.authorName) ? ` · ${text(data.authorName)}` : ""}
            </span>
            {mine.map((category) => (
              <Link key={category.slug} href={`/blog/category/${category.slug}`} className="underline">
                {category.name}
              </Link>
            ))}
          </p>
        }
      />
      <Article data={data} />
    </article>
  );
}

function EventView({ data }: { data: ContentData }) {
  const starts = formatDateTime(text(data.startsAt));
  const ends = formatDateTime(text(data.endsAt));
  return (
    <article>
      <TitleBand title={data.title} lead={data.description} eyebrow="Event" />
      <Article data={data}>
        <dl className="grid gap-4 rounded-card border border-line p-6 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-muted">When</dt>
            <dd className="font-medium">
              {starts}
              {ends ? ` to ${ends}` : ""}
            </dd>
          </div>
          {text(data.location) ? (
            <div>
              <dt className="text-sm font-semibold text-muted">Where</dt>
              <dd className="font-medium">{text(data.location)}</dd>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <ButtonLink
              href={text(data.signupHref)}
              label={text(data.signupLabel) || "Sign up"}
              variant="accent"
            />
          </div>
        </dl>
      </Article>
    </article>
  );
}

function ProjectView({ data, slug }: { data: ContentData; slug: string }) {
  const goal = typeof data.goal === "number" ? data.goal : 0;
  const raised = typeof data.raisedElsewhere === "number" ? data.raisedElsewhere : 0;
  const percent = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0;
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  return (
    <article>
      <TitleBand title={data.title} lead={data.description} eyebrow="Donation project" />
      <Article data={data}>
        <div className="flex flex-col gap-4 rounded-card border border-line p-6">
          {goal > 0 ? (
            <>
              <p className="font-medium">
                {money.format(raised)} raised of {money.format(goal)}
              </p>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label="Progress toward the goal"
                className="h-3 overflow-hidden rounded-full bg-tint"
              >
                <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
              </div>
            </>
          ) : null}
          <div>
            <ButtonLink href={`/donate?project=${slug}`} label="Donate to this project" variant="accent" />
          </div>
        </div>
      </Article>
    </article>
  );
}

/** One item, as visitors see it. Used for live pages and for previews. */
export function ItemView({
  type,
  slug,
  data,
  publishedAt,
}: {
  type: ContentType;
  slug: string;
  data: ContentData;
  publishedAt: string;
}) {
  switch (type) {
    case "page": {
      const sections = data.sections ?? [];
      // A page that does not open with a hero still needs its one main heading.
      const needsTitle = sections[0]?.type !== "hero";
      return (
        <>
          {needsTitle ? <TitleBand title={data.title} /> : null}
          <RenderSections sections={sections} />
        </>
      );
    }
    case "post":
      return <PostView data={data} publishedAt={publishedAt} />;
    case "event":
      return <EventView data={data} />;
    case "project":
      return <ProjectView data={data} slug={slug} />;
    case "program":
      return (
        <article>
          <TitleBand title={data.title} lead={data.description} eyebrow="Program" />
          <Article data={data} />
        </article>
      );
    case "testimonial":
      return null;
  }
}

export async function BlogIndex({
  category,
}: {
  category?: { slug: string; name: string; description: string };
}) {
  const [posts, categories] = await Promise.all([listPosts(category?.slug), listCategories()]);
  const chip = "rounded-full border px-4 py-1.5 text-sm font-semibold";
  return (
    <>
      <TitleBand
        title={category ? category.name : "Blog"}
        lead={category?.description}
        eyebrow={category ? "Blog category" : undefined}
      />
      <Band>
        {categories.length > 0 ? (
          <nav aria-label="Blog categories" className="flex flex-wrap gap-2">
            <Link
              href="/blog"
              aria-current={category ? undefined : "page"}
              className={`${chip} ${category ? "border-line bg-surface" : "border-ink bg-ink text-white"}`}
            >
              All posts
            </Link>
            {categories.map((c) => (
              <Link
                key={c.slug}
                href={`/blog/category/${c.slug}`}
                aria-current={category?.slug === c.slug ? "page" : undefined}
                className={`${chip} ${category?.slug === c.slug ? "border-ink bg-ink text-white" : "border-line bg-surface"}`}
              >
                {c.name}
              </Link>
            ))}
          </nav>
        ) : null}
        {posts.length === 0 ? (
          <p className="text-muted">No posts here yet.</p>
        ) : (
          <div className={cardGrid}>
            {posts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        )}
      </Band>
    </>
  );
}

export async function EventsIndex() {
  const [upcoming, past] = await Promise.all([listUpcomingEvents(), listPastEvents()]);
  return (
    <>
      <TitleBand title="Events" />
      <Band>
        <h2 className={displayHeading}>Upcoming</h2>
        {upcoming.length === 0 ? (
          <p className="text-muted">No upcoming events right now. Please check back soon.</p>
        ) : (
          <div className={cardGrid}>
            {upcoming.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}
      </Band>
      {past.length > 0 ? (
        <Band tone="tint">
          <h2 className={displayHeading}>Past events</h2>
          <div className={cardGrid}>
            {past.slice(0, 12).map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        </Band>
      ) : null}
    </>
  );
}

export async function ProgramsIndex() {
  const programs = (await listPublished("program")).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  return (
    <>
      <TitleBand title="Programs" />
      <Band>
        {programs.length === 0 ? (
          <p className="text-muted">Programs will appear here.</p>
        ) : (
          <div className={cardGrid}>
            {programs.map((program) => (
              <ProgramCard key={program.id} program={program} />
            ))}
          </div>
        )}
      </Band>
    </>
  );
}

export function Welcome() {
  return (
    <section className="bg-tint">
      <div className={`${container} flex max-w-[820px] flex-col items-start gap-5 py-24`}>
        <h1 className={pageTitle}>This website is being set up.</h1>
        <p className="text-lg text-body">
          There is no home page yet. Sign in to the admin screen to create one.
        </p>
        <ButtonLink href="/admin" label="Go to the admin screen" />
      </div>
    </section>
  );
}
