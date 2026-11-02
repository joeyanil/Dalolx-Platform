// Minimal chainable fake of the Supabase query builder for server-component
// page tests. `from(table)` returns a thenable builder that resolves to the
// configured { data, error, count } for that table; every filter/order method
// just returns the same builder, so pages can chain freely. Records which
// filters were applied so tests can assert them.
export interface FakeResult { data?: unknown; error?: { message: string } | null; count?: number | null }

export function createFakeSupabase(
  tables: Record<string, FakeResult>,
  opts: { user?: { id: string } | null; rpc?: Record<string, unknown> } = {}
) {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  function builder(table: string) {
    const result = tables[table] ?? { data: [], error: null, count: 0 };
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order", "limit", "is", "gte", "lt", "lte", "neq", "not", "insert", "update"]) {
      b[m] = (...args: unknown[]) => { calls.push({ table, method: m, args }); return b; };
    }
    const single = () => Promise.resolve({
      data: Array.isArray(result.data) ? (result.data[0] ?? null) : (result.data ?? null),
      error: result.error ?? null,
    });
    b.maybeSingle = single;
    b.single = single;
    b.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve({ data: result.data ?? null, error: result.error ?? null, count: result.count ?? null }).then(resolve, reject);
    return b;
  }
  const client = {
    from: (table: string) => builder(table),
    rpc: (fn: string) => Promise.resolve({ data: opts.rpc?.[fn] ?? false, error: null }),
    auth: { getUser: () => Promise.resolve({ data: { user: opts.user === undefined ? { id: "user-1" } : opts.user } }) },
  };
  return { client, calls };
}
