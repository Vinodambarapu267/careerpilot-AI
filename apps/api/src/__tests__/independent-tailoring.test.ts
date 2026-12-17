import { describe, expect, it, vi, beforeEach } from "vitest";
import { VerifiedProfileSnapshot } from "@repo/contracts";

const mockSessionFindFirst = vi.fn();

vi.mock("@repo/database", () => ({
  prisma: {
    tailoringSession: {
      findFirst: (...a: unknown[]) => mockSessionFindFirst(...a),
    },
  },
}));

import { ResumesService } from "../resumes/resumes.service";

const sampleSnapshot: VerifiedProfileSnapshot = {
  fullName: "Aarav Sharma",
  headline: "Java Backend Developer",
  currentCountry: "IN",
  targetCountries: ["IN"],
  targetLocations: ["Bengaluru"],
  targetRoles: ["Java Backend Developer"],
  primaryTargetRole: "Java Backend Developer",
  acceptedAlternativeRoles: ["Backend Developer"],
  roleFamily: "JAVA_BACKEND",
  seniorityLevel: "JUNIOR",
  preferredWorkModes: ["HYBRID"],
  preferredEmploymentTypes: ["FULL_TIME"],
  totalExperienceYears: 2,
  isFresher: false,
  salaryCurrency: "INR",
  excludedSkills: [],
  excludedCompanies: [],
  workAuthorizationCountries: ["IN"],
  skills: [
    { name: "Java", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s1"] },
    { name: "Spring Boot", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s2"] },
    { name: "MySQL", verified: true, provenance: "USER_ENTERED", evidenceIds: ["s3"] },
    { name: "Redis", verified: false, provenance: "RESUME_EXTRACTED", evidenceIds: [] },
  ],
  experiences: [
    {
      employer: "FinServe",
      title: "Java Developer",
      startDate: "2024-01",
      endDate: "2025-12",
      isCurrent: false,
      isInternship: false,
      bullets: ["Built Spring Boot REST APIs"],
      evidenceIds: ["e1"],
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  education: [
    {
      institution: "VTU",
      qualification: "B.E. Computer Science",
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  projects: [
    {
      name: "OrderFlow",
      description: "Distributed event processor using Docker",
      technologies: ["Docker"],
      evidenceIds: ["p1"],
      verified: true,
      provenance: "USER_ENTERED",
    },
  ],
  certifications: [],
};

describe("Independent Resume Tailoring workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("analyzes a custom pasted JD without requiring any database Job record", async () => {
    const profiles = {
      toVerifiedSnapshot: vi.fn().mockResolvedValue({
        snapshot: sampleSnapshot,
        activeProfileVersionId: "pv-1",
      }),
    } as any;
    const svc = new ResumesService(profiles, {} as any, { record: vi.fn() } as any);

    const res = await svc.analyzeIndependentJd("user-1", {
      jobTitle: "Java Backend Engineer",
      companyName: "BazaarStack",
      location: "Bengaluru, India",
      jdText:
        "We are hiring a Java Backend Engineer with Spring Boot, MySQL, Docker, Redis, and PostgreSQL experience.",
    });

    expect(res.comparisonReport.matchedSkills.map((m) => m.term)).toEqual(
      expect.arrayContaining(["Java", "Spring Boot", "MySQL"])
    );
    expect(res.comparisonReport.partiallyMatchedSkills.map((m) => m.term)).toContain("Docker");
    expect(res.comparisonReport.unverifiedSkills.map((m) => m.term)).toContain("Redis");
    expect(res.comparisonReport.missingSkills).toContain("PostgreSQL");
    expect(res.comparisonReport.disclaimer).toContain("not a hiring probability");
  });

  it("extracts text from uploaded .txt JD files and rejects short/empty files", async () => {
    const svc = new ResumesService({} as any, {} as any, {} as any);

    const ok = await svc.extractJdFromFile(
      Buffer.from("Looking for a Java Spring Boot Developer in Bengaluru with MySQL and REST APIs."),
      "jd.txt"
    );
    expect(ok.jdText).toContain("Java Spring Boot Developer");

    await expect(svc.extractJdFromFile(Buffer.from("too short"), "jd.txt")).rejects.toThrow(
      /too short/i
    );
  });

  it("enforces user ownership when fetching a tailoring session", async () => {
    mockSessionFindFirst.mockResolvedValue(null);
    const svc = new ResumesService({} as any, {} as any, {} as any);

    await expect(svc.getTailoringSession("other-user", "session-1")).rejects.toThrow(
      /not found/i
    );
    expect(mockSessionFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "session-1", userId: "other-user" },
      })
    );
  });
});
