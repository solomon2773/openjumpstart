import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { type Actor, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { createCategory, listAllCategories } from "@/lib/content/categories";
import { createItem, publishItem } from "@/lib/content/service";
import { type ContentType, ContentError } from "@/lib/content/types";
import { getDb, schema } from "@/lib/db";
import { getSettings, saveSettings } from "@/lib/settings/service";

/**
 * A small sample site: a home page, an About page and one of everything
 * else, so a new owner sees how the pieces fit before writing their own.
 * It goes through the same functions as any other change, so it is checked,
 * versioned and logged like one, and everything in it can be edited or
 * moved to the trash.
 */

/** True while the site has no home page, which is when the sample is offered. */
export async function sampleSiteAvailable(): Promise<boolean> {
  const [home] = await getDb()
    .select({ id: schema.contentItems.id })
    .from(schema.contentItems)
    .where(and(eq(schema.contentItems.type, "page"), eq(schema.contentItems.slug, ""), isNull(schema.contentItems.deletedAt)))
    .limit(1);
  return !home;
}

const inDays = (days: number, hour: number) => {
  const date = new Date(Date.now() + days * 86_400_000);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
};

type Sample = { type: ContentType; slug: string; data: Record<string, unknown> };

function sampleContent(name: string): Sample[] {
  return [
    {
      type: "program",
      slug: "after-school-club",
      data: {
        title: "After-school club",
        description: "A safe place to learn and play every weekday afternoon.",
        body: "Every weekday from three until six, children from the neighborhood come to do homework, make things and play.\n\n## Who it is for\n\nChildren aged 7 to 12. There is no fee.\n\n## How to join\n\nCome by any afternoon, or write to us.",
      },
    },
    {
      type: "program",
      slug: "weekend-workshops",
      data: {
        title: "Weekend workshops",
        description: "Hands-on workshops for teenagers, led by volunteers.",
        body: "On Saturdays, volunteers teach what they know: cooking, coding, bike repair and more.\n\nThis is sample text. Replace it with your own program.",
      },
    },
    {
      type: "post",
      slug: "welcome-to-our-new-website",
      data: {
        title: "Welcome to our new website",
        description: "A first post, to show what the blog looks like.",
        authorName: name,
        date: inDays(0, 9),
        categories: ["news"],
        body: "This is a sample blog post. Posts have a title, a date, an author, a cover picture and categories.\n\n## Writing a post\n\nOpen **Blog posts** in the admin screen, or ask your AI assistant to draft one. A post stays a draft until someone with permission publishes it.\n\n- Text is written in Markdown\n- Every published version is kept, and can be restored",
      },
    },
    {
      type: "post",
      slug: "meet-our-volunteers",
      data: {
        title: "Meet our volunteers",
        description: "The people who make the work possible.",
        authorName: name,
        date: inDays(-7, 9),
        categories: ["stories"],
        body: "More than forty volunteers give their time each month.\n\nThis is sample text. Replace it with a story of your own.",
      },
    },
    {
      type: "event",
      slug: "open-house",
      data: {
        title: "Open house",
        description: "Come and see what we do. Everyone is welcome.",
        startsAt: inDays(30, 15),
        endsAt: inDays(30, 18),
        location: "Our community center",
        body: "Meet the team, see the space and hear what is planned for the year.\n\nThis is a sample event. Events drop off the calendar by themselves once they are over.",
      },
    },
    {
      type: "testimonial",
      slug: "maria",
      data: {
        title: "Maria",
        role: "Parent",
        quote: "My daughter looks forward to the club all day. It has given her confidence, and given me peace of mind.",
      },
    },
    {
      type: "project",
      slug: "new-laptops",
      data: {
        title: "Ten new laptops",
        description: "Help us replace the laptops in the homework room.",
        goal: 5000,
        raisedElsewhere: 1250,
        body: "The laptops in the homework room are ten years old. New ones cost 500 each.\n\nThis is a sample donation project. A project shows its goal and how much has come in so far.",
      },
    },
    {
      type: "page",
      slug: "about",
      data: {
        title: "About us",
        description: `Who ${name} is, what we do and how to reach us.`,
        sections: [
          { type: "hero", props: { heading: "About us", text: "A few words on who you are and why your work matters.", layout: "center" } },
          {
            type: "text",
            props: {
              heading: "Our story",
              body: "Tell visitors how the organization began, who it serves and what has changed because of it.\n\nThis page is made of sections. Add, remove and reorder them in the admin screen, or ask your AI assistant to do it.",
            },
          },
          {
            type: "faq",
            props: {
              heading: "Questions people ask",
              items: [
                { question: "How can I help?", answer: "Volunteer, donate, or tell a friend about us." },
                { question: "Are donations tax-deductible?", answer: "Replace this with the answer for your organization." },
              ],
            },
          },
          { type: "contact", props: { heading: "Get in touch", text: "We answer within two working days." } },
        ],
      },
    },
    {
      type: "page",
      slug: "",
      data: {
        title: name,
        description: "A sample home page. Replace this with one or two sentences about your organization.",
        sections: [
          {
            type: "hero",
            props: {
              eyebrow: "Welcome",
              heading: "Say in one line what your organization does",
              text: "Add a sentence or two that tells a first-time visitor who you help and how.",
              primaryLabel: "Donate",
              primaryHref: "/donate",
              secondaryLabel: "About us",
              secondaryHref: "/about",
              layout: "center",
            },
          },
          {
            type: "stats",
            props: {
              heading: "Our year in numbers",
              items: [
                { value: "120", label: "children in our programs" },
                { value: "40", label: "volunteers each month" },
                { value: "6", label: "years in the neighborhood" },
              ],
            },
          },
          { type: "programs", props: { heading: "What we do", intro: "These cards fill in by themselves from the Programs list." } },
          { type: "testimonials", props: { heading: "In their words", count: 3 } },
          { type: "posts", props: { heading: "Latest news", count: 3 } },
          { type: "events", props: { heading: "Coming up", count: 3 } },
          {
            type: "cta",
            props: { heading: "Help us do more", text: "Every gift goes to the programs.", buttonLabel: "Donate", buttonHref: "/donate", tone: "accent" },
          },
          { type: "newsletter", props: { heading: "Stay in touch", text: "News from us, a few times a year.", buttonLabel: "Sign up" } },
        ],
      },
    },
  ];
}

/** Creates and publishes the sample site. Offered only while there is no home page. */
export async function addSampleSite(actor: Actor): Promise<number> {
  await requireCan(actor, "content.publish");
  await requireCan(actor, "design.edit");
  if (!(await sampleSiteAvailable())) {
    throw new ContentError("This site already has a home page, so the sample was not added.");
  }
  const site = await getSettings("site");
  const taken = new Set((await listAllCategories()).map((category) => category.slug));
  for (const category of [
    { name: "News", description: "What is new with us." },
    { name: "Stories", description: "People and what they have done." },
  ]) {
    if (!taken.has(category.name.toLowerCase())) await createCategory(actor, category);
  }

  let added = 0;
  for (const sample of sampleContent(site.name)) {
    const [existing] = await getDb()
      .select({ id: schema.contentItems.id })
      .from(schema.contentItems)
      .where(and(eq(schema.contentItems.type, sample.type), eq(schema.contentItems.slug, sample.slug), isNull(schema.contentItems.deletedAt)))
      .limit(1);
    // Something of the owner's own at that address stays as it is.
    if (existing) continue;
    const item = await createItem(actor, sample);
    await publishItem(actor, item.id, { note: "Sample site" });
    added += 1;
  }

  const menus = await getSettings("menus");
  if (menus.header.length === 0) {
    await saveSettings(actor, "menus", {
      ...menus,
      header: [
        { label: "About", href: "/about" },
        { label: "Programs", href: "/programs" },
        { label: "Blog", href: "/blog" },
        { label: "Events", href: "/events" },
      ],
      buttonLabel: menus.buttonLabel || "Donate",
      buttonHref: menus.buttonHref || "/donate",
    });
  }
  await logActivity({
    actor,
    channel: actor.channel,
    action: "sample.added",
    summary: `Added the sample site (${added} items).`,
  });
  return added;
}
