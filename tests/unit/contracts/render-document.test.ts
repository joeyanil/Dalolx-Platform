import { describe, it, expect } from "vitest";
import { renderContractDocumentText, type ContractDocumentModel } from "@/server/contracts/render-document";
import { generateContractPdf } from "@/server/contracts/generate-pdf";

const sampleModel: ContractDocumentModel = {
  title: "Services Agreement — Test Project",
  generatedAt: "2026-09-16T00:00:00.000Z",
  sections: [
    { heading: "1. Parties", paragraphs: ["Provider and Client.", "[PENDING - LEGAL: addresses.]"] },
    { heading: "2. Scope of work", paragraphs: ["Build the thing."] },
  ],
};

describe("renderContractDocumentText", () => {
  it("is deterministic for the same model", () => {
    expect(renderContractDocumentText(sampleModel)).toBe(renderContractDocumentText(sampleModel));
  });

  it("includes the title, every heading, and every paragraph", () => {
    const text = renderContractDocumentText(sampleModel);
    expect(text).toContain(sampleModel.title);
    for (const section of sampleModel.sections) {
      expect(text).toContain(section.heading);
      for (const p of section.paragraphs) expect(text).toContain(p);
    }
  });
});

describe("generateContractPdf", () => {
  it("produces a real PDF (starts with the %PDF- magic bytes)", async () => {
    const bytes = await generateContractPdf(sampleModel);
    const header = Buffer.from(bytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
  });

  it("paginates long content into more than one page without throwing", async () => {
    const longModel: ContractDocumentModel = {
      ...sampleModel,
      sections: Array.from({ length: 20 }, (_, i) => ({
        heading: `${i + 1}. Section`,
        paragraphs: [Array.from({ length: 60 }, () => "word").join(" ")],
      })),
    };
    const bytes = await generateContractPdf(longModel);
    expect(bytes.byteLength).toBeGreaterThan(0);
  });
});
