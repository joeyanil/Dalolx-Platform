import { describe, it, expect } from "vitest";
import { toCsv, csvResponse } from "@/lib/csv";

describe("toCsv", () => {
  it("writes a header row then one row per record, in column order", () => {
    expect(toCsv([{ a: 1, b: "x" }, { a: 2, b: "y" }], ["b", "a"])).toBe("b,a\nx,1\ny,2\n");
  });
  it("quotes fields containing commas, quotes, or newlines and doubles embedded quotes", () => {
    const csv = toCsv([{ t: 'say "hi", ok', n: "line1\nline2" }], ["t", "n"]);
    expect(csv).toBe('t,n\n"say ""hi"", ok","line1\nline2"\n');
  });
  it("renders null/undefined as empty and never the word 'null'", () => {
    const csv = toCsv([{ a: null, b: undefined, c: 0 }], ["a", "b", "c"]);
    expect(csv).toBe("a,b,c\n,,0\n");
    expect(csv).not.toContain("null");
  });
  it("only emits requested columns (no accidental extra fields leaking)", () => {
    expect(toCsv([{ a: 1, secret: "s3cret" }], ["a"])).not.toContain("s3cret");
  });
  it("emits just the header for zero rows", () => {
    expect(toCsv([], ["a", "b"])).toBe("a,b\n\n");
  });
});

describe("csvResponse", () => {
  it("sets download headers", async () => {
    const res = csvResponse("x.csv", "a\n1\n");
    expect(res.headers.get("Content-Type")).toContain("text/csv");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="x.csv"');
    expect(await res.text()).toBe("a\n1\n");
  });
});
