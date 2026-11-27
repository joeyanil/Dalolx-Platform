import type { Area } from "./nav-config";

/**
 * The words in the per-page help drawer. Plain data so the shell (a server component) can pass it to the drawer (a client
 * component). Matched by the longest address prefix; every area has a general entry so no page is ever without help.
 * Only describes what the page does today, never promises features.
 */
export interface HelpEntry { title: string; what: string; steps: string[] }

const ENTRIES: Record<string, HelpEntry> = {
  "/dashboard": { title: "Your home", what: "What needs you first, and where each project stands.", steps: ["Start with “Needs your attention”: each item has one button.", "Open a project card to see its quote, milestones and files.", "Use the first-run checklist until it disappears."] },
  "/dashboard/projects": { title: "Projects", what: "Every project you have asked us to build.", steps: ["Use the tabs to switch between active and finished work.", "Open a project to review quotes, contracts and milestones.", "Start a new one with “New request”."] },
  "/dashboard/projects/new": { title: "New request", what: "A short brief so we can quote the work.", steps: ["Answer the three steps. Your draft is kept on this device.", "Nothing is sent until you press Send.", "If it is a fit you get a quote and a contract before any work starts."] },
  "/dashboard/payments": { title: "Payments", what: "Invoices to pay and the proof you send us.", steps: ["Pay by the method shown on the invoice.", "Send the transaction reference and amount as proof.", "A team member verifies it, then it shows as verified."] },
  "/dashboard/messages": { title: "Messages", what: "Conversations with the team about your projects.", steps: ["Open a conversation to read and reply.", "Use “New message” to start another.", "Attachments are scanned before they can be opened."] },
  "/dashboard/files": { title: "Files", what: "Everything shared on your projects.", steps: ["Filter by project or type.", "Select a file to download it."] },
  "/dashboard/support": { title: "Support", what: "Ask a question or report a problem.", steps: ["Describe the problem and pick the project it belongs to.", "Replies appear in the history beside the form."] },
  "/dashboard/notifications": { title: "Notifications", what: "What changed on your projects.", steps: ["Unread items are marked with a dot and the word “New”.", "“Mark all as read” clears the list in one go."] },
  "/dashboard/settings": { title: "Settings", what: "Your profile, password and preferences.", steps: ["Use the links at the top to jump to a section.", "Changing your password asks for the current one."] },
  "/team": { title: "Team overview", what: "What needs a person first, then where all projects stand.", steps: ["The four numbers link to the queue behind them.", "The pipeline shows every project by stage."] },
  "/team/requests": { title: "Requests", what: "Incoming project requests and change requests.", steps: ["Oldest waiting is at the top.", "Move a request to consultation, or approve or reject a change."] },
  "/team/projects": { title: "Projects", what: "Every project, with progress.", steps: ["Filter by status or client.", "Open a project to quote, assign people and deliver milestones."] },
  "/team/tasks": { title: "Tasks", what: "Internal work. Clients never see these.", steps: ["Drag or use the status buttons to move a task.", "Filter to your own tasks."] },
  "/team/clients": { title: "Clients", what: "The organizations that have registered.", steps: ["Open one to see its people.", "Founders can suspend or reinstate an account."] },
  "/team/contracts": { title: "Contracts", what: "Every contract and where it stands.", steps: ["Search, sort or filter by status.", "Open the project to send or review a contract."] },
  "/team/payments": { title: "Payments", what: "Payment proofs to check, verified payments and refunds.", steps: ["Compare the amount on the proof with the amount recorded.", "Verify or reject. Refunds need extra confirmation."] },
  "/team/reports": { title: "Reports", what: "A snapshot of the studio.", steps: ["Export the full data as a CSV."] },
  "/team/portfolio": { title: "Portfolio", what: "What shows on the public site.", steps: ["Only founders can edit case studies and approve testimonials."] },
  "/team/team": { title: "Team", what: "The people with access to the team area.", steps: ["Founders can invite people and suspend or reinstate them."] },
  "/team/support": { title: "Support", what: "Requests from clients.", steps: ["Filter by status or “Assigned to me”.", "Take a request, answer it, then mark it resolved."] },
  "/owner": { title: "Owner overview", what: "Money, work in flight and anything waiting on a decision.", steps: ["Cards link to the page behind each number."] },
  "/owner/services": { title: "Services", what: "The catalogue shown on the public Services page.", steps: ["Add, edit or delete categories and services.", "Changes appear on the public page straight away."] },
  "/owner/financial": { title: "Financial reporting", what: "Revenue, open invoices and refunds.", steps: ["Amounts stay in their own currency.", "Export the data as a CSV."] },
  "/owner/roles": { title: "Roles", what: "Who can do what. Read-only.", steps: ["Roles are granted from the team page."] },
  "/owner/security": { title: "Security", what: "Recent security events and privileged actions.", steps: ["Open the full audit log for search and export."] },
  "/owner/audit-logs": { title: "Audit log", what: "A record of sensitive actions. Opening this page is itself recorded.", steps: ["Filter by entity, search, or sort by any column."] },
  "/owner/content": { title: "Content", what: "Site-wide text such as the legal documents.", steps: ["Drafts are not shown publicly until you publish them.", "Every edit is saved as a new version."] },
  "/owner/settings": { title: "System settings", what: "Platform-wide values.", steps: ["Sensitive values are visible to the owner only.", "Ownership can be transferred from here with your password."] },
};

const GENERAL: Record<Area, HelpEntry> = {
  client: { title: "Your area", what: "Follow your projects, pay invoices and talk to the team.", steps: ["Press / to jump to any page.", "Use “New request” to start a project."] },
  team: { title: "Team area", what: "Run requests, projects, payments and clients.", steps: ["Press / to jump to any page.", "Numbers on the overview link to their queue."] },
  owner: { title: "Owner area", what: "Money, security and site-wide settings.", steps: ["Press / to jump to any page."] },
};

export function helpFor(pathname: string, area: Area): HelpEntry {
  let best: string | null = null;
  for (const key of Object.keys(ENTRIES)) {
    if ((pathname === key || pathname.startsWith(`${key}/`)) && (best === null || key.length > best.length)) best = key;
  }
  return (best ? ENTRIES[best] : undefined) ?? GENERAL[area];
}
