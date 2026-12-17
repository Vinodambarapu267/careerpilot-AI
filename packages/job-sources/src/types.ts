import { EmploymentType, WorkMode } from "@repo/contracts";

export interface RawJob {
  sourceName: string;
  sourceJobId: string;
  sourceUrl: string;
  title: string;
  company: string;
  descriptionHtmlOrText: string;
  locationText: string;
  postedAt?: string;
  updatedAt?: string;
  employmentTypeHint?: string;
  isRemoteHint?: boolean;
}

export interface NormalizedJobRecord {
  title: string;
  normalizedTitle: string;
  company: string;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  employmentType: EmploymentType;
  workMode: WorkMode;
  locationText: string;
  city: string | null;
  countryCode: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  postedAt: Date | null;
  sourceUpdatedAt: Date | null;
  lastVerifiedAt: Date;
  sourceName: string;
  sourceJobId: string;
  sourceUrl: string;
  contentFingerprint: string;
}

export interface JobSourceConnector {
  readonly source: string;
  readonly capabilities: {
    searchKnownBoards: boolean;
    globalSearch: boolean;
    jobDetails: boolean;
    applicationSubmission: boolean;
    availabilityCheck: boolean;
  };

  fetchBoard(input: {
    boardId: string;
    companyName?: string;
  }): Promise<{
    jobs: RawJob[];
    nextCursor?: string;
  }>;

  getJob?(boardId: string, sourceJobId: string): Promise<RawJob | null>;
}
