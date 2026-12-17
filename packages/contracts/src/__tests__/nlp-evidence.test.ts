import { describe, expect, it } from "vitest";
import {
  analyzeJobDescription,
  categorizeSkill,
  mapCandidateEvidence,
  VerifiedProfileSnapshot,
} from "../index";

const candidate: VerifiedProfileSnapshot = {
  fullName: "Rohan Verma",
  headline: "Java Developer",
  summary: "Java developer experienced in Spring Boot, MySQL, and REST APIs.",
  currentCountry: "IN",
  currentCity: "Bengaluru",
  targetCountries: ["IN"],
  targetLocations: ["Bengaluru"],
  targetRoles: ["Java Developer"],
  preferredWorkModes: ["HYBRID"],
  preferredEmploymentTypes: ["FULL_TIME"],
  totalExperienceYears: 2,
  isFresher: false,
  salaryCurrency: "INR",
  excludedSkills: [],
  excludedCompanies: [],
  workAuthorizationCountries: ["IN"],
  skills: [
    { name: "Java", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-1"] },
    { name: "MySQL", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-2"] },
  ],
  experiences: [
    {
      employer: "PayGrid",
      title: "Backend Engineer",
      startDate: "2024-06",
      endDate: null,
      isCurrent: true,
      isInternship: false,
      bullets: ["Built Spring Boot REST APIs backed by MySQL."],
      evidenceIds: ["ev-3"],
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  projects: [
    {
      name: "EventBus",
      description: "Order streaming service using Kafka and Java.",
      technologies: ["Java", "Kafka"],
      evidenceIds: ["ev-4"],
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  education: [],
  certifications: [],
};

describe("JD NLP analysis and candidate evidence mapping", () => {
  it("distinguishes Java vs JavaScript, SQL vs PostgreSQL, and classifies evidence strength", () => {
    const jd = analyzeJobDescription({
      title: "Backend Java Engineer",
      company: "Acme",
      description:
        "Must have Java, Spring Boot, REST APIs, MySQL, and Kafka. Experience with JavaScript and PostgreSQL is preferred.",
      requiredSkills: ["Java", "Spring Boot", "REST APIs", "MySQL", "Kafka"],
      preferredSkills: ["JavaScript", "PostgreSQL"],
    });

    const mapped = mapCandidateEvidence(candidate, jd);
    const byTerm = new Map(mapped.map((m) => [m.normalizedTerm, m]));

    expect(byTerm.get("java")?.strength).toBe("STRONG");
    expect(byTerm.get("spring boot")?.strength).toBe("STRONG");
    expect(byTerm.get("kafka")?.strength).toBe("MODERATE");
    expect(byTerm.get("kafka")?.verificationStatus).toBe("PARTIALLY_SUPPORTED");
    expect(byTerm.get("mysql")?.strength).toBe("MODERATE");
    expect(byTerm.get("mysql")?.verificationStatus).toBe("VERIFIED");
    // Must NEVER conflate Java -> JavaScript or MySQL -> PostgreSQL
    expect(byTerm.get("javascript")?.strength).toBe("MISSING");
    expect(byTerm.get("postgresql")?.strength).toBe("MISSING");
  });

  it("categorizes skills into appropriate taxonomy subheadings", () => {
    expect(categorizeSkill("Java")).toBe("PROGRAMMING_LANGUAGE");
    expect(categorizeSkill("Spring Boot")).toBe("FRAMEWORK");
    expect(categorizeSkill("MySQL")).toBe("DATABASE");
    expect(categorizeSkill("Redis")).toBe("CACHING");
    expect(categorizeSkill("Git")).toBe("TOOLS_PLATFORMS");
    expect(categorizeSkill("Docker")).toBe("TOOLS_PLATFORMS");
    expect(categorizeSkill("Kafka")).toBe("MESSAGING");
    expect(categorizeSkill("REST APIs")).toBe("WEB_TECHNOLOGY");
  });

  it("BazaarStack acceptance: suggests verified/project Git & Docker, keeps JS/TS/Node/PostgreSQL/Redis missing", () => {
    const javaResumeCandidate: VerifiedProfileSnapshot = {
      ...candidate,
      skills: [
        { name: "Java", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s1"] },
        { name: "Spring Boot", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s2"] },
        { name: "MySQL", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s3"] },
        { name: "Git", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s4"] },
        { name: "Docker", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s5"] },
        // Unconfirmed extracted skill must NOT be marked VERIFIED
        { name: "Redis", verified: false, provenance: "RESUME_EXTRACTED", evidenceIds: [] },
      ],
    };

    const bazaarStackJd = analyzeJobDescription({
      title: "Fullstack / Backend Engineer",
      company: "BazaarStack",
      description:
        "Required: Java, Spring Boot, JavaScript, TypeScript, Node.js, PostgreSQL, Redis, Git, Docker.",
      requiredSkills: [
        "Java",
        "Spring Boot",
        "JavaScript",
        "TypeScript",
        "Node.js",
        "PostgreSQL",
        "Redis",
        "Git",
        "Docker",
      ],
    });

    const mapped = mapCandidateEvidence(javaResumeCandidate, bazaarStackJd);
    const byTerm = new Map(mapped.map((m) => [m.normalizedTerm, m]));

    expect(byTerm.get("git")?.verificationStatus).toBe("VERIFIED");
    expect(byTerm.get("docker")?.verificationStatus).toBe("VERIFIED");
    expect(byTerm.get("git")?.term).toBe("Git");
    expect(byTerm.get("docker")?.term).toBe("Docker");

    // Unconfirmed Redis requires confirmation as SUGGESTED, not VERIFIED
    expect(byTerm.get("redis")?.strength).toBe("SUGGESTED");
    expect(byTerm.get("redis")?.verificationStatus).toBe("NEEDS_CONFIRMATION");

    // Unsupported skills remain MISSING with proper capitalization
    expect(byTerm.get("javascript")?.verificationStatus).toBe("MISSING");
    expect(byTerm.get("javascript")?.term).toBe("JavaScript");
    expect(byTerm.get("typescript")?.verificationStatus).toBe("MISSING");
    expect(byTerm.get("node.js")?.verificationStatus).toBe("MISSING");
    expect(byTerm.get("node.js")?.term).toBe("Node.js");
    expect(byTerm.get("postgresql")?.verificationStatus).toBe("MISSING");
    expect(byTerm.get("postgresql")?.term).toBe("PostgreSQL");
  });

  it("marks skills in excludedSkills that also appear in candidate profile as CONFLICTING", () => {
    const conflictingCandidate = {
      ...candidate,
      excludedSkills: ["Docker"],
      skills: [
        ...candidate.skills,
        { name: "Docker", verified: true, provenance: "USER_ENTERED" as const, evidenceIds: ["s-doc"] },
      ],
    };

    const jd = analyzeJobDescription({
      title: "Backend Engineer",
      company: "CloudCo",
      description: "Required: Java, Docker",
      requiredSkills: ["Java", "Docker"],
    });

    const mapped = mapCandidateEvidence(conflictingCandidate, jd);
    const byTerm = new Map(mapped.map((m) => [m.normalizedTerm, m]));
    expect(byTerm.get("java")?.strength).toBe("STRONG");
    expect(byTerm.get("docker")?.strength).toBe("CONFLICTING");
    expect(byTerm.get("docker")?.verificationStatus).toBe("NEEDS_CONFIRMATION");
  });
});
