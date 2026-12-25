/* eslint-disable @next/next/no-img-element */
import type { ImageValue } from "@/lib/content/fields";
import { srcSetFor } from "@/lib/media/rules";

/**
 * A picture on the public site. Pictures from the library come with
 * smaller copies, so a phone downloads a small file and a large screen a
 * sharp one. `sizes` says how wide the picture is shown.
 */
export function Picture({
  value,
  className,
  sizes = "(min-width: 1200px) 600px, 100vw",
  eager = false,
}: {
  value: ImageValue;
  className?: string;
  sizes?: string;
  /** For the one picture at the top of a page, which should load first. */
  eager?: boolean;
}) {
  if (!value.src) return null;
  const srcSet = srcSetFor(value.src);
  return (
    <img
      src={value.src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={value.alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      decoding="async"
      className={className}
    />
  );
}
