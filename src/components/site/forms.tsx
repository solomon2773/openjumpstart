import { Band, ButtonLink, SectionHeading } from "./parts";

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
      <div>
        <ButtonLink
          href={project ? `/donate/${project}` : "/donate"}
          label="Donate"
          variant="accent"
        />
      </div>
    </Band>
  );
}

export function NewsletterSection({ props }: { props: Props }) {
  void props;
  return null;
}
