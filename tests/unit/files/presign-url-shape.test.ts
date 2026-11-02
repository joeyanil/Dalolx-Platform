/**
 * What a browser actually receives. Cloudflare R2 does not implement the SDK's default-on CRC32 checksums: with the
 * SDK default ("WHEN_SUPPORTED") the presigned PUT URL carries x-amz-checksum-* / x-amz-sdk-checksum-algorithm query
 * parameters that the browser's plain PUT cannot satisfy, and R2 rejects the upload. Asserting the URL's shape proves
 * the storage-client setting does what its comment says.
 */
import { describe, expect, it } from "vitest";
import { createDownloadUrl, createUploadUrl } from "@/server/files/presign";

process.env.B2_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";
process.env.B2_KEY_ID = "AKIATESTKEY";
process.env.B2_APPLICATION_KEY = "test-secret";
process.env.B2_BUCKET_NAME = "dalolx-test";

describe("presigned URL shape", () => {
  it("upload URL: R2 host, bucket path, SigV4 signature and expiry, and NO checksum parameters", async () => {
    const url = new URL(await createUploadUrl("contract_legal/abc123", "application/pdf"));
    // virtual-hosted style (bucket as subdomain) for DNS-valid bucket names; both styles are valid on R2
    expect(url.hostname).toBe("dalolx-test.s3.us-west-004.backblazeb2.com");
    expect(url.pathname).toBe("/contract_legal/abc123");
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(Number(url.searchParams.get("X-Amz-Expires"))).toBeGreaterThan(0);
    expect(Number(url.searchParams.get("X-Amz-Expires"))).toBeLessThanOrEqual(3600);
    const names = [...url.searchParams.keys()].map((k) => k.toLowerCase());
    expect(names.filter((n) => n.includes("checksum"))).toEqual([]);
  });

  // NOTE: the upload URL signs only the host header, so it does NOT bind the declared content type or size. That is by
  // design (07_FILE_STORAGE_SPEC.md): /api/files/:id/complete re-reads the real object and rejects a mismatch, and a file
  // that fails stays 'pending' (never downloadable) until the reconciliation sweep reaps it. Do not rely on the URL alone.

  it("download URL is signed, short-lived, and also free of checksum parameters", async () => {
    const url = new URL(await createDownloadUrl("contract_legal/abc123"));
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(Number(url.searchParams.get("X-Amz-Expires"))).toBeLessThanOrEqual(3600);
    expect([...url.searchParams.keys()].filter((k) => k.toLowerCase().includes("checksum"))).toEqual([]);
  });
});
