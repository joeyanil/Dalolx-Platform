import { describe, expect, it } from "vitest";
import { canMoveTask, countOverdue, filterTasks, groupByStatus, isOverdue, quickActions, sortTasks, todayIso, type BoardTask } from "@/domain/tasks/board";

const T = (o: Partial<BoardTask> & { id: string }): BoardTask => ({
  title: "Task", status: "todo", dueDate: null, assigneeId: null, assigneeName: null, projectId: "p1", projectTitle: "P1", ...o,
});
const TODAY = "2026-10-27";

describe("isOverdue", () => {
  it("is overdue only when the due date is strictly before today and the task is not done", () => {
    expect(isOverdue({ status: "todo", dueDate: "2026-10-26" }, TODAY)).toBe(true);
    expect(isOverdue({ status: "in_progress", dueDate: "2020-01-01" }, TODAY)).toBe(true);
  });
  it("a done task is never overdue, however old its due date", () => {
    expect(isOverdue({ status: "done", dueDate: "2020-01-01" }, TODAY)).toBe(false);
  });
  it("due today and due later are not overdue; no due date is never overdue", () => {
    expect(isOverdue({ status: "todo", dueDate: TODAY }, TODAY)).toBe(false);
    expect(isOverdue({ status: "todo", dueDate: "2026-10-28" }, TODAY)).toBe(false);
    expect(isOverdue({ status: "todo", dueDate: null }, TODAY)).toBe(false);
  });
});

describe("todayIso", () => {
  it("formats as YYYY-MM-DD in the given zone (no off-by-one from UTC)", () => {
    const d = new Date("2026-10-27T23:30:00Z");
    expect(todayIso(d, "UTC")).toBe("2026-10-27");
    expect(todayIso(d, "Africa/Addis_Ababa")).toBe("2026-10-28"); // UTC+3
  });
});

describe("sortTasks", () => {
  it("overdue first, then earliest due date, undated last, then title — and does not mutate its input", () => {
    const input = [
      T({ id: "undated", title: "A" }),
      T({ id: "later", dueDate: "2026-12-01" }),
      T({ id: "overdue-new", dueDate: "2026-10-20" }),
      T({ id: "soon", dueDate: "2026-10-28" }),
      T({ id: "overdue-old", dueDate: "2026-09-01" }),
    ];
    const copy = [...input];
    expect(sortTasks(input, TODAY).map((t) => t.id)).toEqual(["overdue-old", "overdue-new", "soon", "later", "undated"]);
    expect(input).toEqual(copy);
  });
  it("is deterministic for ties (title, then id)", () => {
    const tasks = [T({ id: "b", title: "Same" }), T({ id: "a", title: "Same" }), T({ id: "c", title: "Alpha" })];
    expect(sortTasks(tasks, TODAY).map((t) => t.id)).toEqual(["c", "a", "b"]);
  });
  it("a done task with an old date does not jump the queue", () => {
    const tasks = [T({ id: "done-old", status: "done", dueDate: "2020-02-02" }), T({ id: "open-today", dueDate: TODAY })];
    expect(sortTasks(tasks, TODAY).map((t) => t.id)).toEqual(["open-today", "done-old"]);
  });
});

describe("groupByStatus / filterTasks / countOverdue", () => {
  const tasks = [
    T({ id: "1", status: "todo", assigneeId: "me", projectId: "p1", dueDate: "2026-10-01" }),
    T({ id: "2", status: "in_progress", assigneeId: "you", projectId: "p2" }),
    T({ id: "3", status: "done", assigneeId: "me", projectId: "p2", dueDate: "2026-01-01" }),
  ];
  it("groups into the three columns", () => {
    const g = groupByStatus(tasks, TODAY);
    expect(g.todo.map((t) => t.id)).toEqual(["1"]);
    expect(g.in_progress.map((t) => t.id)).toEqual(["2"]);
    expect(g.done.map((t) => t.id)).toEqual(["3"]);
  });
  it("Mine shows only the user's own tasks; All shows everything; the project filter narrows both", () => {
    expect(filterTasks(tasks, { scope: "mine", projectId: null, userId: "me" }).map((t) => t.id)).toEqual(["1", "3"]);
    expect(filterTasks(tasks, { scope: "all", projectId: null, userId: "me" })).toHaveLength(3);
    expect(filterTasks(tasks, { scope: "mine", projectId: "p2", userId: "me" }).map((t) => t.id)).toEqual(["3"]);
    expect(filterTasks(tasks, { scope: "all", projectId: "p2", userId: "me" })).toHaveLength(2);
  });
  it("Mine never includes unassigned tasks, even for a user id that happens to be falsy-like", () => {
    expect(filterTasks([T({ id: "u", assigneeId: null })], { scope: "mine", projectId: null, userId: "" })).toEqual([]);
  });
  it("counts overdue ignoring done tasks", () => {
    expect(countOverdue(tasks, TODAY)).toBe(1);
  });
});

describe("quickActions / canMoveTask", () => {
  it("offers Start/Done from to-do, Done/Back from doing, Reopen from done", () => {
    expect(quickActions("todo").map((a) => a.label)).toEqual(["Start", "Done"]);
    expect(quickActions("in_progress").map((a) => a.label)).toEqual(["Done", "Back to to-do"]);
    expect(quickActions("done")).toEqual([{ label: "Reopen", to: "in_progress" }]);
  });
  it("only the assignee or a manager may move a task; an unassigned task only a manager", () => {
    expect(canMoveTask({ assigneeId: "me" }, "me", false)).toBe(true);
    expect(canMoveTask({ assigneeId: "you" }, "me", false)).toBe(false);
    expect(canMoveTask({ assigneeId: null }, "me", false)).toBe(false);
    expect(canMoveTask({ assigneeId: "you" }, "me", true)).toBe(true);
  });
});

import { dueLabel } from "@/domain/tasks/board";
describe("dueLabel", () => {
  const t = (dueDate: string | null, status: "todo" | "done" = "todo") => ({ dueDate, status });
  it("speaks in plain days", () => {
    expect(dueLabel(t(null), "2026-11-10")).toBeNull();
    expect(dueLabel(t("2026-11-07"), "2026-11-10")).toBe("Overdue by 3 days");
    expect(dueLabel(t("2026-11-09"), "2026-11-10")).toBe("Overdue by 1 day");
    expect(dueLabel(t("2026-11-10"), "2026-11-10")).toBe("Due today");
    expect(dueLabel(t("2026-11-11"), "2026-11-10")).toBe("Due tomorrow");
    expect(dueLabel(t("2026-11-14"), "2026-11-10")).toBe("Due in 4 days");
    expect(dueLabel(t("2026-12-24"), "2026-11-10")).toBe("Due 24 Dec");
    expect(dueLabel(t("2026-11-01", "done"), "2026-11-10")).toBe("Was due 1 Nov");
  });
});
