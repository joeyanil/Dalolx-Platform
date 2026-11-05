"use client";
// Navigation icons for the three portal layouts.
//
// WHY THIS FILE EXISTS: the layouts are SERVER components, and they hand lists of `{ icon: SomeIcon }` to <MobileTabBar>, a CLIENT
// component. A lucide icon imported straight from "lucide-react" is a plain function/forwardRef object, and React refuses to pass
// those across the server/client boundary ("Functions cannot be passed directly to Client Components"), which crashed EVERY
// portal page for every signed-in user. Re-exporting them from a "use client" module turns them into client references, which
// React can serialize, while the layouts can still render them in server code. Add any new nav icon HERE, not from lucide-react.
export { BarChart3, Bell, CheckSquare, ClipboardList, CreditCard, DollarSign, FileEdit, FileText, Folder, FolderKanban, Images, KeyRound, LayoutDashboard, LayoutGrid, LifeBuoy, MessageSquare, ScrollText, Settings, ShieldAlert, UserSquare2, Users, Users2, Wallet } from "lucide-react";
