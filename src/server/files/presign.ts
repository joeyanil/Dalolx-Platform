import "server-only";
import { PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createStorageClient, getStorageBucketName } from "./storage-client";
import crypto from "node:crypto";
const UPLOAD_URL_TTL_SECONDS = 300;   // 5 minutes — 07_FILE_STORAGE_SPEC.md: short-lived
const DOWNLOAD_URL_TTL_SECONDS = 300;

/**
 * Generates a non-guessable storage key (Invariant 8) — never derived from
 * the user-supplied filename, which is stored only as display metadata.
 */
export function generateStorageKey(category: string): string {
  const random = crypto.randomBytes(24).toString("hex");
  return `${category}/${random}`;
}

export async function createUploadUrl(storageKey: string, contentType: string) {
  const client = createStorageClient();
  const command = new PutObjectCommand({
    Bucket: getStorageBucketName(),
    Key: storageKey,
    ContentType: contentType,
  });
  return getSignedUrl(client, command, { expiresIn: UPLOAD_URL_TTL_SECONDS });
}

/**
 * Direct (non-presigned) upload — for content the SERVER generates itself
 * (e.g. a rendered contract PDF), as opposed to createUploadUrl's presigned
 * PUT, which exists specifically so an untrusted CLIENT can upload without
 * the bytes ever passing through this app. A server-generated document has
 * no such trust gap: this function runs with the same R2 credentials that
 * would otherwise just presign a URL for someone else to use, so writing
 * directly is strictly simpler and not a weaker guarantee.
 */
export async function putObjectDirect(storageKey: string, contentType: string, body: Uint8Array): Promise<void> {
  const client = createStorageClient();
  await client.send(new PutObjectCommand({
    Bucket: getStorageBucketName(),
    Key: storageKey,
    ContentType: contentType,
    Body: body,
  }));
}

export async function createDownloadUrl(storageKey: string) {
  const client = createStorageClient();
  const command = new GetObjectCommand({ Bucket: getStorageBucketName(), Key: storageKey });
  return getSignedUrl(client, command, { expiresIn: DOWNLOAD_URL_TTL_SECONDS });
}

/**
 * Server-side existence + size/content-type check — the `complete` step must
 * never trust a client's claim that the upload succeeded, or what it claims
 * to have uploaded (07_FILE_STORAGE_SPEC.md §1 step 6: "its size/content-type
 * match what was declared"). `createUploadUrl`'s presigned PUT does not
 * itself constrain the uploaded body's size (no Content-Length is signed),
 * so this is the only place that check can actually happen.
 *
 * `checksum` is R2's own reported ETag (ordinary, non-multipart PUTs return
 * the MD5 hex digest here), recorded best-effort into `files.checksum` for
 * forensic/audit value. This is NOT a verified client-declared checksum —
 * `completeUploadSchema` never collects one, so there is nothing to compare
 * it against. 01_SYSTEM_ARCHITECTURE.md §5's flow diagram and
 * 03_API_CONTRACTS.md §8 both describe the browser sending a checksum at
 * completion for the Worker to verify; 07_FILE_STORAGE_SPEC.md §1 step 6
 * itself only names size/content-type. Building real client-side integrity
 * verification means the browser hashing the file before upload (Web Crypto
 * only supports SHA-*, not R2/S3's MD5-based ETag, so this isn't a
 * same-algorithm comparison even then) — a genuinely separate feature, not
 * a one-function addition, and out of this phase's DoD (12 §2.7 names
 * authorization + reconciliation, not checksum verification). Flagged here
 * deliberately rather than silently built partway or silently ignored.
 */
export async function verifyObjectExists(
  storageKey: string,
): Promise<{ exists: boolean; sizeBytes?: number; contentType?: string; checksum?: string }> {
  const client = createStorageClient();
  try {
    const result = await client.send(new HeadObjectCommand({ Bucket: getStorageBucketName(), Key: storageKey }));
    return {
      exists: true,
      sizeBytes: result.ContentLength,
      contentType: result.ContentType,
      checksum: result.ETag?.replace(/^"|"$/g, ""),
    };
  } catch {
    return { exists: false };
  }
}

/**
 * Reads only the first `length` bytes of an object (ranged GET) so the
 * `complete` step can check the file signature without downloading the file.
 * Returns null when the object cannot be read.
 */
export async function readObjectHead(storageKey: string, length: number): Promise<Uint8Array | null> {
  const client = createStorageClient();
  try {
    const result = await client.send(
      new GetObjectCommand({ Bucket: getStorageBucketName(), Key: storageKey, Range: `bytes=0-${length - 1}` }),
    );
    if (!result.Body) return null;
    return await result.Body.transformToByteArray();
  } catch {
    return null;
  }
}

/**
 * Streams an object's bytes for the same-origin public image route (GET /api/public-media/:id). The R2 key never leaves the
 * server; the caller sets the Content-Type from the stored `files` row, never from R2 or the request.
 */
export async function getObjectStream(storageKey: string): Promise<{ body: ReadableStream<Uint8Array>; contentLength?: number } | null> {
  const client = createStorageClient();
  try {
    const result = await client.send(new GetObjectCommand({ Bucket: getStorageBucketName(), Key: storageKey }));
    if (!result.Body) return null;
    return { body: result.Body.transformToWebStream() as ReadableStream<Uint8Array>, contentLength: result.ContentLength };
  } catch {
    return null;
  }
}

/**
 * Direct object deletion — used only by the reconciliation job
 * (src/server/jobs/orphan-reconciliation.ts) to re-trigger removal of an
 * object R2's own lifecycle rule should have removed but apparently hasn't
 * (07_FILE_STORAGE_SPEC.md §6 / Invariant 17's "DB says deleted but the
 * object still exists -> re-trigger deletion" direction). The DELETE
 * /api/files/:id route itself does NOT call this — it only flips
 * lifecycle_state to 'scheduled_for_deletion' and lets the bucket lifecycle
 * rule do the actual removal asynchronously, exactly as 07 §6 describes
 * ("not instantaneous... the application must never assume the object is
 * already gone the moment the API responds"). This function is the batch/
 * eventual-consistency layer's tool, not the request path's.
 */
export async function deleteObjectDirect(storageKey: string): Promise<void> {
  const client = createStorageClient();
  await client.send(new DeleteObjectCommand({ Bucket: getStorageBucketName(), Key: storageKey }));
}
