import { z } from "zod";
import { VerifiedProfileSnapshot } from "./schemas";
import { normalizeSkillName } from "./skills";

export const SKILL_TAXONOMY_VERSION = "2026-12-09.1";

export type SkillCategory =
  | "PROGRAMMING_LANGUAGE"
  | "FRAMEWORK"
  | "WEB_TECHNOLOGY"
  | "DATABASE"
  | "CACHING"
  | "TOOLS_PLATFORMS"
  | "MESSAGING"
  | "CORE_CONCEPT";

export const RequirementClassEnum = z.enum([
  "MUST_HAVE",
  "PREFERRED",
  "RESPONSIBILITY",
  "QUALIFICATION",
  "CONSTRAINT",
]);
export type RequirementClass = z.infer<typeof RequirementClassEnum>;

export const EvidenceStrengthEnum = z.enum([
  "STRONG",
  "MODERATE",
  "SUGGESTED",
  "MISSING",
  "CONFLICTING",
]);
export type EvidenceStrength = z.infer<typeof EvidenceStrengthEnum>;

export const JDRequirementSchema = z.object({
  id: z.string(),
  classification: RequirementClassEnum,
  term: z.string(),
  normalizedTerm: z.string(),
  category: z.string().optional(),
  sourceText: z.string(),
  negated: z.boolean().default(false),
});
export type JDRequirement = z.infer<typeof JDRequirementSchema>;

export const VerificationStatusEnum = z.enum([
  "VERIFIED",
  "PARTIALLY_SUPPORTED",
  "NEEDS_CONFIRMATION",
  "MISSING",
]);
export type VerificationStatus = z.infer<typeof VerificationStatusEnum>;

export const CandidateEvidenceItemSchema = z.object({
  requirementId: z.string(),
  term: z.string(),
  normalizedTerm: z.string(),
  strength: EvidenceStrengthEnum,
  verificationStatus: VerificationStatusEnum.default("MISSING"),
  evidenceSource: z.string().optional(),
  evidenceIds: z.array(z.string()),
  evidenceSnippets: z.array(z.string()),
  relevanceScore: z.number().min(0).max(100),
  scoreBreakdown: z.object({
    lexical: z.number(),
    semantic: z.number(),
    evidence: z.number(),
    context: z.number(),
    recency: z.number(),
  }),
});
export type CandidateEvidenceItem = z.infer<typeof CandidateEvidenceItemSchema>;

export const JDAnalysisResultSchema = z.object({
  taxonomyVersion: z.string(),
  jobTitle: z.string(),
  company: z.string(),
  requirements: z.array(JDRequirementSchema),
  mustHaveSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  keywords: z.array(z.string()),
  responsibilities: z.array(z.string()),
  qualifications: z.array(z.string()),
  constraints: z.array(z.string()),
});
export type JDAnalysisResult = z.infer<typeof JDAnalysisResultSchema>;

export const EditProposalSchema = z.object({
  proposalId: z.string(),
  sectionId: z.string(),
  sectionType: z.enum([
    "SUMMARY",
    "SKILLS",
    "EXPERIENCE",
    "PROJECTS",
    "EDUCATION",
    "CERTIFICATIONS",
    "OTHER",
  ]),
  paragraphId: z.string(),
  subheading: z.string().optional(),
  originalText: z.string(),
  suggestedText: z.string(),
  userEditedText: z.string().optional(),
  editType: z.enum([
    "SUMMARY_ENHANCEMENT",
    "SKILL_PLACEMENT",
    "BULLET_REFINEMENT",
    "PROJECT_HIGHLIGHT",
  ]),
  jdRequirementIds: z.array(z.string()),
  evidenceIds: z.array(z.string()),
  verificationStatus: z.enum(["VERIFIED", "PARTIALLY_SUPPORTED", "NEEDS_CONFIRMATION"]).optional(),
  evidenceSource: z.string().optional(),
  originalEvidenceText: z.string().optional(),
  destinationSection: z.string().optional(),
  explanation: z.string(),
  confidence: z.number().min(0).max(1),
  riskLevel: z.enum(["LOW", "MEDIUM", "HIGH"]),
  approvalStatus: z.enum(["PENDING", "ACCEPTED", "REJECTED", "EDITED"]).default("PENDING"),
});
export type EditProposal = z.infer<typeof EditProposalSchema>;

