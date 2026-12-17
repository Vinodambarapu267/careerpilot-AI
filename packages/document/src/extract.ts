import mammoth from "mammoth";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import {
  calculateVerifiedExperience,
  parseResumeDate,
  ResumeExtractionResult,
} from "@repo/contracts";

export interface ExtractedDocumentText {
  rawText: string;
  pageCount?: number;
  needsOcr: boolean;
  extractedLinks?: string[];
  docxInventory?: {
    parts: string[];
    hasHeadersOrFooters: boolean;
    hasTables: boolean;
    hasImages: boolean;
    paragraphCount: number;
  };
}

export async function extractTextFromDocx(buffer: Buffer): Promise<ExtractedDocumentText> {
  const result = await mammoth.extractRawText({ buffer });
  const zip = await JSZip.loadAsync(buffer);
  const parts = Object.keys(zip.files);
  const docXml = await zip.file("word/document.xml")?.async("text");

  let paragraphCount = 0;
  let hasTables = false;
  if (docXml) {
    const parser = new XMLParser({ ignoreAttributes: false });
    const parsed = parser.parse(docXml);
    const body = parsed?.["w:document"]?.["w:body"];
    if (body) {
      const p = body["w:p"];
      paragraphCount = Array.isArray(p) ? p.length : p ? 1 : 0;
      hasTables = Boolean(body["w:tbl"]);
    }
  }

  return {
    rawText: result.value.trim(),
    needsOcr: false,
    docxInventory: {
      parts,
      hasHeadersOrFooters: parts.some((p) => /word\/(header|footer)\d+\.xml/i.test(p)),
      hasTables,
      hasImages: parts.some((p) => p.startsWith("word/media/")),
      paragraphCount,
    },
  };
}

export async function extractTextFromPdf(buffer: Buffer): Promise<ExtractedDocumentText> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
  });
  const doc = await loadingTask.promise;
  const pages: string[] = [];
  const extractedLinks: string[] = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();

    // Collect clickable PDF link annotations (GitHub, LinkedIn, Portfolio)
    try {
      const annotations = await page.getAnnotations();
      for (const ann of annotations as Array<{ url?: string }>) {
        if (ann?.url && typeof ann.url === "string") {
          extractedLinks.push(ann.url);
        }
      }
    } catch {
      // Ignore annotation read errors
    }

    // Reconstruct visual lines using PDF Y-coordinates and hasEOL markers
    const items = content.items as Array<{
      str?: string;
      hasEOL?: boolean;
      transform?: number[];
    }>;

    const lineBuckets: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];

    for (const item of items) {
      const text = (item.str ?? "").replace(/\s+/g, " ");
      if (!text.trim()) {
        if (item.hasEOL && lineBuckets.length > 0) {
          // Force new bucket for next item
          lineBuckets.push({ y: -999999, parts: [] });
        }
        continue;
      }

      const x = item.transform?.[4] ?? 0;
      const y = item.transform?.[5] ?? 0;

      const last = lineBuckets[lineBuckets.length - 1];
      if (!last || last.y === -999999 || Math.abs(last.y - y) > 3.5) {
        lineBuckets.push({ y, parts: [{ x, str: text }] });
      } else {
        last.parts.push({ x, str: text });
      }

      if (item.hasEOL) {
        lineBuckets.push({ y: -999999, parts: [] });
      }
    }

    const pageLines = lineBuckets
      .filter((b) => b.parts.length > 0)
      .map((b) =>
        b.parts
          .sort((a, c) => a.x - c.x)
          .map((p) => p.str.trim())
          .filter(Boolean)
          .join(" ")
          .replace(/\s{2,}/g, " ")
          .trim()
      )
      .filter(Boolean);

    pages.push(pageLines.join("\n"));
  }

  const rawText = pages.join("\n\n").trim();
  return {
    rawText,
    pageCount: doc.numPages,
    needsOcr: rawText.length < 40,
    extractedLinks,
  };
}

