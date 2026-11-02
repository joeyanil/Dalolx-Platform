import { describe, expect, it } from "vitest";
import { readNumericSetting } from "@/server/settings/numeric-setting";

const admin = (row: unknown, error: unknown = null) =>
  ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error }) }) }) }) }) as never;
const b = { min: 0, max: 100 };

describe("readNumericSetting (e.g. default_deposit_percent)", () => {
  it("returns the stored number", async () => expect(await readNumericSetting(admin({ value: 40 }), "k", 50, b)).toBe(40));
  it("accepts 0 when the bounds allow it (a no-deposit default is a legitimate choice)", async () =>
    expect(await readNumericSetting(admin({ value: 0 }), "k", 50, b)).toBe(0));
  it("falls back when the row is missing", async () => expect(await readNumericSetting(admin(null), "k", 50, b)).toBe(50));
  it("falls back on a database error", async () => expect(await readNumericSetting(admin(null, { message: "x" }), "k", 50, b)).toBe(50));
  it("falls back on a non-number (a mistyped edit must not break quoting)", async () => {
    expect(await readNumericSetting(admin({ value: "forty" }), "k", 50, b)).toBe(50);
    expect(await readNumericSetting(admin({ value: [1] }), "k", 50, b)).toBe(50);
    expect(await readNumericSetting(admin({ value: null }), "k", 50, b)).toBe(50);
  });
  it("falls back when out of bounds", async () => {
    expect(await readNumericSetting(admin({ value: 150 }), "k", 50, b)).toBe(50);
    expect(await readNumericSetting(admin({ value: -5 }), "k", 50, b)).toBe(50);
  });
});
