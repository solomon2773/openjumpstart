import "server-only";
import { eq, sql } from "drizzle-orm";
import { type Actor, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { getDb, schema } from "@/lib/db";
import { slugify } from "./paths";
import { refreshPublicSite } from "./service";
import { ContentError } from "./types";

const table = schema.categories;

export type Category = { slug: string; name: string; description: string };

export async function listAllCategories(): Promise<Category[]> {
  const rows = await getDb().select().from(table);
  return rows
    .map(({ slug, name, description }) => ({ slug, name, description }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function clean(input: { name: string; description?: string }) {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new ContentError("Give the category a name.");
  return { name, description: (input.description ?? "").trim().slice(0, 300) };
}

export async function createCategory(
  actor: Actor,
  input: { name: string; description?: string },
): Promise<Category> {
  await requireCan(actor, "content.publish");
  const values = clean(input);
  const slug = slugify(values.name);
  if (!slug) throw new ContentError("Use letters or numbers in the category name.");
  const [row] = await getDb()
    .insert(table)
    .values({ slug, ...values })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new ContentError(`There is already a category called "${values.name}".`);
  await logActivity({
    actor,
    channel: actor.channel,
    action: "category.created",
    summary: `Created the blog category "${values.name}".`,
    details: { slug },
  });
  refreshPublicSite();
  return { slug, ...values };
}

/** Renames a category. Its address stays the same, so links keep working. */
export async function updateCategory(
  actor: Actor,
  slug: string,
  input: { name: string; description?: string },
): Promise<Category> {
  await requireCan(actor, "content.publish");
  const values = clean(input);
  const [row] = await getDb().update(table).set(values).where(eq(table.slug, slug)).returning();
  if (!row) throw new ContentError("That category does not exist.");
  await logActivity({
    actor,
    channel: actor.channel,
    action: "category.updated",
    summary: `Changed the blog category "${values.name}".`,
    details: { slug },
  });
  refreshPublicSite();
  return { slug, ...values };
}

/** Deletes a category and takes it off every post. The posts stay. */
export async function deleteCategory(actor: Actor, slug: string): Promise<void> {
  await requireCan(actor, "content.publish");
  await getDb().transaction(async (tx) => {
    const [row] = await tx.delete(table).where(eq(table.slug, slug)).returning();
    if (!row) throw new ContentError("That category does not exist.");
    for (const column of ["draft", "published"] as const) {
      await tx.execute(sql`
        update content_items
        set ${sql.identifier(column)} = jsonb_set(
          ${sql.identifier(column)}, '{categories}',
          (${sql.identifier(column)} -> 'categories') - ${slug}::text)
        where type = 'post' and ${sql.identifier(column)} -> 'categories' ? ${slug}::text`);
    }
  });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "category.deleted",
    summary: `Deleted the blog category "${slug}".`,
    details: { slug },
  });
  refreshPublicSite();
}
