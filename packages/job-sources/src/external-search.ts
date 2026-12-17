export type SourceClassification =
  | "OFFICIAL_API"
  | "PUBLIC_ATS_FEED"
  | "EXTERNAL_SEARCH_ONLY"
  | "ADMIN_REGISTERED"
  | "SAMPLE_DEV_ONLY";

export interface SourceCapabilityEntry {
  sourceId: string;
  displayName: string;
  classification: SourceClassification;
  countryCoverage: string[];
  permissionBasis: string;
  rateLimitPolicy: string;
  syncSchedule: string;
  productionRecommendationsEligible: boolean;
  limitations: string;
}

export const SOURCE_CAPABILITY_REGISTRY: SourceCapabilityEntry[] = [
  {
    sourceId: "indianapi",
    displayName: "IndianAPI Jobs API",
    classification: "OFFICIAL_API",
    countryCoverage: ["IN"],
    permissionBasis: "Authenticated API key (INDIANAPI_API_KEY)",
    rateLimitPolicy: "Provider plan quota; 6-hour scheduled sync with exponential backoff",
    syncSchedule: "Every 6 hours (Asia/Kolkata)",
    productionRecommendationsEligible: true,
    limitations: "Requires valid INDIANAPI_API_KEY; bounded by provider result limits.",
  },
  {
    sourceId: "greenhouse",
    displayName: "Greenhouse Public Boards",
    classification: "PUBLIC_ATS_FEED",
    countryCoverage: ["IN", "GLOBAL"],
    permissionBasis: "Official public Greenhouse Job Board API",
    rateLimitPolicy: "Respectful per-board polling; 6-hour scheduled sync",
    syncSchedule: "Every 6 hours (Asia/Kolkata)",
    productionRecommendationsEligible: true,
    limitations: "Only boards explicitly registered and approved by an administrator are synced.",
  },
  {
    sourceId: "lever",
    displayName: "Lever Public Postings",
    classification: "PUBLIC_ATS_FEED",
    countryCoverage: ["IN", "GLOBAL"],
    permissionBasis: "Official public Lever Postings API",
    rateLimitPolicy: "Respectful per-board polling; 6-hour scheduled sync",
    syncSchedule: "Every 6 hours (Asia/Kolkata)",
    productionRecommendationsEligible: true,
    limitations: "Only boards explicitly registered and approved by an administrator are synced.",
  },
  {
    sourceId: "ashby",
    displayName: "Ashby Public Job Boards",
    classification: "PUBLIC_ATS_FEED",
    countryCoverage: ["IN", "GLOBAL"],
    permissionBasis: "Official public Ashby Job Posting API",
    rateLimitPolicy: "Respectful per-board polling; 6-hour scheduled sync",
    syncSchedule: "Every 6 hours (Asia/Kolkata)",
    productionRecommendationsEligible: true,
    limitations: "Only boards explicitly registered and approved by an administrator are synced.",
  },
  {
    sourceId: "naukri",
    displayName: "Naukri.com",
    classification: "EXTERNAL_SEARCH_ONLY",
    countryCoverage: ["IN"],
    permissionBasis: "Outbound search URL only (no public listing API; anti-bot respected)",
    rateLimitPolicy: "N/A (user-initiated browser redirect)",
    syncSchedule: "Not indexed",
    productionRecommendationsEligible: false,
    limitations: "Not indexed internally; shown strictly as an external search link.",
  },
  {
    sourceId: "linkedin",
    displayName: "LinkedIn Jobs",
    classification: "EXTERNAL_SEARCH_ONLY",
    countryCoverage: ["IN", "GLOBAL"],
    permissionBasis: "Outbound search URL only (login/anti-bot respected)",
    rateLimitPolicy: "N/A (user-initiated browser redirect)",
    syncSchedule: "Not indexed",
    productionRecommendationsEligible: false,
    limitations: "Not indexed internally; shown strictly as an external search link.",
  },
  {
    sourceId: "indeed",
    displayName: "Indeed India",
    classification: "EXTERNAL_SEARCH_ONLY",
    countryCoverage: ["IN"],
    permissionBasis: "Outbound search URL only (anti-bot respected)",
    rateLimitPolicy: "N/A (user-initiated browser redirect)",
    syncSchedule: "Not indexed",
    productionRecommendationsEligible: false,
    limitations: "Not indexed internally; shown strictly as an external search link.",
  },
  {
    sourceId: "glassdoor",
    displayName: "Glassdoor India",
    classification: "EXTERNAL_SEARCH_ONLY",
    countryCoverage: ["IN"],
    permissionBasis: "Outbound search URL only (anti-bot respected)",
    rateLimitPolicy: "N/A (user-initiated browser redirect)",
    syncSchedule: "Not indexed",
    productionRecommendationsEligible: false,
    limitations: "Not indexed internally; shown strictly as an external search link.",
  },
  {
    sourceId: "foundit",
    displayName: "Foundit (Monster India)",
    classification: "EXTERNAL_SEARCH_ONLY",
    countryCoverage: ["IN"],
    permissionBasis: "Outbound search URL only",
    rateLimitPolicy: "N/A (user-initiated browser redirect)",
    syncSchedule: "Not indexed",
    productionRecommendationsEligible: false,
    limitations: "Not indexed internally; shown strictly as an external search link.",
  },
  {
    sourceId: "sample",
    displayName: "Offline Sample Feed",
    classification: "SAMPLE_DEV_ONLY",
    countryCoverage: ["IN"],
    permissionBasis: "Local development/test fixture",
    rateLimitPolicy: "Local only",
    syncSchedule: "Manual/dev only",
    productionRecommendationsEligible: false,
    limitations: "Excluded from production recommendations.",
  },
];

