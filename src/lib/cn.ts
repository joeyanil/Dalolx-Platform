import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Our type scale (text-body-sm, text-caption, text-h3 …) are font SIZES. Without telling tailwind-merge so, it takes them for
// text COLOURS and silently drops a real colour class that sits next to them (a white label on a red button vanished that way).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "display-sm", "h1", "h1-sm", "h2", "h2-sm", "h3", "h3-sm", "h4", "h4-sm", "body", "body-sm", "caption", "label"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
