import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
const uploadFn = vi.fn(async (_f: File, _c: string) => ({ fileId: "ffffffff-ffff-4fff-8fff-ffffffffffff" }) as { fileId: string } | null);
const uploadState = { error: null as string | null };
vi.mock("@/hooks/useFileUpload", () => ({ useFileUpload: () => ({ upload: uploadFn, uploading: false, error: uploadState.error, setError: vi.fn() }) }));

import { CaseStudyForm, type CaseStudyInitial } from "@/components/dashboard/CaseStudyForm";
import { CaseStudyImages, type CaseStudyImage } from "@/components/dashboard/CaseStudyImages";
import { WorkGrid } from "@/components/marketing/WorkGrid";
import { mapPortfolioRow } from "@/server/public/content";

const projects = [{ id: "44444444-4444-4444-4444-444444444444", title: "Done project" }];
const initial = (o: Partial<CaseStudyInitial> = {}): CaseStudyInitial => ({ id: "cs1", title: "Acme portal", slug: "acme-portal", summary: "s", description: "d", visibility: "private", sourceProjectId: null, ...o });
const fileInput = () => document.querySelector("#cs-file") as HTMLInputElement;
const img = (n: number): CaseStudyImage => ({ id: `0000000${n}-0000-4000-8000-000000000000`, alt: `Alt ${n}`, src: `/api/public-media/0000000${n}-0000-4000-8000-000000000000` });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  refresh.mockClear(); push.mockClear(); uploadFn.mockClear(); uploadState.error = null;
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "new-id" }), { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("CaseStudyForm", () => {
  it("suggests the slug live from the title until the founder edits the slug by hand", async () => {
    const user = userEvent.setup();
    render(<CaseStudyForm completedProjects={projects} />);
    await user.type(screen.getByLabelText("Title"), "Acme Customer Portal");
    expect((screen.getByLabelText(/Web address/) as HTMLInputElement).value).toBe("acme-customer-portal");
    await user.clear(screen.getByLabelText(/Web address/));
    await user.type(screen.getByLabelText(/Web address/), "my-own-slug");
    await user.type(screen.getByLabelText("Title"), " v2");
    expect((screen.getByLabelText(/Web address/) as HTMLInputElement).value).toBe("my-own-slug");
  });
  it("blocks submit for an invalid slug or short title, shows character counters", async () => {
    const user = userEvent.setup();
    render(<CaseStudyForm completedProjects={projects} />);
    const submit = screen.getByRole("button", { name: "Create case study" });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText("Title"), "Acme");
    await user.clear(screen.getByLabelText(/Web address/));
    await user.type(screen.getByLabelText(/Web address/), "Bad Slug");
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText("Summary"), "hello");
    expect(screen.getByText("5/300")).toBeInTheDocument();
  });
  it("publishing needs the 'real delivered work' confirmation: the button stays disabled until it is ticked, and no request is made before", async () => {
    const user = userEvent.setup();
    render(<CaseStudyForm completedProjects={projects} />);
    await user.type(screen.getByLabelText("Title"), "Acme portal");
    await user.click(screen.getByLabelText(/Show this case study on the public website/));
    const submit = screen.getByRole("button", { name: "Create and publish" });
    expect(submit).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText(/real delivered work/));
    expect(submit).toBeEnabled();
  });
  it("create (private) posts the fields without confirmedReal and moves on to the edit page", async () => {
    const user = userEvent.setup();
    render(<CaseStudyForm completedProjects={projects} />);
    await user.type(screen.getByLabelText("Title"), "Acme portal");
    await user.click(screen.getByRole("button", { name: "Create case study" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/team/portfolio/new-id"));
    const [url, opts] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/portfolio-projects");
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body).toMatchObject({ title: "Acme portal", slug: "acme-portal", visibility: "private", sourceProjectId: null });
    expect(body.confirmedReal).toBeUndefined();
  });
  it("shows the server's 409 message in an alert and stays on the page", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "that address (slug) is already used by another case study" }), { status: 409 }));
    const user = userEvent.setup();
    render(<CaseStudyForm completedProjects={projects} />);
    await user.type(screen.getByLabelText("Title"), "Acme portal");
    await user.click(screen.getByRole("button", { name: "Create case study" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already used");
    expect(push).not.toHaveBeenCalled();
  });
  it("editing an already-public study: text edits need no new confirmation and do not resend visibility", async () => {
    const user = userEvent.setup();
    render(<CaseStudyForm initial={initial({ visibility: "public" })} completedProjects={projects} />);
    expect(screen.queryByLabelText(/real delivered work/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Title"), "!");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, opts] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/portfolio-projects/cs1");
    expect((opts as RequestInit).method).toBe("PATCH");
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.visibility).toBeUndefined();
    expect(body.confirmedReal).toBeUndefined();
  });
  it("unpublishing (public → private) needs no confirmation and sends visibility private", async () => {
    const user = userEvent.setup();
    render(<CaseStudyForm initial={initial({ visibility: "public" })} completedProjects={projects} />);
    await user.click(screen.getByLabelText(/Show this case study on the public website/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string).visibility).toBe("private");
  });
  it("HTML typed into the description is kept as text in the field (never interpreted)", async () => {
    const user = userEvent.setup();
    render(<CaseStudyForm completedProjects={projects} />);
    await user.type(screen.getByLabelText("Description"), "<b>x</b>");
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("<b>x</b>");
    expect(document.querySelector("b")).toBeNull();
  });
});

