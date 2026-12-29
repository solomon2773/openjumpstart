import { GiveBox } from "./donate-page";
import { Band, SectionHeading } from "./parts";
import { siteLanguage, words } from "@/lib/site/locale";
import { NewsletterForm } from "./visitor-forms";

/**
 * Sections that take something from the visitor: a donation or a mailing
 * list sign-up.
 */

type Props = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");

export function DonateSection({ props }: { props: Props }) {
  const project = text(props.project);
  return (
    <Band tone="tint" narrow>
      <SectionHeading heading={text(props.heading) || words().supportOurWork} intro={text(props.text)} />
      <GiveBox project={project || undefined} />
    </Band>
  );
}

export function NewsletterSection({ props }: { props: Props }) {
  const w = words();
  return (
    <Band tone="tint" narrow>
      <SectionHeading
        heading={text(props.heading) || w.stayInTouch}
        intro={text(props.text) || w.newsIntro}
      />
      <NewsletterForm
        buttonLabel={text(props.buttonLabel) || w.signUp}
        language={siteLanguage().locale}
        words={{ yourEmail: w.yourEmail, signingUp: w.signingUp, newsNote: w.newsNote }}
      />
    </Band>
  );
}
