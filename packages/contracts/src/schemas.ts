import { z } from "zod";

export const WorkModeEnum = z.enum(["REMOTE", "HYBRID", "ONSITE", "FLEXIBLE", "UNKNOWN"]);
export type WorkMode = z.infer<typeof WorkModeEnum>;

export const EmploymentTypeEnum = z.enum([
  "FULL_TIME",
  "PART_TIME",
  "INTERNSHIP",
  "CONTRACT",
  "FREELANCE",
]);
export type EmploymentType = z.infer<typeof EmploymentTypeEnum>;

export const ProvenanceEnum = z.enum([
  "USER_ENTERED",
  "RESUME_EXTRACTED",
  "SUPPORTING_DOCUMENT",
  "SYSTEM_NORMALIZED",
]);
export type Provenance = z.infer<typeof ProvenanceEnum>;

export const SeniorityLevelEnum = z.enum([
  "INTERN",
  "FRESHER",
  "JUNIOR",
  "MID",
  "SENIOR",
  "LEAD",
  "UNKNOWN",
]);
export type SeniorityLevel = z.infer<typeof SeniorityLevelEnum>;

export const EligibilityDecisionEnum = z.enum(["ELIGIBLE", "REVIEW", "INELIGIBLE"]);
export type EligibilityDecision = z.infer<typeof EligibilityDecisionEnum>;

export const MatchTierEnum = z.enum([
  "STRONG_MATCH",
  "GOOD_MATCH",
  "POTENTIAL_MATCH",
  "NOT_ELIGIBLE",
]);
export type MatchTier = z.infer<typeof MatchTierEnum>;

export const ApplicationStatusEnum = z.enum([
  "DISCOVERED",
  "SAVED",
  "REVIEWING",
  "RESUME_DRAFT_CREATED",
  "AWAITING_APPROVAL",
  "APPROVED",
  "SUBMITTED",
  "SUBMISSION_FAILED",
  "ASSESSMENT",
  "INTERVIEW",
  "REJECTED",
  "OFFER",
  "WITHDRAWN",
  "CLOSED_EXPIRED",
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatusEnum>;

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const VerifyEmailSchema = z.object({
  token: z.string().min(10),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const ResetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

export const ProfileSkillSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(80),
  normalizedName: z.string().optional(),
  category: z.string().max(60).optional(),
  yearsOfUse: z.number().min(0).max(50).optional(),
  verified: z.boolean().default(false),
  provenance: ProvenanceEnum.default("USER_ENTERED"),
  evidenceIds: z.array(z.string()).default([]),
});

export const ExperienceSchema = z.object({
  id: z.string().optional(),
  employer: z.string().min(1).max(140),
  title: z.string().min(1).max(140),
  location: z.string().max(120).optional(),
  startDate: z.string().max(32),
  endDate: z.string().max(32).nullable().optional(),
  isCurrent: z.boolean().default(false),
  isInternship: z.boolean().default(false),
  bullets: z.array(z.string().min(1).max(600)).default([]),
  evidenceIds: z.array(z.string()).default([]),
  verified: z.boolean().default(false),
  provenance: ProvenanceEnum.default("USER_ENTERED"),
});

export const EducationSchema = z.object({
  id: z.string().optional(),
  institution: z.string().min(1).max(160),
  qualification: z.string().min(1).max(160),
  fieldOfStudy: z.string().max(120).optional(),
  dates: z.string().max(64).optional(),
  grade: z.string().max(40).optional(),
  verified: z.boolean().default(false),
  provenance: ProvenanceEnum.default("USER_ENTERED"),
});

export const ProjectSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(140),
  description: z.string().min(1).max(1500),
  technologies: z.array(z.string().min(1).max(60)).default([]),
  url: z.string().url().optional().or(z.literal("")),
  evidenceIds: z.array(z.string()).default([]),
  verified: z.boolean().default(false),
  provenance: ProvenanceEnum.default("USER_ENTERED"),
});

export const CertificationSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(160),
  issuer: z.string().max(120).optional(),
  issueDate: z.string().max(32).optional(),
  credentialUrl: z.string().url().optional().or(z.literal("")),
  verified: z.boolean().default(false),
  provenance: ProvenanceEnum.default("USER_ENTERED"),
});

