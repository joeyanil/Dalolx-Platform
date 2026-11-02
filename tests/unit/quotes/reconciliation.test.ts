import { describe, it, expect } from "vitest";
import { itemsMatchSubtotal } from "@/domain/quotes/reconciliation";

describe("itemsMatchSubtotal", () => {
  it("accepts an exact match", () => {
    expect(itemsMatchSubtotal([{ amount: 500 }, { amount: 500 }], 1000)).toBe(true);
  });
  it("accepts a match within floating-point epsilon", () => {
    expect(itemsMatchSubtotal([{ amount: 0.1 }, { amount: 0.2 }], 0.3)).toBe(true);
  });
  it("rejects a real mismatch", () => {
    expect(itemsMatchSubtotal([{ amount: 500 }, { amount: 400 }], 1000)).toBe(false);
  });
});