interface TaxonomyEntry {
  canonical: string;
  displayName: string;
  category: SkillCategory;
  aliases: string[];
  relatedButDistinct: string[];
}

const TAXONOMY: TaxonomyEntry[] = [
  { canonical: "java", displayName: "Java", category: "PROGRAMMING_LANGUAGE", aliases: ["java", "core java", "java 8", "java 11", "java 17", "java 21"], relatedButDistinct: ["javascript", "kotlin"] },
  { canonical: "javascript", displayName: "JavaScript", category: "PROGRAMMING_LANGUAGE", aliases: ["javascript", "js", "es6", "javascript (es6+)"], relatedButDistinct: ["java", "typescript"] },
  { canonical: "typescript", displayName: "TypeScript", category: "PROGRAMMING_LANGUAGE", aliases: ["typescript", "ts"], relatedButDistinct: ["javascript"] },
  { canonical: "python", displayName: "Python", category: "PROGRAMMING_LANGUAGE", aliases: ["python", "py"], relatedButDistinct: [] },
  { canonical: "sql", displayName: "SQL", category: "PROGRAMMING_LANGUAGE", aliases: ["sql"], relatedButDistinct: ["postgresql", "mysql"] },
  { canonical: "spring boot", displayName: "Spring Boot", category: "FRAMEWORK", aliases: ["spring boot", "springboot", "spring-boot"], relatedButDistinct: ["spring framework"] },
  { canonical: "spring security", displayName: "Spring Security", category: "FRAMEWORK", aliases: ["spring security"], relatedButDistinct: ["spring boot"] },
  { canonical: "spring mvc", displayName: "Spring MVC", category: "FRAMEWORK", aliases: ["spring mvc"], relatedButDistinct: ["spring boot"] },
  { canonical: "spring framework", displayName: "Spring Framework", category: "FRAMEWORK", aliases: ["spring framework", "spring"], relatedButDistinct: ["spring boot"] },
  { canonical: "hibernate", displayName: "Hibernate", category: "FRAMEWORK", aliases: ["hibernate", "jpa", "spring data jpa"], relatedButDistinct: ["spring boot"] },
  { canonical: "react", displayName: "React", category: "FRAMEWORK", aliases: ["react", "reactjs", "react.js"], relatedButDistinct: ["next.js"] },
  { canonical: "next.js", displayName: "Next.js", category: "FRAMEWORK", aliases: ["next.js", "nextjs"], relatedButDistinct: ["react"] },
  { canonical: "node.js", displayName: "Node.js", category: "FRAMEWORK", aliases: ["node.js", "nodejs", "node"], relatedButDistinct: ["express.js", "nest.js"] },
  { canonical: "nest.js", displayName: "NestJS", category: "FRAMEWORK", aliases: ["nestjs", "nest.js"], relatedButDistinct: ["node.js", "express.js"] },
  { canonical: "express.js", displayName: "Express.js", category: "FRAMEWORK", aliases: ["express", "express.js", "expressjs"], relatedButDistinct: ["node.js", "nest.js"] },
  { canonical: "postgresql", displayName: "PostgreSQL", category: "DATABASE", aliases: ["postgresql", "postgres", "pg"], relatedButDistinct: ["sql", "mysql"] },
  { canonical: "mysql", displayName: "MySQL", category: "DATABASE", aliases: ["mysql"], relatedButDistinct: ["sql", "postgresql"] },
  { canonical: "oracle", displayName: "Oracle", category: "DATABASE", aliases: ["oracle", "oracle db"], relatedButDistinct: ["sql"] },
  { canonical: "mongodb", displayName: "MongoDB", category: "DATABASE", aliases: ["mongodb", "mongo"], relatedButDistinct: [] },
  { canonical: "redis", displayName: "Redis", category: "CACHING", aliases: ["redis"], relatedButDistinct: [] },
  { canonical: "kafka", displayName: "Kafka", category: "MESSAGING", aliases: ["kafka", "apache kafka"], relatedButDistinct: ["kafka streams", "kafka connect"] },
  { canonical: "docker", displayName: "Docker", category: "TOOLS_PLATFORMS", aliases: ["docker", "containers"], relatedButDistinct: ["kubernetes"] },
  { canonical: "kubernetes", displayName: "Kubernetes", category: "TOOLS_PLATFORMS", aliases: ["kubernetes", "k8s"], relatedButDistinct: ["docker"] },
  { canonical: "git", displayName: "Git", category: "TOOLS_PLATFORMS", aliases: ["git", "github"], relatedButDistinct: [] },
  { canonical: "maven", displayName: "Maven", category: "TOOLS_PLATFORMS", aliases: ["maven"], relatedButDistinct: ["gradle"] },
  { canonical: "gradle", displayName: "Gradle", category: "TOOLS_PLATFORMS", aliases: ["gradle"], relatedButDistinct: ["maven"] },
  { canonical: "linux", displayName: "Linux", category: "TOOLS_PLATFORMS", aliases: ["linux", "unix"], relatedButDistinct: [] },
  { canonical: "ci-cd", displayName: "CI/CD", category: "TOOLS_PLATFORMS", aliases: ["ci/cd", "ci-cd", "github actions"], relatedButDistinct: [] },
  { canonical: "amazon web services", displayName: "AWS", category: "TOOLS_PLATFORMS", aliases: ["aws", "amazon web services"], relatedButDistinct: [] },
  { canonical: "rest apis", displayName: "REST APIs", category: "WEB_TECHNOLOGY", aliases: ["rest", "rest api", "rest apis", "restful apis"], relatedButDistinct: ["graphql"] },
  { canonical: "servlets", displayName: "Servlets", category: "WEB_TECHNOLOGY", aliases: ["servlets", "servlet"], relatedButDistinct: ["jsp"] },
  { canonical: "jsp", displayName: "JSP", category: "WEB_TECHNOLOGY", aliases: ["jsp", "javaserver pages"], relatedButDistinct: ["servlets"] },
  { canonical: "microservices", displayName: "Microservices", category: "CORE_CONCEPT", aliases: ["microservices", "microservice architecture"], relatedButDistinct: [] },
  { canonical: "graphql", displayName: "GraphQL", category: "WEB_TECHNOLOGY", aliases: ["graphql"], relatedButDistinct: ["rest apis"] },
  { canonical: "prisma", displayName: "Prisma", category: "FRAMEWORK", aliases: ["prisma"], relatedButDistinct: ["postgresql"] },
  { canonical: "tailwindcss", displayName: "Tailwind CSS", category: "FRAMEWORK", aliases: ["tailwind", "tailwind css", "tailwindcss"], relatedButDistinct: ["css"] },
  { canonical: "html", displayName: "HTML", category: "PROGRAMMING_LANGUAGE", aliases: ["html", "html5"], relatedButDistinct: [] },
  { canonical: "css", displayName: "CSS", category: "PROGRAMMING_LANGUAGE", aliases: ["css", "css3"], relatedButDistinct: ["tailwindcss"] },
];

