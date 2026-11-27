import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DataTable, shapeRows, type DataColumn, type DataRow } from "@/components/dashboard/ui/DataTable";
import { renderToString } from "react-dom/server";

const columns: DataColumn[] = [
  { key: "name", label: "Project", sortable: true },
  { key: "state", label: "State" },
  { key: "when", label: "Sent", sortable: true },
];
const mk = (id: string, name: string, state: string, ts: number): DataRow => ({
  id, cells: { name: { text: name }, state: { text: state, badge: "info" }, when: { text: `day ${ts}`, sort: ts } },
});
const rows = [mk("1", "Beta site", "sent", 20), mk("2", "Alpha app", "accepted", 30), mk("3", "Gamma shop", "sent", 10)];

afterEach(() => cleanup());

describe("shapeRows", () => {
  const base = { query: "", filterKey: "state", filterValue: null, sortKey: null, sortDir: "asc" as const, page: 1, pageSize: 2 };
  it("filters, searches, sorts by the sort value and pages", () => {
    expect(shapeRows(rows, { ...base, filterValue: "sent" }).total).toBe(2);
    expect(shapeRows(rows, { ...base, query: "alp" }).slice.map((r) => r.id)).toEqual(["2"]);
    expect(shapeRows(rows, { ...base, sortKey: "when", pageSize: 5 }).slice.map((r) => r.id)).toEqual(["3", "1", "2"]);
    expect(shapeRows(rows, { ...base, page: 9 }).page).toBe(2);
  });
});

describe("DataTable", () => {
  it("renders on the server with no function props", () => {
    expect(renderToString(<DataTable columns={columns} rows={rows} caption="Contracts" />)).toContain("Beta site");
  });
  it("sorts when a header is pressed and reports aria-sort", () => {
    render(<DataTable columns={columns} rows={rows} caption="Contracts" />);
    const table = screen.getByRole("table");
    fireEvent.click(within(table).getByRole("button", { name: /Project/ }));
    expect(within(table).getByRole("columnheader", { name: /Project/ }).getAttribute("aria-sort")).toBe("ascending");
    expect(within(table).getAllByRole("row")[1]?.textContent).toContain("Alpha app");
  });
  it("filters with chips and searches", () => {
    render(<DataTable columns={columns} rows={rows} caption="Contracts" filterKey="state" />);
    fireEvent.click(screen.getByRole("button", { name: "accepted" }));
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "gamma" } });
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
  });
  it("pages and disables the ends", () => {
    render(<DataTable columns={columns} rows={rows} caption="Contracts" pageSize={2} />);
    expect((screen.getByRole("button", { name: "Previous page" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next page" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("says so when nothing matches", () => {
    render(<DataTable columns={columns} rows={rows} caption="Contracts" emptyText="No contracts match." />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.getByText("No contracts match.")).toBeTruthy();
  });
  it("shows a dash for a missing cell and links when given an address", () => {
    const r: DataRow[] = [{ id: "x", cells: { name: { text: "Linked", href: "/team/projects/1" } } }];
    render(<DataTable columns={columns} rows={r} caption="c" />);
    expect(within(screen.getByRole("table")).getByRole("link", { name: "Linked" }).getAttribute("href")).toBe("/team/projects/1");
    expect(within(screen.getByRole("table")).getAllByText("-").length).toBe(2);
  });
});
