import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { ContractDocumentModel } from "./render-document";

// pdf-lib chosen specifically because it's pure JS with no native/binary
// dependency (07_FILE_STORAGE_SPEC.md's environment is Cloudflare Workers
// via @opennextjs/cloudflare — a library needing a system Chromium or
// native bindings, like puppeteer, simply cannot run there). Layout here is
// intentionally plain (one font, one size, manual line-wrapping) — this is
// a functional legal document, not a design surface the motion/visual
// addenda have any opinion about.
const PAGE_SIZE: [number, number] = [612, 792]; // US Letter, points
const MARGIN = 56;
const BODY_SIZE = 10.5;
const HEADING_SIZE = 12.5;
const LINE_HEIGHT = 15;

export async function generateContractPdf(model: ContractDocumentModel): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(model.title);
  doc.setProducer("Dalolx");

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage(PAGE_SIZE);
  let cursorY = PAGE_SIZE[1] - MARGIN;
  const maxWidth = PAGE_SIZE[0] - MARGIN * 2;

  function newPage() {
    page = doc.addPage(PAGE_SIZE);
    cursorY = PAGE_SIZE[1] - MARGIN;
  }

  function ensureSpace(linesNeeded: number) {
    if (cursorY - linesNeeded * LINE_HEIGHT < MARGIN) newPage();
  }

  function drawWrapped(text: string, targetFont: PDFFont, size: number) {
    const words = text.split(/\s+/);
    let line = "";
    const lines: string[] = [];
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (targetFont.widthOfTextAtSize(candidate, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);

    ensureSpace(lines.length);
    for (const l of lines) {
      page.drawText(l, { x: MARGIN, y: cursorY, size, font: targetFont, color: rgb(0.1, 0.1, 0.1) });
      cursorY -= LINE_HEIGHT;
    }
  }

  drawWrapped(model.title, boldFont, HEADING_SIZE + 3);
  cursorY -= 4;
  drawWrapped(`Generated ${new Date(model.generatedAt).toLocaleString()}`, font, 8.5);
  cursorY -= LINE_HEIGHT;

  for (const section of model.sections) {
    ensureSpace(2);
    cursorY -= 4;
    drawWrapped(section.heading, boldFont, HEADING_SIZE);
    cursorY -= 2;
    for (const paragraph of section.paragraphs) {
      drawWrapped(paragraph, font, BODY_SIZE);
      cursorY -= 4;
    }
  }

  // Page numbers, added last since only now do we know the final count.
  const pages: PDFPage[] = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(`Page ${i + 1} of ${pages.length}`, {
      x: PAGE_SIZE[0] - MARGIN - 60,
      y: MARGIN / 2,
      size: 8,
      font,
      color: rgb(0.5, 0.5, 0.5),
    });
  });

  return doc.save();
}