export function formatSkillDisplayName(raw: string): string {
  const norm = normalizeSkillName(raw);
  const found = TAXONOMY.find((t) => t.canonical === norm || t.aliases.includes(norm));
  return found ? found.displayName : raw.trim();
}

export function categorizeSkill(skillName: string): SkillCategory {
  const norm = normalizeSkillName(skillName);
  const entry = TAXONOMY.find(
    (t) => t.canonical === norm || t.aliases.includes(norm)
  );
  return entry?.category ?? "CORE_CONCEPT";
}

export function tokenizeAndLemmatize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.+#/-]+/g, " ")
    .split(/\s+/)
    .map((tok) =>
      tok
        .replace(/(?:ing|ed|es|s)$/i, (m) => (tok.length > 4 ? "" : m))
        .trim()
    )
    .filter((t) => t.length >= 2);
}

export function extractNgrams(tokens: string[], maxN = 3): string[] {
  const ngrams: string[] = [];
  for (let n = 1; n <= maxN; n++) {
    for (let i = 0; i <= tokens.length - n; i++) {
      ngrams.push(tokens.slice(i, i + n).join(" "));
    }
  }
  return ngrams;
}

export function cosineSimilarity(aText: string, bText: string): number {
  const aTokens = extractNgrams(tokenizeAndLemmatize(aText), 2);
  const bTokens = extractNgrams(tokenizeAndLemmatize(bText), 2);
  if (aTokens.length === 0 || bTokens.length === 0) return 0;

  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const t of aTokens) freqA.set(t, (freqA.get(t) ?? 0) + 1);
  for (const t of bTokens) freqB.set(t, (freqB.get(t) ?? 0) + 1);

  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of freqA) {
    magA += v * v;
    const bv = freqB.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of freqB.values()) magB += v * v;

  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function computeBM25Score(queryTerms: string[], docText: string): number {
  const docTokens = tokenizeAndLemmatize(docText);
  if (docTokens.length === 0 || queryTerms.length === 0) return 0;
  const k1 = 1.5;
  const b = 0.75;
  const avgDl = 80;
  const dl = docTokens.length;

  const tfMap = new Map<string, number>();
  for (const t of docTokens) tfMap.set(t, (tfMap.get(t) ?? 0) + 1);

  let score = 0;
  for (const q of queryTerms) {
    const tf = tfMap.get(q) ?? 0;
    if (tf === 0) continue;
    const idf = 1.2;
    score += (idf * (tf * (k1 + 1))) / (tf + k1 * (1 - b + (b * dl) / avgDl));
  }
  return Math.min(1, score / Math.max(1, queryTerms.length));
}

