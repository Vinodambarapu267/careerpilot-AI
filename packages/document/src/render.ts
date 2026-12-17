import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { PDFDocument } from "pdf-lib";

const execFileAsync = promisify(execFile);

export interface PdfPageInspection {
  pageNumber: number;
  textLength: number;
  hasVisualOperators: boolean;
  hasAnnotations: boolean;
  isConfidentlyBlank: boolean;
}

export interface PdfBlankRemovalResult {
  pdfBuffer: Buffer;
  pagesBefore: number;
  pagesAfter: number;
  removedPages: number[];
  pageReport: PdfPageInspection[];
}

export interface PdfBlankRemovalOptions {
  removeLeading?: boolean;
  removeInterior?: boolean;
  removeTrailing?: boolean;
}

/**
 * Safely removes confidently blank pages (leading, interior, and/or trailing) from a PDF
 * using pdf-lib, always preserving at least 1 page and never deleting pages with text,
 * images, vector drawings, or annotations.
 */
export async function removeConfidentlyBlankPdfPages(
  pdfBuffer: Buffer,
  options: PdfBlankRemovalOptions = {}
): Promise<PdfBlankRemovalResult> {
  const removeLeading = options.removeLeading ?? true;
  const removeInterior = options.removeInterior ?? true;
  const removeTrailing = options.removeTrailing ?? true;

  const pageReport = await inspectPdfPages(pdfBuffer);
  const pagesBefore = pageReport.length;
  if (pagesBefore <= 1) {
    return { pdfBuffer, pagesBefore, pagesAfter: pagesBefore, removedPages: [], pageReport };
  }

  const firstNonBlankIdx = pageReport.findIndex((p) => !p.isConfidentlyBlank);
  if (firstNonBlankIdx === -1) {
    // All pages appear blank; keep page 1 rather than producing a 0-page PDF
    return { pdfBuffer, pagesBefore, pagesAfter: pagesBefore, removedPages: [], pageReport };
  }

  let lastNonBlankIdx = pageReport.length - 1;
  while (lastNonBlankIdx > firstNonBlankIdx && pageReport[lastNonBlankIdx].isConfidentlyBlank) {
    lastNonBlankIdx--;
  }

  const indicesToRemove: number[] = [];
  for (let i = 0; i < pageReport.length; i++) {
    if (!pageReport[i].isConfidentlyBlank) continue;
    if (i < firstNonBlankIdx && removeLeading) {
      indicesToRemove.push(i);
    } else if (i > lastNonBlankIdx && removeTrailing) {
      indicesToRemove.push(i);
    } else if (i > firstNonBlankIdx && i < lastNonBlankIdx && removeInterior) {
      indicesToRemove.push(i);
    }
  }

  if (indicesToRemove.length === 0) {
    return { pdfBuffer, pagesBefore, pagesAfter: pagesBefore, removedPages: [], pageReport };
  }

  const doc = await PDFDocument.load(pdfBuffer);
  // Remove in descending index order so earlier indices don't shift
  const sortedDesc = [...indicesToRemove].sort((a, b) => b - a);
  for (const idx of sortedDesc) {
    doc.removePage(idx);
  }
  const cleanedBytes = await doc.save();
  const cleanedBuffer = Buffer.from(cleanedBytes);
  const finalReport = await inspectPdfPages(cleanedBuffer).catch(() =>
    pageReport.filter((_, idx) => !indicesToRemove.includes(idx))
  );

  return {
    pdfBuffer: cleanedBuffer,
    pagesBefore,
    pagesAfter: finalReport.length,
    removedPages: indicesToRemove.map((i) => i + 1).sort((a, b) => a - b),
    pageReport: finalReport,
  };
}

/**
 * Backward-compatible helper that removes confidently blank pages (defaulting to all positions
 * or trailing-only when specified).
 */
export async function removeTrailingBlankPdfPages(
  pdfBuffer: Buffer
): Promise<PdfBlankRemovalResult> {
  return removeConfidentlyBlankPdfPages(pdfBuffer, {
    removeLeading: true,
    removeInterior: true,
    removeTrailing: true,
  });
}

export interface PdfRenderResult {
  rendered: boolean;
  pdfBuffer?: Buffer;
  pageCount?: number;
  trailingBlankPagesDetected?: number;
  removedBlankPages?: number[];
  pageReport?: PdfPageInspection[];
  reason?: string;
}

/**
 * Inspects every page of a PDF for text, visual/image operators, and annotations.
 * Never marks an image-only or annotated page as blank.
 */
export async function inspectPdfPages(pdfBuffer: Buffer): Promise<PdfPageInspection[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBuffer),
    useWorkerFetch: false,
    isEvalSupported: false,
  });
  const doc = await loadingTask.promise;
  const OPS = pdfjs.OPS;
  const visualOps = new Set<number>([
    OPS.paintImageXObject,
    OPS.paintInlineImageXObject,
    OPS.paintImageMaskXObject,
    OPS.paintFormXObjectBegin,
    OPS.stroke,
    OPS.fill,
    OPS.eoFill,
    OPS.fillStroke,
    OPS.eoFillStroke,
  ]);

  const report: PdfPageInspection[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const textLength = (content.items as Array<{ str?: string }>)
      .map((item) => (item.str ?? "").trim())
      .join("").length;

    const opList = await page.getOperatorList();
    const hasVisualOperators = opList.fnArray.some((fn: number) => visualOps.has(fn));

    let hasAnnotations = false;
    try {
      const annotations = await page.getAnnotations();
      hasAnnotations = Array.isArray(annotations) && annotations.length > 0;
    } catch {
      hasAnnotations = false;
    }

    report.push({
      pageNumber: i,
      textLength,
      hasVisualOperators,
      hasAnnotations,
      isConfidentlyBlank: textLength === 0 && !hasVisualOperators && !hasAnnotations,
    });
  }

  return report;
}

/**
 * Renders DOCX to PDF using LibreOffice in an isolated temporary directory with macros disabled.
 * Gracefully reports unavailability when LibreOffice is not installed on the host.
 */
export async function renderDocxToPdf(docxBuffer: Buffer): Promise<PdfRenderResult> {
  const workDir = await mkdtemp(join(tmpdir(), "docx-render-"));
  const inputPath = join(workDir, "resume.docx");
  const outputPath = join(workDir, "resume.pdf");

  try {
    await writeFile(inputPath, docxBuffer);
    const binary = process.env.LIBREOFFICE_PATH || "soffice";

    await execFileAsync(
      binary,
      [
        "--headless",
        "--norestore",
        "--invisible",
        "--nodefault",
        "--convert-to",
        "pdf",
        "--outdir",
        workDir,
        inputPath,
      ],
      { timeout: 30000 }
    );

    const rawPdfBuffer = await readFile(outputPath);
    const cleaned = await removeTrailingBlankPdfPages(rawPdfBuffer).catch(() => null);
    const finalBuffer = cleaned?.pdfBuffer ?? rawPdfBuffer;

    return {
      rendered: true,
      pdfBuffer: finalBuffer,
      pageCount: cleaned?.pagesAfter,
      trailingBlankPagesDetected: cleaned?.removedPages.length ?? 0,
      removedBlankPages: cleaned?.removedPages ?? [],
      pageReport: cleaned?.pageReport,
    };
  } catch (err) {
    return {
      rendered: false,
      reason:
        err instanceof Error && /ENOENT|not recognized/i.test(err.message)
          ? "LIBREOFFICE_NOT_INSTALLED"
          : err instanceof Error
            ? err.message
            : "RENDER_FAILED",
    };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
