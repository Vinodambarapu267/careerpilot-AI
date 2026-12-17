import { createHash } from "node:crypto";
import JSZip from "jszip";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { VerifiedProfileSnapshot } from "@repo/contracts";
import { cleanupUnintendedBlankPageNodes } from "./docx-blank-pages";

export interface DocxReplacement {
  searchText: string;
  replaceText: string;
  sectionHint?: "summary" | "skills";
}

export interface DocxEditResult {
  buffer: Buffer;
  sha256: string;
  layoutMode: "OOXML_PRESERVED" | "TEMPLATE_FALLBACK";
  appliedReplacements: number;
  missedReplacements: string[];
  warnings: string[];
}

type OrderedXmlNode = Record<string, unknown>;

function collectParagraphNodes(node: unknown, out: OrderedXmlNode[] = []): OrderedXmlNode[] {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectParagraphNodes(item, out);
    }
    return out;
  }
  if (typeof node === "object" && node !== null) {
    const obj = node as OrderedXmlNode;
    if ("w:p" in obj && Array.isArray(obj["w:p"])) {
      out.push(obj);
    }
    for (const [k, val] of Object.entries(obj)) {
      if (k !== ":@") collectParagraphNodes(val, out);
    }
  }
  return out;
}

function collectRunTextParts(
  node: unknown,
  out: Array<{ textObj: Record<string, unknown>; text: string }> = []
): Array<{ textObj: Record<string, unknown>; text: string }> {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectRunTextParts(item, out);
    }
    return out;
  }
  if (typeof node === "object" && node !== null) {
    const obj = node as OrderedXmlNode;
    if ("w:t" in obj && Array.isArray(obj["w:t"])) {
      for (const child of obj["w:t"] as OrderedXmlNode[]) {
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

function getParagraphText(pNode: OrderedXmlNode): string {
  const parts = collectRunTextParts(pNode["w:p"]);
  return parts.map((p) => p.text).join("");
}

function setParagraphTextPreservingStyle(pNode: OrderedXmlNode, newText: string): boolean {
  const parts = collectRunTextParts(pNode["w:p"]);
  if (parts.length === 0) return false;
  if (parts.length === 1) {
    parts[0].textObj["#text"] = newText;
    if (!parts[0].textObj[":@"]) {
      parts[0].textObj[":@"] = { "@_xml:space": "preserve" };
    }
    return true;
  }

  const oldText = parts.map((p) => p.text).join("");
  if (oldText === newText) return true;

  // Compute common prefix & suffix so unaffected runs (e.g. bold label run) stay intact
  let prefixLen = 0;
  const minLen = Math.min(oldText.length, newText.length);
  while (prefixLen < minLen && oldText[prefixLen] === newText[prefixLen]) {
    prefixLen++;
  }

  // Pure append at the end of the paragraph: attach to the last run so leading bold labels stay bold
  if (prefixLen === oldText.length) {
    const last = parts[parts.length - 1];
    last.textObj["#text"] = `${last.text}${newText.slice(oldText.length)}`;
    if (!last.textObj[":@"]) {
      last.textObj[":@"] = { "@_xml:space": "preserve" };
    }
    return true;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    oldText[oldText.length - 1 - suffixLen] === newText[newText.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const oldMidEnd = oldText.length - suffixLen;
  const newMid = newText.slice(prefixLen, newText.length - suffixLen);

  let cursor = 0;
  let insertedMid = false;
  for (const part of parts) {
    const runStart = cursor;
    const runEnd = cursor + part.text.length;
    cursor = runEnd;

    // Completely before or after the changed span -> leave run untouched
    if (runEnd <= prefixLen || runStart >= oldMidEnd) {
      continue;
    }

    const keepBefore =
      runStart < prefixLen ? part.text.slice(0, prefixLen - runStart) : "";
    const keepAfter =
      runEnd > oldMidEnd ? part.text.slice(oldMidEnd - runStart) : "";

    const updatedRunText = insertedMid
      ? `${keepBefore}${keepAfter}`
      : `${keepBefore}${newMid}${keepAfter}`;
    insertedMid = true;

    part.textObj["#text"] = updatedRunText;
    if (!part.textObj[":@"]) {
      part.textObj[":@"] = { "@_xml:space": "preserve" };
    }
  }

  if (!insertedMid) {
    const last = parts[parts.length - 1];
    last.textObj["#text"] = `${last.text}${newMid}`;
  }

  return true;
}

function isHeadingParagraph(text: string, hint: "summary" | "skills"): boolean {
  const cleaned = text.replace(/[:\-–—•\s]+$/g, "").trim().toLowerCase();
  if (hint === "summary") {
    return /^(professional\s+summary|career\s+summary|executive\s+summary|summary|career\s+objective|objective|profile|about\s+me|overview)$/.test(
      cleaned
    );
  }
  return /^(technical\s+skills|core\s+competencies|key\s+skills|skills\s*&\s*tools|skills)$/.test(
    cleaned
  );
}

/**
 * Package-aware DOCX editor: modifies a copy of word/document.xml while preserving
 * w:pPr paragraph layout, w:rPr font/run styling, styles, themes, numbering, headers,
 * footers, tables, relationships, and embedded images intact.
 */
export async function editDocxPackage(
  originalBuffer: Buffer,
  replacements: DocxReplacement[]
): Promise<DocxEditResult> {
  const warnings: string[] = [];
  const zip = await JSZip.loadAsync(originalBuffer);
  const docFile = zip.file("word/document.xml");

  if (!docFile) {
    throw new Error("Invalid DOCX: missing word/document.xml");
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
  const docNode = Array.isArray(parsed)
    ? parsed.find((n: OrderedXmlNode) => "w:document" in n)
    : undefined;
  const bodyNode = Array.isArray(docNode?.["w:document"])
    ? (docNode["w:document"] as OrderedXmlNode[]).find((n) => "w:body" in n)
    : undefined;
  if (bodyNode && Array.isArray(bodyNode["w:body"])) {
    const cleanup = cleanupUnintendedBlankPageNodes(bodyNode["w:body"] as OrderedXmlNode[]);
    const totalRemoved =
      cleanup.removedLeading + cleanup.removedMiddle + cleanup.removedTrailing;
    if (totalRemoved > 0) {
      warnings.push(
        `Removed ${totalRemoved} unintended empty/page-break paragraph(s) (leading: ${cleanup.removedLeading}, middle: ${cleanup.removedMiddle}, trailing: ${cleanup.removedTrailing}).`
      );
    }
  }

  const paragraphs = collectParagraphNodes(parsed);

  let applied = 0;
  const missed: string[] = [];

  for (const rep of replacements) {
    const search = rep.searchText.trim();
    const replace = rep.replaceText.trim();
    if (!replace) continue;

    let matched = false;

    // 1. Try exact or normalized paragraph-text match (supports single-run and cross-run paragraphs)
    if (search) {
      for (const pNode of paragraphs) {
        const pText = getParagraphText(pNode);
        if (!pText.trim()) continue;

        if (pText.includes(search)) {
          const updated = pText.replace(search, replace);
          if (setParagraphTextPreservingStyle(pNode, updated)) {
            applied++;
            matched = true;
            break;
          }
        }

        // Normalized whitespace match
        const normP = pText.replace(/\s+/g, " ").trim();
        const normS = search.replace(/\s+/g, " ").trim();
        if (normP === normS || normP.includes(normS)) {
          const updated = normP === normS ? replace : normP.replace(normS, replace);
          if (setParagraphTextPreservingStyle(pNode, updated)) {
            applied++;
            matched = true;
            break;
          }
        }
      }
    }

    // 2. Section-aware fallback: locate paragraph immediately following a Summary/Objective or Skills heading
    if (!matched && rep.sectionHint) {
      for (let i = 0; i < paragraphs.length - 1; i++) {
        const headingText = getParagraphText(paragraphs[i]);
        if (isHeadingParagraph(headingText, rep.sectionHint)) {
          // Find next non-empty paragraph under this heading
          for (let j = i + 1; j < Math.min(i + 4, paragraphs.length); j++) {
            const candidateText = getParagraphText(paragraphs[j]).trim();
            if (!candidateText) continue;
            if (setParagraphTextPreservingStyle(paragraphs[j], replace)) {
              applied++;
              matched = true;
              break;
            }
          }
          if (matched) break;
        }
      }
    }

    if (!matched && search) {
      missed.push(search);
      warnings.push(
        `Could not locate paragraph "${search.slice(0, 48)}..." inside original DOCX.`
      );
    }
  }

  const updatedXml = builder.build(parsed);
  zip.file("word/document.xml", updatedXml);

  const candidateBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const validation = await validateDocxBuffer(candidateBuffer);
  if (!validation.valid) {
    throw new Error(`Edited DOCX failed package validation: ${validation.error}`);
  }

  const sha256 = createHash("sha256").update(candidateBuffer).digest("hex");

  return {
    buffer: candidateBuffer,
    sha256,
    layoutMode: "OOXML_PRESERVED",
    appliedReplacements: applied,
    missedReplacements: missed,
    warnings,
  };
}

export async function validateDocxBuffer(
  buffer: Buffer
): Promise<{ valid: boolean; error?: string }> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const required = ["[Content_Types].xml", "_rels/.rels", "word/document.xml"];
    for (const part of required) {
      if (!zip.file(part)) {
        return { valid: false, error: `Missing required OOXML part: ${part}` };
      }
    }
    const docXml = await zip.file("word/document.xml")!.async("text");
    const parser = new XMLParser({ ignoreAttributes: false });
    parser.parse(docXml);
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "Unknown OOXML validation error",
    };
  }
}

export interface FallbackResumeContent {
  fullName: string;
  headline?: string;
  tailoredSummary: string;
  emphasizedKeywords: string[];
  experiences: VerifiedProfileSnapshot["experiences"];
  projects: VerifiedProfileSnapshot["projects"];
  education: VerifiedProfileSnapshot["education"];
}

export async function buildTemplateResumeDocx(
  content: FallbackResumeContent
): Promise<{ buffer: Buffer; sha256: string }> {
  const children: Paragraph[] = [
    new Paragraph({
      text: content.fullName,
      heading: HeadingLevel.TITLE,
    }),
  ];

  if (content.headline) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: content.headline, italics: true })],
      })
    );
  }

  children.push(
    new Paragraph({ text: "SUMMARY", heading: HeadingLevel.HEADING_2 }),
    new Paragraph({ text: content.tailoredSummary })
  );

  if (content.emphasizedKeywords.length > 0) {
    children.push(
      new Paragraph({ text: "KEY SKILLS", heading: HeadingLevel.HEADING_2 }),
      new Paragraph({ text: content.emphasizedKeywords.join(" • ") })
    );
  }

  if (content.experiences.length > 0) {
    children.push(new Paragraph({ text: "EXPERIENCE", heading: HeadingLevel.HEADING_2 }));
    for (const exp of content.experiences) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${exp.title} — ${exp.employer}`, bold: true }),
            new TextRun({
              text: ` (${exp.startDate} – ${exp.isCurrent ? "Present" : exp.endDate ?? ""})`,
            }),
          ],
        })
      );
      for (const bullet of exp.bullets) {
        children.push(
          new Paragraph({
            text: bullet,
            bullet: { level: 0 },
          })
        );
      }
    }
  }

  if (content.projects.length > 0) {
    children.push(new Paragraph({ text: "PROJECTS", heading: HeadingLevel.HEADING_2 }));
    for (const proj of content.projects) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: proj.name, bold: true }),
            new TextRun({ text: ` — ${proj.description}` }),
          ],
        })
      );
    }
  }

  if (content.education.length > 0) {
    children.push(new Paragraph({ text: "EDUCATION", heading: HeadingLevel.HEADING_2 }));
    for (const edu of content.education) {
      children.push(
        new Paragraph({
          text: `${edu.qualification} — ${edu.institution}${edu.dates ? ` (${edu.dates})` : ""}`,
        })
      );
    }
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const buffer = await Packer.toBuffer(doc);
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  return { buffer, sha256 };
}

/**
 * Formats tailored resume filename as: PersonFirstName_JobTitle_Resume.{ext}
 */
export function buildTailoredResumeFilename(
  fullName: string,
  jobTitle: string,
  ext: "docx" | "pdf" = "docx"
): string {
  const rawFirst = fullName.trim().split(/\s+/)[0] || "Candidate";
  const firstName = rawFirst.replace(/[^A-Za-z0-9]/g, "") || "Candidate";
  const cleanTitle = jobTitle
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "Role";
  return `${firstName}_${cleanTitle}_Resume.${ext}`;
}
