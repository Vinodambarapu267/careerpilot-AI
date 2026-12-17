import { describe, expect, it } from "vitest";
import {
  calculateVerifiedExperience,
  evaluateJobMatch,
  parseResumeDate,
  VerifiedProfileSnapshot,
} from "../index";

function makeBaseProfile(overrides: Partial<VerifiedProfileSnapshot> = {}): VerifiedProfileSnapshot {
  return {
    fullName: "Aarav Sharma",
    headline: "Java Spring Boot Backend Developer",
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
      { name: "Java", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-1"] },
      { name: "Spring Boot", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-2"] },
      { name: "PostgreSQL", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-3"] },
      { name: "REST APIs", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-4"] },
      { name: "Git", verified: true, provenance: "USER_ENTERED", evidenceIds: ["ev-5"] },
      { name: "Kafka", verified: false, provenance: "RESUME_EXTRACTED", evidenceIds: [] },
    ],
    experiences: [
      {
        employer: "FinServe",
        title: "Java Developer",
        startDate: "2024-01",
        endDate: "2025-12",
        isCurrent: false,
        isInternship: false,
        bullets: ["Built Spring Boot microservices"],
        evidenceIds: ["ev-1"],
        verified: true,
        provenance: "USER_ENTERED",
      },
    ],
    education: [],
    projects: [
      {
        name: "Analytics Dashboard",
        description: "Personal project",
        technologies: ["React", "Docker"],
        evidenceIds: [],
        verified: true,
        provenance: "USER_ENTERED",
      },
    ],
    certifications: [],
    ...overrides,
  };
}

describe("experience interval calculation", () => {
  it("merges overlapping intervals and keeps internships separate", () => {
    const res = calculateVerifiedExperience(
      [
        {
          startDate: "2023-01",
          endDate: "2024-06",
          isCurrent: false,
          isInternship: false,
          verified: true,
        },
        {
          // Overlaps 2024-01..2024-06 with first job
          startDate: "2024-01",
          endDate: "2024-12",
          isCurrent: false,
          isInternship: false,
          verified: true,
        },
        {
          startDate: "2022-06",
          endDate: "2022-11",
          isCurrent: false,
          isInternship: true,
          verified: true,
        },
      ],
      new Date("2026-01-01T00:00:00Z")
    );

    // 2023-01 to 2024-12 inclusive = 24 months (not 18 + 12 = 30)
    expect(res.verifiedProfessionalMonths).toBe(24);
    expect(res.verifiedProfessionalYears).toBe(2);
    expect(res.internshipMonths).toBe(6);
  });

  it("preserves year-only precision and ignores missing/invalid dates", () => {
    const parsed = parseResumeDate("2023");
    expect(parsed).toEqual({ year: 2023, month: 1, precision: "YEAR" });

    const res = calculateVerifiedExperience([
      { startDate: "2023", endDate: "2024", isInternship: false, verified: true },
      { startDate: "unknown", endDate: "2025-01", isInternship: false, verified: true },
    ]);

    expect(res.hasYearOnlyPrecision).toBe(true);
    expect(res.invalidOrMissingDatesCount).toBe(1);
    expect(res.verifiedProfessionalMonths).toBe(24);
  });
});

describe("persona-based shared matching engine", () => {
  it("scores compatible Java Backend role with >= 4 distinct verified skills as ELIGIBLE", () => {
    const profile = makeBaseProfile();
    const res = evaluateJobMatch(profile, {
      id: "job-1",
      title: "Java Backend Developer",
      company: "PayTech",
      description: "Build Spring Boot APIs",
      requiredSkills: ["Java", "Spring Boot", "REST APIs"],
      preferredSkills: ["PostgreSQL", "Git"],
      responsibilities: ["Develop REST APIs"],
      experienceMinYears: 1,
      experienceMaxYears: 3,
      countryCode: "IN",
      city: "Bengaluru",
      workMode: "HYBRID",
      employmentType: "FULL_TIME",
      isAvailable: true,
      sourceUrl: "https://paytech.example/apply",
    });

    expect(res.eligibilityDecision).toBe("ELIGIBLE");
    expect(res.matchedDistinctSkillCount).toBe(5);
    expect(res.overallScore).toBeGreaterThanOrEqual(90);
    expect(res.dimensions.map((d) => d.weight)).toEqual([30, 30, 25, 10, 5]);
    expect(res.roleCompatibility?.compatible).toBe(true);
  });

  it("rejects incompatible role family even if skills or location look good", () => {
    const profile = makeBaseProfile();
    const res = evaluateJobMatch(profile, {
      id: "job-2",
      title: "Mechanical CAD Apprentice Trainee",
      company: "AutoWorks",
      description: "Mechanical design with SolidWorks",
      requiredSkills: ["SolidWorks"],
      preferredSkills: [],
      responsibilities: [],
      experienceMinYears: 0,
      experienceMaxYears: 2,
      countryCode: "IN",
      city: "Bengaluru",
      workMode: "ONSITE",
      employmentType: "FULL_TIME",
      isAvailable: true,
      sourceUrl: "https://autoworks.example/apply",
    });

    expect(res.eligibilityDecision).toBe("INELIGIBLE");
    expect(res.roleCompatibility?.compatible).toBe(false);
    expect(res.overallScore).toBeLessThanOrEqual(35);
    expect(res.rejectionReasons.length).toBeGreaterThan(0);
  });

  it("does not count project-only or unconfirmed skills as verified professional skills", () => {
    const profile = makeBaseProfile();
    const res = evaluateJobMatch(profile, {
      id: "job-3",
      title: "Backend Developer",
      company: "CloudCo",
      description: "Requires Docker and Kafka",
      requiredSkills: ["Docker", "Kafka"],
      preferredSkills: [],
      responsibilities: [],
      experienceMinYears: 1,
      experienceMaxYears: 3,
      countryCode: "IN",
      city: "Bengaluru",
      workMode: "REMOTE",
      employmentType: "FULL_TIME",
      isAvailable: true,
      sourceUrl: "https://cloudco.example/apply",
    });

    expect(res.matchedRequiredSkills).toEqual([]);
    expect(res.missingRequiredSkills).toEqual(["Docker", "Kafka"]);
    expect(res.eligibilityDecision).toBe("INELIGIBLE");
    expect(res.uncertainty.some((u) => u.includes("Project-only skills"))).toBe(true);
    expect(res.uncertainty.some((u) => u.includes("Unconfirmed skills"))).toBe(true);
  });

  it("handles unknown experience requirements without auto-rejecting", () => {
    const profile = makeBaseProfile();
    const res = evaluateJobMatch(profile, {
      id: "job-4",
      title: "Java Developer",
      company: "FinCo",
      description: "Java and Spring Boot",
      requiredSkills: ["Java", "Spring Boot", "PostgreSQL", "REST APIs"],
      preferredSkills: [],
      responsibilities: [],
      experienceMinYears: null,
      experienceMaxYears: null,
      countryCode: "IN",
      city: "Bengaluru",
      workMode: "UNKNOWN",
      employmentType: "FULL_TIME",
      isAvailable: true,
      sourceUrl: "https://finco.example/apply",
    });

    expect(res.eligibilityDecision).toBe("REVIEW");
    expect(res.experienceCompatibility?.compatible).toBeNull();
    expect(res.hardConstraints.unknown).toContain("Job work mode is unknown.");
  });

  it("rejects senior/architect titles for freshers and does not reject for missing preferred skills", () => {
    const fresherProfile = makeBaseProfile({
      isFresher: true,
      seniorityLevel: "FRESHER",
      totalExperienceYears: 0,
      experiences: [],
    });

    const seniorJob = evaluateJobMatch(fresherProfile, {
      id: "job-senior",
      title: "Senior Architect",
      company: "HighRadius",
      description: "Java architecture",
      requiredSkills: ["Java", "Spring Boot", "PostgreSQL", "REST APIs"],
      preferredSkills: [],
      responsibilities: [],
      experienceMinYears: null,
      experienceMaxYears: null,
      countryCode: "IN",
      city: "Hyderabad",
      workMode: "HYBRID",
      employmentType: "FULL_TIME",
      isAvailable: true,
      sourceUrl: "https://highradius.example/apply",
    });
    expect(seniorJob.eligibilityDecision).toBe("INELIGIBLE");
    expect(seniorJob.rejectionReasons.some((r) => r.includes("Seniority mismatch"))).toBe(true);

    const fresherJavaJob = evaluateJobMatch(fresherProfile, {
      id: "job-fresher-java",
      title: "Java Developer (Fresher)",
      company: "FinPulse",
      description: "Java and Spring Boot",
      requiredSkills: ["Java", "Spring Boot", "REST APIs", "Git"],
      preferredSkills: ["Kubernetes"],
      responsibilities: [],
      experienceMinYears: 0,
      experienceMaxYears: 1,
      countryCode: "IN",
      city: "Bengaluru",
      workMode: "HYBRID",
      employmentType: "FULL_TIME",
      isAvailable: true,
      sourceUrl: "https://finpulse.example/apply",
    });
    expect(fresherJavaJob.eligibilityDecision).toBe("ELIGIBLE");
    expect(fresherJavaJob.missingPreferredSkills).toEqual(["Kubernetes"]);

    const overseasJob = evaluateJobMatch(fresherProfile, {
      id: "job-us",
      title: "Java Developer",
      company: "USCorp",
      description: "Java",
      requiredSkills: ["Java", "Spring Boot", "PostgreSQL", "REST APIs"],
      preferredSkills: [],
      responsibilities: [],
      experienceMinYears: 0,
      experienceMaxYears: 2,
      countryCode: "US",
      city: "Austin",
      workMode: "ONSITE",
      employmentType: "FULL_TIME",
      isAvailable: true,
      sourceUrl: "https://uscorp.example/apply",
    });
    expect(overseasJob.eligibilityDecision).toBe("INELIGIBLE");
    expect(overseasJob.locationCompatibility?.compatible).toBe(false);
  });

  it("evaluates unified overall relevance without rigid 4-skill threshold, assigns matchTier, and deduplicates aliases", () => {
    const profile = makeBaseProfile({
      skills: [
        { name: "Java", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
        { name: "Spring Boot", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
        { name: "MySQL", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
        { name: "REST APIs", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
        { name: "JavaScript", verified: true, provenance: "USER_ENTERED", evidenceIds: [] },
        { name: "Git", verified: false, provenance: "RESUME_EXTRACTED", evidenceIds: [] },
      ],
    });

    const baseJob = {
      id: "j-base",
      title: "Java Backend Developer",
      company: "IndiaTech",
      description: "Backend engineering",
      preferredSkills: [],
      responsibilities: [],
      experienceMinYears: 1,
      experienceMaxYears: 3,
      countryCode: "IN",
      city: "Bengaluru",
      workMode: "HYBRID" as const,
      employmentType: "FULL_TIME" as const,
      isAvailable: true,
      sourceUrl: "https://indiatech.example/apply",
    };

    // 4 distinct verified skills -> ELIGIBLE + STRONG_MATCH
    const fourMatches = evaluateJobMatch(profile, {
      ...baseJob,
      requiredSkills: ["Java", "Spring Boot", "MySQL", "REST APIs"],
    });
    expect(fourMatches.matchedDistinctSkillCount).toBe(4);
    expect(fourMatches.eligibilityDecision).toBe("ELIGIBLE");
    expect(fourMatches.matchTier).toBe("STRONG_MATCH");

    // 3 distinct verified skills -> still ELIGIBLE under unified relevance
    const threeMatches = evaluateJobMatch(profile, {
      ...baseJob,
      requiredSkills: ["Java", "Spring Boot", "MySQL"],
    });
    expect(threeMatches.matchedDistinctSkillCount).toBe(3);
    expect(threeMatches.eligibilityDecision).toBe("ELIGIBLE");
    expect(["STRONG_MATCH", "GOOD_MATCH"]).toContain(threeMatches.matchTier);

    // 1 distinct verified skill -> ELIGIBLE (not rejected by arbitrary skill-count floor)
    const oneMatch = evaluateJobMatch(profile, {
      ...baseJob,
      requiredSkills: ["Java"],
    });
    expect(oneMatch.matchedDistinctSkillCount).toBe(1);
    expect(oneMatch.eligibilityDecision).toBe("ELIGIBLE");
    expect(["STRONG_MATCH", "GOOD_MATCH", "POTENTIAL_MATCH"]).toContain(oneMatch.matchTier);

    // 0 verified skills (Git is unverified) -> INELIGIBLE + NOT_ELIGIBLE
    const zeroMatches = evaluateJobMatch(profile, {
      ...baseJob,
      requiredSkills: ["Git", "Docker"],
    });
    expect(zeroMatches.matchedDistinctSkillCount).toBe(0);
    expect(zeroMatches.eligibilityDecision).toBe("INELIGIBLE");
    expect(zeroMatches.matchTier).toBe("NOT_ELIGIBLE");

    // Duplicate aliases ("js" + "JavaScript") count as 1, and Java != JavaScript
    const aliasCheck = evaluateJobMatch(profile, {
      ...baseJob,
      requiredSkills: ["Java", "js", "JavaScript"],
    });
    expect(aliasCheck.matchedDistinctSkillCount).toBe(2);
    expect(aliasCheck.eligibilityDecision).toBe("ELIGIBLE");
  });
});