export const CandidateProfileInputSchema = z.object({
  fullName: z.string().min(1).max(120),
  headline: z.string().max(200).optional(),
  summary: z.string().max(3000).optional(),
  currentCountry: z.string().length(2).default("IN"),
  currentCity: z.string().max(100).optional(),
  targetCountries: z.array(z.string().length(2)).default(["IN"]),
  targetLocations: z.array(z.string().max(100)).default([]),
  targetRoles: z.array(z.string().max(120)).default([]),
  primaryTargetRole: z.string().max(120).optional(),
  acceptedAlternativeRoles: z.array(z.string().max(120)).optional(),
  roleFamily: z.string().max(80).optional(),
  seniorityLevel: SeniorityLevelEnum.optional(),
  preferredWorkModes: z.array(WorkModeEnum).default(["REMOTE", "HYBRID"]),
  preferredEmploymentTypes: z.array(EmploymentTypeEnum).default(["FULL_TIME"]),
  totalExperienceYears: z.number().min(0).max(60).default(0),
  isFresher: z.boolean().default(false),
  noticePeriodDays: z.number().int().min(0).max(365).nullable().optional(),
  expectedSalaryMin: z.number().int().min(0).nullable().optional(),
  expectedSalaryMax: z.number().int().min(0).nullable().optional(),
  salaryCurrency: z.string().max(10).default("INR"),
  excludedSkills: z.array(z.string().max(80)).default([]),
  excludedCompanies: z.array(z.string().max(120)).default([]),
  portfolioUrl: z.string().url().optional().or(z.literal("")),
  githubUrl: z.string().url().optional().or(z.literal("")),
  linkedinUrl: z.string().url().optional().or(z.literal("")),
  workAuthorizationCountries: z.array(z.string().length(2)).default(["IN"]),
});

export const VerifiedProfileSnapshotSchema = CandidateProfileInputSchema.extend({
  skills: z.array(ProfileSkillSchema).default([]),
  experiences: z.array(ExperienceSchema).default([]),
  education: z.array(EducationSchema).default([]),
  projects: z.array(ProjectSchema).default([]),
  certifications: z.array(CertificationSchema).default([]),
});
export type VerifiedProfileSnapshot = z.infer<typeof VerifiedProfileSnapshotSchema>;

export const ExtractedFieldConfidenceSchema = z.object({
  fieldPath: z.string(),
  confidence: z.number().min(0).max(1),
  evidenceSnippet: z.string().optional(),
  sourceLocation: z.string().optional(),
  requiresConfirmation: z.boolean().default(true),
});

export const ResumeExtractionResultSchema = z.object({
  fullName: z.string().optional(),
  headline: z.string().optional(),
  summary: z.string().optional(),
  currentCity: z.string().optional(),
  currentCountry: z.string().optional(),
  totalExperienceYears: z.number().min(0).max(60).optional(),
  isFresher: z.boolean().optional(),
  skills: z.array(
    z.object({
      name: z.string(),
      category: z.string().optional(),
      confidence: z.number().min(0).max(1),
      evidenceSnippet: z.string().optional(),
    })
  ),
  experiences: z.array(
    z.object({
      employer: z.string(),
      title: z.string(),
      location: z.string().optional(),
      startDate: z.string(),
      endDate: z.string().nullable().optional(),
      isCurrent: z.boolean().default(false),
      isInternship: z.boolean().default(false),
      bullets: z.array(z.string()),
      confidence: z.number().min(0).max(1),
    })
  ),
  education: z.array(
    z.object({
      institution: z.string(),
      qualification: z.string(),
      fieldOfStudy: z.string().optional(),
      dates: z.string().optional(),
      confidence: z.number().min(0).max(1),
    })
  ),
  projects: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      technologies: z.array(z.string()).default([]),
      confidence: z.number().min(0).max(1),
    })
  ),
  certifications: z.array(
    z.object({
      name: z.string(),
      issuer: z.string().optional(),
      issueDate: z.string().optional(),
      confidence: z.number().min(0).max(1),
    })
  ),
  links: z.object({
    githubUrl: z.string().optional(),
    linkedinUrl: z.string().optional(),
    portfolioUrl: z.string().optional(),
  }).default({}),
  confidenceNotes: z.array(ExtractedFieldConfidenceSchema).default([]),
});
export type ResumeExtractionResult = z.infer<typeof ResumeExtractionResultSchema>;

