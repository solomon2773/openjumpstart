/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { ImageValue } from "@/lib/content/fields";
import { type PublicItem, getPublicSettings } from "@/lib/content/public";
import { publicPath } from "@/lib/content/paths";

const text = (value: unknown) => (typeof value === "string" ? value : "");
const image = (value: unknown): ImageValue => {
  const v = value as Partial<ImageValue> | undefined;
  return { src: text(v?.src), alt: text(v?.alt) };
};

const box = "flex flex-col overflow-hidden rounded-card border border-line bg-surface";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

/** "March 14, 2027". Dates without a time are read as calendar days. */
export function formatDate(iso: string): string {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : dateFormat.format(time);
}

/** A date with its time of day, as typed by the editor. */
export function formatDateTime(iso: string): string {
  if (!iso) return "";
  // Editors type a local time with no zone. Show it as typed.
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return formatDate(iso);
  const [, y, m, d, h, min] = match.map(Number);
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(Date.UTC(y, m - 1, d, h, min));
}

function CardPicture({ value }: { value: ImageValue }) {
  if (!value.src) return null;
  return (
    <img src={value.src} alt={value.alt} loading="lazy" className="aspect-[3/2] w-full object-cover" />
  );
}

export function PostCard({ post }: { post: PublicItem }) {
  const href = publicPath("post", post.slug) ?? "/blog";
  const date = formatDate(text(post.data.date) || post.publishedAt);
  return (
    <article className={box}>
      <CardPicture value={image(post.data.image)} />
      <div className="flex flex-1 flex-col gap-2 p-6">
        <p className="text-sm text-muted">{date}</p>
        <h3 className="font-display text-xl font-bold">
          <Link href={href} className="hover:underline">
            {post.data.title}
          </Link>
        </h3>
        {post.data.description ? <p className="text-body">{post.data.description}</p> : null}
      </div>
    </article>
  );
}

export function EventCard({ event }: { event: PublicItem }) {
  const href = publicPath("event", event.slug) ?? "/events";
  return (
    <article className={box}>
      <CardPicture value={image(event.data.image)} />
      <div className="flex flex-1 flex-col gap-2 p-6">
        <p className="text-sm font-semibold text-accent">
          {formatDateTime(text(event.data.startsAt))}
        </p>
        <h3 className="font-display text-xl font-bold">
          <Link href={href} className="hover:underline">
            {event.data.title}
          </Link>
        </h3>
        {text(event.data.location) ? (
          <p className="text-sm text-muted">{text(event.data.location)}</p>
        ) : null}
        {event.data.description ? <p className="text-body">{event.data.description}</p> : null}
      </div>
    </article>
  );
}

export function ProgramCard({ program }: { program: PublicItem }) {
  const href = publicPath("program", program.slug) ?? "/programs";
  return (
    <article className={box}>
      <CardPicture value={image(program.data.image)} />
      <div className="flex flex-1 flex-col gap-2 p-6">
        <h3 className="font-display text-xl font-bold">
          <Link href={href} className="hover:underline">
            {program.data.title}
          </Link>
        </h3>
        {program.data.description ? <p className="text-body">{program.data.description}</p> : null}
        <Link href={href} className="mt-auto pt-2 font-semibold underline">
          Learn more<span className="sr-only"> about {program.data.title}</span>
        </Link>
      </div>
    </article>
  );
}

export function TestimonialCard({
  quote,
  name,
  role,
  image: photo,
  large = false,
}: {
  quote: string;
  name: string;
  role: string;
  image: ImageValue;
  large?: boolean;
}) {
  return (
    <figure className={`${box} gap-5 p-7`}>
      <blockquote className={`text-ink ${large ? "text-2xl leading-snug font-medium" : "text-lg"}`}>
        “{quote}”
      </blockquote>
      {name ? (
        <figcaption className="mt-auto flex items-center gap-3">
          {photo.src ? (
            <img
              src={photo.src}
              alt={photo.alt}
              loading="lazy"
              className="size-12 rounded-full object-cover"
            />
          ) : null}
          <span>
            <span className="block font-semibold">{name}</span>
            {role ? <span className="block text-sm text-muted">{role}</span> : null}
          </span>
        </figcaption>
      ) : null}
    </figure>
  );
}

export async function ContactDetails() {
  const site = await getPublicSettings("site");
  if (!site.email && !site.phone && !site.address) return null;
  return (
    <dl className="grid gap-4 sm:grid-cols-3">
      {site.email ? (
        <div>
          <dt className="text-sm font-semibold text-muted">Email</dt>
          <dd>
            <a href={`mailto:${site.email}`} className="font-medium underline">
              {site.email}
            </a>
          </dd>
        </div>
      ) : null}
      {site.phone ? (
        <div>
          <dt className="text-sm font-semibold text-muted">Phone</dt>
          <dd>{site.phone}</dd>
        </div>
      ) : null}
      {site.address ? (
        <div>
          <dt className="text-sm font-semibold text-muted">Address</dt>
          <dd className="whitespace-pre-line">{site.address}</dd>
        </div>
      ) : null}
    </dl>
  );
}
