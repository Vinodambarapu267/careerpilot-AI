import { calculateVerifiedExperience } from "./experience";
import { evaluateRoleCompatibility } from "./roles";
import {
  EligibilityDecision,
  EmploymentType,
  MatchExplanation,
  MatchTier,
  VerifiedProfileSnapshot,
  WorkMode,
} from "./schemas";
import { normalizeSkillList, normalizeSkillName } from "./skills";

export const MATCHING_ENGINE_VERSION = "2.2.0";

export interface MatchScoringWeights {
  roleCompatibility: number;
  requiredSkills: number;
  experienceCompatibility: number;
  preferredSkills: number;
  locationAndWorkMode: number;
}

export const DEFAULT_MATCH_WEIGHTS: MatchScoringWeights = {
  roleCompatibility: 30,
  requiredSkills: 30,
  experienceCompatibility: 25,
  preferredSkills: 10,
  locationAndWorkMode: 5,
};

export interface MatchJobInput {
  id: string;
  title: string;
  company: string;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  countryCode: string | null;
  city: string | null;
  workMode: WorkMode;
  employmentType: EmploymentType;
  remoteEligibleCountries?: string[];
  educationRequirements?: string[];
  domainTags?: string[];
  isAvailable?: boolean;
  sourceUrl?: string | null;
}

export interface EvaluateMatchOptions {
  weights?: Partial<MatchScoringWeights>;
  referenceDate?: Date;
}