const KNOWN_SKILLS = [
  "TypeScript",
  "JavaScript",
  "React",
  "Next.js",
  "Node.js",
  "NestJS",
  "Express.js",
  "Spring Boot",
  "Spring",
  "Hibernate",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Prisma",
  "Redis",
  "BullMQ",
  "Docker",
  "Kubernetes",
  "Tailwind CSS",
  "HTML",
  "CSS",
  "Git",
  "Python",
  "Java",
  "C++",
  "C#",
  "SQL",
  "Pandas",
  "NumPy",
  "Power BI",
  "Tableau",
  "Excel",
  "GraphQL",
  "REST APIs",
  "Microservices",
  "AWS",
  "GCP",
  "Azure",
  "Vitest",
  "Jest",
  "Playwright",
  "CI/CD",
  "Linux",
];

const ROLE_KEYWORDS = [
  "Java Developer",
  "Java Software Engineer",
  "Python Analyst",
  "Python Developer",
  "Data Analyst",
  "Business Analyst",
  "Full Stack Developer",
  "Full-Stack Developer",
  "Full Stack Engineer",
  "Software Engineer",
  "Software Developer",
  "Backend Developer",
  "Backend Engineer",
  "Frontend Developer",
  "Frontend Engineer",
  "React Developer",
  "Node.js Developer",
  "DevOps Engineer",
  "Cloud Engineer",
  "ML Engineer",
  "Machine Learning Engineer",
  "QA Engineer",
  "Web Developer",
];

type SectionKey =
  | "header"
  | "summary"
  | "skills"
  | "experience"
  | "education"
  | "projects"
  | "certifications";

const SECTION_PATTERNS: Array<{ key: SectionKey; regex: RegExp }> = [
  {
    key: "summary",
    regex:
      /^(?:professional\s+summary|career\s+summary|executive\s+summary|profile\s+summary|summary|career\s+objective|objective|profile|about\s+me|about|overview)\s*:?$/i,
  },
  {
    key: "skills",
    regex:
      /^(?:technical\s+skills|core\s+competencies|key\s+skills|skills\s*(?:&|and)\s*tools|technologies|tech\s+stack|skills)\s*:?$/i,
  },
  {
    key: "experience",
    regex:
      /^(?:work\s+experience|professional\s+experience|employment\s+history|internships?\s*(?:&|and)?\s*experience|experience|internships?)\s*:?$/i,
  },
  {
    key: "education",
    regex: /^(?:education|academic\s+background|academic\s+details|academics|qualifications)\s*:?$/i,
  },
  {
    key: "projects",
    regex: /^(?:key\s+projects|personal\s+projects|academic\s+projects|major\s+projects|projects)\s*:?$/i,
  },
  {
    key: "certifications",
    regex: /^(?:certifications?\s*(?:&|and)?\s*(?:licenses?|courses|achievements?)|certifications?|courses|licenses)\s*:?$/i,
  },
];

function normalizeLineSpaces(line: string): string {
  return line.replace(/\s{2,}/g, " ").trim();
}

