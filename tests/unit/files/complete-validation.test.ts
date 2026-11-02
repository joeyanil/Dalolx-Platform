import { describe, it, expect } from "vitest";
import { validateCompletedObject } from "@/domain/files/complete-validation";
import { maxSizeForCategory } from "@/domain/files/categories";

describe("validateCompletedObject", () => {
  it("rejects when the object doesn't exist in R2, with the status 03_API_CONTRACTS.md §8 names (409)", () => {
    const result = validateCompletedObject("payment_evidence", "image/png", { exists: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(409);
  });

  it("accepts a real object within the category's size/type policy", () => {
    const result = validateCompletedObject("payment_evidence", "image/png", {
      exists: true,
      sizeBytes: 1024,
      contentType: "image/png",
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects when the actual R2 size exceeds the category's max, even though nothing constrained the presigned PUT itself", () => {
    const result = validateCompletedObject("payment_evidence", "image/png", {
      exists: true,
      sizeBytes: maxSizeForCategory("payment_evidence") + 1,
      contentType: "image/png",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(413);
  });

  it("rejects when R2's reported content-type doesn't match what was declared at upload-url time", () => {
    const result = validateCompletedObject("payment_evidence", "image/png", {
      exists: true,
      sizeBytes: 1024,
      contentType: "application/zip",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(422);
  });

  it("does not reject on a missing (undefined) content-type from R2 — lenient only here, not on size", () => {
    const result = validateCompletedObject("payment_evidence", "image/png", {
      exists: true,
      sizeBytes: 1024,
      contentType: undefined,
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects on a missing (undefined) size — fails closed, unlike content-type", () => {
    const result = validateCompletedObject("payment_evidence", "image/png", {
      exists: true,
      sizeBytes: undefined,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(413);
  });
});