function isUsableApplyUrl(url: string | null | undefined): boolean {
  if (!url) return true; // Optional when evaluating raw job without URL
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function evaluateJobMatch(
  profile: VerifiedProfileSnapshot,
  job: MatchJobInput,
  options: EvaluateMatchOptions = {}
): MatchExplanation {
  const weights: MatchScoringWeights = {
    ...DEFAULT_MATCH_WEIGHTS,
    ...(options.weights ?? {}),
  };

  const passed: string[] = [];
  const failed: string[] = [];
  const unknown: string[] = [];
  const uncertainty: string[] = [];
  const rejectionReasons: string[] = [];

  // 1. Active job & usable application URL checks
  if (job.isAvailable === false) {
    const msg = "Job listing is no longer active or has expired.";
    failed.push(msg);
    rejectionReasons.push(msg);
  } else {
    passed.push("Job listing is active.");
  }

  if (job.sourceUrl !== undefined && !isUsableApplyUrl(job.sourceUrl)) {
    const msg = "Application URL is missing or invalid.";
    failed.push(msg);
    rejectionReasons.push(msg);
  }

  // 2. Role compatibility check
  const roleCompat = evaluateRoleCompatibility({
    primaryTargetRole: profile.primaryTargetRole,
    acceptedAlternativeRoles: profile.acceptedAlternativeRoles,
    roleFamily: profile.roleFamily,
    targetRoles: profile.targetRoles,
    headline: profile.headline,
    jobTitle: job.title,
    jobDescription: job.description,
  });

  if (roleCompat.compatible) {
    passed.push(roleCompat.reason);
  } else {
    failed.push(roleCompat.reason);
    rejectionReasons.push(roleCompat.reason);
  }

  // 2b. Seniority compatibility gate (e.g. Senior/Staff/Architect roles vs Fresher/Junior)
  const seniorTitleRe = /\b(senior|sr\.?|staff|principal|architect|lead|director|vp|vice\s+president|engineering\s+manager)\b/i;
  const isCandidateEntryOrJunior =
    profile.isFresher ||
    profile.seniorityLevel === "INTERN" ||
    profile.seniorityLevel === "FRESHER" ||
    profile.seniorityLevel === "JUNIOR";
  if (isCandidateEntryOrJunior && seniorTitleRe.test(job.title)) {
    const msg = `Seniority mismatch: "${job.title}" targets senior/lead level, while candidate seniority is ${profile.isFresher ? "FRESHER" : profile.seniorityLevel}.`;
    failed.push(msg);
    rejectionReasons.push(msg);
  }

  // 3. Skills separation: ONLY verified professional skills count as verified skills.
  // Project-only skills and unconfirmed skills are tracked separately and never promoted.
  const verifiedSkills = profile.skills.filter((s) => s.verified);
  const unconfirmedSkills = profile.skills.filter((s) => !s.verified);
  const verifiedSkillSet = new Set(normalizeSkillList(verifiedSkills.map((s) => s.name)));
  const unconfirmedSkillSet = new Set(normalizeSkillList(unconfirmedSkills.map((s) => s.name)));
  const projectOnlySkillSet = new Set(
    normalizeSkillList(profile.projects.flatMap((p) => p.technologies))
  );

  if (unconfirmedSkills.length > 0) {
    uncertainty.push(
      `${unconfirmedSkills.length} extracted skill(s) are unconfirmed and excluded from verified skill matching.`
    );
  }

  const excludedNorm = new Set(normalizeSkillList(profile.excludedSkills));
  const reqNorm = normalizeSkillList(job.requiredSkills);
  for (const ex of excludedNorm) {
    if (reqNorm.includes(ex)) {
      const msg = `Required skill "${ex}" is on your excluded skills list.`;
      failed.push(msg);
      rejectionReasons.push(msg);
    }
  }

  const matchedRequiredSkills: string[] = [];
  const missingRequiredSkills: string[] = [];
  const projectOnlyMatches: string[] = [];
  const unconfirmedMatches: string[] = [];

  for (const rawSkill of job.requiredSkills) {
    const norm = normalizeSkillName(rawSkill);
    if (verifiedSkillSet.has(norm)) {
      matchedRequiredSkills.push(rawSkill);
    } else {
      missingRequiredSkills.push(rawSkill);
      if (projectOnlySkillSet.has(norm)) {
        projectOnlyMatches.push(rawSkill);
      } else if (unconfirmedSkillSet.has(norm)) {
        unconfirmedMatches.push(rawSkill);
      }
    }
  }

  if (projectOnlyMatches.length > 0) {
    uncertainty.push(
      `Project-only skills (${projectOnlyMatches.join(", ")}) are not counted as verified professional skills.`
    );
  }
  if (unconfirmedMatches.length > 0) {
    uncertainty.push(
      `Unconfirmed skills (${unconfirmedMatches.join(", ")}) require confirmation before counting toward required skills.`
    );
  }

  if (job.requiredSkills.length > 0 && matchedRequiredSkills.length === 0) {
    const msg = `Missing all mandatory required skills: ${job.requiredSkills.join(", ")}.`;
    failed.push(msg);
    rejectionReasons.push(msg);
  } else if (job.requiredSkills.length > 0) {
    passed.push(
      `Matched ${matchedRequiredSkills.length} of ${job.requiredSkills.length} required skills.`
    );
  } else {
    unknown.push("Job posting did not list explicit required skills.");
  }

  // 4. Verified experience calculation & compatibility
  const expCalc = calculateVerifiedExperience(profile.experiences, options.referenceDate);
  const verifiedYears =
    profile.experiences.length > 0 ? expCalc.verifiedProfessionalYears : profile.totalExperienceYears;
  const verifiedMonths =
    profile.experiences.length > 0
      ? expCalc.verifiedProfessionalMonths
      : Math.round(profile.totalExperienceYears * 12);

  if (expCalc.hasYearOnlyPrecision) {
    uncertainty.push("Some employment dates have year-only precision.");
  }
  if (expCalc.invalidOrMissingDatesCount > 0) {
    uncertainty.push(
      `${expCalc.invalidOrMissingDatesCount} experience record(s) had missing or invalid dates and were excluded.`
    );
  }

  let expCompatible: boolean | null = null;
  let expReason = "";
  let expScore = 70;

  const isEntryOrInternship =
    job.employmentType === "INTERNSHIP" ||
    (job.experienceMinYears !== null && job.experienceMinYears <= 1);

  if (job.experienceMinYears === null && job.experienceMaxYears === null) {
    expCompatible = null;
    expReason = "Job experience requirement is not specified (unknown).";
    unknown.push(expReason);
    expScore = 70;
  } else if (
    isEntryOrInternship &&
    (profile.isFresher || expCalc.internshipMonths > 0 || verifiedYears <= 1.5)
  ) {
    expCompatible = true;
    expReason = `Entry/internship experience fit (${verifiedYears} yrs professional, ${expCalc.internshipMonths} mos internship).`;
    passed.push(expReason);
    expScore = expCalc.internshipMonths > 0 || profile.projects.length > 0 ? 95 : 85;
  } else if (job.experienceMinYears !== null && verifiedYears + 0.25 < job.experienceMinYears) {
    expCompatible = false;
    expReason = `Verified professional experience (${verifiedYears} yrs) is below job minimum (${job.experienceMinYears} yrs).`;
    failed.push(expReason);
    rejectionReasons.push(expReason);
    const gap = job.experienceMinYears - verifiedYears;
    expScore = Math.max(10, Math.round(100 - gap * 25));
  } else if (job.experienceMaxYears !== null && verifiedYears > job.experienceMaxYears + 2) {
    expCompatible = true;
    expReason = `Verified experience (${verifiedYears} yrs) exceeds job maximum (${job.experienceMaxYears} yrs); may be overqualified.`;
    uncertainty.push(expReason);
    expScore = 70;
  } else {
    expCompatible = true;
    expReason = `Verified professional experience (${verifiedYears} yrs) fits job range (${job.experienceMinYears ?? 0}–${job.experienceMaxYears ?? "+"} yrs).`;
    passed.push(expReason);
    expScore = 100;
  }

  // 5. Location, country, and work-mode checks
  let locCompatible: boolean | null = true;
  let locReason = "";
  let locScore = 70;

  if (job.countryCode) {
    if (job.workMode === "REMOTE" && job.remoteEligibleCountries?.length) {
      const eligible = job.remoteEligibleCountries.some((c) =>
        profile.workAuthorizationCountries.includes(c.toUpperCase())
      );
      if (eligible) {
        passed.push(`Remote work authorization matches (${job.remoteEligibleCountries.join(", ")}).`);
      } else {
        locCompatible = false;
        locReason = `Remote role restricted to ${job.remoteEligibleCountries.join(", ")}.`;
        failed.push(locReason);
        rejectionReasons.push(locReason);
      }
    } else if (
      profile.targetCountries.includes(job.countryCode.toUpperCase()) ||
      profile.workAuthorizationCountries.includes(job.countryCode.toUpperCase())
    ) {
      passed.push(`Country matches (${job.countryCode}).`);
    } else {
      locCompatible = false;
      locReason = `Job country (${job.countryCode}) is outside target countries (${profile.targetCountries.join(", ")}).`;
      failed.push(locReason);
      rejectionReasons.push(locReason);
    }
  } else {
    locCompatible = null;
    unknown.push("Job country eligibility is not specified.");
  }

  const workModeUnknown = job.workMode === "UNKNOWN";
  const workModeMatch = workModeUnknown || profile.preferredWorkModes.includes(job.workMode);
  if (workModeUnknown) {
    unknown.push("Job work mode is unknown.");
  }

  const cityMatch =
    !job.city ||
    profile.targetLocations.length === 0 ||
    profile.targetLocations.some((l) => job.city!.toLowerCase().includes(l.toLowerCase())) ||
    (profile.currentCity && job.city.toLowerCase().includes(profile.currentCity.toLowerCase()));

  if (locCompatible !== false) {
    if (workModeMatch && (job.workMode === "REMOTE" || cityMatch)) {
      locScore = workModeUnknown ? 75 : 100;
      locReason = locReason || `Location (${job.city ?? job.countryCode ?? "India"}) and work mode (${job.workMode}) align.`;
    } else if (workModeMatch || cityMatch) {
      locScore = 70;
      locReason = locReason || `Partial location/work-mode match (${job.city ?? "unspecified"}, ${job.workMode}).`;
    } else {
      locScore = 30;
      locReason = locReason || `Location (${job.city ?? "unspecified"}) or work mode (${job.workMode}) differs from preferences.`;
    }
  } else {
    locScore = 0;
  }

  // 6. Employment type preference check
  if (profile.preferredEmploymentTypes.includes(job.employmentType)) {
    passed.push(`Employment type matches preference (${job.employmentType}).`);
  } else {
    const msg = `Employment type (${job.employmentType}) differs from preferences (${profile.preferredEmploymentTypes.join(", ")}).`;
    failed.push(msg);
    rejectionReasons.push(msg);
  }

  const excludedCompanies = profile.excludedCompanies.map((c) => c.toLowerCase().trim());
  if (excludedCompanies.includes(job.company.toLowerCase().trim())) {
    const msg = `Company (${job.company}) is in excluded companies list.`;
    failed.push(msg);
    rejectionReasons.push(msg);
  }

  // 7. Required & Preferred skill scores (missing optional/preferred skills never cause failure)
  const reqScore =
    job.requiredSkills.length === 0
      ? 60
      : Math.round((matchedRequiredSkills.length / job.requiredSkills.length) * 100);

  const matchedPreferredSkills: string[] = [];
  const missingPreferredSkills: string[] = [];
  for (const rawSkill of job.preferredSkills) {
    const norm = normalizeSkillName(rawSkill);
    if (verifiedSkillSet.has(norm)) {
      matchedPreferredSkills.push(rawSkill);
    } else {
      missingPreferredSkills.push(rawSkill);
    }
  }
  const prefScore =
    job.preferredSkills.length === 0
      ? 70
      : Math.round((matchedPreferredSkills.length / job.preferredSkills.length) * 100);

  // Deduplicate distinct verified skill matches by canonical normalized name (no duplicate alias counting)
  const distinctSkillMap = new Map<string, string>();
  for (const rawSkill of [...matchedRequiredSkills, ...matchedPreferredSkills]) {
    const norm = normalizeSkillName(rawSkill);
    if (norm && !distinctSkillMap.has(norm)) {
      distinctSkillMap.set(norm, rawSkill);
    }
  }
  const matchedDistinctSkills = Array.from(distinctSkillMap.values());
  const matchedDistinctSkillCount = matchedDistinctSkills.length;

  if (job.requiredSkills.length > 0 && matchedDistinctSkillCount === 0) {
    const msg = "Zero verified skill matches against required job skills.";
    failed.push(msg);
    rejectionReasons.push(msg);
  }

  // 8. Configurable weighted score (30 / 30 / 25 / 10 / 5)
  const totalWeight =
    weights.roleCompatibility +
    weights.requiredSkills +
    weights.experienceCompatibility +
    weights.preferredSkills +
    weights.locationAndWorkMode;

  const dimensions = [
    {
      name: "Role compatibility",
      weight: weights.roleCompatibility,
      score: roleCompat.score,
      explanation: roleCompat.reason,
    },
    {
      name: "Required skill match",
      weight: weights.requiredSkills,
      score: reqScore,
      explanation:
        job.requiredSkills.length > 0
          ? `Matched ${matchedRequiredSkills.length} of ${job.requiredSkills.length} required skills using verified professional skills.`
          : "No explicit required skills listed; neutral baseline applied.",
    },
    {
      name: "Experience compatibility",
      weight: weights.experienceCompatibility,
      score: expScore,
      explanation: expReason,
    },
    {
      name: "Preferred skill match",
      weight: weights.preferredSkills,
      score: prefScore,
      explanation:
        job.preferredSkills.length > 0
          ? `Matched ${matchedPreferredSkills.length} of ${job.preferredSkills.length} preferred skills.`
          : "No preferred skills listed; neutral baseline applied.",
    },
    {
      name: "Location and work preferences",
      weight: weights.locationAndWorkMode,
      score: locScore,
      explanation: locReason,
    },
  ];

  const rawScore =
    totalWeight > 0
      ? Math.round(dimensions.reduce((sum, d) => sum + d.score * d.weight, 0) / totalWeight)
      : 0;

  let eligibilityDecision: EligibilityDecision = "ELIGIBLE";
  if (failed.length > 0 || (job.requiredSkills.length > 0 && matchedDistinctSkillCount === 0)) {
    eligibilityDecision = "INELIGIBLE";
  } else if (unknown.length > 0 && (job.requiredSkills.length === 0 || expCompatible === null)) {
    eligibilityDecision = "REVIEW";
  }

  // Never allow a high score to mask an ineligible role or mandatory requirement failure
  const overallScore = eligibilityDecision === "INELIGIBLE" ? Math.min(rawScore, 35) : rawScore;

  const matchTier: MatchTier =
    eligibilityDecision === "INELIGIBLE"
      ? "NOT_ELIGIBLE"
      : overallScore >= 75
        ? "STRONG_MATCH"
        : overallScore >= 55
          ? "GOOD_MATCH"
          : "POTENTIAL_MATCH";

  const evidenceReferences = [
    ...verifiedSkills
      .filter((s) =>
        matchedRequiredSkills.some((m) => normalizeSkillName(m) === normalizeSkillName(s.name))
      )
      .map((s) => `Verified Skill: ${s.name}${s.evidenceIds.length ? ` (${s.evidenceIds.join(",")})` : ""}`),
    ...profile.experiences
      .filter((e) => e.verified && !e.isInternship)
      .slice(0, 3)
      .map((e) => `Verified Experience: ${e.title} at ${e.employer}`),
    ...profile.projects.slice(0, 2).map((p) => `Project (separate): ${p.name}`),
  ];

  return {
    matchingVersion: MATCHING_ENGINE_VERSION,
    overallScore,
    eligibilityDecision,
    matchTier,
    matchedDistinctSkillCount,
    matchedDistinctSkills,
    rejectionReasons,
    disclaimer: "Compatibility indicator against your verified profile — not a hiring probability.",
    hardConstraints: { passed, failed, unknown },
    roleCompatibility: {
      compatible: roleCompat.compatible,
      candidateRoleFamily: roleCompat.candidateRoleFamily,
      jobRoleFamily: roleCompat.jobRoleFamily,
      score: roleCompat.score,
      reason: roleCompat.reason,
    },
    experienceCompatibility: {
      compatible: expCompatible,
      verifiedYears,
      verifiedMonths,
      internshipMonths: expCalc.internshipMonths,
      jobMinYears: job.experienceMinYears,
      jobMaxYears: job.experienceMaxYears,
      reason: expReason,
    },
    locationCompatibility: {
      compatible: locCompatible,
      reason: locReason,
    },
    dimensions,
    matchedRequiredSkills,
    missingRequiredSkills,
    matchedPreferredSkills,
    missingPreferredSkills,
    evidenceReferences,
    uncertainty,
  };
}
