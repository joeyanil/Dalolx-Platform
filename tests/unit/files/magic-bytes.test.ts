import { describe, it, expect } from "vitest";
import {
  categoryRequiresMagicBytes,
  matchesDeclaredImageType,
  validateMagicBytes,
} from "@/domain/files/magic-bytes";

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0, 0, 0, 0]);

describe("matchesDeclaredImageType", () => {
  it("accepts real signatures for the matching declared type", () => {
    expect(matchesDeclaredImageType("image/jpeg", JPEG)).toBe(true);
    expect(matchesDeclaredImageType("image/png", PNG)).toBe(true);
    expect(matchesDeclaredImageType("image/webp", WEBP)).toBe(true);
  });
  it("rejects a signature that belongs to a different declared type", () => {
    expect(matchesDeclaredImageType("image/png", JPEG)).toBe(false);
    expect(matchesDeclaredImageType("image/jpeg", WEBP)).toBe(false);
    expect(matchesDeclaredImageType("image/webp", PNG)).toBe(false);
  });
  it("rejects a RIFF file that is not WEBP (e.g. WAV/AVI)", () => {
    const wav = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]);
    expect(matchesDeclaredImageType("image/webp", wav)).toBe(false);
  });
  it("rejects non-image bytes, truncated heads and unknown declared types", () => {
    expect(matchesDeclaredImageType("image/png", PDF)).toBe(false);
    expect(matchesDeclaredImageType("image/jpeg", Uint8Array.from([0xff, 0xd8]))).toBe(false);
    expect(matchesDeclaredImageType("image/webp", Uint8Array.from([0x52, 0x49, 0x46, 0x46]))).toBe(false);
    expect(matchesDeclaredImageType("image/gif", Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe(false);
    expect(matchesDeclaredImageType("image/svg+xml", Uint8Array.from([0x3c, 0x73, 0x76, 0x67]))).toBe(false);
  });
});

describe("validateMagicBytes", () => {
  it("only applies to portfolio_public; other categories pass through untouched", () => {
    expect(categoryRequiresMagicBytes("portfolio_public")).toBe(true);
    expect(categoryRequiresMagicBytes("payment_evidence")).toBe(false);
    expect(validateMagicBytes("payment_evidence", "image/png", null)).toEqual({ ok: true });
  });
  it("accepts a matching image and answers 422 on mismatch or unreadable object", () => {
    expect(validateMagicBytes("portfolio_public", "image/png", PNG)).toEqual({ ok: true });
    const bad = validateMagicBytes("portfolio_public", "image/png", PDF);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.status).toBe(422);
    const unreadable = validateMagicBytes("portfolio_public", "image/png", null);
    expect(unreadable.ok).toBe(false);
  });
});
