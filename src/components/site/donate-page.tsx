import { listPublished } from "@/lib/content/public";
import { container } from "./frame";
import { Band, cardBox, cardGrid } from "./parts";
import Link from "next/link";

/** The main donation page. Lists the donation projects, if there are any. */
export async function DonatePage() {
  const projects = await listPublished("project");
  return (
    <>
      <section className="bg-tint">
        <div className={`${container} flex max-w-[820px] flex-col gap-4 py-14 md:py-16`}>
          <h1 className="font-display text-[clamp(34px,4.4vw,54px)] leading-[1.08] font-extrabold tracking-tight">
            Donate
          </h1>
          <p className="text-lg text-body">Your gift supports our programs. Thank you.</p>
        </div>
      </section>
      {projects.length > 0 ? (
        <Band>
          <div className={cardGrid}>
            {projects.map((project) => (
              <article key={project.id} className={`${cardBox} gap-2 p-6`}>
                <h2 className="font-display text-xl font-bold">
                  <Link href={`/donate/${project.slug}`} className="hover:underline">
                    {project.data.title}
                  </Link>
                </h2>
                {project.data.description ? (
                  <p className="text-body">{project.data.description}</p>
                ) : null}
              </article>
            ))}
          </div>
        </Band>
      ) : null}
    </>
  );
}
