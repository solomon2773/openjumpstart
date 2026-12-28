 
import { GiveBox, ProjectProgress } from "./donate-page";
import { Picture } from "./picture";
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
import { SmartLink, container } from "./frame";
import { Band, ButtonLink, cardGrid, displayHeading } from "./parts";
import { Prose } from "./prose";
import { RenderSections } from "./sections";
import { siteLanguage, words } from "@/lib/site/locale";
import { fill } from "@/lib/site/words";

/** The language whose content the page lists. Undefined lists every language. */
const shown = () => siteLanguage().locale || undefined;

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
              <SmartLink key={category.slug} href={`/blog/category/${category.slug}`} className="underline">
                {category.name}
              </SmartLink>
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
  const w = words();
  return (
    <article>
      <TitleBand title={data.title} lead={data.description} eyebrow={w.event} />
      <Article data={data}>
        <dl className="grid gap-4 rounded-card border border-line p-6 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-muted">{w.when}</dt>
            <dd className="font-medium">{ends ? fill(w.fromTo, { from: starts, to: ends }) : starts}</dd>
          </div>
          {text(data.location) ? (
            <div>
              <dt className="text-sm font-semibold text-muted">{w.where}</dt>
              <dd className="font-medium">{text(data.location)}</dd>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <ButtonLink
              href={text(data.signupHref)}
              label={text(data.signupLabel) || w.signUp}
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
  const raisedElsewhere = typeof data.raisedElsewhere === "number" ? data.raisedElsewhere : 0;
  const w = words();
  return (
    <article>
      <TitleBand title={data.title} lead={data.description} eyebrow={w.donationProject} />
      <Article data={data}>
        <div className="flex flex-col gap-6 rounded-card border border-line p-6">
          <ProjectProgress slug={slug} goal={goal} raisedElsewhere={raisedElsewhere} />
          <h2 className="font-display text-2xl font-bold">{w.giveToProject}</h2>
          <GiveBox project={slug} />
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
          <TitleBand title={data.title} lead={data.description} eyebrow={words().program} />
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
  const [everyPost, everyCategory] = await Promise.all([listPosts(undefined, shown()), listCategories()]);
  const inCategory = (slug: string) => everyPost.filter((post) => (post.data.categories as string[] | undefined)?.includes(slug));
  const posts = category ? inCategory(category.slug) : everyPost;
  // A category shows up once it has a post that is live.
  const categories = everyCategory.filter((c) => c.slug === category?.slug || inCategory(c.slug).length > 0);
  const chip = "rounded-full border px-4 py-1.5 text-sm font-semibold";
  const w = words();
  return (
    <>
      <TitleBand
        title={category ? category.name : w.blog}
        lead={category?.description}
        eyebrow={category ? w.blogCategory : undefined}
      />
      <Band>
        {categories.length > 0 ? (
          <nav aria-label={w.blogCategories} className="flex flex-wrap gap-2">
            <SmartLink
              href="/blog"
              current={!category}
              className={`${chip} ${category ? "border-line bg-surface" : "border-ink bg-ink text-on-ink"}`}
            >
              {w.allPosts}
            </SmartLink>
            {categories.map((c) => (
              <SmartLink
                key={c.slug}
                href={`/blog/category/${c.slug}`}
                current={category?.slug === c.slug}
                className={`${chip} ${category?.slug === c.slug ? "border-ink bg-ink text-on-ink" : "border-line bg-surface"}`}
              >
                {c.name}
              </SmartLink>
            ))}
          </nav>
        ) : null}
        {posts.length === 0 ? (
          <p className="text-muted">{w.noPostsHere}</p>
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
  const [upcoming, past] = await Promise.all([listUpcomingEvents(shown()), listPastEvents(shown())]);
  const w = words();
  return (
    <>
      <TitleBand title={w.events} />
      <Band>
        <h2 className={displayHeading}>{w.upcoming}</h2>
        {upcoming.length === 0 ? (
          <p className="text-muted">{w.noUpcomingLong}</p>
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
          <h2 className={displayHeading}>{w.pastEvents}</h2>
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
  const programs = (await listPublished("program", shown())).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  return (
    <>
      <TitleBand title={words().programs} />
      <Band>
        {programs.length === 0 ? (
          <p className="text-muted">{words().noPrograms}</p>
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
