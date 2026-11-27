/**
 * The navigation of the three signed-in areas, as plain data.
 *
 * Plain data on purpose: the layouts are server components and the bars are client components. An icon is a component
 * (a function object), and React cannot send those across that line — passing them as props is what made every signed-in
 * page fail with "Functions cannot be passed directly to Client Components". So icons travel as names, and the client side
 * looks the real icon up (see icons.ts).
 */
export type NavIcon =
  | "dashboard" | "projects" | "messages" | "files" | "payments" | "bell" | "settings" | "support"
  | "requests" | "tasks" | "clients" | "contracts" | "team" | "portfolio" | "reports"
  | "owner" | "services" | "roles" | "security" | "audit" | "financial" | "content" | "overview";

export interface NavEntry { href: string; label: string; icon: NavIcon }
export interface NavGroup { label?: string; items: NavEntry[] }
export type Area = "client" | "team" | "owner";

export interface AreaNav {
  area: Area;
  /** The area's own front page; matched exactly (every other address in the area starts with it). */
  home: string;
  /** Shown beside the logo. */
  title: string;
  groups: NavGroup[];
  /** Phone bottom bar: up to four tabs, then a "More" sheet with the rest. */
  mobilePrimary: NavEntry[];
  mobileMore: NavEntry[];
}

const CLIENT: AreaNav = {
  area: "client", home: "/dashboard", title: "Client area",
  groups: [
    { items: [
      { href: "/dashboard", label: "Home", icon: "dashboard" },
      { href: "/dashboard/projects", label: "Projects", icon: "projects" },
      { href: "/dashboard/messages", label: "Messages", icon: "messages" },
      { href: "/dashboard/files", label: "Files", icon: "files" },
      { href: "/dashboard/payments", label: "Payments", icon: "payments" },
    ] },
    { label: "Account", items: [
      { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
      { href: "/dashboard/settings", label: "Settings", icon: "settings" },
      { href: "/dashboard/support", label: "Support", icon: "support" },
    ] },
  ],
  // docs/09 §4: exactly five phone tabs; every other page is under "More".
  mobilePrimary: [
    { href: "/dashboard", label: "Home", icon: "dashboard" },
    { href: "/dashboard/projects", label: "Projects", icon: "projects" },
    { href: "/dashboard/messages", label: "Messages", icon: "messages" },
    { href: "/dashboard/notifications", label: "Alerts", icon: "bell" },
    { href: "/dashboard/settings", label: "Settings", icon: "settings" },
  ],
  mobileMore: [
    { href: "/dashboard/files", label: "Files", icon: "files" },
    { href: "/dashboard/payments", label: "Payments", icon: "payments" },
    { href: "/dashboard/support", label: "Support", icon: "support" },
  ],
};

const TEAM: AreaNav = {
  area: "team", home: "/team", title: "Team area",
  groups: [
    { label: "Work", items: [
      { href: "/team", label: "Overview", icon: "overview" },
      { href: "/team/requests", label: "Requests", icon: "requests" },
      { href: "/team/projects", label: "Projects", icon: "projects" },
      { href: "/team/tasks", label: "Tasks", icon: "tasks" },
      { href: "/team/support", label: "Support", icon: "support" },
    ] },
    { label: "Clients and money", items: [
      { href: "/team/clients", label: "Clients", icon: "clients" },
      { href: "/team/messages", label: "Messages", icon: "messages" },
      { href: "/team/payments", label: "Payments", icon: "payments" },
      { href: "/team/contracts", label: "Contracts", icon: "contracts" },
    ] },
    { label: "Studio", items: [
      { href: "/team/team", label: "Team", icon: "team" },
      { href: "/team/portfolio", label: "Portfolio", icon: "portfolio" },
      { href: "/team/reports", label: "Reports", icon: "reports" },
    ] },
    { label: "Account", items: [
      { href: "/team/notifications", label: "Notifications", icon: "bell" },
      { href: "/team/settings", label: "Settings", icon: "settings" },
    ] },
  ],
  mobilePrimary: [
    { href: "/team", label: "Overview", icon: "overview" },
    { href: "/team/requests", label: "Requests", icon: "requests" },
    { href: "/team/messages", label: "Messages", icon: "messages" },
    { href: "/team/projects", label: "Projects", icon: "projects" },
  ],
  mobileMore: [
    { href: "/team/tasks", label: "Tasks", icon: "tasks" },
    { href: "/team/support", label: "Support", icon: "support" },
    { href: "/team/clients", label: "Clients", icon: "clients" },
    { href: "/team/payments", label: "Payments", icon: "payments" },
    { href: "/team/contracts", label: "Contracts", icon: "contracts" },
    { href: "/team/team", label: "Team", icon: "team" },
    { href: "/team/portfolio", label: "Portfolio", icon: "portfolio" },
    { href: "/team/reports", label: "Reports", icon: "reports" },
    { href: "/team/notifications", label: "Alerts", icon: "bell" },
    { href: "/team/settings", label: "Settings", icon: "settings" },
  ],
};

const OWNER: AreaNav = {
  area: "owner", home: "/owner", title: "Owner area",
  groups: [
    { items: [
      { href: "/owner", label: "Overview", icon: "overview" },
      { href: "/owner/financial", label: "Financial", icon: "financial" },
      { href: "/owner/services", label: "Services", icon: "services" },
      { href: "/owner/content", label: "Content", icon: "content" },
    ] },
    { label: "Protection", items: [
      { href: "/owner/roles", label: "Roles", icon: "roles" },
      { href: "/owner/security", label: "Security", icon: "security" },
      { href: "/owner/audit-logs", label: "Audit logs", icon: "audit" },
    ] },
    { label: "Account", items: [
      { href: "/owner/settings", label: "Settings", icon: "settings" },
      { href: "/team", label: "Team area", icon: "team" },
    ] },
  ],
  mobilePrimary: [
    { href: "/owner", label: "Overview", icon: "overview" },
    { href: "/owner/financial", label: "Financial", icon: "financial" },
    { href: "/owner/security", label: "Security", icon: "security" },
    { href: "/owner/audit-logs", label: "Audit", icon: "audit" },
  ],
  mobileMore: [
    { href: "/owner/roles", label: "Roles", icon: "roles" },
    { href: "/owner/services", label: "Services", icon: "services" },
    { href: "/owner/content", label: "Content", icon: "content" },
    { href: "/owner/settings", label: "Settings", icon: "settings" },
    { href: "/team", label: "Team area", icon: "team" },
  ],
};

/** An owner can also reach the owner tools from the team area. */
const OWNER_TOOLS: NavEntry = { href: "/owner", label: "Owner tools", icon: "owner" };

export function getAreaNav(area: Area, opts: { isOwner?: boolean } = {}): AreaNav {
  if (area === "client") return CLIENT;
  if (area === "owner") return OWNER;
  if (!opts.isOwner) return TEAM;
  return {
    ...TEAM,
    groups: [...TEAM.groups, { label: "Owner", items: [OWNER_TOOLS] }],
    mobileMore: [...TEAM.mobileMore, { href: "/owner", label: "Owner", icon: "owner" }],
  };
}

/** Is `pathname` inside the item? The area's front page matches only itself; every other item matches its sub-pages too. */
export function isNavActive(pathname: string, href: string, home: string): boolean {
  if (href === home) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
