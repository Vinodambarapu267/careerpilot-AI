import { createHash } from "node:crypto";
import JSZip from "jszip";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import { EditProposal } from "@repo/contracts";
import { validateDocxBuffer } from "./docx-editor";
import { renderDocxToPdf } from "./render";

export type ResumeSectionType =
  | "SUMMARY"
  | "SKILLS"
  | "EXPERIENCE"
  | "PROJECTS"
  | "EDUCATION"
  | "CERTIFICATIONS"
  | "OTHER";

export interface DocxParagraphRef {
  paragraphId: string;
  sectionId: string;
  sectionType: ResumeSectionType;
  subheading?: string;
  isHeading: boolean;
  text: string;
}

export interface DocxStructureModel {
  sha256: string;
  sections: Array<{
    sectionId: string;
    sectionType: ResumeSectionType;
    title: string;
  }>;
  paragraphs: DocxParagraphRef[];
  inventory: {
    stylesPresent: boolean;
    headerCount: number;
    footerCount: number;
    tableCount: number;
    hyperlinkCount: number;
    imageCount: number;
    hasColumns: boolean;
  };
}

export interface DocxIntegrityReport {
  valid: boolean;
  originalSha256: string;
  tailoredSha256: string;
  retainedAllSections: boolean;
  stylesIntact: boolean;
  tablesIntact: boolean;
  headersFootersIntact: boolean;
  hyperlinksIntact: boolean;
  imagesIntact: boolean;
  originalPageCount?: number;
  tailoredPageCount?: number;
  visualValidationStatus: "PASSED" | "SKIPPED_NO_LIBREOFFICE" | "LAYOUT_CHANGED";
  issues: string[];
}

type OrderedNode = Record<string, unknown>;

function collectParagraphs(node: unknown, out: OrderedNode[] = []): OrderedNode[] {
  if (Array.isArray(node)) {
    for (const item of node) collectParagraphs(item, out);
    return out;
  }
  if (typeof node === "object" && node !== null) {
    const obj = node as OrderedNode;
    if ("w:p" in obj && Array.isArray(obj["w:p"])) {
      out.push(obj);
    }
    for (const [k, val] of Object.entries(obj)) {
      if (k !== ":@") collectParagraphs(val, out);
    }
  }
  return out;
}

function collectRunTextParts(
  node: unknown,
  out: Array<{ textObj: Record<string, unknown>; text: string }> = []
): Array<{ textObj: Record<string, unknown>; text: string }> {
  if (Array.isArray(node)) {
    for (const item of node) collectRunTextParts(item, out);
    return out;
  }
  if (typeof node === "object" && node !== null) {
    const obj = node as OrderedNode;
    if ("w:t" in obj && Array.isArray(obj["w:t"])) {
      for (const child of obj["w:t"] as OrderedNode[]) {
        if ("#text" in child && typeof child["#text"] === "string") {
          out.push({ textObj: child, text: child["#text"] });
        }
      }
    }
    for (const [k, val] of Object.entries(obj)) {
      if (k !== ":@") collectRunTextParts(val, out);
    }
  }
  return out;
}

function getParagraphText(pNode: OrderedNode): string {
  return collectRunTextParts(pNode["w:p"])
    .map((p) => p.text)
    .join("")
    .trim();
}

function setParagraphText(pNode: OrderedNode, newText: string): boolean {
  const parts = collectRunTextParts(pNode["w:p"]);
  if (parts.length === 0) return false;
  parts[0].textObj["#text"] = newText;
  if (!parts[0].textObj[":@"]) {
    parts[0].textObj[":@"] = { "@_xml:space": "preserve" };
  }
  for (let i = 1; i < parts.length; i++) {
    parts[i].textObj["#text"] = "";
  }
  return true;
}

