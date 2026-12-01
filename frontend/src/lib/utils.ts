import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge must know the DESIGN.md token names; otherwise it treats `text-title-md`
 * as a color and drops it next to `text-on-primary`.
 */
const twMerge = extendTailwindMerge({
  // Spacing tokens extend the numeric scale (`pb-0`, `gap-2`, `py-1.5` are used too); overriding
  // it made `pb-0` unknown, so it never replaced `pb-xxl`.
  extend: {
    theme: {
      spacing: ["xs", "sm", "md", "lg", "xl", "xxl", "3xl"],
    },
  },
  override: {
    theme: {
      radius: ["sm", "md", "lg", "full"],
      shadow: ["card", "overlay"],
    },
    classGroups: {
      "font-size": [
        {
          text: [
            "display-number",
            "headline-lg",
            "headline-md",
            "title-md",
            "body-md",
            "body-lg",
            "label-md",
            "code-sm",
            "eyebrow",
            "wordmark",
            "logo",
          ],
        },
      ],
    },
  },
});

/** Merge Tailwind class names, letting later classes win (shadcn/ui convention). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
