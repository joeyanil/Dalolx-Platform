import { describe, it, expect } from "vitest";
import { isMimeTypeAllowed, maxSizeForCategory } from "@/domain/files/categories";

describe("isMimeTypeAllowed", () => {
  it("allows a PDF for contract_legal", () => {
    expect(isMimeTypeAllowed("contract_legal", "application/pdf")).toBe(true);
  });
  it("rejects an executable-shaped MIME type for any category", () => {
    expect(isMimeTypeAllowed("contract_legal", "application/x-msdownload")).toBe(false);
    expect(isMimeTypeAllowed("payment_evidence", "application/x-msdownload")).toBe(false);
  });
  it("rejects a zip for portfolio_public (images only)", () => {
    expect(isMimeTypeAllowed("portfolio_public", "application/zip")).toBe(false);
  });
});

describe("maxSizeForCategory", () => {
  it("caps portfolio_public images at exactly 5 MB", () => {
    expect(maxSizeForCategory("portfolio_public")).toBe(5 * 1024 * 1024);
  });
  it("gives final_deliverable more headroom than payment_evidence", () => {
    expect(maxSizeForCategory("final_deliverable")).toBeGreaterThan(maxSizeForCategory("payment_evidence"));
  });
});