function classifyHeading(text: string): ResumeSectionType | null {
  const clean = text.replace(/[:\-–—•\s]+$/g, "").trim().toLowerCase();
  if (!clean || clean.length > 55) return null;
  if (
    /^(professional\s+summary|career\s+summary|executive\s+summary|summary|career\s+objective|objective|profile|about\s+me|overview)$/.test(
      clean
    )
  ) {
    return "SUMMARY";
  }
  if (
    /^(technical\s+skills|core\s+competencies|key\s+skills|skills\s*(?:&|and)\s*tools|technologies|tech\s+stack|skills)$/.test(
      clean
    )
  ) {
    return "SKILLS";
  }
  if (
    /^(work\s+experience|professional\s+experience|employment\s+history|internships?\s*(?:&|and)?\s*experience|experience|internships?)$/.test(
      clean
    )
  ) {
    return "EXPERIENCE";
  }
  if (/^(key\s+projects|personal\s+projects|academic\s+projects|major\s+projects|projects)$/.test(clean)) {
    return "PROJECTS";
  }
  if (/^(education|academic\s+background|academic\s+details|academics|qualifications)$/.test(clean)) {
    return "EDUCATION";
  }
  if (/^(certifications?\s*(?:&|and)?\s*(?:licenses?|courses)|certifications?|courses|licenses)$/.test(clean)) {
    return "CERTIFICATIONS";
  }
  if (/^(awards|achievements|publications|volunteering|languages|interests)$/.test(clean)) {
    return "OTHER";
  }
  return null;
}

function detectSkillSubheading(text: string): string | undefined {
  const match = text.match(
    /^(programming\s+languages|languages|frameworks(?:\s*&\s*libraries)?|databases|cloud(?:\s*&\s*tools)?|tools(?:\s*&\s*platforms)?|messaging|core\s+concepts)\s*:/i
  );
  return match?.[1]?.trim();
}

export async function parseDocxStructure(buffer: Buffer): Promise<DocxStructureModel> {
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file("word/document.xml")?.async("text");
  if (!docXml) {
    throw new Error("Invalid DOCX package: missing word/document.xml");
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    preserveOrder: true,
    trimValues: false,
  });
  const parsed = parser.parse(docXml);
  const pNodes = collectParagraphs(parsed);

  const sections: DocxStructureModel["sections"] = [
    { sectionId: "sec-0", sectionType: "OTHER", title: "Header" },
  ];
  const paragraphs: DocxParagraphRef[] = [];
  let currentSecId = "sec-0";
  let currentSecType: ResumeSectionType = "OTHER";

  pNodes.forEach((pNode, index) => {
    const text = getParagraphText(pNode);
    const detected = text ? classifyHeading(text) : null;
    let isHeading = false;

    if (detected) {
      currentSecId = `sec-${sections.length}`;
      currentSecType = detected;
      sections.push({
        sectionId: currentSecId,
        sectionType: detected,
        title: text,
      });
      isHeading = true;
    }

    paragraphs.push({
      paragraphId: `p-${index}`,
      sectionId: currentSecId,
      sectionType: currentSecType,
      subheading: currentSecType === "SKILLS" && !isHeading ? detectSkillSubheading(text) : undefined,
      isHeading,
      text,
    });
  });

  const fileKeys = Object.keys(zip.files);
  const tableCount = (docXml.match(/<w:tbl\b/g) ?? []).length;
  const hyperlinkCount = (docXml.match(/<w:hyperlink\b/g) ?? []).length;
  const hasColumns = /<w:cols\b[^>]*w:num="(?:[2-9]|\d{2,})"/i.test(docXml);

  return {
    sha256,
    sections,
    paragraphs,
    inventory: {
      stylesPresent: Boolean(zip.file("word/styles.xml")),
      headerCount: fileKeys.filter((k) => /^word\/header\d+\.xml$/i.test(k)).length,
      footerCount: fileKeys.filter((k) => /^word\/footer\d+\.xml$/i.test(k)).length,
      tableCount,
      hyperlinkCount,
      imageCount: fileKeys.filter((k) => k.startsWith("word/media/")).length,
      hasColumns,
    },
  };
}