export interface ExternalPortalSearchInput {
  query?: string;
  location?: string;
  company?: string;
  experienceMin?: number;
}

export interface ExternalPortalSearchLink {
  sourceId: string;
  sourceName: string;
  category: "JOB_PORTAL" | "COMPANY_CAREERS";
  resultType: "EXTERNAL_SEARCH_ONLY";
  label: string;
  searchUrl: string;
  note: string;
}

function toSafeHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function toSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Builds verified, safe outbound search URLs for portals and company career pages
 * that do not provide an authorized public job-listing API.
 * These links are strictly EXTERNAL_SEARCH_ONLY and never counted as indexed jobs.
 */
export function buildExternalPortalSearches(
  input: ExternalPortalSearchInput = {}
): ExternalPortalSearchLink[] {
  const keywords = (input.query || "Java Developer").trim();
  const location = (input.location || "India").trim();
  const combinedQuery = input.company ? `${keywords} ${input.company}`.trim() : keywords;

  const naukriRoleSlug = toSlug(combinedQuery) || "software-developer";
  const naukriLocSlug = toSlug(location);
  const naukriBase =
    naukriLocSlug && naukriLocSlug !== "india"
      ? `https://www.naukri.com/${naukriRoleSlug}-jobs-in-${naukriLocSlug}`
      : `https://www.naukri.com/${naukriRoleSlug}-jobs`;
  const naukriUrl =
    input.experienceMin !== undefined
      ? `${naukriBase}?experience=${Math.max(0, Math.floor(input.experienceMin))}`
      : naukriBase;

  const linkedinUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(
    combinedQuery
  )}&location=${encodeURIComponent(location)}`;

  const indeedUrl = `https://in.indeed.com/jobs?q=${encodeURIComponent(
    combinedQuery
  )}&l=${encodeURIComponent(location)}`;

  const glassdoorUrl = `https://www.glassdoor.co.in/Job/jobs.htm?sc.keyword=${encodeURIComponent(
    combinedQuery
  )}`;

  const founditUrl = `https://www.foundit.in/srp/results?query=${encodeURIComponent(
    combinedQuery
  )}&locations=${encodeURIComponent(location)}`;

  const candidates: Array<Omit<ExternalPortalSearchLink, "searchUrl"> & { rawUrl: string }> = [
    {
      sourceId: "naukri",
      sourceName: "Naukri",
      category: "JOB_PORTAL",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Search on Naukri",
      rawUrl: naukriUrl,
      note: "Opens Naukri search results in a new tab",
    },
    {
      sourceId: "linkedin",
      sourceName: "LinkedIn Jobs",
      category: "JOB_PORTAL",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Search on LinkedIn Jobs",
      rawUrl: linkedinUrl,
      note: "Opens LinkedIn Jobs search in a new tab",
    },
    {
      sourceId: "indeed",
      sourceName: "Indeed India",
      category: "JOB_PORTAL",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Search on Indeed India",
      rawUrl: indeedUrl,
      note: "Opens Indeed India search in a new tab",
    },
    {
      sourceId: "glassdoor",
      sourceName: "Glassdoor India",
      category: "JOB_PORTAL",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Search on Glassdoor India",
      rawUrl: glassdoorUrl,
      note: "Opens Glassdoor India search in a new tab",
    },
    {
      sourceId: "foundit",
      sourceName: "Foundit",
      category: "JOB_PORTAL",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Search on Foundit",
      rawUrl: founditUrl,
      note: "Opens Foundit search in a new tab",
    },
    {
      sourceId: "company-razorpay",
      sourceName: "Razorpay Careers",
      category: "COMPANY_CAREERS",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Visit Razorpay Careers",
      rawUrl: "https://razorpay.com/jobs/",
      note: "Official company career portal",
    },
    {
      sourceId: "company-zoho",
      sourceName: "Zoho Careers",
      category: "COMPANY_CAREERS",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Visit Zoho Careers",
      rawUrl: "https://www.zoho.com/careers/",
      note: "Official company career portal",
    },
    {
      sourceId: "company-flipkart",
      sourceName: "Flipkart Careers",
      category: "COMPANY_CAREERS",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Visit Flipkart Careers",
      rawUrl: "https://www.flipkartcareers.com/",
      note: "Official company career portal",
    },
    {
      sourceId: "company-tcs",
      sourceName: "TCS Careers",
      category: "COMPANY_CAREERS",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Visit TCS Careers",
      rawUrl: "https://www.tcs.com/careers",
      note: "Official company career portal",
    },
    {
      sourceId: "company-infosys",
      sourceName: "Infosys Careers",
      category: "COMPANY_CAREERS",
      resultType: "EXTERNAL_SEARCH_ONLY",
      label: "Visit Infosys Careers",
      rawUrl: "https://www.infosys.com/careers/",
      note: "Official company career portal",
    },
  ];

  return candidates
    .map((c) => {
      const safe = toSafeHttpsUrl(c.rawUrl);
      if (!safe) return null;
      return {
        sourceId: c.sourceId,
        sourceName: c.sourceName,
        category: c.category,
        resultType: c.resultType,
        label: c.label,
        searchUrl: safe,
        note: c.note,
      };
    })
    .filter((item): item is ExternalPortalSearchLink => item !== null);
}