function detectSectionHeader(line: string): { key: SectionKey; inlineRest?: string } | null {
  const normalized = normalizeLineSpaces(line);
  const cleaned = normalized.replace(/[•\-–—=_*#|]/g, " ").replace(/\s+/g, " ").trim();
  for (const p of SECTION_PATTERNS) {
    if (p.regex.test(cleaned)) {
      return { key: p.key };
    }
  }
  const inlineMatch = normalized.match(
    /^(professional\s+summary|career\s+summary|executive\s+summary|profile\s+summary|summary|career\s+objective|objective|about\s+me|overview|technical\s+skills|core\s+competencies|key\s+skills|skills|education|experience|projects|certifications)\s*[:\-–|]\s*(.+)$/i
  );
  if (inlineMatch) {
    const label = inlineMatch[1].trim();
    const rest = inlineMatch[2].trim();
    for (const p of SECTION_PATTERNS) {
      if (p.regex.test(label)) {
        return { key: p.key, inlineRest: rest };
      }
    }
  }
  return null;
}

const NON_NAME_RE =
  /\b(bachelor|master|b\.?tech|b\.?e|m\.?tech|m\.?sc|b\.?sc|diploma|engineering|technology|university|college|institute|school|resume|curriculum\s+vitae|summary|objective|experience|skills|education|projects|certifications|cgpa|gpa|developer|engineer|analyst|intern|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|delhi|india)\b|[@/\d|•:]/i;

function extractCandidateName(lines: string[]): string | undefined {
  for (const line of lines.slice(0, 8)) {
    const clean = normalizeLineSpaces(line).replace(/\s*\(.*?\)\s*$/, "").trim();
    if (!clean || clean.length < 3 || clean.length > 48) continue;
    if (NON_NAME_RE.test(clean)) continue;
    const words = clean.split(/\s+/);
    if (words.length >= 1 && words.length <= 4 && words.every((w) => /^[A-Za-z.'-]+$/.test(w))) {
      return clean;
    }
  }
  return undefined;
}

function extractRoleHeadline(
  rawText: string,
  headerLines: string[],
  skills: string[]
): string | undefined {
  // 1. Direct match against explicit role titles in the resume
  const matchedRoles: string[] = [];
  for (const role of ROLE_KEYWORDS) {
    const re = new RegExp(`\\b${role.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(rawText) && !matchedRoles.some((r) => r.toLowerCase() === role.toLowerCase())) {
      matchedRoles.push(role);
    }
  }
  if (matchedRoles.length > 0) {
    return matchedRoles.slice(0, 3).join(" | ");
  }

  // 2. Check header line containing role indicators
  for (const line of headerLines.slice(0, 8)) {
    const clean = normalizeLineSpaces(line);
    if (
      /\b(developer|engineer|analyst|architect|specialist|consultant|scientist|intern)\b/i.test(
        clean
      ) &&
      !NON_NAME_RE.test(clean.replace(/\b(developer|engineer|analyst|intern)\b/gi, "")) &&
      clean.length <= 120
    ) {
      return clean;
    }
  }

  // 3. Infer clean role keywords from top skills
  const lowerSkills = skills.map((s) => s.toLowerCase());
  const inferred: string[] = [];
  if (lowerSkills.includes("java")) inferred.push("Java Developer");
  if (lowerSkills.includes("python") && (lowerSkills.includes("sql") || lowerSkills.includes("pandas"))) {
    inferred.push("Python Analyst");
  } else if (lowerSkills.includes("python")) {
    inferred.push("Python Developer");
  }
  if (lowerSkills.includes("typescript") || lowerSkills.includes("react") || lowerSkills.includes("node.js")) {
    inferred.push("Full Stack Developer");
  }
  if (lowerSkills.includes("sql") && !inferred.some((r) => r.includes("Analyst"))) {
    inferred.push("SQL / Backend Developer");
  }
  if (inferred.length > 0) {
    return inferred.slice(0, 3).join(" | ");
  }

  return undefined;
}

const CITY_COUNTRY_HINTS: Array<{ city: string; country: string; pattern: RegExp }> = [
  { city: "Bengaluru", country: "IN", pattern: /\b(bengaluru|bangalore)\b/i },
  { city: "Hyderabad", country: "IN", pattern: /\bhyderabad\b/i },
  { city: "Mumbai", country: "IN", pattern: /\bmumbai\b/i },
  { city: "Pune", country: "IN", pattern: /\bpune\b/i },
  { city: "Chennai", country: "IN", pattern: /\bchennai\b/i },
  { city: "Delhi", country: "IN", pattern: /\b(new\s+delhi|delhi|ncr|noida|gurgaon|gurugram)\b/i },
  { city: "Kolkata", country: "IN", pattern: /\bkolkata\b/i },
  { city: "Singapore", country: "SG", pattern: /\bsingapore\b/i },
  { city: "London", country: "GB", pattern: /\blondon\b/i },
  { city: "Berlin", country: "DE", pattern: /\bberlin\b/i },
  { city: "San Francisco", country: "US", pattern: /\bsan\s+francisco\b/i },
  { city: "New York", country: "US", pattern: /\bnew\s+york\b/i },
];

function extractLocation(lines: string[]): { city?: string; country?: string } {
  const corpus = lines.join(" ");
  for (const hint of CITY_COUNTRY_HINTS) {
    if (hint.pattern.test(corpus)) {
      return { city: hint.city, country: hint.country };
    }
  }
  if (/\bindia\b/i.test(corpus)) return { country: "IN" };
  if (/\bunited\s+states|usa\b/i.test(corpus)) return { country: "US" };
  if (/\bunited\s+kingdom|uk\b/i.test(corpus)) return { country: "GB" };
  if (/\bgermany\b/i.test(corpus)) return { country: "DE" };
  return {};
}

function formatParsedDate(raw: string | undefined, isEnd = false): string {
  if (!raw) return "";
  const parsed = parseResumeDate(raw, isEnd);
  if (!parsed) return raw.trim();
  if (parsed.precision === "YEAR") return String(parsed.year);
  return `${parsed.year}-${String(parsed.month).padStart(2, "0")}`;
}

function parseExperiences(lines: string[]): ResumeExtractionResult["experiences"] {
  const results: ResumeExtractionResult["experiences"] = [];
  let current: ResumeExtractionResult["experiences"][number] | null = null;

  const dateToken =
    "(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?\\s*[-,]?\\s*\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}|\\d{4})";
  const dateRangeRe = new RegExp(
    `\\(?\\s*(${dateToken})\\s*(?:-|–|—|to)\\s*(Present|Current|Till\\s*date|${dateToken})\\s*\\)?`,
    "i"
  );

  for (const rawLine of lines) {
    const line = normalizeLineSpaces(rawLine);
    if (!line) continue;

    const isBullet = /^[•\-–*▪◦]/.test(line);
    if (isBullet && current) {
      const cleaned = line.replace(/^[•\-–*▪◦]\s*/, "").trim();
      if (cleaned) current.bullets.push(cleaned);
      continue;
    }

    const dateMatch = line.match(dateRangeRe);
    if (dateMatch || (!isBullet && /\s(?:—|–|--|\||at|@)\s|\S--\S/.test(line) && line.length < 140)) {
      if (current) results.push(current);

      const startDate = dateMatch ? formatParsedDate(dateMatch[1], false) : "";
      const endRaw = dateMatch?.[2]?.trim() || null;
      const isCurrent = Boolean(endRaw && /^(present|current|till\s*date)$/i.test(endRaw));
      const endDate = isCurrent ? null : endRaw ? formatParsedDate(endRaw, true) : null;
      const headPart = dateMatch ? line.replace(dateMatch[0], "").trim() : line;
      const parts = headPart
        .split(/\s*(?:—|–|--|\||@|\sat\s)\s*/i)
        .map((p) => p.replace(/[(),]+$/g, "").trim())
        .filter(Boolean);

      const title = parts[0] || headPart;
      const employer = parts[1] || "";
      const hasUncertainFields = !startDate || !employer;
      current = {
        title,
        employer,
        startDate,
        endDate,
        isCurrent,
        isInternship: /\bintern\b|\btrainee\b/i.test(`${title} ${headPart}`),
        bullets: [],
        confidence: hasUncertainFields ? 0.5 : 0.9,
      };
      continue;
    }

    if (current) {
      current.bullets.push(line);
    }
  }

  if (current) results.push(current);
  return results;
}

function parseEducation(lines: string[]): ResumeExtractionResult["education"] {
  const results: ResumeExtractionResult["education"] = [];
  const degreeRe =
    /\b(bachelor|master|b\.?tech|b\.?e|m\.?tech|m\.?sc|b\.?sc|mba|bca|mca|ph\.?d|diploma|higher\s+secondary|12th|10th)\b/i;

  for (let i = 0; i < lines.length; i++) {
    const line = normalizeLineSpaces(lines[i]).replace(/^[•\-–*▪◦]\s*/, "").trim();
    if (!line || line.length < 6) continue;

    const dateMatch = line.match(
      /\(?\s*((?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:(?:19|20)\d{2}|Present))\s*\)?/i
    );
    const stripped = dateMatch ? line.replace(dateMatch[0], "").trim() : line;
    const parts = stripped
      .split(/\s*(?:—|–|\||,)\s*/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length >= 2 && (degreeRe.test(stripped) || /\b(university|college|institute|school)\b/i.test(stripped))) {
      const firstIsDegree = degreeRe.test(parts[0]);
      results.push({
        qualification: firstIsDegree ? parts[0] : parts[1],
        institution: firstIsDegree ? parts[1] : parts[0],
        dates: dateMatch?.[1],
        confidence: 0.85,
      });
    } else if (degreeRe.test(line)) {
      const nextLine = lines[i + 1] ? normalizeLineSpaces(lines[i + 1]) : "";
      const inst = /\b(university|college|institute|school)\b/i.test(nextLine)
        ? nextLine
        : "Institution";
      if (inst === nextLine) i++;
      results.push({
        qualification: stripped,
        institution: inst,
        dates: dateMatch?.[1],
        confidence: 0.75,
      });
    } else if (/\b(university|college|institute)\b/i.test(line)) {
      results.push({
        institution: stripped,
        qualification: "Degree",
        dates: dateMatch?.[1],
        confidence: 0.65,
      });
    }
  }
  return results;
}

function parseProjects(lines: string[]): ResumeExtractionResult["projects"] {
  const results: ResumeExtractionResult["projects"] = [];
  for (const rawLine of lines) {
    const line = normalizeLineSpaces(rawLine).replace(/^[•\-–*▪◦]\s*/, "").trim();
    if (!line || line.length < 8) continue;

    const parts = line.split(/\s*(?:—|–|:)\s*/);
    const name = parts[0]?.trim() || "Project";
    const description = parts.slice(1).join(" — ").trim() || line;
    const technologies = KNOWN_SKILLS.filter((skill) =>
      new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(line)
    );

    results.push({
      name: name.slice(0, 120),
      description,
      technologies,
      confidence: 0.75,
    });
  }
  return results;
}

function parseCertifications(lines: string[]): ResumeExtractionResult["certifications"] {
  return lines
    .map((l) => normalizeLineSpaces(l).replace(/^[•\-–*▪◦]\s*/, "").trim())
    .filter((l) => l.length > 3)
    .map((line) => {
      const parts = line.split(/\s*(?:—|–|-|\|)\s*/);
      return {
        name: parts[0].trim(),
        issuer: parts[1]?.trim(),
        confidence: 0.75,
      };
    });
}

/**
 * Extracts full structured persona details (name, role-based headline, summary/objective,
 * location, links, skills, experiences, education, projects, certifications) from resume text.
 */
export function extractProfileHeuristic(
  rawText: string,
  extraLinks: string[] = []
): ResumeExtractionResult {
  const lines = rawText
    .split(/\r?\n/)
    .map(normalizeLineSpaces)
    .filter(Boolean);

  const sections: Record<SectionKey, string[]> = {
    header: [],
    summary: [],
    skills: [],
    experience: [],
    education: [],
    projects: [],
    certifications: [],
  };

  let activeSection: SectionKey = "header";
  for (const line of lines) {
    const detected = detectSectionHeader(line);
    if (detected) {
      activeSection = detected.key;
      if (detected.inlineRest) {
        sections[activeSection].push(detected.inlineRest);
      }
      continue;
    }
    sections[activeSection].push(line);
  }

  // Also capture any education lines that accidentally appeared before the first heading
  const strayEdu = sections.header.filter((l) =>
    /\b(bachelor|master|b\.?tech|b\.?e|m\.?tech|university|college|cgpa)\b/i.test(l)
  );

  // Extract skills first so role-based headline inference can use them
  const explicitSkills = sections.skills
    .join(", ")
    .split(/[,•|/\n]+/)
    .map((s) => s.replace(/^[A-Za-z\s&]+:\s*/, "").trim())
    .filter((s) => s.length >= 2 && s.length <= 40 && !/\s{4,}/.test(s));

  const dictionarySkills = KNOWN_SKILLS.filter((skill) =>
    new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(rawText)
  );

  const seenSkillKeys = new Set<string>();
  const skills: ResumeExtractionResult["skills"] = [];
  for (const name of [...explicitSkills, ...dictionarySkills]) {
    const key = name.toLowerCase();
    if (!seenSkillKeys.has(key)) {
      seenSkillKeys.add(key);
      skills.push({
        name,
        confidence: explicitSkills.includes(name) ? 0.9 : 0.85,
        evidenceSnippet: `Extracted from resume${explicitSkills.includes(name) ? " Skills section" : " text"}`,
      });
    }
  }

  const fullName = extractCandidateName(lines);
  const headline = extractRoleHeadline(
    rawText,
    sections.header,
    skills.map((s) => s.name)
  );

  // Professional summary: prefer Summary / Objective / About / Profile section; fallback to bio sentence
  let summary = sections.summary.join(" ").trim();
  if (!summary) {
    const bioSentences = rawText
      .replace(/\s+/g, " ")
      .match(
        /(?:summary|objective|about\s+me|profile)\s*[:\-–]?\s*([^.]{25,400}\.(?:\s+[^.]{15,300}\.)?)/i
      );
    if (bioSentences?.[1]) {
      summary = bioSentences[1].trim();
    } else {
      const bioLine = sections.header.find(
        (l) =>
          l.length > 60 &&
          !NON_NAME_RE.test(l.replace(/\b(developer|engineer|analyst|india|bengaluru)\b/gi, ""))
      );
      if (bioLine) summary = bioLine;
    }
  }

  const loc = extractLocation(lines);
  const experiences = parseExperiences(sections.experience);
  const education = parseEducation([...sections.education, ...strayEdu]);
  const projects = parseProjects(sections.projects);
  const certifications = parseCertifications(sections.certifications);

  const expCalc = calculateVerifiedExperience(
    experiences.map((e) => ({
      startDate: e.startDate,
      endDate: e.endDate,
      isCurrent: e.isCurrent,
      isInternship: e.isInternship,
      verified: true,
    }))
  );
  const totalExperienceYears = expCalc.verifiedProfessionalYears;
  const hasNonInternshipExp = experiences.some((e) => !e.isInternship);

  const confidenceNotes: ResumeExtractionResult["confidenceNotes"] = [
    {
      fieldPath: "profile",
      confidence: 0.85,
      evidenceSnippet:
        "Extracted name, role headline, summary/objective, location, links, skills, experience, education, and projects. Review before saving.",
      requiresConfirmation: true,
    },
  ];

  const summaryYearsMatch = summary.match(/(\d+(?:\.\d+)?)\s*\+?\s*years?/i);
  if (summaryYearsMatch) {
    const claimedYears = Number(summaryYearsMatch[1]);
    if (Math.abs(claimedYears - totalExperienceYears) >= 1) {
      confidenceNotes.push({
        fieldPath: "totalExperienceYears",
        confidence: 0.5,
        evidenceSnippet: `Summary states ${claimedYears}+ years, while listed employment intervals total ${totalExperienceYears} years. Please review.`,
        requiresConfirmation: true,
      });
    }
  }
  if (expCalc.invalidOrMissingDatesCount > 0) {
    confidenceNotes.push({
      fieldPath: "experiences",
      confidence: 0.5,
      evidenceSnippet: `${expCalc.invalidOrMissingDatesCount} experience entry had missing or unparseable dates and requires manual confirmation.`,
      requiresConfirmation: true,
    });
  }

  const linkCorpus = `${rawText}\n${extraLinks.join("\n")}`;
  const githubRaw = linkCorpus.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_-]+/i)?.[0];
  const linkedinRaw = linkCorpus.match(
    /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+/i
  )?.[0];
  const portfolioRaw = extraLinks.find(
    (u) => /^https?:\/\//i.test(u) && !/github\.com|linkedin\.com|mailto:/i.test(u)
  );

  const normalizeUrl = (u?: string) =>
    u ? (/^https?:\/\//i.test(u) ? u : `https://${u}`) : undefined;

  return {
    fullName,
    headline,
    summary: summary || undefined,
    currentCity: loc.city,
    currentCountry: loc.country,
    totalExperienceYears,
    isFresher: !hasNonInternshipExp,
    skills,
    experiences,
    education,
    projects,
    certifications,
    links: {
      githubUrl: normalizeUrl(githubRaw),
      linkedinUrl: normalizeUrl(linkedinRaw),
      portfolioUrl: portfolioRaw,
    },
    confidenceNotes,
  };
}
