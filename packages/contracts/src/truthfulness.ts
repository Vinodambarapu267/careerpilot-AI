import { TailorProposal, VerifiedProfileSnapshot } from "./schemas";
import { normalizeSkillName } from "./skills";

export interface ClaimValidationReport {
  valid: boolean;
  approvedProposal: TailorProposal;
  rejectedClaims: Array<{
    section: string;
    claim: string;
    reason: string;
  }>;
}

const METRIC_REGEX = /\b\d+(?:\.\d+)?%|\$\d+(?:,\d+)*(?:\.\d+)?|\b\d+x\b/gi;

export function validateTailorProposal(
  profile: VerifiedProfileSnapshot,
  proposal: TailorProposal
): ClaimValidationReport {
  const rejectedClaims: ClaimValidationReport["rejectedClaims"] = [];

  const verifiedSkillSet = new Set(
    [
      ...profile.skills.map((s) => normalizeSkillName(s.name)),
      ...profile.projects.flatMap((p) => p.technologies.map((t) => normalizeSkillName(t))),
    ].filter(Boolean)
  );

  // Check emphasized keywords: only keep keywords present in verified skills or profile text
  const profileFullText = [
    profile.headline ?? "",
    profile.summary ?? "",
    ...profile.skills.map((s) => s.name),
    ...profile.experiences.flatMap((e) => [e.employer, e.title, ...e.bullets]),
    ...profile.projects.flatMap((p) => [p.name, p.description, ...p.technologies]),
    ...profile.certifications.map((c) => `${c.name} ${c.issuer ?? ""}`),
  ]
    .join(" ")
    .toLowerCase();

  const approvedKeywords: string[] = [];
  for (const kw of proposal.emphasizedKeywords) {
    const norm = normalizeSkillName(kw);
    if (verifiedSkillSet.has(norm) || profileFullText.includes(kw.toLowerCase())) {
      approvedKeywords.push(kw);
    } else {
      rejectedClaims.push({
        section: "emphasizedKeywords",
        claim: kw,
        reason: "Keyword is not present in candidate's verified skills or evidence.",
      });
    }
  }

  // Check experience edits: ensure employer/title exist in verified profile and no invented metrics
  const approvedExperienceEdits: TailorProposal["experienceEdits"] = [];
  for (const edit of proposal.experienceEdits) {
    const matchingExp = profile.experiences.find(
      (e) =>
        e.employer.toLowerCase() === edit.employer.toLowerCase() &&
        e.title.toLowerCase() === edit.title.toLowerCase()
    );

    if (!matchingExp) {
      rejectedClaims.push({
        section: "experienceEdits",
        claim: `${edit.title} at ${edit.employer}`,
        reason: "Employer/role does not match any verified experience record.",
      });
      continue;
    }

    const originalExpText = matchingExp.bullets.join(" ");
    const originalMetrics = new Set(
      (originalExpText.match(METRIC_REGEX) ?? []).map((m) => m.toLowerCase())
    );

    const safeBullets: string[] = [];
    for (let idx = 0; idx < edit.proposedBullets.length; idx++) {
      const bullet = edit.proposedBullets[idx];
      const proposedMetrics = (bullet.match(METRIC_REGEX) ?? []).map((m) => m.toLowerCase());
      const inventedMetrics = proposedMetrics.filter((m) => !originalMetrics.has(m));

      if (inventedMetrics.length > 0) {
        rejectedClaims.push({
          section: `experienceEdits[${edit.employer}]`,
          claim: bullet,
          reason: `Contains unverified quantitative metrics (${inventedMetrics.join(", ")}) not in original bullet.`,
        });
        const fallbackOriginal = matchingExp.bullets[idx] ?? edit.originalBullets[idx];
        if (fallbackOriginal) safeBullets.push(fallbackOriginal);
      } else {
        safeBullets.push(bullet);
      }
    }

    approvedExperienceEdits.push({
      ...edit,
      proposedBullets: safeBullets,
    });
  }

  // Check summary for invented metrics not found anywhere in verified profile
  const profileMetrics = new Set(
    (profileFullText.match(METRIC_REGEX) ?? []).map((m) => m.toLowerCase())
  );
  const summaryMetrics = (proposal.tailoredSummary.match(METRIC_REGEX) ?? []).map((m) =>
    m.toLowerCase()
  );
  const inventedSummaryMetrics = summaryMetrics.filter((m) => !profileMetrics.has(m));
  let safeSummary = proposal.tailoredSummary;
  if (inventedSummaryMetrics.length > 0) {
    rejectedClaims.push({
      section: "tailoredSummary",
      claim: proposal.tailoredSummary,
      reason: `Summary introduced unverified metrics (${inventedSummaryMetrics.join(", ")}). Reverted to verified summary.`,
    });
    safeSummary = profile.summary ?? proposal.tailoredSummary;
  }

  return {
    valid: rejectedClaims.length === 0,
    approvedProposal: {
      ...proposal,
      tailoredSummary: safeSummary,
      emphasizedKeywords: approvedKeywords,
      experienceEdits: approvedExperienceEdits,
    },
    rejectedClaims,
  };
}
