import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// A static-source consistency check, not a rendered-component test — the
// two files it compares have no import relationship (domain-events.ts is
// server-only, SettingsForm.tsx is a client component with its own
// hand-written EVENT_TYPES list), so nothing enforces they stay in sync
// except a human remembering to update both. This is exactly the kind of
// gap Phase 7's own audit found on its first pass (11 of 19 event types had
// no way for a user to ever disable email for them) — this test exists so
// the next new notify* function doesn't reintroduce it silently.
describe("SettingsForm email-preference coverage", () => {
  it("lists every eventType that domain-events.ts can actually fire", () => {
    const domainEventsSrc = readFileSync(
      resolve(process.cwd(), "src/server/notifications/domain-events.ts"),
      "utf-8",
    );
    const settingsFormSrc = readFileSync(
      resolve(process.cwd(), "src/components/dashboard/SettingsForm.tsx"),
      "utf-8",
    );

    const firedEventTypes = [...domainEventsSrc.matchAll(/eventType:\s*"([a-z._]+)"/g)].map((m) => m[1]);
    expect(firedEventTypes.length).toBeGreaterThan(0); // sanity check the regex itself still matches something

    const settingsEventTypes = [...settingsFormSrc.matchAll(/value:\s*"([a-z._]+)"/g)].map((m) => m[1]);

    const missing = [...new Set(firedEventTypes)].filter((t) => !settingsEventTypes.includes(t));
    expect(missing).toEqual([]);
  });
});
