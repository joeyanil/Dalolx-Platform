import { describe, expect, it } from "vitest";
import { createTaskSchema, taskDueDate, taskFieldsSchema, updateTaskSchema } from "@/validation/tasks";

const U = "11111111-1111-1111-1111-111111111111";

describe("taskDueDate", () => {
  it("accepts real dates from 2020 on", () => {
    for (const d of ["2020-01-01", "2026-10-27", "2028-02-29"]) expect(taskDueDate.safeParse(d).success, d).toBe(true);
  });
  it("refuses dates before 2020, impossible dates, and other formats", () => {
    for (const d of ["2019-12-31", "2026-02-30", "2027-02-29", "2026-13-01", "27/10/2026", "2026-1-5", "", "2026-10-27T00:00:00Z"]) expect(taskDueDate.safeParse(d).success, d).toBe(false);
  });
});

describe("createTaskSchema", () => {
  it("title 2–140 after trimming; assignee and due date optional (null by default)", () => {
    const r = createTaskSchema.parse({ title: "  Fix login  " });
    expect(r).toEqual({ title: "Fix login", assigneeId: null, dueDate: null });
    expect(createTaskSchema.safeParse({ title: "x" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "   " }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "x".repeat(141) }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "x".repeat(140) }).success).toBe(true);
  });
  it("rejects a non-uuid assignee and a bad due date", () => {
    expect(createTaskSchema.safeParse({ title: "Fix login", assigneeId: "nope" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Fix login", dueDate: "2019-01-01" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Fix login", assigneeId: U, dueDate: "2026-12-01" }).success).toBe(true);
  });
  it("keeps HTML as text (it is rendered escaped)", () => {
    expect(createTaskSchema.parse({ title: "<img src=x onerror=1>" }).title).toBe("<img src=x onerror=1>");
  });
});

describe("updateTaskSchema", () => {
  it("accepts a status change OR field edits, never both, never empty, never unknown keys", () => {
    expect(updateTaskSchema.safeParse({ status: "done" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ title: "New title" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ assigneeId: null }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ dueDate: null }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ status: "done", title: "New title" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ status: "blocked" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ projectId: U }).success).toBe(false);
  });
  it("a task cannot be moved to another project through an edit", () => {
    expect(taskFieldsSchema.safeParse({ title: "ok title", project_id: U }).success).toBe(false);
  });
});