export async function applyProposalEditsToDocx(
  originalBuffer: Buffer,
  proposals: EditProposal[]
): Promise<{
  buffer: Buffer;
  sha256: string;
  appliedCount: number;
  skippedCount: number;
}> {
  const zip = await JSZip.loadAsync(originalBuffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Invalid DOCX package: missing word/document.xml");
  }

  const xmlText = await docFile.async("text");
  const parser = new XMLParser({
    ignoreAttributes: false,
    preserveOrder: true,
    trimValues: false,
  });
  const builder = new XMLBuilder({
    ignoreAttributes: false,
    preserveOrder: true,
    format: false,
  });

  const parsed = parser.parse(xmlText);
  const pNodes = collectParagraphs(parsed);

  let appliedCount = 0;
  let skippedCount = 0;

  for (const prop of proposals) {
    if (prop.approvalStatus !== "ACCEPTED" && prop.approvalStatus !== "EDITED") {
      skippedCount++;
      continue;
    }

    const targetText =
      prop.approvalStatus === "EDITED" && prop.userEditedText?.trim()
        ? prop.userEditedText.trim()
        : prop.suggestedText.trim();

    if (!targetText || targetText === prop.originalText.trim()) {
      skippedCount++;
      continue;
    }

    const pIndexMatch = prop.paragraphId.match(/^p-(\d+)$/);
    const idx = pIndexMatch ? Number(pIndexMatch[1]) : -1;

    if (idx >= 0 && idx < pNodes.length) {
      if (setParagraphText(pNodes[idx], targetText)) {
        appliedCount++;
        continue;
      }
    }

    // Fallback: match by original paragraph text
    const fallbackNode = pNodes.find((n) => getParagraphText(n) === prop.originalText.trim());
    if (fallbackNode && setParagraphText(fallbackNode, targetText)) {
      appliedCount++;
    } else {
      skippedCount++;
    }
  }

  zip.file("word/document.xml", builder.build(parsed));
  const outBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const validation = await validateDocxBuffer(outBuffer);
  if (!validation.valid) {
    throw new Error(`Tailored DOCX failed OOXML validation: ${validation.error}`);
  }

  return {
    buffer: outBuffer,
    sha256: createHash("sha256").update(outBuffer).digest("hex"),
    appliedCount,
    skippedCount,
  };
}

export async function validateTailoredDocxIntegrity(
  originalBuffer: Buffer,
  tailoredBuffer: Buffer
): Promise<DocxIntegrityReport> {
  const issues: string[] = [];
  const orig = await parseDocxStructure(originalBuffer);
  const tail = await parseDocxStructure(tailoredBuffer);

  const origSecTitles = orig.sections.map((s) => s.title.toLowerCase());
  const tailSecTitles = new Set(tail.sections.map((s) => s.title.toLowerCase()));
  const retainedAllSections = origSecTitles.every((t) => tailSecTitles.has(t));
  if (!retainedAllSections) {
    issues.push("One or more original sections are missing in the tailored DOCX.");
  }

  const stylesIntact = orig.inventory.stylesPresent === tail.inventory.stylesPresent;
  const tablesIntact = orig.inventory.tableCount === tail.inventory.tableCount;
  const headersFootersIntact =
    orig.inventory.headerCount === tail.inventory.headerCount &&
    orig.inventory.footerCount === tail.inventory.footerCount;
  const hyperlinksIntact = orig.inventory.hyperlinkCount === tail.inventory.hyperlinkCount;
  const imagesIntact = orig.inventory.imageCount === tail.inventory.imageCount;

  if (!stylesIntact) issues.push("DOCX styles.xml state changed.");
  if (!tablesIntact) issues.push("Table count changed.");
  if (!headersFootersIntact) issues.push("Header/footer count changed.");
  if (!hyperlinksIntact) issues.push("Hyperlink count changed.");
  if (!imagesIntact) issues.push("Embedded image count changed.");

  let visualValidationStatus: DocxIntegrityReport["visualValidationStatus"] =
    "SKIPPED_NO_LIBREOFFICE";
  let originalPageCount: number | undefined;
  let tailoredPageCount: number | undefined;

  const origPdf = await renderDocxToPdf(originalBuffer);
  const tailPdf = await renderDocxToPdf(tailoredBuffer);
  if (origPdf.rendered && tailPdf.rendered && origPdf.pdfBuffer && tailPdf.pdfBuffer) {
    const countPages = (buf: Buffer) => (buf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;
    originalPageCount = countPages(origPdf.pdfBuffer);
    tailoredPageCount = countPages(tailPdf.pdfBuffer);
    if (originalPageCount !== tailoredPageCount) {
      visualValidationStatus = "LAYOUT_CHANGED";
      issues.push(
        `Page count changed from ${originalPageCount} to ${tailoredPageCount} after tailoring.`
      );
    } else {
      visualValidationStatus = "PASSED";
    }
  }

  return {
    valid: issues.length === 0,
    originalSha256: orig.sha256,
    tailoredSha256: tail.sha256,
    retainedAllSections,
    stylesIntact,
    tablesIntact,
    headersFootersIntact,
    hyperlinksIntact,
    imagesIntact,
    originalPageCount,
    tailoredPageCount,
    visualValidationStatus,
    issues,
  };
}