export const JobSearchFilterSchema = z.object({
  query: z.string().max(200).optional(),
  countryCode: z.string().length(2).optional(),
  city: z.string().max(100).optional(),
  locations: z.array(z.string().max(100)).default([]),
  workMode: WorkModeEnum.optional(),
  employmentType: EmploymentTypeEnum.optional(),
  experienceMin: z.number().min(0).max(50).optional(),
  experienceMax: z.number().min(0).max(50).optional(),
  requiredSkills: z.array(z.string()).default([]),
  preferredSkills: z.array(z.string()).default([]),
  skillMatchMode: z.enum(["ALL", "ANY"]).default("ANY"),
  excludedSkills: z.array(z.string()).default([]),
  company: z.string().max(120).optional(),
  postedWithinDays: z.number().int().min(1).max(365).optional(),
  minMatchScore: z.number().min(0).max(100).optional(),
  minSalary: z.number().int().min(0).optional(),
  salaryCurrency: z.string().max(10).optional(),
  savedOnly: z.boolean().default(false),
  recommendedOnly: z.boolean().default(false),
  broadenSearch: z.boolean().default(false),
  sortBy: z
    .enum(["newest", "highest_match", "relevance", "lowest_experience", "experience_fit"])
    .default("newest"),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(20),
});
export type JobSearchFilter = z.infer<typeof JobSearchFilterSchema>;

export const MatchDimensionSchema = z.object({
  name: z.string(),
  weight: z.number(),
  score: z.number().min(0).max(100),
  explanation: z.string(),
});

export const MatchExplanationSchema = z.object({
  matchingVersion: z.string().default("2.2.0"),
  overallScore: z.number().min(0).max(100),
  eligibilityDecision: EligibilityDecisionEnum.default("ELIGIBLE"),
  matchTier: MatchTierEnum.default("GOOD_MATCH"),
  matchedDistinctSkillCount: z.number().int().min(0).default(0),
  matchedDistinctSkills: z.array(z.string()).default([]),
  rejectionReasons: z.array(z.string()).default([]),
  disclaimer: z.literal(
    "Compatibility indicator against your verified profile — not a hiring probability."
  ),
  hardConstraints: z.object({
    passed: z.array(z.string()),
    failed: z.array(z.string()),
    unknown: z.array(z.string()),
  }),
  roleCompatibility: z
    .object({
      compatible: z.boolean(),
      candidateRoleFamily: z.string().nullable(),
      jobRoleFamily: z.string().nullable(),
      score: z.number().min(0).max(100),
      reason: z.string(),
    })
    .optional(),
  experienceCompatibility: z
    .object({
      compatible: z.boolean().nullable(),
      verifiedYears: z.number(),
      verifiedMonths: z.number(),
      internshipMonths: z.number(),
      jobMinYears: z.number().nullable(),
      jobMaxYears: z.number().nullable(),
      reason: z.string(),
    })
    .optional(),
  locationCompatibility: z
    .object({
      compatible: z.boolean().nullable(),
      reason: z.string(),
    })
    .optional(),
  dimensions: z.array(MatchDimensionSchema),
  matchedRequiredSkills: z.array(z.string()),
  missingRequiredSkills: z.array(z.string()),
  matchedPreferredSkills: z.array(z.string()),
  missingPreferredSkills: z.array(z.string()),
  evidenceReferences: z.array(z.string()),
  uncertainty: z.array(z.string()),
});
export type MatchExplanation = z.infer<typeof MatchExplanationSchema>;

export const TailorProposalSchema = z.object({
  tailoredSummary: z.string().min(20).max(2000),
  emphasizedKeywords: z.array(z.string()).default([]),
  experienceEdits: z.array(
    z.object({
      employer: z.string(),
      title: z.string(),
      originalBullets: z.array(z.string()),
      proposedBullets: z.array(z.string()),
      evidenceBasis: z.string(),
    })
  ),
  omittedSections: z.array(z.string()).default([]),
  coverLetterDraft: z.string().max(4000).optional(),
});
export type TailorProposal = z.infer<typeof TailorProposalSchema>;

export const CreateApplicationSchema = z.object({
  jobId: z.string().min(1),
  resumeVersionId: z.string().min(1),
  coverLetter: z.string().max(5000).optional(),
  answers: z
    .array(
      z.object({
        question: z.string().min(1).max(500),
        answer: z.string().max(2000),
      })
    )
    .default([]),
  notes: z.string().max(2000).optional(),
});

export const ApproveApplicationSchema = z.object({
  explicitConfirm: z.literal(true),
  expectedPayloadHash: z.string().length(64).optional(),
});

export const SubmitApplicationSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  mode: z.enum(["MANUAL_CONFIRMED", "DIRECT_CONNECTOR"]).default("MANUAL_CONFIRMED"),
  externalConfirmationRef: z.string().max(240).optional(),
});
