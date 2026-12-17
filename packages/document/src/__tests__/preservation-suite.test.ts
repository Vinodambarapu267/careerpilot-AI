import { createHash } from "node:crypto";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from "docx";
import { EditProposal } from "@repo/contracts";
import {
  applyProposalEditsToDocx,
  editDocxPackage,
  extractTextFromDocx,
  parseDocxStructure,
  validateTailoredDocxIntegrity,
} from "../index";

// 1x1 transparent PNG buffer for synthetic embedded image test
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

async function buildRichSyntheticDocx(isExperienced = true): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [new Paragraph("Confidential Candidate Resume Header")],
          }),
        },
        footers: {
          default: new Footer({
            children: [new Paragraph("Page Footer - Candidate Portfolio")],
          }),
        },
        children: [
          new Paragraph({
            text: isExperienced ? "Priya Nair" : "Aarav Sharma",
            heading: HeadingLevel.TITLE,
          }),
          new Paragraph({
            children: [
              new ImageRun({
                data: TINY_PNG,
                transformation: { width: 16, height: 16 },
                type: "png",
              }),
              new TextRun("  "),
              new ExternalHyperlink({
                children: [new TextRun({ text: "GitHub Profile", style: "Hyperlink" })],
                link: "https://github.com/example-candidate",
              }),
            ],
          }),
          new Paragraph({ text: "SUMMARY", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({
            text: isExperienced
              ? "Senior Java Developer with 5 years building REST APIs."
              : "Computer Science graduate experienced in Java and MySQL.",
          }),
          new Paragraph({ text: "TECHNICAL SKILLS", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({ text: "Programming Languages: Java, SQL" }),
          new Paragraph({ text: "Frameworks: Spring Boot" }),
          new Paragraph({ text: "Databases: MySQL" }),
          new Paragraph({ text: "EXPERIENCE", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({
            text: isExperienced
              ? "Built high-throughput Spring Boot services backed by MySQL."
              : "Built internship dashboard using Java and REST APIs.",
          }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph("Core Metric")] }),
                  new TableCell({ children: [new Paragraph("Verified Delivery")] }),
                ],
              }),
            ],
          }),
          new Paragraph({ text: "PROJECTS", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({ text: "EventBus — Order streaming service using Kafka and Java." }),
          new Paragraph({ children: [new PageBreak()] }),
          new Paragraph({ text: "EDUCATION", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({ text: "B.Tech in Computer Science — NIT Calicut (2016 - 2020)" }),
          new Paragraph({ text: "CERTIFICATIONS", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({ text: "AWS Certified Developer - Associate" }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

describe("OOXML preservation & integrity suite (17-point checks)", () => {
  it("preserves tables, headers, footers, hyperlinks, images, styles, sections, and original checksum", async () => {
    const originalBuf = await buildRichSyntheticDocx(true);
    const originalSha = createHash("sha256").update(originalBuf).digest("hex");

    const structure = await parseDocxStructure(originalBuf);
    expect(structure.inventory.stylesPresent).toBe(true);
    expect(structure.inventory.headerCount).toBeGreaterThanOrEqual(1);
    expect(structure.inventory.footerCount).toBeGreaterThanOrEqual(1);
    expect(structure.inventory.tableCount).toBe(1);
    expect(structure.inventory.hyperlinkCount).toBeGreaterThanOrEqual(1);
    expect(structure.inventory.imageCount).toBe(1);

    const summaryPara = structure.paragraphs.find(
      (p) => p.sectionType === "SUMMARY" && !p.isHeading
    )!;
    const skillsDbPara = structure.paragraphs.find(
      (p) => p.sectionType === "SKILLS" && p.subheading === "Databases"
    )!;

    const proposals: EditProposal[] = [
      {
        proposalId: "prop-1",
        sectionId: summaryPara.sectionId,
        sectionType: "SUMMARY",
        paragraphId: summaryPara.paragraphId,
        originalText: summaryPara.text,
        suggestedText:
          "Senior Java Developer with 5 years building Spring Boot REST APIs and Kafka event pipelines.",
        editType: "SUMMARY_ENHANCEMENT",
        jdRequirementIds: ["req-1"],
        evidenceIds: ["ev-1"],
        explanation: "Highlights verified Kafka and Spring Boot experience.",
        confidence: 0.9,
        riskLevel: "LOW",
        approvalStatus: "ACCEPTED",
      },
      {
        proposalId: "prop-2",
        sectionId: skillsDbPara.sectionId,
        sectionType: "SKILLS",
        paragraphId: skillsDbPara.paragraphId,
        subheading: "Databases",
        originalText: skillsDbPara.text,
        suggestedText: "Databases: MySQL, Redis",
        editType: "SKILL_PLACEMENT",
        jdRequirementIds: ["req-2"],
        evidenceIds: ["ev-2"],
        explanation: "Places Redis under Databases subheading.",
        confidence: 0.9,
        riskLevel: "LOW",
        approvalStatus: "ACCEPTED",
      },
    ];

    const applied = await applyProposalEditsToDocx(originalBuf, proposals);
    expect(applied.appliedCount).toBe(2);
    expect(applied.sha256).not.toBe(originalSha);

    // Original buffer remains 100% immutable
    expect(createHash("sha256").update(originalBuf).digest("hex")).toBe(originalSha);

    const integrity = await validateTailoredDocxIntegrity(originalBuf, applied.buffer);
    expect(integrity.valid).toBe(true);
    expect(integrity.retainedAllSections).toBe(true);
    expect(integrity.stylesIntact).toBe(true);
    expect(integrity.tablesIntact).toBe(true);
    expect(integrity.headersFootersIntact).toBe(true);
    expect(integrity.hyperlinksIntact).toBe(true);
    expect(integrity.imagesIntact).toBe(true);

    // Projects, Education, Certifications remain completely intact
    const text = (await extractTextFromDocx(applied.buffer)).rawText;
    expect(text).toContain("EventBus — Order streaming service using Kafka and Java.");
    expect(text).toContain("B.Tech in Computer Science — NIT Calicut (2016 - 2020)");
    expect(text).toContain("AWS Certified Developer - Associate");
    expect(text).toContain("Databases: MySQL, Redis");
  });

  it("restores original text when user rejects a proposal (fresher resume)", async () => {
    const fresherBuf = await buildRichSyntheticDocx(false);
    const structure = await parseDocxStructure(fresherBuf);
    const summaryPara = structure.paragraphs.find(
      (p) => p.sectionType === "SUMMARY" && !p.isHeading
    )!;

    const rejectedProposal: EditProposal = {
      proposalId: "prop-rej-1",
      sectionId: summaryPara.sectionId,
      sectionType: "SUMMARY",
      paragraphId: summaryPara.paragraphId,
      originalText: summaryPara.text,
      suggestedText: "Modified text that user rejected.",
      editType: "SUMMARY_ENHANCEMENT",
      jdRequirementIds: ["req-1"],
      evidenceIds: ["ev-1"],
      explanation: "Test rejection",
      confidence: 0.8,
      riskLevel: "LOW",
      approvalStatus: "REJECTED",
    };

    const applied = await applyProposalEditsToDocx(fresherBuf, [rejectedProposal]);
    expect(applied.appliedCount).toBe(0);
    const text = (await extractTextFromDocx(applied.buffer)).rawText;
    expect(text).toContain(summaryPara.text);
    expect(text).not.toContain("Modified text that user rejected.");
  });

  it("preserves mixed bold label run and normal text run when editing skills", async () => {
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: "TECHNICAL SKILLS", heading: HeadingLevel.HEADING_2 }),
            new Paragraph({
              children: [
                new TextRun({ text: "Tools & Platforms: ", bold: true }),
                new TextRun({ text: "Git", bold: false }),
              ],
            }),
          ],
        },
      ],
    });
    const buf = await Packer.toBuffer(doc);
    const edited = await editDocxPackage(buf, [
      {
        searchText: "Tools & Platforms: Git",
        replaceText: "Tools & Platforms: Git, Docker",
        sectionHint: "skills",
      },
    ]);

    expect(edited.appliedReplacements).toBe(1);
    const zip = await JSZip.loadAsync(edited.buffer);
    const xml = await zip.file("word/document.xml")!.async("text");
    // Bold label run stays separate from appended normal run ("Git, Docker")
    expect(xml).toContain("Tools &amp; Platforms: ");
    expect(xml).toContain("Git, Docker");
    expect(xml).not.toContain("Tools &amp; Platforms: Git, Docker");
  });
});
