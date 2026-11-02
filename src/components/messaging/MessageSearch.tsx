"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, X, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

interface SearchResult {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

interface MessageSearchProps {
  basePath: string;
  /** Title lookup for conversations the page already fetched — a result
   *  outside that set (e.g. an archived thread not currently shown) still
   *  works, just with a generic fallback label instead of an extra
   *  round-trip purely to resolve a title. */
  conversationTitles: Record<string, string>;
}

export function MessageSearch({ basePath, conversationTitles }: MessageSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/conversations/search?q=${encodeURIComponent(trimmed)}&limit=20`);
        const data = await res.json();
        setResults(res.ok ? data.results : []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="Search messages…"
          aria-label="Search messages"
          className={cn(
            "h-10 w-full rounded-md border border-border-subtle bg-surface pl-9 pr-9 text-body-sm text-text-primary",
            "placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            "dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
          )}
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(""); setResults(null); }}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && query.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-20 max-h-80 overflow-y-auto rounded-md border border-border-subtle bg-surface shadow-md dark:border-border-subtle-dark dark:bg-surface-dark">
          {loading && (
            <div className="flex items-center justify-center gap-2 px-4 py-6 text-body-sm text-text-tertiary">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Searching…
            </div>
          )}
          {!loading && results?.length === 0 && (
            <p className="px-4 py-6 text-center text-body-sm text-text-tertiary">No messages found for &ldquo;{query.trim()}&rdquo;</p>
          )}
          {!loading && results && results.length > 0 && (
            <ul className="divide-y divide-border-subtle dark:divide-border-subtle-dark">
              {results.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`${basePath}/${r.conversation_id}`}
                    onClick={() => setOpen(false)}
                    className="block px-4 py-2.5 hover:bg-background dark:hover:bg-surface-dark-raised"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-body-sm font-medium text-text-primary dark:text-text-primary-dark">
                        {conversationTitles[r.conversation_id] ?? "Conversation"}
                      </span>
                      <span className="shrink-0 text-caption text-text-tertiary">
                        {new Date(r.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </span>
                    </div>
                    <p className="truncate text-caption text-text-tertiary">{r.body}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
