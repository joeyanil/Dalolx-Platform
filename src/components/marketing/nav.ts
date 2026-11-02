/** Shared by the (client) header and the (server) footer — must live in a plain module, not a "use client" file. */
export interface NavItem {
  href: string;
  label: string;
}

export const PUBLIC_NAV: NavItem[] = [
  { href: "/services", label: "Services" },
  { href: "/portfolio", label: "Work" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];
