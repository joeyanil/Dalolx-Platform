/** Minimal RFC 4180-ish CSV serializer — quotes any field containing a
 *  comma, quote, or newline, doubling embedded quotes. Good enough for the
 *  Reports/Audit logs/Financial "Export CSV" actions (00_MASTER_PLATFORM_
 *  SPEC.md §8.2/§8.3); not a general-purpose CSV library. */
export function toCsv(rows: Array<Record<string, unknown>>, columns: string[]): string {
  function cell(value: unknown): string {
    if (value === null || value === undefined) return "";
    const s = String(value);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  const header = columns.map(cell).join(",");
  const body = rows.map((r) => columns.map((c) => cell(r[c])).join(",")).join("\n");
  return `${header}\n${body}\n`;
}

export function csvResponse(filename: string, csv: string): Response {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
