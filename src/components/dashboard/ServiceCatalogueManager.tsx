"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Dialog } from "@/components/foundations/Dialog";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { cn } from "@/lib/cn";

export interface CatalogueCategory { id: string; name: string; slug: string; description: string | null }
export interface CatalogueService { id: string; category_id: string; name: string; slug: string; description: string | null; status: "available" | "company_capability" | "coming_soon" }

const STATUS: Record<CatalogueService["status"], { label: string; tone: "success" | "info" | "neutral"; help: string }> = {
  available: { label: "Available now", tone: "success", help: "Delivered by our team today; people can start a project." },
  company_capability: { label: "Company capability", tone: "info", help: "Delivered through the Dalolx company, scoped case by case." },
  coming_soon: { label: "Coming soon", tone: "neutral", help: "On the roadmap; not accepting projects yet." },
};
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
const field = "clay-well h-11 w-full min-w-0 px-4 text-body-sm text-dash-text placeholder:text-dash-text-3 focus:outline-none focus:ring-2 focus:ring-dash-accent";

async function call(method: string, url: string, body?: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const m = String((data as { error?: string }).error ?? "");
    return m ? m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? "" : ".") : "Something went wrong. Try again.";
  } catch { return "Something went wrong. Try again."; }
}

function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor: string }) {
  return <label htmlFor={htmlFor} className="mb-1.5 block text-caption font-semibold text-dash-text-2">{children}</label>;
}