function isNegatedInContext(sentence: string, term: string): boolean {
  const idx = sentence.toLowerCase().indexOf(term.toLowerCase());
  if (idx === -1) return false;
  const prefix = sentence.slice(Math.max(0, idx - 40), idx).toLowerCase();
  return /\b(not required|no need|without|avoid|excluded|except)\b/.test(prefix);
}

export function analyzeJobDescription(input: {
  title: string;
  company: string;
  description: string;
  requiredSkills?: string[];
  preferredSkills?: string[];
}): JDAnalysisResult {
  const sentences = input.description
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const requirements: JDRequirement[] = [];
  const seenTerms = new Set<string>();
  let reqCounter = 1;

  const pushReq = (
    classification: RequirementClass,
    term: string,
    sourceText: string,
    category?: string
  ) => {
    const norm = normalizeSkillName(term);
    const key = `${classification}:${norm}`;
    if (seenTerms.has(key)) return;
    seenTerms.add(key);
    if (norm === "java" && !/\bjava\b/i.test(sourceText)) return;
    requirements.push({
      id: `req-${reqCounter++}`,
      classification,
      term: formatSkillDisplayName(term),
      normalizedTerm: norm,
      category: category ?? categorizeSkill(term),
      sourceText,
      negated: isNegatedInContext(sourceText, term),
    });
  };

  for (const s of input.requiredSkills ?? []) {
    pushReq("MUST_HAVE", s, `Explicit required skill: ${s}`);
  }
  for (const s of input.preferredSkills ?? []) {
    pushReq("PREFERRED", s, `Explicit preferred skill: ${s}`);
  }

  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    const isPref = /\b(preferred|nice to have|bonus|plus|good to have)\b/.test(lower);
    const isQual = /\b(bachelor|master|b\.?tech|b\.?e|degree|diploma|certification)\b/.test(lower);
    const isConstraint = /\b(years?\s+of\s+experience|work\s+authorization|relocate|on-?site|eligible)\b/.test(lower);

    for (const entry of TAXONOMY) {
      for (const alias of entry.aliases) {
        const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        if (re.test(sentence)) {
          const cls: RequirementClass = isPref ? "PREFERRED" : "MUST_HAVE";
          pushReq(cls, entry.displayName, sentence, entry.category);
          break;
        }
      }
    }

    if (isQual) pushReq("QUALIFICATION", sentence.slice(0, 80), sentence, "QUALIFICATION");
    if (isConstraint) pushReq("CONSTRAINT", sentence.slice(0, 80), sentence, "CONSTRAINT");
    if (!isQual && !isConstraint && sentence.length > 25 && sentence.length < 200) {
      if (/\b(build|design|develop|implement|maintain|architect|lead|optimize|write)\b/i.test(sentence)) {
        pushReq("RESPONSIBILITY", sentence, sentence, "RESPONSIBILITY");
      }
    }
  }

  const activeReqs = requirements.filter((r) => !r.negated);

  return {
    taxonomyVersion: SKILL_TAXONOMY_VERSION,
    jobTitle: input.title,
    company: input.company,
    requirements: activeReqs,
    mustHaveSkills: activeReqs
      .filter((r) => r.classification === "MUST_HAVE")
      .map((r) => r.term),
    preferredSkills: activeReqs
      .filter((r) => r.classification === "PREFERRED")
      .map((r) => r.term),
    keywords: Array.from(
      new Set(
        activeReqs
          .filter((r) => r.classification === "MUST_HAVE" || r.classification === "PREFERRED")
          .map((r) => r.term)
      )
    ),
    responsibilities: activeReqs
      .filter((r) => r.classification === "RESPONSIBILITY")
      .map((r) => r.term),
    qualifications: activeReqs
      .filter((r) => r.classification === "QUALIFICATION")
      .map((r) => r.term),
    constraints: activeReqs
      .filter((r) => r.classification === "CONSTRAINT")
      .map((r) => r.term),
  };
}

