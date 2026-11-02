/**
 * GENERATED FILE — do not hand-edit.
 *
 * Real content is produced by:
 *   npm run generate:types
 * which runs `supabase gen types typescript --local > src/types/database.ts`
 * against a live (local or linked) Supabase project's actual schema.
 *
 * This placeholder is intentionally STRUCTURALLY correct for
 * `@supabase/supabase-js`'s generic `Database` shape (Tables/Views/
 * Functions/Enums, each an index signature) so real call sites — `.from()`,
 * `.rpc()`, etc. — typecheck against permissive-but-correctly-shaped types
 * rather than failing outright, while every field-level type stays a
 * deliberately loose placeholder pending the real generated output. A
 * `Record<string, unknown>` stub (the prior version of this file) has the
 * wrong shape entirely and causes real typecheck failures on every `.rpc()`
 * call — confirmed during Blocker 4 remediation, not a hypothetical concern.
 */

type PlaceholderTable = {
  Row: Record<string, unknown>;
  Insert: Record<string, unknown>;
  Update: Record<string, unknown>;
  Relationships: [];
};

type PlaceholderFunction = {
  Args: Record<string, unknown>;
  Returns: unknown;
};

export type Database = {
  public: {
    Tables: { [key: string]: PlaceholderTable };
    Views: { [key: string]: { Row: Record<string, unknown> } };
    Functions: { [key: string]: PlaceholderFunction };
    Enums: { [key: string]: string };
    CompositeTypes: { [key: string]: Record<string, unknown> };
  };
};

