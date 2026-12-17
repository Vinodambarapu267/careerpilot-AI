import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PDFDocument, rgb } from "pdf-lib";
import {
  buildTailoredResumeFilename,
  buildTemplateResumeDocx,
  editDocxPackage,
  extractProfileHeuristic,
  extractTextFromDocx,
  removeTrailingBlankPdfPages,
  validateUploadedResume,
} from "../index";

describe("document validation, extraction, and package-aware DOCX editing", () => {
  it("builds a valid DOCX template, edits summary and skills while preserving original format", async () => {
    const built = await buildTemplateResumeDocx({
      fullName: "Aarav Sharma",
      headline: "Software Engineer",
      tailoredSummary: "Original summary text for engineering role.",
      emphasizedKeywords: ["TypeScript", "React"],
      experiences: [
        {
          employer: "FinPulse",
          title: "Intern",
          startDate: "2026-01",
          endDate: "2026-06",
          isCurrent: false,
          isInternship: true,
          bullets: ["Built React dashboard components."],
          evidenceIds: [],
          verified: true,
          provenance: "USER_ENTERED",
        },
      ],
      projects: [],
      education: [],
    });

    const originalSha = createHash("sha256").update(built.buffer).digest("hex");
    const validation = await validateUploadedResume(built.buffer, "resume.docx");
    expect(validation.valid).toBe(true);
    expect(validation.checksumSha256).toBe(originalSha);

    const edited = await editDocxPackage(built.buffer, [
      {
        searchText: "Original summary text for engineering role.",
        replaceText: "Tailored summary highlighting TypeScript and React experience.",
        sectionHint: "summary",
      },
      {
        searchText: "TypeScript • React",
        replaceText: "React • TypeScript • Next.js",
        sectionHint: "skills",
      },
    ]);

    expect(edited.layoutMode).toBe("OOXML_PRESERVED");
    expect(edited.appliedReplacements).toBe(2);
    expect(edited.sha256).not.toBe(originalSha);

    const extracted = await extractTextFromDocx(edited.buffer);
    expect(extracted.rawText).toContain("Tailored summary highlighting TypeScript and React experience.");
    expect(extracted.rawText).toContain("React • TypeScript • Next.js");
    expect(extracted.rawText).toContain("Built React dashboard components.");

    expect(createHash("sha256").update(built.buffer).digest("hex")).toBe(originalSha);
  });

  it("extracts objective/summary, location, links, skills, experience, education, and projects", () => {
    const sampleResume = `
      Aarav Sharma
      Full Stack Developer | Bengaluru, India
      https://github.com/aarav-dev  https://linkedin.com/in/aarav-dev

      Career Objective
      Aspiring software engineer experienced in TypeScript, React, and PostgreSQL.

      Technical Skills
      TypeScript, React, Next.js, Node.js, PostgreSQL, Docker

      Work Experience
      Software Engineering Intern — FinPulse Technologies (Jan 2026 - Jun 2026)
      • Built React dashboards and REST APIs.

      Projects
      CampusTrack — Placement tracker built with Next.js, Prisma, PostgreSQL.

      Education
      B.E. Computer Science — BMS College of Engineering (2022 - 2026)
    `;

    const parsed = extractProfileHeuristic(sampleResume);
    expect(parsed.fullName).toBe("Aarav Sharma");
    expect(parsed.currentCity).toBe("Bengaluru");
    expect(parsed.currentCountry).toBe("IN");
    expect(parsed.summary).toContain("Aspiring software engineer");
    expect(parsed.links.githubUrl).toContain("github.com/aarav-dev");
    expect(parsed.links.linkedinUrl).toContain("linkedin.com/in/aarav-dev");
    expect(parsed.skills.map((s) => s.name)).toContain("Docker");
    expect(parsed.experiences).toHaveLength(1);
    expect(parsed.experiences[0].isInternship).toBe(true);
    expect(parsed.projects).toHaveLength(1);
    expect(parsed.education).toHaveLength(1);
  });

  it("formats tailored resume filename as PersonFirstName_JobTitle_Resume", () => {
    expect(
      buildTailoredResumeFilename("Aarav Sharma", "Junior Full Stack Engineer (TypeScript / React)", "docx")
    ).toBe("Aarav_Junior_Full_Stack_Engineer_Resume.docx");
  });

  it("avoids misclassifying degree lines as name and infers role-based headline", () => {
    const messyPdfLikeResume = `
      Bachelor  of  Technology  (B.Tech)  in  Electronics  &  Communication  Engineering
      Rohan Verma
      Bengaluru, India | github.com/rohanv | linkedin.com/in/rohanv

      SUMMARY: Motivated Java Developer and Backend Engineer skilled in MySQL, MongoDB, Docker, and REST APIs.

      Technical Skills
      Java, SQL, MySQL, MongoDB, Docker, HTML, CSS, Git, REST APIs, CI/CD

      Education
      B.Tech in Electronics & Communication Engineering — VTU University (2021 - 2025)
    `;

    const parsed = extractProfileHeuristic(messyPdfLikeResume);
    expect(parsed.fullName).toBe("Rohan Verma");
    expect(parsed.headline).toContain("Java Developer");
    expect(parsed.summary).toContain("Motivated Java Developer");
    expect(parsed.currentCity).toBe("Bengaluru");
    expect(parsed.links.githubUrl).toBe("https://github.com/rohanv");
    expect(parsed.links.linkedinUrl).toBe("https://linkedin.com/in/rohanv");
    expect(parsed.education.length).toBeGreaterThanOrEqual(1);
  });

  it("rejects spoofed files whose magic bytes do not match DOCX or PDF", async () => {
    const fakeBuffer = Buffer.from("not actually a docx zip file");
    const res = await validateUploadedResume(fakeBuffer, "evil.docx");
    expect(res.valid).toBe(false);
    expect(res.error).toContain("File signature");
  });

  it("parses double-hyphen headers and Aug -2025 – Present without fabricating defaults", () => {
    const resumeText = `
      Kiran Kumar
      Bengaluru, India

      Summary
      Backend engineer with 5+ years of experience building Spring Boot services.

      Experience
      Java Developer--Financial Software Services Aug -2025 – Present
      • Built REST APIs with Java and Spring Boot.

      Junior Engineer — MissingDateCorp
      • Worked on internal tools.
    `;

    const parsed = extractProfileHeuristic(resumeText);
    expect(parsed.experiences).toHaveLength(2);
    expect(parsed.experiences[0]).toMatchObject({
      title: "Java Developer",
      employer: "Financial Software Services",
      startDate: "2025-08",
      endDate: null,
      isCurrent: true,
    });
    // Missing dates must never fabricate "2024-01" or "Employer"
    expect(parsed.experiences[1].startDate).toBe("");
    expect(parsed.experiences[1].employer).toBe("MissingDateCorp");
    expect(parsed.confidenceNotes.some((n) => n.fieldPath === "totalExperienceYears")).toBe(true);
  });

  it("removes confidently blank trailing PDF pages while preserving visual/drawing pages", async () => {
    const doc = await PDFDocument.create();
    const p1 = doc.addPage([600, 800]);
    p1.drawText("Aarav Sharma - Java Backend Developer", { x: 50, y: 740, size: 14 });
    doc.addPage([600, 800]);
    doc.addPage([600, 800]);
    const rawPdf = Buffer.from(await doc.save());

    const cleaned = await removeTrailingBlankPdfPages(rawPdf);
    expect(cleaned.pagesBefore).toBe(3);
    expect(cleaned.pagesAfter).toBe(1);
    expect(cleaned.removedPages).toEqual([2, 3]);

    const visualDoc = await PDFDocument.create();
    const vp1 = visualDoc.addPage([600, 800]);
    vp1.drawText("Page 1", { x: 50, y: 740, size: 12 });
    const vp2 = visualDoc.addPage([600, 800]);
    vp2.drawRectangle({ x: 50, y: 50, width: 100, height: 100, color: rgb(0.2, 0.4, 0.8) });
    const visualPdf = Buffer.from(await visualDoc.save());

    const visualCleaned = await removeTrailingBlankPdfPages(visualPdf);
    expect(visualCleaned.pagesBefore).toBe(2);
    expect(visualCleaned.pagesAfter).toBe(2);
    expect(visualCleaned.removedPages).toEqual([]);
  }, 15000);
});
