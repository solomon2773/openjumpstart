import { connection } from "next/server";
import { Suspense } from "react";
import { type NotFoundChoice, NotFoundText } from "@/components/site/not-found-text";
import { getPublicLanguages } from "@/lib/content/public";
import { prefixOf } from "@/lib/site/languages";
import { wordsFor } from "@/lib/site/words";

function choice(code: string, home: string): NotFoundChoice {
  const words = wordsFor(code);
  return { code, home, title: words.pageNotFound, text: words.notFoundText, link: words.goHome };
}

const english = choice("en", "/");

/** Shown for an address nothing lives at, in the language the address names or else the site's main one. */
export default function NotFound() {
  return (
    <Suspense fallback={<NotFoundText choices={[english]} admin={english} />}>
      <InTheSiteLanguages />
    </Suspense>
  );
}

async function InTheSiteLanguages() {
  // Rendered for each visit, so building the app needs no database.
  await connection();
  const plan = await getPublicLanguages();
  return (
    <NotFoundText
      choices={plan.list.map((language) => choice(language.code, prefixOf(plan, language.code) || "/"))}
      admin={english}
    />
  );
}
