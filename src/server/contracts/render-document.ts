import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface ContractDocumentSection {
  heading: string;
  paragraphs: string[];
}

export interface ContractDocumentModel {
  title: string;
  generatedAt: string;
  sections: ContractDocumentSection[];
}

/**
 * 00_MASTER_PLATFORM_SPEC.md §15: the exact legal wording for a services
 * agreement is [PENDING - LEGAL] — outside this codebase's authority to
 * invent. What this function builds instead is the STRUCTURE a real
 * contract needs (parties, scope, commercial terms, milestones, IP,
 * termination, governing law placeholder) populated with this project's
 * real data, with every clause that would need actual legal drafting
 * explicitly marked as a placeholder rather than presented as if it were
 * reviewed legal text. This is what previously didn't exist at all: the
 * generate route computed a hash over client-supplied text and never
 * rendered or stored any document a client could actually read before
 * accepting it.
 */
export async function buildContractDocument(
  admin: SupabaseClient,
  projectId: string
): Promise<ContractDocumentModel> {
  const { data: project } = await admin
    .from("projects")
    .select("title, commercial_model, delivery_model, organization_id")
    .eq("id", projectId)
    .maybeSingle();

  const [{ data: org }, { data: quote }, { data: milestones }] = await Promise.all([
    project?.organization_id
      ? admin.from("organizations").select("name, country").eq("id", project.organization_id as string).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("quotes")
      .select("quote_versions(version_number, subtotal, total, currency, deposit_percent, accepted_at)")
      .eq("project_id", projectId)
      .eq("status", "accepted")
      .maybeSingle(),
    admin.from("milestones").select("sequence, title, amount").eq("project_id", projectId).order("sequence"),
  ]);

  const acceptedVersion = (quote?.quote_versions as unknown as Array<{
    version_number: number; subtotal: number; total: number; currency: string; deposit_percent: number; accepted_at: string | null;
  }> | null)?.slice().sort((a, b) => b.version_number - a.version_number)?.[0];

  const total = acceptedVersion ? Number(acceptedVersion.total) : null;
  const currency = acceptedVersion?.currency ?? "USD";
  const depositPercent = acceptedVersion?.deposit_percent ?? null;

  const sections: ContractDocumentSection[] = [
    {
      heading: "1. Parties",
      paragraphs: [
        `This Services Agreement ("Agreement") is entered into between Dalolx ("Provider") and ${org?.name ?? "the Client organization"} ("Client").`,
        "[PENDING - LEGAL: registered business addresses, signatory names and titles, and jurisdiction of incorporation for both parties.]",
      ],
    },
    {
      heading: "2. Scope of work",
      paragraphs: [
        `Provider will deliver the project titled "${project?.title ?? "—"}", under a ${formatModel(project?.commercial_model)} commercial model with a ${formatModel(project?.delivery_model)} delivery model.`,
        "The detailed scope, requirements, and acceptance criteria are as agreed in the project's accepted quote and any linked project requirements on file, which are incorporated into this Agreement by reference.",
      ],
    },
    {
      heading: "3. Commercial terms",
      paragraphs: total !== null
        ? [
          `Total project fee: ${total.toLocaleString(undefined, { style: "currency", currency })}.`,
          depositPercent !== null ? `Deposit: ${depositPercent}% of the total fee, due before work begins.` : "[PENDING: deposit terms.]",
          "Remaining balance is invoiced per milestone, as listed in Section 4, and is due per the payment terms in 08_PAYMENT_COMMERCIAL_SPEC.md.",
        ]
        : ["[PENDING: no accepted quote was found for this project at generation time — commercial terms must be finalized before this Agreement is valid.]"],
    },
    {
      heading: "4. Milestones",
      paragraphs: milestones && milestones.length > 0
        ? milestones.map((m) => `${m.sequence}. ${m.title} — ${Number(m.amount).toLocaleString(undefined, { style: "currency", currency })}`)
        : ["Milestones will be defined and agreed separately before work on each phase begins."],
    },
    {
      heading: "5. Intellectual property",
      paragraphs: [
        "[PENDING - LEGAL: IP assignment terms — typically, ownership of final deliverables transfers to Client upon full payment, while Provider retains rights to general methodologies, frameworks, and pre-existing tools.]",
      ],
    },
    {
      heading: "6. Confidentiality",
      paragraphs: [
        "[PENDING - LEGAL: mutual confidentiality obligations and their duration.]",
      ],
    },
    {
      heading: "7. Term and termination",
      paragraphs: [
        "[PENDING - LEGAL: termination for convenience/cause, notice periods, and effect of termination on fees already earned.]",
      ],
    },
    {
      heading: "8. Governing law",
      paragraphs: [
        "[PENDING - LEGAL: governing law and dispute resolution forum.]",
      ],
    },
  ];

  return {
    title: `Services Agreement — ${project?.title ?? "Untitled project"}`,
    generatedAt: new Date().toISOString(),
    sections,
  };
}

function formatModel(value: string | null | undefined): string {
  return (value ?? "unspecified").replace(/_/g, " ");
}

/** Deterministic plain-text rendering — this exact string is what gets
 *  hashed (document_hash) and is reproducible from the same DB state, so a
 *  dispute over "what did version N actually say" can always be re-derived. */
export function renderContractDocumentText(model: ContractDocumentModel): string {
  const lines = [model.title, `Generated ${model.generatedAt}`, ""];
  for (const section of model.sections) {
    lines.push(section.heading);
    for (const p of section.paragraphs) lines.push(p);
    lines.push("");
  }
  return lines.join("\n");
}
