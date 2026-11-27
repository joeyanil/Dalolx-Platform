"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { cn } from "@/lib/cn";

/**
 * A table for lists that grow (contracts, audit events, payments, clients): search, sortable columns, one filter row,
 * pages, and on phones each row becomes a card. Everything crossing from the server is plain data (strings and numbers);
 * there are no function props, so a server page can render it directly.
 */
export type Tone = "neutral" | "success" | "warning" | "error" | "info";

export interface DataColumn {
  key: string;
  label: string;
  sortable?: boolean;
  /** Numbers and ids: right-aligned or monospace with tabular figures. */
  align?: "left" | "right";
  mono?: boolean;
}

export interface DataCell {
  /** What is shown (and searched). */
  text: string;
  /** What the column sorts by when it differs from the text (a timestamp, an amount). */
  sort?: string | number;
  href?: string;
  badge?: Tone;
  /** A small second line under the text. */
  note?: string;
}

export interface DataRow {
  id: string;
  cells: Record<string, DataCell | undefined>;
}

export interface DataTableProps {
  columns: DataColumn[];
  rows: DataRow[];
  /** The column that titles a card on phones (defaults to the first). */
  primaryKey?: string;
  /** Column whose values become filter chips ("All" plus each value). */
  filterKey?: string;
  filterLabel?: string;
  searchLabel?: string;
  searchable?: boolean;
  pageSize?: number;
  /** Starting sort. */
  sortKey?: string;
  sortDir?: "asc" | "desc";
  caption: string;
  emptyText?: string;
}

export const compareCells = (a: DataCell | undefined, b: DataCell | undefined): number => {
  const av = a?.sort ?? a?.text ?? "";
  const bv = b?.sort ?? b?.text ?? "";
  if (typeof av === "number" && typeof bv === "number") return av - bv;
  return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
};

/** Narrow, order and slice the rows. Pure, so it can be tested without a screen. */
export function shapeRows(
  rows: DataRow[],
  opts: { query: string; filterKey?: string; filterValue: string | null; sortKey: string | null; sortDir: "asc" | "desc"; page: number; pageSize: number },
) {
  const q = opts.query.trim().toLowerCase();
  let out = rows;
  if (opts.filterKey && opts.filterValue !== null) out = out.filter((r) => r.cells[opts.filterKey!]?.text === opts.filterValue);
  if (q) out = out.filter((r) => Object.values(r.cells).some((c) => c && `${c.text} ${c.note ?? ""}`.toLowerCase().includes(q)));
  const key = opts.sortKey;
  if (key) {
    const dir = opts.sortDir === "asc" ? 1 : -1;
    out = [...out].sort((a, b) => dir * compareCells(a.cells[key], b.cells[key]));
  }
  const pages = Math.max(1, Math.ceil(out.length / opts.pageSize));
  const page = Math.min(Math.max(1, opts.page), pages);
  const start = (page - 1) * opts.pageSize;
  return { total: out.length, pages, page, start, slice: out.slice(start, start + opts.pageSize) };
}

function CellValue({ cell, mono }: { cell: DataCell | undefined; mono?: boolean }) {
  if (!cell || cell.text === "") return <span className="text-dash-text-3">-</span>;
  const body = cell.badge ? <StatusBadge label={cell.text} tone={cell.badge} /> : <span className={cn(mono && "font-mono tabular-nums")}>{cell.text}</span>;
  return (
    <>
      {cell.href ? <Link href={cell.href} className="font-medium text-dash-accent hover:underline">{body}</Link> : body}
      {cell.note && <span className="block text-caption text-dash-text-3">{cell.note}</span>}
    </>
  );
}

