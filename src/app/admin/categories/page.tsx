import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/action-button";
import { CategoryForm } from "@/components/admin/simple-forms";
import { NoAccess } from "@/components/no-access";
import { Card, PageHeading } from "@/components/ui";
import { removeCategory } from "@/app/admin/content/actions";
import { requireUser, userCan } from "@/lib/auth/session";
import { listAllCategories } from "@/lib/content/categories";

export const metadata: Metadata = { title: "Blog categories" };

export default async function CategoriesPage() {
  const user = await requireUser();
  if (!(await userCan(user, "content.publish"))) return <NoAccess />;
  const categories = await listAllCategories();
  return (
    <>
      <PageHeading
        title="Blog categories"
        lead="Group blog posts by subject. Each category gets its own page listing its posts. A post can be in more than one."
      />
      <Card className="p-6">
        <CategoryForm />
      </Card>
      {categories.map((category) => (
        <Card key={category.slug} className="flex flex-col gap-4 p-6">
          <p className="text-sm text-muted">Address: /blog/category/{category.slug}</p>
          <CategoryForm category={category} />
          <ActionButton
            action={removeCategory.bind(null, category.slug)}
            label="Delete category"
            variant="danger"
            confirm={`Delete "${category.name}"? Its posts are kept.`}
          />
        </Card>
      ))}
    </>
  );
}
