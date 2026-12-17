import { describe, expect, it } from "vitest";
import { Document, Packer, PageBreak, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import { PDFDocument, rgb } from "pdf-lib";
import {
  editDocxPackage,
  extractTextFromDocx,
  removeConfidentlyBlankPdfPages,
  renderDocxToPdf,
  validateTailoredDocxIntegrity,
} from "../index";

describe("DOCX OOXML and PDF blank-page root-cause removal", () => {
  it("removes leading, redundant middle, and trailing empty DOCX paragraphs while preserving intentional page breaks and sectPr", async () => {
    const doc = new Document({
      sections: [
        {
          children: [
            // Leading unintended empty page break
            new Paragraph({ children: [new PageBreak()] }),
            new Paragraph({ children: [new TextRun("SUMMARY")] }),
            new Paragraph({ children: [new TextRun("Java Backend Developer with 2 years experience.")] }),
            // Intentional single page break between sections -> MUST be preserved
            new Paragraph({ children: [new PageBreak()] }),
            new Paragraph({ children: [new TextRun("EXPERIENCE")] }),
            // Redundant second consecutive empty page break -> second one creates a blank middle page
            new Paragraph({ children: [new PageBreak()] }),
            new Paragraph({ children: [new PageBreak()] }),
            new Paragraph({ children: [new TextRun("EDUCATION")] }),
            // Trailing empty paragraphs at the end
            new Paragraph({ text: "" }),
            new Paragraph({ text: "" }),
            new Paragraph({ children: [new PageBreak()] }),
          ],
        },
      ],
    });

    const originalBuf = await Packer.toBuffer(doc);
    const edited = await editDocxPackage(originalBuf, [
      {
        searchText: "Java Backend Developer with 2 years experience.",
        replaceText: "Java Backend Developer with 2 years experience in Spring Boot.",
        sectionHint: "summary",
      },
    ]);

    expect(edited.warnings.some((w) => w.includes("leading: 1"))).toBe(true);
    expect(edited.warnings.some((w) => w.includes("middle: 1"))).toBe(true);
    expect(edited.warnings.some((w) => w.includes("trailing: 3"))).toBe(true);

    // Original content & sections remain intact
    const text = (await extractTextFromDocx(edited.buffer)).rawText;
    expect(text).toContain("SUMMARY");
    expect(text).toContain("Spring Boot");
    expect(text).toContain("EXPERIENCE");
    expect(text).toContain("EDUCATION");

    // Final w:sectPr and intentional single page break remain intact
    const zip = await JSZip.loadAsync(edited.buffer);
    const xml = await zip.file("word/document.xml")!.async("text");
    expect(xml).toContain("w:sectPr");
    expect((xml.match(/w:br[^>]*w:type="page"/g) ?? []).length).toBe(2);

    const integrity = await validateTailoredDocxIntegrity(originalBuf, edited.buffer);
    expect(integrity.valid).toBe(true);
  });

  it("removes blank PDF pages at the beginning, middle, and end while keeping visual pages", async () => {
    // 1. Blank page at the beginning
    const leadingDoc = await PDFDocument.create();
    leadingDoc.addPage([600, 800]); // blank page 1
    const lp2 = leadingDoc.addPage([600, 800]);
    lp2.drawText("Aarav Sharma - Resume", { x: 50, y: 740, size: 14 });
    const leadingRes = await removeConfidentlyBlankPdfPages(Buffer.from(await leadingDoc.save()));
    expect(leadingRes.pagesBefore).toBe(2);
    expect(leadingRes.pagesAfter).toBe(1);
    expect(leadingRes.removedPages).toEqual([1]);

    // 2. Blank page in the middle
    const middleDoc = await PDFDocument.create();
    const mp1 = middleDoc.addPage([600, 800]);
    mp1.drawText("Experience Section", { x: 50, y: 740, size: 14 });
    middleDoc.addPage([600, 800]); // blank page 2
    const mp3 = middleDoc.addPage([600, 800]);
    mp3.drawText("Education Section", { x: 50, y: 740, size: 14 });
    const middleRes = await removeConfidentlyBlankPdfPages(Buffer.from(await middleDoc.save()));
    expect(middleRes.pagesBefore).toBe(3);
    expect(middleRes.pagesAfter).toBe(2);
    expect(middleRes.removedPages).toEqual([2]);

    // 3. Blank pages at the end
    const trailingDoc = await PDFDocument.create();
    const tp1 = trailingDoc.addPage([600, 800]);
    tp1.drawText("Single Page Resume", { x: 50, y: 740, size: 14 });
    trailingDoc.addPage([600, 800]); // blank page 2
    trailingDoc.addPage([600, 800]); // blank page 3
    const trailingRes = await removeConfidentlyBlankPdfPages(Buffer.from(await trailingDoc.save()));
    expect(trailingRes.pagesBefore).toBe(3);
    expect(trailingRes.pagesAfter).toBe(1);
    expect(trailingRes.removedPages).toEqual([2, 3]);

    // 4. Visual-only page (no selectable text) is NEVER removed
    const visualDoc = await PDFDocument.create();
    const vp1 = visualDoc.addPage([600, 800]);
    vp1.drawText("Page 1", { x: 50, y: 740, size: 12 });
    const vp2 = visualDoc.addPage([600, 800]);
    vp2.drawRectangle({ x: 50, y: 50, width: 120, height: 80, color: rgb(0.1, 0.3, 0.7) });
    const visualRes = await removeConfidentlyBlankPdfPages(Buffer.from(await visualDoc.save()));
    expect(visualRes.pagesBefore).toBe(2);
    expect(visualRes.pagesAfter).toBe(2);
    expect(visualRes.removedPages).toEqual([]);
  }, 20000);

  it("reports LibreOffice unavailability honestly instead of claiming visual validation passed", async () => {
    const prevPath = process.env.LIBREOFFICE_PATH;
    process.env.LIBREOFFICE_PATH = "nonexistent-soffice-binary-for-test";
    try {
      const doc = new Document({
        sections: [{ children: [new Paragraph("Test Resume")] }],
      });
      const buf = await Packer.toBuffer(doc);
      const rendered = await renderDocxToPdf(buf);
      expect(rendered.rendered).toBe(false);
      expect(rendered.reason).toBe("LIBREOFFICE_NOT_INSTALLED");
    } finally {
      if (prevPath !== undefined) {
        process.env.LIBREOFFICE_PATH = prevPath;
      } else {
        delete process.env.LIBREOFFICE_PATH;
      }
    }
  });
});
