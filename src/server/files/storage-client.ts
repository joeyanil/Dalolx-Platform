import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { FetchHttpHandler } from "@smithy/fetch-http-handler";

// Storage access: Backblaze B2 via its S3-compatible API with application-key credentials. Presigned URLs
// REQUIRE the SigV4 signing flow, which only the S3 API provides. Any S3-compatible store works by changing
// B2_ENDPOINT (e.g. https://s3.us-west-004.backblazeb2.com); the region is read from that hostname.
export function createStorageClient() {
  const endpoint = process.env.B2_ENDPOINT;
  const accessKeyId = process.env.B2_KEY_ID;
  const secretAccessKey = process.env.B2_APPLICATION_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("Storage client misconfigured — missing B2 endpoint or credentials");
  }
  // s3.<region>.backblazeb2.com -> <region>; B2 requires the real region in the SigV4 scope.
  const region = process.env.B2_REGION || new URL(endpoint).hostname.split(".")[1] || "us-west-004";
  return new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },

    // WORKERS-RUNTIME FIX (Phase 11; found by running the built Worker under workerd, never visible to
    // Node-based tests). OpenNext bundles the SDK's *Node* runtime config. For every option NOT set
    // explicitly, that config falls back to loadConfig(), which reads ~/.aws/config and ~/.aws/credentials
    // with fs.readFile — not implemented in the Workers runtime ("[unenv] fs.readFile is not implemented
    // yet!"). Result before this fix: EVERY presigned upload/download URL and the orphan-reconciliation job
    // threw at runtime. Setting each of these explicitly means no file read is ever attempted; do not remove
    // one without re-running the Worker (tests/unit/files/storage-client-config.test.ts guards this set).
    requestHandler: new FetchHttpHandler(), // the Node http(s) handler is not the right transport on Workers
    maxAttempts: 3,
    retryMode: "standard",
    defaultsMode: "standard",
    useDualstackEndpoint: false,
    useFipsEndpoint: false,
    useArnRegion: false,
    disableS3ExpressSessionAuth: true,
    // Read lazily at SIGN time (so presigning alone never hit it); only send() does. Keep skew correction on.
    disableClockSkewCorrection: false,
    authSchemePreference: async () => ["sigv4"],
    sigv4aSigningRegionSet: async () => undefined,
    userAgentAppId: async () => "dalolx",
    // B2 (like R2) does not reliably implement the SDK's default-on CRC32 checksums. With the default ("WHEN_SUPPORTED") a
    // presigned PUT URL carries x-amz-checksum-* query parameters the browser's plain PUT cannot satisfy,
    // and the server rejects the upload. Cloudflare's R2 guidance for SDK >= 3.729 is WHEN_REQUIRED.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export function getStorageBucketName(): string {
  const bucket = process.env.B2_BUCKET_NAME;
  if (!bucket) throw new Error("B2_BUCKET_NAME not configured");
  return bucket;
}
