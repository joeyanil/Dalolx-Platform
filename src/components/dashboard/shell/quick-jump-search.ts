import type { NavGroup, NavIcon } from "./nav-config";

/**
 * Quick jump: the list of pages a person can reach by typing, and the rule that narrows it.
 *
 * Plain data and plain functions on purpose. The shell is a server component and the finder is a client component, so
 * what crosses between them is strings only (an icon travels as its name, like the rest of the navigation).
 */
export interface JumpEntry {
  href: string;
  label: string;
  icon: NavIcon;
  /** The navigation group the page sits in ("Work", "Account"…), shown small and searchable. */
  group?: string;
}

/** Extra words people actually type for a page, so "invoice" finds Payments and "help" finds Support. */
const KEYWORDS: Partial<Record<NavIcon, string>> = {
  dashboard: "start front page",
  overview: "start front page summary numbers",
  projects: "work builds",
  messages: "chat inbox conversations talk",
  files: "documents upload download attachments",
  payments: "invoice invoices pay money billing receipt proof deposit",
  bell: "notifications alerts unread",
  settings: "profile password account theme dark light preferences",
  support: "help ticket question problem contact",
  requests: "incoming new submitted triage change",
  tasks: "todo to-do board kanban assigned",
  clients: "customers organisations organizations companies",
  contracts: "agreement agreements sign signed versions",
  team: "staff people members invite roster",
  portfolio: "work showcase case studies published",
  reports: "charts numbers export csv statistics",
  owner: "admin owner tools",
  services: "catalogue catalog categories offers",
  roles: "permissions access who can",
  security: "protection login sessions step-up",
  audit: "log history events who did what",
  financial: "revenue money refunds invoices cash",
  content: "site text legal terms privacy pages publish",
};

/** Flatten the navigation groups into one list, keeping each page once. */
export function jumpEntriesFromGroups(groups: NavGroup[]): JumpEntry[] {
  const seen = new Set<string>();
  const out: JumpEntry[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      if (seen.has(item.href)) continue;
      seen.add(item.href);
      out.push({ href: item.href, label: item.label, icon: item.icon, group: group.label });
    }
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

/**
 * Narrow the list to what was typed. Every word typed must match somewhere (the page name, its group, or its keywords).
 * Pages whose name starts with a typed word come first, then name matches, then group and keyword matches. Within the same
 * rank the navigation order is kept, so the list never reshuffles for no reason. An empty query returns everything.
 */
export function filterJumpEntries(entries: JumpEntry[], query: string): JumpEntry[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;
  const scored: Array<{ entry: JumpEntry; score: number; order: number }> = [];
  entries.forEach((entry, order) => {
    const label = norm(entry.label);
    const labelWords = label.split(/[^a-z0-9]+/).filter(Boolean);
    const rest = norm(`${entry.group ?? ""} ${KEYWORDS[entry.icon] ?? ""}`);
    let score = 0;
    for (const w of words) {
      if (label.startsWith(w)) score += 0;
      else if (labelWords.some((lw) => lw.startsWith(w))) score += 1;
      else if (label.includes(w)) score += 2;
      else if (rest.includes(w)) score += 3;
      else return; // a word that matches nothing rules the page out
    }
    scored.push({ entry, score, order });
  });
  return scored.sort((a, b) => a.score - b.score || a.order - b.order).map((s) => s.entry);
}

/** Wrap an index into 0..length-1 so the arrow keys loop round the list. */
export function wrapIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return ((index % length) + length) % length;
}

/** True when a key press came from somewhere people type, so the "/" shortcut must not steal it. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}