export function DataTable({
  columns, rows, primaryKey, filterKey, filterLabel = "Filter", searchLabel = "Search this list", searchable = true,
  pageSize = 10, sortKey: initialSort, sortDir: initialDir = "desc", caption, emptyText = "Nothing matches.",
}: DataTableProps) {
  const [query, setQuery] = useState("");
  const [filterValue, setFilterValue] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<string | null>(initialSort ?? null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(initialDir);
  const [page, setPage] = useState(1);

  const filterValues = useMemo(() => {
    if (!filterKey) return [];
    return [...new Set(rows.map((r) => r.cells[filterKey]?.text).filter((v): v is string => !!v))].sort();
  }, [rows, filterKey]);

  const shaped = useMemo(
    () => shapeRows(rows, { query, filterKey, filterValue, sortKey, sortDir, page, pageSize }),
    [rows, query, filterKey, filterValue, sortKey, sortDir, page, pageSize],
  );
  const primary = primaryKey ?? columns[0]?.key ?? "";
  const rest = columns.filter((c) => c.key !== primary);

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  };

  const showing = shaped.total === 0 ? "No rows" : `Showing ${shaped.start + 1}-${shaped.start + shaped.slice.length} of ${shaped.total}`;

  return (
    <div className="flex flex-col gap-4">
      {(searchable || filterValues.length > 0) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {searchable && (
            <label className="clay-well flex min-h-[44px] items-center gap-2 px-4 focus-within:ring-2 focus-within:ring-dash-accent sm:w-72">
              <Search className="h-4 w-4 shrink-0 text-dash-text-3" aria-hidden="true" />
              <span className="sr-only">{searchLabel}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                placeholder="Search"
                className="h-11 min-w-0 flex-1 bg-transparent text-body-sm text-dash-text outline-none placeholder:text-dash-text-3"
              />
            </label>
          )}
          {filterValues.length > 0 && (
            <div role="group" aria-label={filterLabel} className="flex flex-wrap gap-2">
              {[null, ...filterValues].map((v) => {
                const on = filterValue === v;
                return (
                  <button
                    key={v ?? "__all"}
                    type="button"
                    aria-pressed={on}
                    onClick={() => { setFilterValue(v); setPage(1); }}
                    className={cn(
                      "min-h-[44px] cursor-pointer rounded-full px-4 text-body-sm font-medium",
                      on ? "clay-accent" : "clay clay-press text-dash-text-2 hover:text-dash-text",
                    )}
                  >
                    {v ?? "All"}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <p className="sr-only" role="status" aria-live="polite">{showing}</p>

      {shaped.total === 0 ? (
        <p className="clay-soft rounded-[22px] px-4 py-10 text-center text-body-sm text-dash-text-2">{emptyText}</p>
      ) : (
        <>
          {/* Phones: one card per row. */}
          <ul className="clay flex flex-col divide-y divide-dash-line/60 md:hidden">
            {shaped.slice.map((r) => (
              <li key={r.id} className="flex flex-col gap-1.5 px-4 py-3.5">
                <span className="text-body font-medium text-dash-text"><CellValue cell={r.cells[primary]} /></span>
                {rest.map((c) => r.cells[c.key] && (
                  <span key={c.key} className="flex items-baseline justify-between gap-3 text-body-sm">
                    <span className="shrink-0 text-caption text-dash-text-3">{c.label}</span>
                    <span className="min-w-0 break-words text-right text-dash-text-2"><CellValue cell={r.cells[c.key]} mono={c.mono} /></span>
                  </span>
                ))}
              </li>
            ))}
          </ul>

          {/* Larger screens: the table. */}
          <div className="clay hidden overflow-x-auto md:block">
            <table className="w-full text-body-sm">
              <caption className="sr-only">{caption}</caption>
              <thead>
                <tr className="border-b border-dash-line/60 text-left text-caption text-dash-text-3">
                  {columns.map((c) => {
                    const sorted = sortKey === c.key;
                    return (
                      <th
                        key={c.key}
                        scope="col"
                        aria-sort={c.sortable ? (sorted ? (sortDir === "asc" ? "ascending" : "descending") : "none") : undefined}
                        className={cn("px-4 py-3 font-semibold", c.align === "right" && "text-right")}
                      >
                        {c.sortable ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(c.key)}
                            className={cn("-mx-2 inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg px-2 font-semibold hover:text-dash-text", sorted && "text-dash-text")}
                          >
                            {c.label}
                            {sorted ? (sortDir === "asc" ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />) : null}
                          </button>
                        ) : c.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-dash-line/60">
                {shaped.slice.map((r) => (
                  <tr key={r.id}>
                    {columns.map((c, i) => (
                      <td key={c.key} className={cn("px-4 py-3 align-top", c.align === "right" && "text-right", i === 0 ? "font-medium text-dash-text" : "text-dash-text-2")}>
                        <CellValue cell={r.cells[c.key]} mono={c.mono} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-3 text-caption text-dash-text-3">
            <span aria-hidden="true">{showing}</span>
            {shaped.pages > 1 && (
              <nav aria-label="Pages" className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage(shaped.page - 1)}
                  disabled={shaped.page <= 1}
                  aria-label="Previous page"
                  className="clay clay-press inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[5.5rem] text-center text-body-sm text-dash-text-2">Page {shaped.page} of {shaped.pages}</span>
                <button
                  type="button"
                  onClick={() => setPage(shaped.page + 1)}
                  disabled={shaped.page >= shaped.pages}
                  aria-label="Next page"
                  className="clay clay-press inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            )}
          </div>
        </>
      )}
    </div>
  );
}
