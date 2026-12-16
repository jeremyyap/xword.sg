import type { CSSProperties } from "react";

type Props = {
  /** URL of a Tabler SVG, e.g. from `import pencil from "@tabler/icons/outline/pencil.svg?url"`. */
  src: string;
  size: number;
};

/**
 * An icon painted in the text colour through the shape of an SVG, instead of
 * an inline SVG stroked with currentColor. Firefox can leave an inline SVG in
 * its hover colour after Back restores the page from the back/forward cache;
 * a background colour is redrawn like the text around it.
 */
export default function MaskIcon({ src, size }: Props) {
  return (
    <span
      className="mask-icon"
      aria-hidden="true"
      style={
        {
          "--icon": `url("${src}")`,
          width: size,
          height: size,
        } as CSSProperties
      }
    />
  );
}
