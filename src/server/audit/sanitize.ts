// Pure (no server-only / DB imports) so every audit-style writer can share it and tests can import it directly.
// ---- Invariant 11: minimization -------------------------------------------------------------------
// "Audit records never contain credentials, session tokens, full file contents, or raw private message
// bodies." The spec says the write path redacts sensitive payloads; until Phase 10 it only said so in a
// comment. Redaction is by KEY NAME (values under these keys are replaced, whatever they contain) and by
// SIZE (a long string in an audit note is a pasted body/blob, not a "short structured note").
const SENSITIVE_KEY =
  /pass(word|wd|phrase)?|secret|token|credential|authorization|cookie|session|api[_-]?key|private[_-]?key|access[_-]?key|otp|\bpin\b|message[_-]?body|\bbody\b|\bcontent\b|\btext\b|file[_-]?content|screenshot/i;
const MAX_STRING = 200;
const MAX_DEPTH = 4;

export function sanitizeAuditMetadata(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") return value.length > MAX_STRING ? `[truncated ${value.length} chars]` : value;
  if (typeof value !== "object") return value; // number | boolean
  if (depth >= MAX_DEPTH) return "[depth limit]";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeAuditMetadata(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY.test(k) ? "[redacted]" : sanitizeAuditMetadata(v, depth + 1);
  }
  return out;
}
