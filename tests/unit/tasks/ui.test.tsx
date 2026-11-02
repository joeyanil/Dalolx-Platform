import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { TaskBoard } from "@/components/dashboard/TaskBoard";
import { TaskCard, AddTaskForm } from "@/components/dashboard/TaskControls";
import { ProjectTasksCard } from "@/components/dashboard/ProjectTasksCard";
import type { BoardTask } from "@/domain/tasks/board";

const TODAY = "2026-10-27";
const T = (o: Partial<BoardTask> & { id: string }): BoardTask => ({
  title: `Task ${o.id}`, status: "todo", dueDate: null, assigneeId: null, assigneeName: null, projectId: "p1", projectTitle: "Website", ...o,
});
const members = [{ userId: "me", name: "Mia" }, { userId: "you", name: "Yosef" }];
const projects = [{ id: "p1", title: "Website" }, { id: "p2", title: "Mobile app" }];
const tasks = [
  T({ id: "a", title: "Mine todo", status: "todo", assigneeId: "me", assigneeName: "Mia", dueDate: "2026-10-01" }),
  T({ id: "b", title: "Yours doing", status: "in_progress", assigneeId: "you", assigneeName: "Yosef", projectId: "p2", projectTitle: "Mobile app" }),
  T({ id: "c", title: "Mine done", status: "done", assigneeId: "me", assigneeName: "Mia", dueDate: "2026-01-01" }),
  T({ id: "d", title: "Nobody's", status: "todo" }),
];

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  refresh.mockClear();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const board = (o: Partial<React.ComponentProps<typeof TaskBoard>> = {}) =>
  render(<TaskBoard tasks={tasks} today={TODAY} userId="me" canManage={false} projects={projects} members={members} {...o} />);

describe("TaskBoard", () => {
  it("shows three columns with counts; only the open overdue task carries the Overdue badge (a done task with an old date does not)", () => {
    board();
    expect(screen.getByRole("region", { name: "To do" })).toHaveTextContent("2");
    expect(screen.getByRole("region", { name: "Doing" })).toHaveTextContent("1");
    expect(screen.getByRole("region", { name: "Done" })).toHaveTextContent("1");
    expect(screen.getAllByText("Overdue")).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "To do" })).getByText("Overdue")).toBeInTheDocument();
    expect(screen.getByText("1 overdue")).toBeInTheDocument();
  });
  it("'Mine' keeps only the user's tasks; the project filter narrows further", async () => {
    const user = userEvent.setup();
    board();
    await user.click(screen.getByRole("button", { name: "Mine" }));
    expect(screen.queryByText("Yours doing")).not.toBeInTheDocument();
    expect(screen.queryByText("Nobody's")).not.toBeInTheDocument();
    expect(screen.getByText("Mine todo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All" }));
    await user.selectOptions(screen.getByLabelText("Filter by project"), "p2");
    expect(screen.getByText("Yours doing")).toBeInTheDocument();
    expect(screen.queryByText("Mine todo")).not.toBeInTheDocument();
  });
  it("shows an empty state when the filter matches nothing", async () => {
    const user = userEvent.setup();
    board({ tasks: [T({ id: "z", assigneeId: "you" })] });
    await user.click(screen.getByRole("button", { name: "Mine" }));
    expect(screen.getByText("Nothing assigned to you")).toBeInTheDocument();
  });
  it("the add-task form appears only for project managers", () => {
    board({ canManage: false });
    expect(screen.queryByRole("form", { name: "Add task" })).not.toBeInTheDocument();
    cleanup();
    board({ canManage: true });
    expect(screen.getByRole("form", { name: "Add task" })).toBeInTheDocument();
  });
});

describe("TaskCard", () => {
  const card = (task: BoardTask, o: { userId?: string; canManage?: boolean } = {}) =>
    render(<ul><TaskCard task={task} today={TODAY} userId={o.userId ?? "me"} canManage={o.canManage ?? false} members={members} /></ul>);

  it("the assignee's quick buttons send the new status; the list refreshes", async () => {
    const user = userEvent.setup();
    card(tasks[0]!);
    await user.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, opts] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/tasks/a");
    expect((opts as RequestInit).method).toBe("PATCH");
    expect(JSON.parse((opts as RequestInit).body as string)).toEqual({ status: "in_progress" });
  });
  it("someone else's task (and an unassigned one) has disabled quick buttons for a non-manager, and no edit/delete", () => {
    card(tasks[1]!);
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    cleanup();
    card(tasks[3]!);
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
  });
  it("a manager may move any task and sees Edit and Delete", () => {
    card(tasks[1]!, { canManage: true });
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });
  it("a done task offers Reopen", () => {
    card(tasks[2]!);
    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();
  });
  it("delete needs a confirm step first; only 'Yes, delete' sends the request", async () => {
    const user = userEvent.setup();
    card(tasks[0]!, { canManage: true });
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect((fetchMock.mock.calls[0]![1] as RequestInit).method).toBe("DELETE");
  });
  it("edit sends the changed fields (null for 'Unassigned') and blocks a too-short title", async () => {
    const user = userEvent.setup();
    card(tasks[0]!, { canManage: true });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const title = screen.getByLabelText("Task");
    await user.clear(title);
    await user.type(title, "x");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.clear(title);
    await user.type(title, "Better title");
    await user.selectOptions(screen.getByLabelText("Assign to"), "");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string)).toEqual({ title: "Better title", assigneeId: null, dueDate: "2026-10-01" });
  });
  it("shows the server's error in an alert and does not refresh", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }));
    const user = userEvent.setup();
    card(tasks[0]!);
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("forbidden");
    expect(refresh).not.toHaveBeenCalled();
  });
  it("task text is rendered as text, never as HTML", () => {
    card(T({ id: "x", title: "<img src=x onerror=alert(1)>", assigneeId: "me" }));
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
  });
});

describe("AddTaskForm", () => {
  it("blocks an empty/short title; posts to the chosen project with null assignee/due by default", async () => {
    const user = userEvent.setup();
    render(<AddTaskForm projects={projects} members={members} />);
    const submit = screen.getByRole("button", { name: "Add task" });
    expect(submit).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Project"), "p2");
    await user.type(screen.getByLabelText("Task"), "Write release notes");
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, opts] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/projects/p2/tasks");
    expect(JSON.parse((opts as RequestInit).body as string)).toEqual({ title: "Write release notes", assigneeId: null, dueDate: null });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
  it("offers only the team members passed in (never a clients list) and, with a fixed project, hides the project select", () => {
    render(<AddTaskForm projects={[]} members={members} fixedProjectId="p1" />);
    expect(screen.queryByLabelText("Project")).not.toBeInTheDocument();
    expect(within(screen.getByLabelText("Assign to")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Unassigned", "Mia", "Yosef"]);
  });
});

describe("ProjectTasksCard (server component)", () => {
  const html = (ts: BoardTask[], canManage: boolean) =>
    renderToString(<ProjectTasksCard projectId="p1" tasks={ts} today={TODAY} userId="me" canManage={canManage} members={members} />).replace(/<!-- -->/g, "");
  it("lists the project's tasks, open ones before done, with an open/overdue summary", () => {
    const out = html([tasks[2]!, tasks[0]!], false);
    expect(out.indexOf("Mine todo")).toBeLessThan(out.indexOf("Mine done"));
    expect(out).toContain("1 open");
    expect(out).toContain("1 overdue");
    expect(out).not.toContain("<form");
  });
  it("empty state; the add form only for managers", () => {
    expect(html([], false)).toContain("No tasks on this project yet.");
    expect(html([], true)).toContain("Add task");
  });
});
