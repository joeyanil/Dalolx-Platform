#!/usr/bin/env node
/**
 * Mutation sweep: "a safeguard no test can fail is not a safeguard" (Phase 12 lesson).
 *
 * For each mutation below the script (1) confirms the targeted tests PASS on the untouched file, (2) breaks the code in exactly the way
 * a careless edit would, (3) runs the targeted tests and requires them to go RED, (4) restores the file byte-for-byte (also on crash/Ctrl-C).
 * A mutation that survives (tests stay green) is a hole in the test suite and fails the sweep with exit code 1.
 *
 *   node scripts/mutation-sweep.mjs            # all mutations
 *   node scripts/mutation-sweep.mjs reactions  # only those whose name contains "reactions"
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const M = [
  // --- launch switches
  { name: "reactions: server 404 removed", file: "src/app/api/messages/[id]/reactions/route.ts", find: 'if (!FEATURES.messageReactions) return NextResponse.json({ error: "not found" }, { status: 404 });', replace: "", tests: ["tests/unit/hardening/launch-switches.test.ts"] },
  { name: "reactions: switch flipped ON", file: "src/lib/features.ts", find: "messageReactions: false,", replace: "messageReactions: true,", tests: ["tests/unit/hardening/launch-switches.test.ts"] },
  { name: "reactions: UI gate removed", file: "src/components/messaging/MessageThread.tsx", find: "FEATURES.messageReactions ? (emoji) => toggleReaction(m.id, emoji) : undefined", replace: "(emoji) => toggleReaction(m.id, emoji)", tests: ["tests/unit/hardening/launch-switches.test.ts"] },
  // --- motion tier + governor
  { name: "tier: reduced-motion check removed", file: "src/lib/motion/tier.ts", find: 'if (f.reducedMotion) return { tier: "none", quality: "medium", reason: "reduced-motion" };', replace: "", tests: ["tests/unit/motion/tier.test.ts"] },
  { name: "tier: hidden cores counted as weak", file: "src/lib/motion/tier.ts", find: "f.hardwareConcurrency !== undefined && f.hardwareConcurrency > 0 && f.hardwareConcurrency <= 2", replace: "(f.hardwareConcurrency ?? 0) <= 2", tests: ["tests/unit/motion/tier.test.ts"] },
  { name: "governor: pause gap billed as slowness", file: "src/lib/motion/tier.ts", find: "if (raw > GOVERNOR.pauseGapMs) return \"ok\"; // a pause, not slowness", replace: "", tests: ["tests/unit/motion/tier.test.ts"] },
  { name: "governor: degrade threshold raised", file: "src/lib/motion/tier.ts", find: "degradeAvgMs: 30,", replace: "degradeAvgMs: 300,", tests: ["tests/unit/motion/tier.test.ts"] },
  { name: "governor: warm-up removed", file: "src/lib/motion/tier.ts", find: "warmupFrames: 20,\n  warmupMs: 1500,", replace: "warmupFrames: 0,\n  warmupMs: 0,", tests: ["tests/unit/motion/tier.test.ts"] },
  { name: "geometry: relative path commands accepted", file: "src/lib/motion/mark-geometry.ts", find: '      default:\n        throw new Error(`mark path: unsupported command', replace: '      case "h": case "v": case "l": case "C": case "A": case "Q":\n        break;\n      default:\n        throw new Error(`mark path: unsupported command', tests: ["tests/unit/motion/mark-geometry.test.ts"] },
  { name: "geometry: y not flipped", file: "src/lib/motion/mark-geometry.ts", find: "-(y - MARK_CENTER[1]) * MARK_SCALE", replace: "(y - MARK_CENTER[1]) * MARK_SCALE", tests: ["tests/unit/motion/mark-geometry.test.ts"] },
  // --- logo / brand
  { name: "logo: 0x0 sizing regression", file: "src/components/marketing/hero-scene/HeroLogoScene.tsx", find: '"block aspect-square h-[68%]"', replace: '"inline h-[68%]"', tests: ["tests/unit/brand/logo-render.test.tsx"] },
  { name: "logo: three.js imported statically", file: "src/components/marketing/hero-scene/HeroLogoScene.tsx", find: 'import type { HeroScene } from "./scene";', replace: 'import { createHeroScene } from "./scene";\nvoid createHeroScene;\nimport type { HeroScene } from "./scene";', tests: ["tests/unit/brand/logo-render.test.tsx"] },
  { name: "logo: CSS fail-safe removed", file: "src/app/globals.css", find: "animation: logo-failsafe", replace: "animation: logo-nothing", tests: ["tests/unit/brand/logo-render.test.tsx"] },
  { name: "brand: aurora tint reverted", file: "src/components/marketing/source/SilkAurora.tsx", find: 'const DEFAULT_SHEEN = "#5CE3FC";', replace: 'const DEFAULT_SHEEN = "#9BEEFE";', tests: ["tests/unit/brand/brand-tokens.test.ts"] },
  { name: "brand: tailwind cyan drifts", file: "tailwind.config.ts", find: 'cyan: "#5CE3FC"', replace: 'cyan: "#5CE3FD"', tests: ["tests/unit/brand/brand-tokens.test.ts"], optional: true },
  { name: "a11y: hero h1 loses its name", file: "src/components/marketing/HeroSection.tsx", find: '<LogoWordmark tone="gradient" title="Dalolx"', replace: '<LogoWordmark tone="gradient"', tests: ["tests/unit/public/seo.test.ts"] },
  // --- disputes / org members
  { name: "disputes: offered in any state", file: "src/domain/projects/disputes.ts", find: 'return isValidTransition({ currentStatus: status as ProjectStatus }, "disputed");', replace: "return status !== 'closed';", tests: ["tests/unit/disputes/dispute-ui.test.tsx"] },
  { name: "disputes: any team member may resolve (UI)", file: "src/app/(team)/team/projects/[id]/page.tsx", find: "isFounderOrOwner === true ? (", replace: "true ? (", tests: ["tests/unit/disputes/dispute-ui.test.tsx"] },
  { name: "disputes: resolve form posts to wrong dispute", file: "src/components/dashboard/DisputeControls.tsx", find: "`/api/disputes/${disputeId}/resolve`", replace: "`/api/disputes/resolve`", tests: ["tests/unit/disputes/dispute-ui.test.tsx"] },
  { name: "org: invitations leak to non-admins", file: "src/server/organizations/overview.ts", find: "const pending = canManage\n      ?", replace: "const pending = true\n      ?", tests: ["tests/unit/organizations/members-ui.test.tsx"] },
  { name: "org: expired invitations shown", file: "src/server/organizations/overview.ts", find: "&& new Date(i.expires_at) > now", replace: "", tests: ["tests/unit/organizations/members-ui.test.tsx"] },
  { name: "org: foreign organizations included", file: "src/server/organizations/overview.ts", find: "if (!myOrgIds.has(m.organization_id)) continue;", replace: "", tests: ["tests/unit/organizations/members-ui.test.tsx"] },
  { name: "org: role select does not revert on refusal", file: "src/components/dashboard/OrganizationMembers.tsx", find: "setValue(previous); // never leave the control showing a role the server refused", replace: "", tests: ["tests/unit/organizations/members-ui.test.tsx"] },
  { name: "org: last-admin 409 mapping removed", file: "src/app/api/organizations/[id]/members/[memberId]/role/route.ts", find: "status: 409", replace: "status: 500", tests: ["tests/unit/organizations/members-ui.test.tsx"] },
  // --- testimonials (Phase 13)
  { name: "testimonial: non-founder may publish", file: "src/app/api/testimonials/[id]/publish/route.ts", find: "  if (denied) return denied;", replace: "", tests: ["tests/unit/testimonials/routes.test.ts"] },
  { name: "testimonial: non-founder may edit", file: "src/app/api/testimonials/[id]/route.ts", find: "  if (denied) return denied;", replace: "", tests: ["tests/unit/testimonials/routes.test.ts"] },
  { name: "testimonial: consent refusal no longer a 422", file: "src/app/api/testimonials/[id]/publish/route.ts", find: "/not given consent/i, status: 422", replace: "/not given consent/i, status: 500", tests: ["tests/unit/testimonials/routes.test.ts"] },
  { name: "testimonial: duplicate not mapped to 409", file: "src/app/api/testimonials/route.ts", find: "status: 409", replace: "status: 500", tests: ["tests/unit/testimonials/routes.test.ts"] },
  { name: "testimonial: getTestimonials stops filtering consent", file: "src/server/public/content.ts", find: '.eq("client_consent_given", true)', replace: "", tests: ["tests/unit/public/content-queries.test.ts"] },
  { name: "testimonial: edit not audited", file: "src/app/api/testimonials/[id]/route.ts", find: 'await writeAuditEvent({ actorId: user.id, action: "TESTIMONIAL_EDITED"', replace: 'void ({ actorId: user.id, action: "TESTIMONIAL_EDITED"', tests: ["tests/unit/testimonials/routes.test.ts"] },
  { name: "testimonial: withdraw leaves the public page cached", file: "src/app/api/testimonials/[id]/withdraw/route.ts", find: "    await refreshPublicTestimonials();\n", replace: "", tests: ["tests/unit/testimonials/routes.test.ts"] },
  { name: "testimonial: UI offers publish without consent", file: "src/domain/testimonials/state.ts", find: "t.client_consent_given && t.visibility !== \"public\"", replace: "t.visibility !== \"public\"", tests: ["tests/unit/testimonials/validation.test.ts", "tests/unit/testimonials/ui.test.tsx"] },
  { name: "testimonial: client never sees what they wrote after an edit", file: "src/components/dashboard/TestimonialPanel.tsx", find: "{edited && (", replace: "{false && (", tests: ["tests/unit/testimonials/ui.test.tsx"] },
  // --- portfolio (Phase 13 / Phase 2)
  { name: "portfolio: confirmedReal check removed", file: "src/app/api/portfolio-projects/route.ts", find: "if (d.visibility === \"public\" && d.confirmedReal !== true) {", replace: "if (false) {", tests: ["tests/unit/portfolio/routes.test.ts"] },
  { name: "portfolio: non-founder may create", file: "src/app/api/portfolio-projects/route.ts", find: "  if (denied) return denied;", replace: "", tests: ["tests/unit/portfolio/routes.test.ts"] },
  { name: "portfolio: slug conflict not mapped to 409", file: "src/app/api/portfolio-projects/route.ts", find: "/duplicate key|portfolio_projects_slug/i, status: 409", replace: "/duplicate key|portfolio_projects_slug/i, status: 500", tests: ["tests/unit/portfolio/routes.test.ts"] },
  { name: "portfolio: non-founder may edit media", file: "src/app/api/portfolio-projects/[id]/media/[mediaId]/route.ts", find: "  const denied = await requireFounderForPortfolio(request, supabase, admin, user.id, \"remove_media\");\n  if (denied) return denied;\n", replace: "", tests: ["tests/unit/portfolio/routes.test.ts"] },
  { name: "portfolio: revalidate removed after add", file: "src/app/api/portfolio-projects/[id]/media/route.ts", find: "  await refreshPublicPortfolio();\n  return NextResponse.json({ id: mediaId }", replace: "  return NextResponse.json({ id: mediaId }", tests: ["tests/unit/portfolio/routes.test.ts"] },
  { name: "portfolio: ninth-image refusal not mapped", file: "src/app/api/portfolio-projects/[id]/media/route.ts", find: "/at most 8/i, status: 409", replace: "/at most 8/i, status: 500", tests: ["tests/unit/portfolio/routes.test.ts"] },
  { name: "portfolio: alt text no longer required", file: "src/validation/portfolio.ts", find: "export const mediaAltText = z.string().trim().min(1).max(160);", replace: "export const mediaAltText = z.string().trim().min(0).max(160);", tests: ["tests/unit/portfolio/validation.test.ts"] },
  { name: "portfolio: UI image limit removed", file: "src/components/dashboard/CaseStudyImages.tsx", find: "const full = images.length >= MAX_PORTFOLIO_IMAGES;", replace: "const full = false;", tests: ["tests/unit/portfolio/ui.test.tsx"] },
  { name: "portfolio: public-media serves private case studies", file: "src/app/api/public-media/[id]/route.ts", find: "if (!project || project.visibility !== \"public\") return notFound();", replace: "if (!project) return notFound();", tests: ["tests/unit/portfolio/public-media.test.ts"] },
  { name: "portfolio: public-media content-type taken from the request", file: "src/app/api/public-media/[id]/route.ts", find: "\"Content-Type\": file.mime_type,", replace: "\"Content-Type\": _request.headers.get(\"content-type\") ?? file.mime_type,", tests: ["tests/unit/portfolio/public-media.test.ts"] },
  { name: "portfolio: upload no longer founder-only", file: "src/app/api/files/upload-url/route.ts", find: "if (rule.kind === \"founder\") {", replace: "if (false) {", tests: ["tests/unit/portfolio/file-pipeline-routes.test.ts"] },
  { name: "portfolio: magic bytes skipped on complete", file: "src/app/api/files/[id]/complete/route.ts", find: "if (categoryRequiresMagicBytes(file.category)) {", replace: "if (false) {", tests: ["tests/unit/portfolio/file-pipeline-routes.test.ts"] },
  { name: "portfolio: media route loses its cache exception", file: "src/middleware.ts", find: "request.method === \"GET\" && pathname.startsWith(\"/api/public-media/\")", replace: "false", tests: ["tests/unit/security/middleware-headers.test.ts"] },
  // --- tasks (Phase 13 / Phase 3)
  { name: "task: status route lets non-team callers through", file: "src/app/api/tasks/[id]/route.ts", find: "    if (!(await isTeamActor(supabase))) return NextResponse.json({ error: \"forbidden\" }, { status: 403 });\n", replace: "", tests: ["tests/unit/tasks/routes.test.ts"] },
  { name: "task: non-manager may edit task fields", file: "src/app/api/tasks/[id]/route.ts", find: "  if (!(await canManageTasks(supabase))) return refuseTaskManagement(request, admin, user.id, \"update\");\n", replace: "", tests: ["tests/unit/tasks/routes.test.ts"] },
  { name: "task: delete without permission", file: "src/app/api/tasks/[id]/route.ts", find: "  if (!(await canManageTasks(supabase))) return refuseTaskManagement(request, admin, user.id, \"delete\");\n", replace: "", tests: ["tests/unit/tasks/routes.test.ts"] },
  { name: "task: create without permission", file: "src/app/api/projects/[id]/tasks/route.ts", find: "  if (!(await canManageTasks(supabase))) return refuseTaskManagement(request, admin, user.id, \"create\");\n", replace: "", tests: ["tests/unit/tasks/routes.test.ts"] },
  { name: "task: self-assignment notifies", file: "src/app/api/projects/[id]/tasks/route.ts", find: "if (d.assigneeId && d.assigneeId !== user.id)", replace: "if (d.assigneeId)", tests: ["tests/unit/tasks/routes.test.ts"] },
  { name: "task: reassignment to the same person notifies again", file: "src/app/api/tasks/[id]/route.ts", find: "next.assignee !== user.id && next.assignee !== previousAssignee", replace: "next.assignee !== user.id", tests: ["tests/unit/tasks/routes.test.ts"] },
  { name: "task: status change not audited", file: "src/app/api/tasks/[id]/route.ts", find: "await writeAuditEvent({ actorId: user.id, action: \"TASK_UPDATED\", entityType: \"project_tasks\", entityId: id, metadata: { status_from", replace: "void ({ actorId: user.id, action: \"TASK_UPDATED\", entityType: \"project_tasks\", entityId: id, metadata: { status_from", tests: ["tests/unit/tasks/routes.test.ts"] },
  { name: "task: overdue ignores done", file: "src/domain/tasks/board.ts", find: "return task.status !== \"done\" && task.dueDate !== null && task.dueDate < today;", replace: "return task.dueDate !== null && task.dueDate < today;", tests: ["tests/unit/tasks/board.test.ts"] },
  { name: "task: overdue includes due-today", file: "src/domain/tasks/board.ts", find: "task.dueDate < today;", replace: "task.dueDate <= today;", tests: ["tests/unit/tasks/board.test.ts"] },
  { name: "task: Mine filter shows everyone's tasks", file: "src/domain/tasks/board.ts", find: "(f.scope === \"all\" || t.assigneeId === f.userId)", replace: "true", tests: ["tests/unit/tasks/board.test.ts", "tests/unit/tasks/ui.test.tsx"] },
  { name: "task: UI lets anyone move any task", file: "src/domain/tasks/board.ts", find: "return canManage || (task.assigneeId !== null && task.assigneeId === userId);", replace: "return true;", tests: ["tests/unit/tasks/board.test.ts", "tests/unit/tasks/ui.test.tsx"] },
  { name: "task: malformed body not rejected before role check", file: "src/app/api/tasks/[id]/route.ts", find: "if (!status.success && !fields.success) return NextResponse.json", replace: "if (false) return NextResponse.json", tests: ["tests/unit/tasks/routes.test.ts"] },
  // --- account suspension (Phase 13)
  { name: "suspend: client route lets a non-founder through", file: "src/app/api/clients/[userId]/suspend/route.ts", find: "if (founderTier !== true) {", replace: "if (false) {", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: reinstate route lets a non-founder through", file: "src/app/api/clients/[userId]/reinstate/route.ts", find: "if (founderTier !== true) {", replace: "if (false) {", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: team reinstate lets a non-founder through", file: "src/app/api/team/[userId]/reinstate/route.ts", find: "if (founderTier !== true) {", replace: "if (false) {", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: sessions are no longer revoked", file: "src/server/accounts/suspension.ts", find: 'await admin.rpc("fn_revoke_user_sessions", { p_user_id: targetId });', replace: "{ error: null };", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: the database check is skipped before the ban", file: "src/server/accounts/suspension.ts", find: "if (check.error) return refuse(ctx, \"suspend\", check.error.message);", replace: "", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: already-suspended no longer a 409", file: "src/server/accounts/suspension.ts", find: "status: 409, message: \"this account is already suspended\"", replace: "status: 500, message: \"this account is already suspended\"", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: reinstate lifts the ban before checking", file: "src/server/accounts/suspension.ts", find: "if (check.error) return refuse(ctx, \"reinstate\", check.error.message);", replace: "", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: suspension is not audited", file: "src/server/accounts/suspension.ts", find: "await writeAuditEvent({ actorId, action: AUDIT[kind].suspend,", replace: "void ({ actorId, action: AUDIT[kind].suspend,", tests: ["tests/unit/accounts/routes.test.ts"] },
  { name: "suspend: UI offers buttons to non-founders", file: "src/components/dashboard/ClientOrganizationList.tsx", find: "{canManage && !u.isTeam && u.status !== \"deleted\" && (", replace: "{!u.isTeam && u.status !== \"deleted\" && (", tests: ["tests/unit/accounts/ui.test.tsx"] },
  { name: "suspend: UI offers the client button for team members", file: "src/components/dashboard/ClientOrganizationList.tsx", find: "{canManage && !u.isTeam && u.status", replace: "{canManage && u.status", tests: ["tests/unit/accounts/ui.test.tsx"] },
  // --- direct conversations (Phase 13)
  { name: "direct: eligibility refusal no longer a 403", file: "src/app/api/conversations/direct/route.ts", find: "/DM eligibility requires/i, status: 403", replace: "/DM eligibility requires/i, status: 500", tests: ["tests/unit/direct/route.test.ts"] },
  { name: "direct: the actor is taken from the request body", file: "src/app/api/conversations/direct/route.ts", find: "p_actor_id: user.id,", replace: "p_actor_id: parsed.data.otherUserId,", tests: ["tests/unit/direct/route.test.ts"] },
  { name: "direct: targets are loaded for the wrong user", file: "src/server/messaging/direct-targets.ts", find: "{ p_actor: userId }", replace: "{ p_actor: \"\" }", tests: ["tests/unit/direct/targets.test.ts"] },
  { name: "direct: the same person is listed twice", file: "src/server/messaging/direct-targets.ts", find: "typeof r.user_id !== \"string\" || seen.has(r.user_id)", replace: "typeof r.user_id !== \"string\"", tests: ["tests/unit/direct/targets.test.ts"] },
  { name: "direct: picking a person does not open the conversation", file: "src/components/messaging/NewMessageDialog.tsx", find: "router.push(`${basePath}/${data.conversationId}`);", replace: "", tests: ["tests/unit/direct/ui.test.tsx"] },
  { name: "direct: the picker search stops filtering", file: "src/components/messaging/NewMessageDialog.tsx", find: ".includes(query.trim().toLowerCase())", replace: ".includes(\"\")", tests: ["tests/unit/direct/ui.test.tsx"] },
  // --- project timeline + team card (Phase 13)
  { name: "timeline: audience filter removed (client gets team events)", file: "src/domain/projects/timeline.ts", find: 'if (audience === "client") {', replace: "if (false) {", tests: ["tests/unit/timeline/domain.test.ts"] },
  { name: "timeline: actor name leaked to the client", file: "src/domain/projects/timeline.ts", find: "at: e.at, by: TEAM_ACTOR_LABEL }", replace: "at: e.at, by: e.by }", tests: ["tests/unit/timeline/domain.test.ts"] },
  { name: "timeline: internal reason leaked to the client", file: "src/domain/projects/timeline.ts", find: "kind: e.kind, label: e.label, at: e.at, by: TEAM_ACTOR_LABEL })", replace: "kind: e.kind, label: e.label, at: e.at, by: TEAM_ACTOR_LABEL, reason: e.reason } as never)", tests: ["tests/unit/timeline/domain.test.ts"] },
  { name: "timeline: team card includes email", file: "src/domain/projects/project-team.ts", find: "out.push({ name, role, title });", replace: "out.push({ name, role, title, email: r.email } as never);", tests: ["tests/unit/timeline/domain.test.ts"] },
  { name: "timeline: component prints the reason to clients", file: "src/components/dashboard/ProjectTimeline.tsx", find: 'audience === "team" && "reason" in e', replace: '"reason" in e', tests: ["tests/unit/timeline/ui.test.tsx"] },
  { name: "timeline: client loader asks for the wrong user", file: "src/server/projects/timeline.ts", find: "{ p_actor: actorId", replace: '{ p_actor: ""', tests: ["tests/unit/timeline/loaders.test.ts"] },
  { name: "timeline: project API leaks raw history to clients", file: "src/app/api/projects/[id]/route.ts", find: "if ((statusHistory ?? []).length === 0) {", replace: "if (false) {", tests: ["tests/unit/timeline/project-route.test.ts"] },
  // --- support requests (Phase 13)
  { name: "support: rate limit removed", file: "src/app/api/support-requests/route.ts", find: "if (!limit.allowed) {", replace: "if (false) {", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: rate-limit window shortened", file: "src/app/api/support-requests/route.ts", find: "windowMs: 24 * 60 * 60 * 1000", replace: "windowMs: 60 * 1000", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: actor taken from the request body", file: "src/app/api/support-requests/route.ts", find: "p_actor: user.id, p_category", replace: "p_actor: d.projectId ?? \"\", p_category", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: successful submissions no longer counted", file: "src/app/api/support-requests/route.ts", find: "await admin.from(\"security_events\").insert({ user_id: user.id, event_type: \"support_request_submitted\"", replace: "void ({ user_id: user.id, event_type: \"support_request_submitted\"", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: any signed-in user may handle requests", file: "src/app/api/support-requests/[id]/route.ts", find: "if (canHandle !== true && founderTier !== true) {", replace: "if (false) {", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: the permission key is ignored (founders only)", file: "src/app/api/support-requests/[id]/route.ts", find: "if (canHandle !== true && founderTier !== true) {", replace: "if (founderTier !== true) {", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: assigning alone notifies the client", file: "src/app/api/support-requests/[id]/route.ts", find: "if (r.status_changed || r.response_changed) await", replace: "if (true) await", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: the client is never told about a reply", file: "src/app/api/support-requests/[id]/route.ts", find: "if (r.status_changed || r.response_changed) await", replace: "if (false) await", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: handled request not audited", file: "src/app/api/support-requests/[id]/route.ts", find: "await writeAuditEvent({\n    actorId: user.id, action: \"SUPPORT_REQUEST_UPDATED\"", replace: "void ({\n    actorId: user.id, action: \"SUPPORT_REQUEST_UPDATED\"", tests: ["tests/unit/support/routes.test.ts"] },
  { name: "support: new-request alert skips founders and owner", file: "src/server/notifications/domain-events.ts", find: "...(await getFounderAndOwnerIds(admin))])];\n  await emitNotificationEvent(admin, {\n    eventType: \"support.submitted\"", replace: "...[]])];\n  await emitNotificationEvent(admin, {\n    eventType: \"support.submitted\"", tests: ["tests/unit/support/notifications.test.ts"] },
  { name: "support: the reply alert links the client to the team queue", file: "src/server/notifications/domain-events.ts", find: "link: \"/dashboard/support\"", replace: "link: \"/team/support\"", tests: ["tests/unit/support/notifications.test.ts"] },
  { name: "support: queue order ignores status", file: "src/domain/support/labels.ts", find: "(STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || ", replace: "", tests: ["tests/unit/support/validation.test.ts"] },
  { name: "support: controls drawn for people who cannot handle requests", file: "src/components/dashboard/SupportQueue.tsx", find: "{canHandle ? (", replace: "{true ? (", tests: ["tests/unit/support/ui.test.tsx"] },
  { name: "support: client list shows the assignee", file: "src/components/dashboard/SupportRequestList.tsx", find: "<p className={QUOTE}>{r.body}</p>", replace: "<p className={QUOTE}>{r.body}{String((r as unknown as { assigned_to?: string }).assigned_to ?? \"\")}</p>", tests: ["tests/unit/support/ui.test.tsx"] },
  // --- contract drift (Phase 13)
  { name: "contract: a documented route row is renamed (route becomes undocumented)", file: "docs/architecture/03_API_CONTRACTS.md", find: "| `GET /api/health` |", replace: "| `GET /api/health-old` |", tests: ["tests/unit/hardening/contract-drift.test.ts"] },
  { name: "contract: a row for a route that does not exist is added", file: "docs/architecture/03_API_CONTRACTS.md", find: "| `POST /api/owner/transfer` |", replace: "| `POST /api/owner/transfer-everything` |", tests: ["tests/unit/hardening/contract-drift.test.ts"] },
  { name: "contract: an intentionally route-less row loses its footnote", file: "docs/architecture/03_API_CONTRACTS.md", find: "| `PATCH /api/quotes/:id/items` | team session | founder/PM | \u2014 | only while `status='draft'` | \u2014 | `409` if not draft |[^no-quote-items-route]", replace: "| `PATCH /api/quotes/:id/items` | team session | founder/PM | \u2014 | only while `status='draft'` | \u2014 | `409` if not draft |", tests: ["tests/unit/hardening/contract-drift.test.ts"] },
  // --- exports team-only (Phase 13)
  { name: "exports: reports CSV open to any signed-in user", file: "src/app/api/reports/export/route.ts", find: "if (isTeam !== true) return", replace: "if (false) return", tests: ["tests/unit/exports/exports-team-only.test.ts"] },
  { name: "exports: financial CSV open to any signed-in user", file: "src/app/api/financial/export/route.ts", find: "if (isTeam !== true) return", replace: "if (false) return", tests: ["tests/unit/exports/exports-team-only.test.ts"] },
  // --- support close / follow-up / testimonial re-consent (Phase 13 follow-up)
  { name: "close: the actor is taken from the request", file: "src/app/api/support-requests/[id]/close/route.ts", find: "{ p_actor: user.id, p_id: id }", replace: "{ p_actor: id, p_id: id }", tests: ["tests/unit/support/close-route.test.ts"] },
  { name: "close: an already-closed request is no longer a 409", file: "src/app/api/support-requests/[id]/close/route.ts", find: "status: 409", replace: "status: 500", tests: ["tests/unit/support/close-route.test.ts"] },
  { name: "close: closing is not audited", file: "src/app/api/support-requests/[id]/close/route.ts", find: "await writeAuditEvent({ actorId: user.id, action: \"SUPPORT_REQUEST_CLOSED\"", replace: "void ({ actorId: user.id, action: \"SUPPORT_REQUEST_CLOSED\"", tests: ["tests/unit/support/close-route.test.ts"] },
  { name: "consent: the actor is taken from the request", file: "src/app/api/testimonials/[id]/consent/route.ts", find: "{ p_actor: user.id, p_id: id }", replace: "{ p_actor: id, p_id: id }", tests: ["tests/unit/testimonials/reconsent-route.test.ts"] },
  { name: "consent: founders are not told", file: "src/app/api/testimonials/[id]/consent/route.ts", find: "await notifyTestimonialReconsented(admin, id);", replace: "", tests: ["tests/unit/testimonials/reconsent-route.test.ts"] },
  { name: "consent: a repeated call is audited again", file: "src/app/api/testimonials/[id]/consent/route.ts", find: "if (changed === true) {", replace: "if (true) {", tests: ["tests/unit/testimonials/reconsent-route.test.ts"] },
  { name: "consent: giving consent publishes the testimonial", file: "src/app/api/testimonials/[id]/consent/route.ts", find: "if (changed === true) {", replace: "if (changed === true) {\n    await admin.rpc(\"fn_set_testimonial_visibility\", { p_actor: user.id, p_id: id, p_visibility: \"public\" });", tests: ["tests/unit/testimonials/reconsent-route.test.ts"] },
  { name: "consent: the notification goes to the wrong people", file: "src/server/notifications/domain-events.ts", find: "body: \"Their feedback is still private until you publish it.\",\n    link: \"/team/portfolio\",\n    recipientUserIds: await getFounderAndOwnerIds(admin),", replace: "body: \"Their feedback is still private until you publish it.\",\n    link: \"/team/portfolio\",\n    recipientUserIds: [],", tests: ["tests/unit/testimonials/reconsent-notify.test.ts"] },
  { name: "followup: the follow-up does not point at the original request", file: "src/components/dashboard/SupportRequestActions.tsx", find: "followsRequestId: id, ", replace: "", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "followup: offered while the request is still open", file: "src/components/dashboard/SupportRequestActions.tsx", find: "const canFollowUp = status === \"resolved\" || status === \"closed\";", replace: "const canFollowUp = true;", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "close: a closed request can be closed again", file: "src/components/dashboard/SupportRequestActions.tsx", find: "const canClose = status !== \"closed\";", replace: "const canClose = true;", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "close: closing needs no confirmation", file: "src/components/dashboard/SupportRequestActions.tsx", find: "onClick={() => setMode(\"close\")}", replace: "onClick={() => void run(`/api/support-requests/${id}/close`)}", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "consent: the button is shown while consent is already on", file: "src/components/dashboard/TestimonialPanel.tsx", find: "{canWithdraw(testimonial) && <WithdrawConsentButton testimonialId={testimonial.id} />}", replace: "{canWithdraw(testimonial) && <WithdrawConsentButton testimonialId={testimonial.id} />}<GiveConsentButton testimonialId={testimonial.id} />", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  // --- support close / follow-up / testimonial re-consent (Phase 13 final additions)
  { name: "closing: closes as someone other than the session user", file: "src/app/api/support-requests/[id]/close/route.ts", find: "{ p_actor: user.id, p_id: id }", replace: "{ p_actor: \"\", p_id: id }", tests: ["tests/unit/support/close-route.test.ts"] },
  { name: "closing: already-closed no longer a 409", file: "src/app/api/support-requests/[id]/close/route.ts", find: "status: 409", replace: "status: 500", tests: ["tests/unit/support/close-route.test.ts"] },
  { name: "closing: not audited", file: "src/app/api/support-requests/[id]/close/route.ts", find: "await writeAuditEvent({ actorId: user.id, action: \"SUPPORT_REQUEST_CLOSED\"", replace: "void ({ actorId: user.id, action: \"SUPPORT_REQUEST_CLOSED\"", tests: ["tests/unit/support/close-route.test.ts"] },
  { name: "reconsent: founders are not told", file: "src/app/api/testimonials/[id]/consent/route.ts", find: "await notifyTestimonialReconsented(admin, id);", replace: "", tests: ["tests/unit/testimonials/reconsent-route.test.ts"] },
  { name: "reconsent: a repeat call is audited again", file: "src/app/api/testimonials/[id]/consent/route.ts", find: "if (changed === true) {", replace: "if (true) {", tests: ["tests/unit/testimonials/reconsent-route.test.ts"] },
  { name: "reconsent: the route publishes by itself", file: "src/app/api/testimonials/[id]/consent/route.ts", find: "return NextResponse.json({ status: \"consent_given\"", replace: "await admin.rpc(\"fn_set_testimonial_visibility\", { p_actor: user.id, p_id: id, p_visibility: \"public\" });\n  return NextResponse.json({ status: \"consent_given\"", tests: ["tests/unit/testimonials/reconsent-route.test.ts"] },
  { name: "reconsent: wrong people notified", file: "src/server/notifications/domain-events.ts", find: "body: \"Their feedback is still private until you publish it.\",\n    link: \"/team/portfolio\",\n    recipientUserIds: await getFounderAndOwnerIds(admin),", replace: "body: \"Their feedback is still private until you publish it.\",\n    link: \"/team/portfolio\",\n    recipientUserIds: [],", tests: ["tests/unit/testimonials/reconsent-notify.test.ts"] },
  { name: "followup: no link back to the earlier request", file: "src/components/dashboard/SupportRequestActions.tsx", find: "followsRequestId: id, ", replace: "", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "followup: offered while the request is still being handled", file: "src/components/dashboard/SupportRequestActions.tsx", find: "const canFollowUp = status === \"resolved\" || status === \"closed\";", replace: "const canFollowUp = true;", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "followup: a closed request can be closed again", file: "src/components/dashboard/SupportRequestActions.tsx", find: "const canClose = status !== \"closed\";", replace: "const canClose = true;", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "followup: close without asking first", file: "src/components/dashboard/SupportRequestActions.tsx", find: "onClick={() => setMode(\"close\")}", replace: "onClick={() => void run(`/api/support-requests/${id}/close`)}", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  { name: "reconsent: button shown while consent is already on", file: "src/components/dashboard/TestimonialPanel.tsx", find: "{testimonial.client_consent_given ? (", replace: "{true ? (", tests: ["tests/unit/support/actions-ui.test.tsx"] },
  // --- email queue
  { name: "email: sender ignores the SDK's returned error", file: "src/server/notifications/email/sender.ts", find: "if (error)", replace: "if (false as boolean && error)", tests: ["tests/unit/hardening/ci-guards.test.ts"], optional: true },
];

const filter = process.argv[2];
const vitest = (tests) => spawnSync("npx", ["vitest", "run", ...tests, "--reporter=dot"], { encoding: "utf8" });
let survived = 0, killed = 0, skipped = 0;
const originals = new Map();
const restore = () => { for (const [f, s] of originals) writeFileSync(f, s); originals.clear(); };
process.on("exit", restore);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { restore(); process.exit(130); });

for (const m of M) {
  if (filter && !m.name.includes(filter)) continue;
  const src = readFileSync(m.file, "utf8");
  if (!src.includes(m.find)) {
    if (m.optional) { console.log(`SKIP      ${m.name}  (pattern not present)`); skipped++; continue; }
    console.log(`BROKEN    ${m.name}  (mutation pattern no longer matches ${m.file} — update the sweep)`); survived++; continue;
  }
  const base = vitest(m.tests);
  if (base.status !== 0) { console.log(`BASELINE-RED ${m.name} — tests already failing before mutation`); survived++; continue; }
  originals.set(m.file, src);
  writeFileSync(m.file, src.replace(m.find, m.replace));
  const res = vitest(m.tests);
  restore();
  if (res.status !== 0) { console.log(`KILLED    ${m.name}`); killed++; }
  else { console.log(`SURVIVED  ${m.name}   <-- no test noticed this break`); survived++; }
}
console.log(`\n${killed} killed, ${survived} survived/broken, ${skipped} skipped`);
process.exit(survived ? 1 : 0);
