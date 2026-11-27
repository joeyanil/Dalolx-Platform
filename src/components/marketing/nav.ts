/** Shared by the (client) header and the (server) footer — must live in a plain module, not a "use client" file. */
export interface NavItem {
  href: string;
  label: string;
}

export type PrimaryNavId = "home" | "services" | "work" | "about" | "contact";
export interface PrimaryNavItem extends NavItem {
  id: PrimaryNavId;
}

/**
 * The main navigation. "Work" only appears once there is at least one project a client has agreed to show:
 * a page that would open onto an empty room should not hold a place in the main bar (it stays reachable by its
 * address, and the home page still links to it as soon as there is something to see).
 */
export function getPrimaryNav(hasWork: boolean): PrimaryNavItem[] {
  return [
    { id: "home", href: "/", label: "Home" },
    { id: "services", href: "/services", label: "Services" },
    ...(hasWork ? [{ id: "work" as const, href: "/portfolio", label: "Work" }] : []),
    { id: "about", href: "/about", label: "About" },
    { id: "contact", href: "/contact", label: "Contact" },
  ];
}

/** The footer's "Explore" list: the same pages, without Home (the logo is the way home there). */
export function getFooterNav(hasWork: boolean): NavItem[] {
  return getPrimaryNav(hasWork).filter((item) => item.id !== "home");
}

/** Which item the current address belongs to (Home matches only "/" itself). */
export function activeNavIndex(items: NavItem[], pathname: string): number {
  return items.findIndex((item) => (item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`)));
}