function ServiceForm({ categories, initial, onDone, onCancel, categoryId }: { categories: CatalogueCategory[]; initial?: CatalogueService; onDone: () => void; onCancel: () => void; categoryId?: string }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial));
  const [description, setDescription] = useState(initial?.description ?? "");
  const [status, setStatus] = useState<CatalogueService["status"]>(initial?.status ?? "available");
  const [category, setCategory] = useState(initial?.category_id ?? categoryId ?? categories[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const uid = initial?.id ?? `new-${categoryId}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const body = { categoryId: category, name, slug: slug || slugify(name), description, status };
    const err = initial ? await call("PATCH", `/api/owner/services/${initial.id}`, body) : await call("POST", "/api/owner/services", body);
    setBusy(false);
    if (err) setError(err); else onDone();
  }
  return (
    <form onSubmit={submit} method="post" className="clay-soft mt-3 grid gap-4 rounded-2xl p-4 sm:grid-cols-2">
      <div><Label htmlFor={`${uid}-name`}>Name</Label><input id={`${uid}-name`} className={field} required minLength={2} maxLength={120} value={name} onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} /></div>
      <div><Label htmlFor={`${uid}-slug`}>Page address</Label><input id={`${uid}-slug`} className={cn(field, "font-mono")} required value={slug} onChange={(e) => { setSlug(slugify(e.target.value)); setSlugTouched(true); }} /><p className="mt-1 text-caption text-dash-text-3">/services/{slug || "…"}</p></div>
      <div className="sm:col-span-2"><Label htmlFor={`${uid}-desc`}>Short description</Label><input id={`${uid}-desc`} className={field} maxLength={600} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div><Label htmlFor={`${uid}-status`}>Where it stands</Label>
        <select id={`${uid}-status`} className={field} value={status} onChange={(e) => setStatus(e.target.value as CatalogueService["status"])}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select><p className="mt-1 text-caption text-dash-text-3">{STATUS[status].help}</p></div>
      <div><Label htmlFor={`${uid}-cat`}>Category</Label>
        <select id={`${uid}-cat`} className={field} value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      {error && <p role="alert" className="auth-shake rounded-xl border border-dash-crit/40 bg-dash-crit/10 px-4 py-3 text-body-sm text-dash-text sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className="clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-6 text-body-sm font-semibold disabled:opacity-55">{busy ? "Saving…" : initial ? "Save changes" : "Add service"}</button>
        <button type="button" onClick={onCancel} className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-6 text-body-sm font-semibold text-dash-text-2">Cancel</button>
      </div>
    </form>
  );
}

function CategoryForm({ initial, onDone, onCancel }: { initial?: CatalogueCategory; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? ""); const [slug, setSlug] = useState(initial?.slug ?? ""); const [touched, setTouched] = useState(Boolean(initial));
  const [description, setDescription] = useState(initial?.description ?? ""); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const uid = initial?.id ?? "new-cat";
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const body = { name, slug: slug || slugify(name), description };
    const err = initial ? await call("PATCH", `/api/owner/service-categories/${initial.id}`, body) : await call("POST", "/api/owner/service-categories", body);
    setBusy(false); if (err) setError(err); else onDone();
  }
  return (
    <form onSubmit={submit} method="post" className="clay mt-3 grid gap-4 p-4 sm:grid-cols-2">
      <div><Label htmlFor={`${uid}-n`}>Category name</Label><input id={`${uid}-n`} className={field} required minLength={2} value={name} onChange={(e) => { setName(e.target.value); if (!touched) setSlug(slugify(e.target.value)); }} /></div>
      <div><Label htmlFor={`${uid}-s`}>Address part</Label><input id={`${uid}-s`} className={cn(field, "font-mono")} required value={slug} onChange={(e) => { setSlug(slugify(e.target.value)); setTouched(true); }} /></div>
      <div className="sm:col-span-2"><Label htmlFor={`${uid}-d`}>What it covers</Label><input id={`${uid}-d`} className={field} maxLength={400} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      {error && <p role="alert" className="auth-shake rounded-xl border border-dash-crit/40 bg-dash-crit/10 px-4 py-3 text-body-sm text-dash-text sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className="clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-6 text-body-sm font-semibold disabled:opacity-55">{busy ? "Saving…" : initial ? "Save category" : "Add category"}</button>
        <button type="button" onClick={onCancel} className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-6 text-body-sm font-semibold text-dash-text-2">Cancel</button>
      </div>
    </form>
  );
}

export function ServiceCatalogueManager({ categories, services }: { categories: CatalogueCategory[]; services: CatalogueService[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null); // "svc:<id>" | "cat:<id>" | "add-svc:<catId>" | "add-cat"
  const [toDelete, setToDelete] = useState<{ kind: "svc" | "cat"; id: string; name: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const done = () => { setEditing(null); router.refresh(); };
  const icon = "clay clay-press inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text";

  async function confirmDelete() {
    if (!toDelete) return;
    const err = await call("DELETE", toDelete.kind === "svc" ? `/api/owner/services/${toDelete.id}` : `/api/owner/service-categories/${toDelete.id}`);
    if (err) { setDeleteError(err); return; }
    setToDelete(null); setDeleteError(null); router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {categories.length === 0 && editing !== "add-cat" && (
        <div className="clay-well p-6 text-center">
          <p className="text-body font-semibold text-dash-text">No categories yet</p>
          <p className="mx-auto mt-1 max-w-sm text-body-sm text-dash-text-2">Start with a category, such as Web Development, then add the services inside it. They appear on the public Services page straight away.</p>
        </div>
      )}
      {categories.map((c) => {
        const list = services.filter((s) => s.category_id === c.id);
        return (
          <section key={c.id} aria-label={c.name} className="clay p-4 sm:p-6">
            {editing === `cat:${c.id}` ? <CategoryForm initial={c} onDone={done} onCancel={() => setEditing(null)} /> : (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><h2 className="text-h4 font-semibold text-dash-text">{c.name}</h2>{c.description && <p className="mt-1 text-body-sm text-dash-text-2">{c.description}</p>}</div>
                <div className="flex gap-2">
                  <button type="button" className={icon} aria-label={`Edit category ${c.name}`} onClick={() => setEditing(`cat:${c.id}`)}><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                  <button type="button" className={icon} aria-label={`Delete category ${c.name}`} onClick={() => { setDeleteError(null); setToDelete({ kind: "cat", id: c.id, name: c.name }); }}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </div>
            )}
            <ul className="mt-4 flex flex-col divide-y divide-dash-line/60">
              {list.length === 0 && <li className="py-3 text-body-sm text-dash-text-3">No services in this category yet.</li>}
              {list.map((s) => (
                <li key={s.id} className="py-3">
                  {editing === `svc:${s.id}` ? <ServiceForm categories={categories} initial={s} onDone={done} onCancel={() => setEditing(null)} /> : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0"><p className="text-body-sm font-semibold text-dash-text">{s.name}</p>{s.description && <p className="truncate text-caption text-dash-text-2">{s.description}</p>}<p className="font-mono text-caption text-dash-text-3">/services/{s.slug}</p></div>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={STATUS[s.status].label} tone={STATUS[s.status].tone} />
                        <button type="button" className={icon} aria-label={`Edit ${s.name}`} onClick={() => setEditing(`svc:${s.id}`)}><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                        <button type="button" className={icon} aria-label={`Delete ${s.name}`} onClick={() => { setDeleteError(null); setToDelete({ kind: "svc", id: s.id, name: s.name }); }}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {editing === `add-svc:${c.id}` ? <ServiceForm categories={categories} categoryId={c.id} onDone={done} onCancel={() => setEditing(null)} /> : (
              <button type="button" onClick={() => setEditing(`add-svc:${c.id}`)} className="clay clay-press mt-4 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 text-body-sm font-semibold text-dash-text"><Plus className="h-4 w-4" aria-hidden="true" />Add a service</button>
            )}
          </section>
        );
      })}
      {editing === "add-cat" ? <CategoryForm onDone={done} onCancel={() => setEditing(null)} /> : (
        <div><button type="button" onClick={() => setEditing("add-cat")} className="clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-6 text-body-sm font-semibold"><Plus className="h-4 w-4" aria-hidden="true" />Add a category</button></div>
      )}

      <Dialog open={toDelete !== null} onClose={() => setToDelete(null)} title={toDelete?.kind === "cat" ? "Delete this category?" : "Delete this service?"} destructive
        footer={<><button type="button" onClick={() => setToDelete(null)} className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-6 text-body-sm font-semibold text-dash-text">Keep it</button>
          <button type="button" onClick={confirmDelete} className="clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full bg-dash-crit px-6 text-body-sm font-semibold text-white dark:text-[#2b0b07]">Delete</button></>}>
        <p className="text-body-sm text-dash-text-2">“{toDelete?.name}” will disappear from the public Services page. {toDelete?.kind === "cat" ? "A category with services in it can't be deleted until they are moved or removed." : "This can't be undone."}</p>
        {deleteError && <p role="alert" className="mt-3 text-body-sm text-dash-crit">{deleteError}</p>}
      </Dialog>
    </div>
  );
}
