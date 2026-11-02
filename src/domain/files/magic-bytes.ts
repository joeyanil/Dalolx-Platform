// Pure magic-byte (file signature) check. The declared mime type is untrusted
// client input and R2 only echoes back the Content-Type the client signed into
// the presigned PUT, so neither proves the bytes are really an image. For
// categories listed here, /api/files/[id]/complete reads the first bytes of the
// stored object and refuses it unless the signature matches the declared type.

export const MAGIC_BYTES_READ_LENGTH = 12;

const SIGNATURE_CATEGORIES = new Set<string>(["portfolio_public"]);

export function categoryRequiresMagicBytes(category: string): boolean {
  return SIGNATURE_CATEGORIES.has(category);
}

function startsWith(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  return prefix.every((b, i) => bytes[offset + i] === b);
}

export function matchesDeclaredImageType(declaredMimeType: string, head: Uint8Array): boolean {
  switch (declaredMimeType) {
    case "image/jpeg":
      return startsWith(head, [0xff, 0xd8, 0xff]);
    case "image/png":
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      // "RIFF" <4-byte size> "WEBP"
      return startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8);
    default:
      return false;
  }
}

export type MagicBytesResult = { ok: true } | { ok: false; status: number; error: string };

export function validateMagicBytes(category: string, declaredMimeType: string, head: Uint8Array | null): MagicBytesResult {
  if (!categoryRequiresMagicBytes(category)) return { ok: true };
  if (head === null || !matchesDeclaredImageType(declaredMimeType, head)) {
    return { ok: false, status: 422, error: "uploaded file is not a valid image of the declared type" };
  }
  return { ok: true };
}