/**
 * Maps JD requirements to verified candidate evidence with strict non-conflation and
 * computes: 35% Lexical + 30% Semantic + 20% Evidence + 10% Context + 5% Recency.
 */
export function mapCandidateEvidence(
  profile: VerifiedProfileSnapshot,
  jd: JDAnalysisResult
): CandidateEvidenceItem[] {
  const workText = profile.experiences
    .map((e) => `${e.title} ${e.employer} ${e.bullets.join(" ")}`)
    .join(" ");
  const projectText = profile.projects
    .map((p) => `${p.name} ${p.description} ${p.technologies.join(" ")}`)
    .join(" ");
  const verifiedSkillNames = profile.skills
    .filter((s) => s.verified)
    .map((s) => normalizeSkillName(s.name));
  const fullCorpus = `${profile.headline ?? ""} ${profile.summary ?? ""} ${workText} ${projectText} ${verifiedSkillNames.join(" ")}`;

  const skillReqs = jd.requirements.filter(
    (r) => r.classification === "MUST_HAVE" || r.classification === "PREFERRED"
  );

  return skillReqs.map((req) => {
    const norm = req.normalizedTerm;
    const escapedNorm = norm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const exactRegex = new RegExp(`(?:^|[^a-z0-9+#.])${escapedNorm}(?:$|[^a-z0-9+#.])`, "i");

    const inWork = profile.experiences.filter(
      (e) => e.verified && exactRegex.test(`${e.title} ${e.bullets.join(" ")}`)
    );
    const inProjects = profile.projects.filter(
      (p) => p.verified && exactRegex.test(`${p.name} ${p.description} ${p.technologies.join(" ")}`)
    );
    const inVerifiedSkills = profile.skills.filter(
      (s) => s.verified && normalizeSkillName(s.name) === norm
    );
    const inUnverifiedSkills = profile.skills.filter(
      (s) => !s.verified && normalizeSkillName(s.name) === norm
    );

    const evidenceIds: string[] = [];
    const evidenceSnippets: string[] = [];
    let strength: EvidenceStrength = "MISSING";
    let verificationStatus: "VERIFIED" | "PARTIALLY_SUPPORTED" | "NEEDS_CONFIRMATION" | "MISSING" =
      "MISSING";
    let evidenceSource = "None";

    const inExcluded = profile.excludedSkills.some((s) => normalizeSkillName(s) === norm);

    if (inExcluded && (inWork.length > 0 || inVerifiedSkills.length > 0 || inProjects.length > 0 || inUnverifiedSkills.length > 0)) {
      strength = "CONFLICTING";
      verificationStatus = "NEEDS_CONFIRMATION";
      evidenceSource = "Conflicting Profile Exclusion vs. Resume Evidence";
      evidenceIds.push(`conflict:${norm}`);
      evidenceSnippets.push(
        `${req.term} appears in candidate data but is marked in excludedSkills; resolve conflict before insertion.`
      );
    } else if (inWork.length > 0) {
      strength = "STRONG";
      verificationStatus = "VERIFIED";
      evidenceSource = "Experience";
      for (const w of inWork) {
        evidenceIds.push(...(w.evidenceIds.length ? w.evidenceIds : [`exp:${w.employer}`]));
        evidenceSnippets.push(`Experience: ${w.title} at ${w.employer}`);
      }
    } else if (inVerifiedSkills.length > 0) {
      strength = inProjects.length > 0 ? "STRONG" : "MODERATE";
      verificationStatus = "VERIFIED";
      evidenceSource = inProjects.length > 0 ? "Verified Skills & Projects" : "Verified Skills";
      for (const s of inVerifiedSkills) {
        evidenceIds.push(...(s.evidenceIds.length ? s.evidenceIds : [`skill:${s.name}`]));
        evidenceSnippets.push(`Verified Skill: ${s.name}`);
      }
      for (const p of inProjects) {
        evidenceIds.push(...(p.evidenceIds.length ? p.evidenceIds : [`proj:${p.name}`]));
        evidenceSnippets.push(`Project: ${p.name}`);
      }
    } else if (inProjects.length > 0) {
      strength = "MODERATE";
      verificationStatus = "PARTIALLY_SUPPORTED";
      evidenceSource = "Projects";
      for (const p of inProjects) {
        evidenceIds.push(...(p.evidenceIds.length ? p.evidenceIds : [`proj:${p.name}`]));
        evidenceSnippets.push(`Project (confirm for professional skills): ${p.name}`);
      }
    } else if (inUnverifiedSkills.length > 0 || exactRegex.test(fullCorpus)) {
      strength = "SUGGESTED";
      verificationStatus = "NEEDS_CONFIRMATION";
      evidenceSource = "Unconfirmed Extraction / Context";
      evidenceIds.push(`unconfirmed:${norm}`);
      evidenceSnippets.push(`Unconfirmed mention of ${req.term}; requires explicit candidate confirmation.`);
    }

    const lexical =
      strength === "MISSING" || strength === "CONFLICTING"
        ? 0
        : Math.round(computeBM25Score(tokenizeAndLemmatize(req.sourceText), fullCorpus) * 100);
    const semantic =
      strength === "MISSING" || strength === "CONFLICTING"
        ? 0
        : Math.round(cosineSimilarity(req.sourceText, fullCorpus) * 100);
    const evidenceScore =
      strength === "STRONG"
        ? 100
        : strength === "MODERATE"
          ? 70
          : strength === "SUGGESTED"
            ? 35
            : 0;
    const context = inWork.length > 0 ? 100 : inProjects.length > 0 ? 85 : inVerifiedSkills.length > 0 ? 50 : 0;
    const recency = inWork.some((w) => w.isCurrent) ? 100 : inWork.length > 0 ? 80 : inProjects.length > 0 ? 75 : 40;

    const relevanceScore = Math.round(
      0.35 * lexical + 0.3 * semantic + 0.2 * evidenceScore + 0.1 * context + 0.05 * recency
    );

    return {
      requirementId: req.id,
      term: formatSkillDisplayName(req.term),
      normalizedTerm: norm,
      strength,
      verificationStatus,
      evidenceSource,
      evidenceIds: Array.from(new Set(evidenceIds)),
      evidenceSnippets: Array.from(new Set(evidenceSnippets)),
      relevanceScore,
      scoreBreakdown: {
        lexical,
        semantic,
        evidence: evidenceScore,
        context,
        recency,
      },
    };
  });
}
