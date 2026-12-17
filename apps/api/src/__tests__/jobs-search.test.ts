import { describe, expect, it, vi, beforeEach } from "vitest";
import { VerifiedProfileSnapshot } from "@repo/contracts";

const mockFindMany = vi.fn();
const mockCount = vi.fn();

vi.mock("@repo/database", () => ({
  prisma: {
    job: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
      count: (...args: unknown[]) => mockCount(...args),
    },
  },
}));

import { JobsService } from "../jobs/jobs.service";

const javaProfile: VerifiedProfileSnapshot = {
  fullName: "Aarav Sharma",
  headline: "Java Backend Developer",
  currentCountry: "IN",
  currentCity: "Bengaluru",
  targetCountries: ["IN"],
  targetLocations: ["Bengaluru", "Hyderabad"],
  targetRoles: ["Java Backend Developer"],
  primaryTargetRole: "Java Backend Developer",
  acceptedAlternativeRoles: ["Backend Developer"],
  roleFamily: "JAVA_BACKEND",
  seniorityLevel: "JUNIOR",
  preferredWorkModes: ["HYBRID", "REMOTE"],
  preferredEmploymentTypes: ["FULL_TIME"],
  totalExperienceYears: 2,
  isFresher: false,
  salaryCurrency: "INR",
  excludedSkills: [],
  excludedCompanies: [],
  workAuthorizationCountries: ["IN"],
  skills: [
    { name: "Java", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
    { name: "Spring Boot", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
    { name: "MySQL", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
    { name: "REST APIs", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
    { name: "Git", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
  ],
  experiences: [
    {
      employer: "FinServe",
      title: "Java Developer",
      startDate: "2024-01",
      endDate: "2025-12",
      isCurrent: false,
      isInternship: false,
      bullets: [],
      evidenceIds: [],
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  education: [],
  projects: [],
  certifications: [],
};

describe("JobsService persona matching & pagination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("evaluates eligibility and sorts before pagination so totals and pages are accurate", async () => {
    mockFindMany.mockResolvedValue([
      {
        id: "j-ineligible-mech",
        title: "Mechanical CAD Engineer",
        company: "AutoCorp",
        description: "SolidWorks",
        responsibilities: [],
        experienceMinYears: 0,
        experienceMaxYears: 2,
        countryCode: "IN",
        city: "Bengaluru",
        workMode: "ONSITE",
        employmentType: "FULL_TIME",
        remoteEligibleCountries: [],
        educationRequirements: [],
        isAvailable: true,
        postedAt: new Date("2026-12-15"),
        discoveredAt: new Date("2026-12-15"),
        sources: [{ sourceName: "indianapi", sourceUrl: "https://example.com/1" }],
        skills: [{ skillName: "SolidWorks", requirementType: "REQUIRED" }],
        matchResults: [],
        savedBy: [],
      },
      {
        id: "j-eligible-1",
        title: "Java Backend Developer",
        company: "FinTech India",
        description: "Java and Spring Boot",
        responsibilities: [],
        experienceMinYears: 1,
        experienceMaxYears: 3,
        countryCode: "IN",
        city: "Bengaluru",
        workMode: "HYBRID",
        employmentType: "FULL_TIME",
        remoteEligibleCountries: [],
        educationRequirements: [],
        isAvailable: true,
        postedAt: new Date("2026-12-14"),
        discoveredAt: new Date("2026-12-14"),
        sources: [{ sourceName: "indianapi", sourceUrl: "https://example.com/2" }],
        skills: [
          { skillName: "Java", requirementType: "REQUIRED" },
          { skillName: "Spring Boot", requirementType: "REQUIRED" },
          { skillName: "MySQL", requirementType: "REQUIRED" },
          { skillName: "REST APIs", requirementType: "REQUIRED" },
        ],
        matchResults: [],
        savedBy: [],
      },
      {
        id: "j-explore-2skills",
        title: "Backend Developer",
        company: "PayIndia",
        description: "Java and Spring Boot APIs",
        responsibilities: [],
        experienceMinYears: 1,
        experienceMaxYears: 4,
        countryCode: "IN",
        city: "Hyderabad",
        workMode: "REMOTE",
        employmentType: "FULL_TIME",
        remoteEligibleCountries: [],
        educationRequirements: [],
        isAvailable: true,
        postedAt: new Date("2026-12-13"),
        discoveredAt: new Date("2026-12-13"),
        sources: [{ sourceName: "indianapi", sourceUrl: "https://example.com/3" }],
        skills: [
          { skillName: "Java", requirementType: "REQUIRED" },
          { skillName: "Spring Boot", requirementType: "REQUIRED" },
        ],
        matchResults: [],
        savedBy: [],
      },
      {
        id: "j-eligible-2",
        title: "Java Backend Engineer",
        company: "CloudPay",
        description: "Java, Spring Boot, MySQL, Git",
        responsibilities: [],
        experienceMinYears: 1,
        experienceMaxYears: 4,
        countryCode: "IN",
        city: "Pune",
        workMode: "REMOTE",
        employmentType: "FULL_TIME",
        remoteEligibleCountries: [],
        educationRequirements: [],
        isAvailable: true,
        postedAt: new Date("2026-12-12"),
        discoveredAt: new Date("2026-12-12"),
        sources: [{ sourceName: "indianapi", sourceUrl: "https://example.com/4" }],
        skills: [
          { skillName: "Java", requirementType: "REQUIRED" },
          { skillName: "Spring Boot", requirementType: "REQUIRED" },
          { skillName: "MySQL", requirementType: "REQUIRED" },
          { skillName: "Git", requirementType: "REQUIRED" },
        ],
        matchResults: [],
        savedBy: [],
      },
    ]);

    const mockProfiles = {
      toVerifiedSnapshot: vi.fn().mockResolvedValue({
        snapshot: javaProfile,
        activeProfileVersionId: "pv-1",
      }),
    } as any;

    const service = new JobsService(mockProfiles);
    const rec = await service.getRecommendedJobs("user-1", 1, 1);

    // All 3 eligible Java/Backend jobs appear in unified Recommended (no 4-skill floor)
    expect(rec.total).toBe(3);
    expect(rec.items).toHaveLength(1);
    expect(rec.items[0].id).toBe("j-eligible-1");
    expect((rec.items[0] as any).liveMatch.eligibilityDecision).toBe("ELIGIBLE");
    expect((rec.items[0] as any).liveMatch.matchedDistinctSkillCount).toBe(4);
    expect((rec.items[0] as any).liveMatch.matchTier).toBe("STRONG_MATCH");

    // Full page includes the 2-skill Backend Developer job and excludes Mechanical CAD Engineer
    const allRec = await service.getRecommendedJobs("user-1", 1, 10);
    expect(allRec.items.map((i) => i.id)).toContain("j-explore-2skills");
    expect(allRec.items.map((i) => i.id)).not.toContain("j-ineligible-mech");
  });
});
