import type { Metadata } from "next";
import { MediaCard, UploadButton } from "@/components/admin/media";
import { NoAccess } from "@/components/no-access";
import { PageHeading } from "@/components/ui";
import { requireUser, userCan } from "@/lib/auth/session";
import { listMedia } from "@/lib/media/service";

export const metadata: Metadata = { title: "Pictures" };

type SearchParams = Promise<{ search?: string }>;

export default async function MediaPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  if (!(await userCan(user, "content.draft"))) return <NoAccess />;
  const { search } = await searchParams;
  const [items, canRemove] = await Promise.all([
    listMedia({ search, limit: 120 }),
    userCan(user, "content.delete"),
  ]);
  return (
    <>
      <PageHeading
        title="Pictures"
        lead="Every picture used on the site. Photos are made smaller for phones automatically, and hidden details such as where a photo was taken are removed."
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <UploadButton />
        <form className="flex items-end gap-2" role="search">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="media-search" className="text-sm font-semibold">
              Search
            </label>
            <input
              id="media-search"
              type="search"
              name="search"
              defaultValue={search ?? ""}
              className="min-h-12 rounded-control border-[1.5px] border-control-line bg-surface px-3.5"
            />
          </div>
          <button type="submit" className="min-h-12 rounded-control border-[1.5px] border-ink px-4 font-semibold">
            Search
          </button>
        </form>
      </div>
      {items.length === 0 ? (
        <p className="text-muted">{search ? "No pictures match that search." : "No pictures yet. Upload the first one."}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-5">
          {items.map((item) => (
            <li key={item.id} className="flex">
              <MediaCard item={item} canRemove={canRemove} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
