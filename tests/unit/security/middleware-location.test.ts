import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Next.js only loads middleware from the project root when there is NO src/ directory, and from
// src/ when there is. This project uses src/app, so a root-level middleware.ts is silently ignored
// — which is exactly how every security header, the CSP and the edge login-redirect went missing
// for the first nine phases while unit tests (which import the file directly) kept passing.
describe("middleware is where Next.js actually loads it", () => {
  const root = resolve(__dirname, "../../..");
  it("lives in src/ because the app lives in src/app", () => {
    expect(existsSync(resolve(root, "src/app"))).toBe(true);
    expect(existsSync(resolve(root, "src/middleware.ts"))).toBe(true);
  });
  it("has no dead duplicate at the project root", () => {
    expect(existsSync(resolve(root, "middleware.ts"))).toBe(false);
  });
});