describe("CaseStudyImages", () => {
  const PID = "11111111-1111-1111-1111-111111111111";
  it("shows 'n of 8', the cover badge on the first image only, and disables the edge move buttons", () => {
    render(<CaseStudyImages portfolioId={PID} images={[img(1), img(2), img(3)]} isPublic />);
    expect(screen.getByText("3 of 8")).toBeInTheDocument();
    expect(screen.getAllByText("Cover")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Move image 1 up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move image 3 down" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move image 2 up" })).toBeEnabled();
  });
  it("with 8 images the add form is replaced by the limit message", () => {
    render(<CaseStudyImages portfolioId={PID} images={[1, 2, 3, 4, 5, 6, 7, 8].map(img)} isPublic />);
    expect(screen.getByText("8 of 8")).toBeInTheDocument();
    expect(screen.queryByLabelText("Add an image")).not.toBeInTheDocument();
    expect(screen.getByText(/reached the limit/)).toBeInTheDocument();
  });
  it("a private case study shows a placeholder instead of an <img> (the public route would 404)", () => {
    render(<CaseStudyImages portfolioId={PID} images={[img(1)]} isPublic={false} />);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText(/Preview shows once published/)).toBeInTheDocument();
  });
  it("upload needs a file AND alt text; a wrong type or an oversized file is refused client-side without any request", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<CaseStudyImages portfolioId={PID} images={[]} isPublic />);
    const submit = screen.getByRole("button", { name: "Upload image" });
    expect(submit).toBeDisabled();
    await user.upload(fileInput(), new File(["x"], "a.pdf", { type: "application/pdf" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("JPEG, PNG or WebP");
    await user.upload(fileInput(), new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("5 MB");
    await user.upload(fileInput(), new File(["x"], "ok.png", { type: "image/png" }));
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText("Alt text (required)"), "A dashboard");
    expect(submit).toBeEnabled();
    expect(uploadFn).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("upload runs through the file pipeline as portfolio_public, then attaches it with the alt text, then refreshes", async () => {
    const user = userEvent.setup();
    render(<CaseStudyImages portfolioId={PID} images={[]} isPublic />);
    await user.upload(fileInput(), new File(["x"], "ok.png", { type: "image/png" }));
    await user.type(screen.getByLabelText("Alt text (required)"), "A dashboard");
    await user.click(screen.getByRole("button", { name: "Upload image" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(uploadFn).toHaveBeenCalledWith(expect.any(File), "portfolio_public");
    const [url, opts] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/api/portfolio-projects/${PID}/media`);
    expect(JSON.parse((opts as RequestInit).body as string)).toEqual({ fileId: "ffffffff-ffff-4fff-8fff-ffffffffffff", altText: "A dashboard" });
  });
  it("a failed upload shows its error and never calls the attach endpoint", async () => {
    uploadFn.mockResolvedValueOnce(null);
    uploadState.error = "uploaded file is not a valid image of the declared type";
    const user = userEvent.setup();
    render(<CaseStudyImages portfolioId={PID} images={[]} isPublic />);
    await user.upload(fileInput(), new File(["x"], "ok.png", { type: "image/png" }));
    await user.type(screen.getByLabelText("Alt text (required)"), "A dashboard");
    await user.click(screen.getByRole("button", { name: "Upload image" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not a valid image");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("move up/down and alt-text save call the media endpoint; remove needs a confirm step first", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ moved: true }), { status: 200 }));
    const user = userEvent.setup();
    render(<CaseStudyImages portfolioId={PID} images={[img(1), img(2)]} isPublic />);
    await user.click(screen.getByRole("button", { name: "Move image 2 up" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string)).toEqual({ direction: "up" });
    const altInput = screen.getByLabelText(/Alt text \(describes/, { selector: `#alt-${img(2).id}` });
    await user.clear(altInput);
    expect(screen.getAllByRole("button", { name: "Save alt text" })[1]).toBeDisabled();
    await user.type(altInput, "New alt");
    await user.click(screen.getAllByRole("button", { name: "Save alt text" })[1]!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string)).toEqual({ altText: "New alt" });
    await user.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Yes, remove" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect((fetchMock.mock.calls[2]![1] as RequestInit).method).toBe("DELETE");
  });
});

describe("public rendering of case-study media", () => {
  const row = (media: { id: string; alt_text: string; sort_order: number }[] | null) => ({ id: "p1", title: "Acme", slug: "acme", summary: "s", description: null, updated_at: "2026-10-01T00:00:00Z", portfolio_media: media });
  it("mapPortfolioRow orders media by sort_order and points every image at OUR route (no file id, no storage key)", () => {
    const p = mapPortfolioRow(row([{ id: "b", alt_text: "second", sort_order: 1 }, { id: "a", alt_text: "cover", sort_order: 0 }]));
    expect(p.media.map((m) => m.id)).toEqual(["a", "b"]);
    expect(p.media[0]).toEqual({ id: "a", alt: "cover", src: "/api/public-media/a" });
    expect(JSON.stringify(p)).not.toMatch(/storage_key|file_id|r2\./);
    expect(mapPortfolioRow(row(null)).media).toEqual([]);
  });
  it("WorkGrid: the cover is the first image with its stored alt, lazy-loaded from the same origin; no media → the monogram, never a fake image", () => {
    const withMedia = renderToString(<WorkGrid projects={[mapPortfolioRow(row([{ id: "a", alt_text: "Dashboard screenshot", sort_order: 0 }]))]} />);
    expect(withMedia).toContain('src="/api/public-media/a"');
    expect(withMedia).toContain('alt="Dashboard screenshot"');
    expect(withMedia).toContain('loading="lazy"');
    const without = renderToString(<WorkGrid projects={[mapPortfolioRow(row([]))]} />);
    expect(without).not.toContain("<img");
    expect(without).toContain(">A<");
  });
});
