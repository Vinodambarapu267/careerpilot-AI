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
