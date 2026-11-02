/**
 * Constant-time string comparison for shared secrets (cron bearer token, etc.).
 * A plain `===` returns at the first differing byte, which leaks how much of a guess
 * was correct through response timing. This always walks the full length of the longer
 * input and folds the length difference into the result, so timing does not depend on
 * where (or whether) the inputs diverge. Pure JS: works on Workers and Node alike.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const len = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < len; i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diff === 0;
}
