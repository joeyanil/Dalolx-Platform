"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { useFileUpload } from "@/hooks/useFileUpload";
import { MAX_PORTFOLIO_IMAGES } from "@/validation/portfolio";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
const LABEL = "text-body-sm font-medium text-text-primary dark:text-text-primary-dark";
const HINT = "text-caption text-text-secondary dark:text-text-secondary-dark";
const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 5 * 1024 * 1024;

export interface CaseStudyImage { id: string; alt: string; src: string }

async function call(url: string, method: "POST" | "PATCH" | "DELETE", body?: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data.error === "string" ? data.error : "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

function ImageRow({ image, index, count, portfolioId, isPublic }: { image: CaseStudyImage; index: number; count: number; portfolioId: string; isPublic: boolean }) {
  const router = useRouter();
  const [alt, setAlt] = useState(image.alt);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/portfolio-projects/${portfolioId}/media/${image.id}`;
  const altValid = alt.trim().length >= 1 && alt.trim().length <= 160;

  async function run(fn: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const err = await fn();
    setBusy(false);
    if (err) return setError(err);
    setConfirming(false);
    router.refresh();
  }

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border-subtle p-3 dark:border-border-subtle-dark">
      <div className="flex items-start gap-3">
        {isPublic ? (
          // eslint-disable-next-line @next/next/no-img-element -- same-origin public route, fixed-aspect box
          <img src={image.src} alt={image.alt} className="aspect-video w-28 shrink-0 rounded-md border border-border-subtle object-cover dark:border-border-subtle-dark" />
        ) : (
          <div className="flex aspect-video w-28 shrink-0 items-center justify-center rounded-md border border-dashed border-border-subtle p-1 text-center text-caption text-text-secondary dark:border-border-subtle-dark dark:text-text-secondary-dark">
            Preview shows once published
          </div>
        )}
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className={LABEL}>Image {index + 1}</span>
            {index === 0 && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-caption font-medium text-text-primary dark:text-text-primary-dark">Cover</span>}
          </div>
          <label htmlFor={`alt-${image.id}`} className={HINT}>Alt text (describes the image for screen readers)</label>
          <input id={`alt-${image.id}`} maxLength={160} value={alt} onChange={(e) => setAlt(e.target.value)} className={FIELD} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" disabled={busy || !altValid || alt.trim() === image.alt} onClick={() => run(() => call(base, "PATCH", { altText: alt }))}>Save alt text</Button>
        <Button type="button" size="sm" variant="ghost" aria-label={`Move image ${index + 1} up`} disabled={busy || index === 0} onClick={() => run(() => call(base, "PATCH", { direction: "up" }))}>Move up</Button>
        <Button type="button" size="sm" variant="ghost" aria-label={`Move image ${index + 1} down`} disabled={busy || index === count - 1} onClick={() => run(() => call(base, "PATCH", { direction: "down" }))}>Move down</Button>
        {!confirming ? (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(true)}>Remove</Button>
        ) : (
          <>
            <span className={HINT}>Remove this image?</span>
            <Button type="button" size="sm" variant="destructive" loading={busy} disabled={busy} onClick={() => run(() => call(base, "DELETE"))}>Yes, remove</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </li>
  );
}

/** Founder/owner: upload, describe, reorder and remove a case study's images (up to 8; the first is the cover). */
export function CaseStudyImages({ portfolioId, images, isPublic }: { portfolioId: string; images: CaseStudyImage[]; isPublic: boolean }) {
  const router = useRouter();
  const { upload, uploading, error: uploadError, setError: setUploadError } = useFileUpload();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = images.length >= MAX_PORTFOLIO_IMAGES;
  const altValid = alt.trim().length >= 1 && alt.trim().length <= 160;
  const busy = uploading || adding;

  function onPick(f: File | null) {
    setError(null);
    setUploadError(null);
    if (f && !ACCEPT.split(",").includes(f.type)) { setFile(null); return setError("Only JPEG, PNG or WebP images are allowed."); }
    if (f && f.size > MAX_BYTES) { setFile(null); return setError("The image is larger than 5 MB."); }
    setFile(f);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !altValid || busy || full) return;
    setError(null);
    const uploaded = await upload(file, "portfolio_public");
    if (!uploaded) return;
    setAdding(true);
    const err = await call(`/api/portfolio-projects/${portfolioId}/media`, "POST", { fileId: uploaded.fileId, altText: alt });
    setAdding(false);
    if (err) return setError(err);
    setFile(null);
    setAlt("");
    if (inputRef.current) inputRef.current.value = "";
    router.refresh();
  }

  return (
    <section aria-label="Case study images" className="flex max-w-2xl flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Images</h2>
        <span className={HINT} aria-live="polite">{images.length} of {MAX_PORTFOLIO_IMAGES}</span>
      </div>
      {images.length === 0 ? (
        <p className={HINT}>No images yet. The first one you add becomes the cover.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {images.map((img, i) => <ImageRow key={img.id} image={img} index={i} count={images.length} portfolioId={portfolioId} isPublic={isPublic} />)}
        </ul>
      )}
      {full ? (
        <p className={HINT}>You have reached the limit of {MAX_PORTFOLIO_IMAGES} images. Remove one to add another.</p>
      ) : (
        <form onSubmit={add} className="flex flex-col gap-2 rounded-md border border-border-subtle p-3 dark:border-border-subtle-dark" aria-label="Add an image">
          <label htmlFor="cs-file" className={LABEL}>Add an image</label>
          <input id="cs-file" ref={inputRef} type="file" accept={ACCEPT} onChange={(e) => onPick(e.target.files?.[0] ?? null)} className="text-body-sm" />
          <span className={HINT}>JPEG, PNG or WebP, up to 5 MB.</span>
          <label htmlFor="cs-alt" className={LABEL}>Alt text (required)</label>
          <input id="cs-alt" maxLength={160} value={alt} onChange={(e) => setAlt(e.target.value)} className={FIELD} />
          {(error || uploadError) && <p role="alert" className="text-caption text-error">{error ?? uploadError}</p>}
          <div><Button type="submit" size="sm" loading={busy} disabled={busy || !file || !altValid}>Upload image</Button></div>
        </form>
      )}
    </section>
  );
}
