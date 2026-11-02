import { describe, expect, it } from "vitest";
import { DEFAULT_LADDER_DAYS, dueRung, parseLadderDays, waitingParty } from "@/domain/projects/hold-ladder";

const day = 86_400_000;

describe("parseLadderDays — the founders' ladder is 2 / 5 / 10", () => {
  it("defaults to 2, 5, 10", () => expect(DEFAULT_LADDER_DAYS).toEqual([2, 5, 10]));
  it("accepts a valid setting", () => expect(parseLadderDays([1, 4, 9])).toEqual([1, 4, 9]));
  it("accepts fractional days (e.g. 12 hours for a drill)", () => expect(parseLadderDays([0.5, 1, 2])).toEqual([0.5, 1, 2]));
  it.each([
    ["missing", undefined], ["null", null], ["a string", "2,5,10"], ["too few", [2, 5]], ["too many", [2, 5, 10, 20]],
    ["non-numbers", ["2", "5", "10"]], ["zero", [0, 5, 10]], ["negative", [-1, 5, 10]],
    ["not increasing", [5, 5, 10]], ["out of order", [10, 5, 2]], ["absurdly large", [2, 5, 4000]], ["NaN", [2, NaN, 10]],
  ])("a bad setting (%s) falls back to the default instead of disabling reminders", (_n, v) => {
    expect(parseLadderDays(v)).toEqual(DEFAULT_LADDER_DAYS);
  });
});

describe("dueRung", () => {
  const d = [2, 5, 10] as const;
  it("nothing is due before day 2", () => { expect(dueRung(0, d)).toBe(0); expect(dueRung(1.99 * day, d)).toBe(0); });
  it("rung 1 at day 2", () => { expect(dueRung(2 * day, d)).toBe(1); expect(dueRung(4.9 * day, d)).toBe(1); });
  it("rung 2 at day 5", () => { expect(dueRung(5 * day, d)).toBe(2); expect(dueRung(9.9 * day, d)).toBe(2); });
  it("rung 3 at day 10 and stays there (the ladder has no further automatic step)", () => {
    expect(dueRung(10 * day, d)).toBe(3);
    expect(dueRung(400 * day, d)).toBe(3);
  });
  it("after downtime, jumps straight to the current rung instead of replaying earlier ones", () => {
    expect(dueRung(7 * day, d)).toBe(2);
  });
});

describe("waitingParty", () => {
  it("client and payment wait on the client's organisation", () => {
    expect(waitingParty("client")).toBe("org_members");
    expect(waitingParty("payment")).toBe("org_members");
  });
  it("team and third-party waits are the project team's to chase", () => {
    expect(waitingParty("team")).toBe("project_team");
    expect(waitingParty("external_dependency")).toBe("project_team");
  });
});
