import {
  LayoutDashboard, FolderKanban, MessageSquare, Folder, CreditCard, Bell, Settings, LifeBuoy, ClipboardList, CheckSquare, Users,
  FileText, Layers, UserSquare2, Images, BarChart3, ShieldAlert, KeyRound, ScrollText, DollarSign, FileEdit, LayoutGrid,
  type LucideIcon,
} from "lucide-react";
import type { NavIcon } from "./nav-config";

/** Client-side lookup: the navigation data carries icon names; this turns a name into the drawn icon. */
export const NAV_ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard, projects: FolderKanban, messages: MessageSquare, files: Folder, payments: CreditCard, bell: Bell,
  settings: Settings, support: LifeBuoy, requests: ClipboardList, tasks: CheckSquare, clients: Users, contracts: FileText,
  team: UserSquare2, portfolio: Images, reports: BarChart3, owner: ShieldAlert, roles: KeyRound, security: ShieldAlert,
  audit: ScrollText, financial: DollarSign, content: FileEdit, overview: LayoutGrid, services: Layers,
};
