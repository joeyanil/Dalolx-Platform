import { describe, it, expect } from "vitest";
import { categoryUploadRule } from "@/domain/files/authorization";

describe("categoryUploadRule", () => {
  it("blocks contract_legal entirely — server-generated only, no client-initiated path", () => {
    expect(categoryUploadRule("contract_legal")).toEqual({ kind: "blocked" });
  });

  it("requires founder/owner for portfolio_public (not merely manage_content, which admin also holds)", () => {
    expect(categoryUploadRule("portfolio_public")).toEqual({ kind: "founder" });
  });

  it("requires team for milestone_deliverable and final_deliverable", () => {
    expect(categoryUploadRule("milestone_deliverable")).toEqual({ kind: "team" });
    expect(categoryUploadRule("final_deliverable")).toEqual({ kind: "team" });
  });

  it("leaves payment_evidence and message_attachment open to any authenticated, verified user", () => {
    expect(categoryUploadRule("payment_evidence")).toEqual({ kind: "open" });
    expect(categoryUploadRule("message_attachment")).toEqual({ kind: "open" });
  });
});
