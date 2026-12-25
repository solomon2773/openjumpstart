import { GiveBox } from "./donate-page";
import { Band, SectionHeading } from "./parts";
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
      <SectionHeading heading={text(props.heading) || "Support our work"} intro={text(props.text)} />
      <GiveBox project={project || undefined} />
    </Band>
  );
}

export function NewsletterSection({ props }: { props: Props }) {
  return (
    <Band tone="tint" narrow>
      <SectionHeading
        heading={text(props.heading) || "Stay in touch"}
        intro={text(props.text) || "Get our news and stories by email, a few times a year."}
      />
      <NewsletterForm buttonLabel={text(props.buttonLabel) || "Sign up"} />
    </Band>
  );
}
