import { z } from "zod";

export const MIN_DUE_DATE = "2020-01-01";

export const taskTitle = z.string().trim().min(2).max(140);
/** YYYY-MM-DD, a real calendar date, not before 2020. */
export const taskDueDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= MIN_DUE_DATE;
  }, "invalid due date");
const nullableAssignee = z.string().uuid().nullable();
const nullableDue = taskDueDate.nullable();

/** POST /api/projects/:id/tasks */
export const createTaskSchema = z.object({
  title: taskTitle,
  assigneeId: nullableAssignee.optional().transform((v) => v ?? null),
  dueDate: nullableDue.optional().transform((v) => v ?? null),
});

/** PATCH /api/tasks/:id — EITHER a status change (assignee or manager) OR field edits (manager). Never both in one call. */
export const taskStatusSchema = z.object({ status: z.enum(["todo", "in_progress", "done"]) }).strict();
export const taskFieldsSchema = z
  .object({ title: taskTitle, assigneeId: nullableAssignee, dueDate: nullableDue })
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "nothing to update" });
export const updateTaskSchema = z.union([taskStatusSchema, taskFieldsSchema]);

export const taskIdSchema = z.object({ id: z.string().uuid() });
