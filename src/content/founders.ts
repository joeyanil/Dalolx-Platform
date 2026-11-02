/**
 * The Dalolx founders, shown on the About page.
 *
 * There are exactly two. Both appear IDENTICALLY (same card, size and styling): their jobs differ, neither outranks the other.
 * Founders are shown by initials (J·A, A·G), with role and area. The order carries no rank.
 * The descriptions state each founder's area of responsibility. They are not personal biographies and invent no personal details.
 * Photos are optional: put the file in /public/team/ and add `photo: "/team/<file>.webp"` (see /public/team/README.md).
 * If the owner later adds people through the database (team_members), those take over automatically.
 */
export interface Founder {
  name: string;
  /** The founder's role. */
  title: string;
  /** What this founder is responsible for. */
  bio?: string;
  /** Path under /public, e.g. "/team/adonis.webp". Omit to show initials. */
  photo?: string;
  /** Area of the business the founder runs, shown under the title, e.g. "Technology & Engineering". */
  department?: string;
  /** Small icon beside the department. */
  icon?: "code" | "network";
}

export const FOUNDERS: Founder[] = [
  { name: "J·A", title: "CTO", department: "Technology & Engineering", icon: "code" },
  { name: "A·G", title: "COO", department: "Business & Operations", icon: "network" },
];
