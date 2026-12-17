import { describe, expect, it } from "vitest";
import {
  computeApprovalPayloadHash,
  evaluateJobMatch,
  normalizeSkillName,
  validateTailorProposal,
  VerifiedProfileSnapshot,
} from "../index";

const sampleFresherProfile: VerifiedProfileSnapshot = {
  fullName: "Aarav Sharma",
  headline: "Computer Science Graduate | TypeScript & React Developer",
  summary: "Built full-stack TypeScript web apps and REST APIs during internship and capstone projects.",
  currentCountry: "IN",
  currentCity: "Bengaluru",
  targetCountries: ["IN"],
  targetLocations: ["Bengaluru", "Remote"],
  targetRoles: ["Junior Software Engineer", "Full Stack Developer"],
  preferredWorkModes: ["REMOTE", "HYBRID"],
  preferredEmploymentTypes: ["FULL_TIME", "INTERNSHIP"],
  totalExperienceYears: 0.5,
  isFresher: true,
  salaryCurrency: "INR",
  excludedSkills: ["PHP"],
  excludedCompanies: ["BlockedCorp"],
  workAuthorizationCountries: ["IN"],
  skills: [
    { name: "TypeScript", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-1"] },
    { name: "ReactJS", verified: true, provenance: "RESUME_EXTRACTED", evidenceIds: ["ev-2"] },
    { name: "PostgreSQL", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-3"] },
  ],
  experiences: [
    {
      employer: "FinTech Labs",
      title: "Software Engineering Intern",
      startDate: "2026-01",
      endDate: "2026-06",
      isCurrent: false,
      isInternship: true,
      bullets: ["Built React dashboard components and cut API response time by 25%."],
      evidenceIds: ["ev-2"],
      verified: true,
      provenance: "RESUME_EXTRACTED",
    },
  ],
  education: [
    {
      institution: "BMS College of Engineering",
      qualification: "B.E. Computer Science",
      dates: "2022 - 2026",
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  projects: [
    {
      name: "TaskFlow",
      description: "Collaborative kanban board using Next.js and Prisma.",
      technologies: ["Next.js", "Prisma", "Node.js"],
      evidenceIds: ["ev-4"],
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  certifications: [],
};

describe("contracts domain logic", () => {
  it("normalizes common skill aliases deterministically", () => {
    expect(normalizeSkillName("ReactJS")).toBe("react");
    expect(normalizeSkillName("ts")).toBe("typescript");
    expect(normalizeSkillName("Postgres")).toBe("postgresql");
  });

  it("evaluates fresher job match with hard constraints separated from weighted score", () => {
    const result = evaluateJobMatch(sampleFresherProfile, {
      id: "job-1",
      title: "Junior Full Stack Engineer",
      company: "Acme India",
      description: "Build web apps with TypeScript, React, Node.js, and Docker.",
      requiredSkills: ["TypeScript", "React", "Docker"],
      preferredSkills: ["PostgreSQL", "GraphQL"],
      responsibilities: ["Build React dashboard components and APIs"],
      experienceMinYears: 0,
      experienceMaxYears: 2,
      countryCode: "IN",
      city: "Bengaluru",
      workMode: "HYBRID",
      employmentType: "FULL_TIME",
    });

    expect(result.disclaimer).toContain("not a hiring probability");
    expect(result.hardConstraints.failed).toHaveLength(0);
    expect(result.matchedRequiredSkills).toEqual(["TypeScript", "React"]);
    expect(result.missingRequiredSkills).toEqual(["Docker"]);
    expect(result.overallScore).toBeGreaterThan(65);
  });

  it("rejects unverified skills and invented metrics in tailor proposals", () => {
    const validation = validateTailorProposal(sampleFresherProfile, {
      tailoredSummary: "Engineered distributed systems achieving 99.99% uptime.",
      emphasizedKeywords: ["TypeScript", "Kubernetes"],
      experienceEdits: [
        {
          employer: "FinTech Labs",
          title: "Software Engineering Intern",
          originalBullets: ["Built React dashboard components and cut API response time by 25%."],
          proposedBullets: ["Built React dashboard components and increased revenue by 40%."],
          evidenceBasis: "ev-2",
        },
        {
          employer: "FakeCorp",
          title: "Staff Engineer",
          originalBullets: [],
          proposedBullets: ["Led 50 engineers."],
          evidenceBasis: "none",
        },
      ],
      omittedSections: [],
    });

    expect(validation.valid).toBe(false);
    expect(validation.approvedProposal.emphasizedKeywords).toEqual(["TypeScript"]);
    expect(validation.rejectedClaims.length).toBeGreaterThanOrEqual(3);
    expect(validation.approvedProposal.experienceEdits).toHaveLength(1);
    expect(validation.approvedProposal.experienceEdits[0].proposedBullets[0]).toContain("25%");
  });

  it("produces deterministic approval payload hashes and invalidates on any change", () => {
    const base = {
      userId: "u1",
      jobId: "j1",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
      resumeVersionId: "rv1",
      coverLetter: "Hello team",
      answers: [
        { question: "Work auth?", answer: "Yes" },
        { question: "Notice period?", answer: "Immediate" },
      ],
    };
    const hash1 = computeApprovalPayloadHash(base);
    const hash2 = computeApprovalPayloadHash({
      ...base,
      answers: [...base.answers].reverse(),
    });
    const hashChanged = computeApprovalPayloadHash({
      ...base,
      resumeVersionId: "rv2",
    });

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hashChanged);
  });
});
