/**
 * Guards a bug that only exists under the Workers runtime: any SDK option left unset makes the bundled Node
 * runtime config read ~/.aws/* with fs.readFile, which Workers does not implement — so presigned URLs and the
 * reconciliation job threw in production while every Node-based test passed. Found by running the built
 * Worker under workerd. These assertions pin the explicit values so the fallback can't silently come back.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FetchHttpHandler } from "@smithy/fetch-http-handler";
import { createStorageClient } from "@/server/files/storage-client";

describe("createStorageClient — Workers-safe configuration", () => {
  process.env.B2_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";
  process.env.B2_KEY_ID = "k";
  process.env.B2_APPLICATION_KEY = "s";
  const config = createStorageClient().config;
  // Resolved SDK config holds either a value or a provider function depending on the option.
  const val = async <T,>(x: T | (() => Promise<T> | T)): Promise<T> => (typeof x === "function" ? await (x as () => T)() : x);

  it("uses the fetch transport, not the Node http handler", () => {
    expect(config.requestHandler).toBeInstanceOf(FetchHttpHandler);
  });
  it("sets every option that would otherwise fall back to a shared-config-file read", async () => {
    expect(await val(config.disableClockSkewCorrection)).toBe(false);
    expect(await val(config.useArnRegion)).toBe(false);
    expect(await val(config.useFipsEndpoint)).toBe(false);
    expect(await val(config.useDualstackEndpoint)).toBe(false);
    expect(await val(config.disableS3ExpressSessionAuth)).toBe(true);
    expect(await val(config.maxAttempts)).toBe(3);
    expect(await val(config.region)).toBe("us-west-004");
  });
  it("only computes checksums when required (R2 rejects the SDK's default CRC32 query params on presigned PUTs)", async () => {
    expect(await val(config.requestChecksumCalculation)).toBe("WHEN_REQUIRED");
    expect(await val(config.responseChecksumValidation)).toBe("WHEN_REQUIRED");
  });
  it("targets the configured B2 endpoint", async () => {
    const ep = await config.endpoint!();
    expect(ep.hostname).toBe("s3.us-west-004.backblazeb2.com");
  });
});

describe("createStorageClient — the explicit-option set is pinned in source", () => {
  // In Node the SDK silently falls back to reading ~/.aws/* for any option left unset, so NO Node-based test can observe
  // the omission (verified in Phase 11: a behavioural no-file-reads probe and the value assertions above both still pass
  // when an option is deleted). It fails only inside the Workers runtime. So the set is pinned textually. If this fails
  // because an option was renamed or removed on an SDK upgrade, re-run the built Worker under `wrangler dev` and presign
  // + list through it before changing this list (`wrangler dev` is the only place this option set is exercised).
  const src = readFileSync("src/server/files/storage-client.ts", "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  it.each([
    "requestHandler", "maxAttempts", "retryMode", "defaultsMode", "useDualstackEndpoint", "useFipsEndpoint", "useArnRegion",
    "disableS3ExpressSessionAuth", "disableClockSkewCorrection", "authSchemePreference", "sigv4aSigningRegionSet",
    "userAgentAppId", "requestChecksumCalculation", "responseChecksumValidation",
  ])("sets %s explicitly", (option) => {
    expect(src).toMatch(new RegExp(`\\b${option}\\s*:`));
  });
});
