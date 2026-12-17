import { JobSourceConnector, RawJob } from "../types";

export interface IndianApiJobItem {
  id: string | number;
  title?: string;
  job_title?: string;
  company?: string;
  about_company?: string;
  job_description?: string;
  job_type?: string;
  job_type_inferred?: string;
  location?: string;
  city?: string;
  state?: string;
  remote_type?: string;
  experience?: string;
  experience_level?: string;
  experience_min?: number | string | null;
  experience_max?: number | string | null;
  role_and_responsibility?: string;
  education_and_skills?: string;
  skills?: string[] | string;
  salary?: string;
  posted_date?: string;
  apply_link?: string;
  apply_url?: string;
  url?: string;
}

export interface IndianApiSearchParams {
  limit?: number;
  offset?: number;
  title?: string;
  location?: string;
  company?: string;
  experience?: string;
  jobType?: string;
}

export interface IndianApiConnectorConfig {
  apiKey?: string;
  baseUrl?: string;
  defaultLimit?: number;
  maxRetries?: number;
}

function sanitizeApplyUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

/**
 * Connector for the IndianAPI Jobs API (https://jobs.indianapi.in).
 * Searches and fetches job listings across India using X-Api-Key authentication.
 */
export class IndianApiJobsConnector implements JobSourceConnector {
  readonly source = "indianapi";
  readonly capabilities = {
    searchKnownBoards: true,
    globalSearch: true,
    jobDetails: false,
    applicationSubmission: false,
    availabilityCheck: true,
  };

  private readonly apiKeyOverride?: string;
  private readonly baseUrlOverride?: string;
  private readonly defaultLimit: number;
  private readonly maxRetries: number;

  constructor(config?: IndianApiConnectorConfig) {
    this.apiKeyOverride = config?.apiKey;
    this.baseUrlOverride = config?.baseUrl;
    this.defaultLimit = config?.defaultLimit ?? 50;
    this.maxRetries = config?.maxRetries ?? 2;
  }

  private getApiKey(): string {
    const key = (this.apiKeyOverride ?? process.env.INDIANAPI_API_KEY ?? "").trim();
    if (!key) {
      throw new Error("IndianAPI API key is not configured. Set INDIANAPI_API_KEY in environment.");
    }
    return key;
  }

  private getBaseUrl(): string {
    const raw =
      this.baseUrlOverride ?? process.env.INDIANAPI_JOBS_BASE_URL ?? "https://jobs.indianapi.in";
    return raw.replace(/\/+$/, "");
  }

  private getDefaultLimit(): number {
    const envLimit = Number(process.env.INDIANAPI_JOBS_LIMIT);
    if (Number.isFinite(envLimit) && envLimit > 0) {
      return envLimit;
    }
    return this.defaultLimit;
  }

  async searchJobs(params: IndianApiSearchParams = {}): Promise<{ jobs: RawJob[] }> {
    const apiKey = this.getApiKey();
    const baseUrl = this.getBaseUrl();
    const limit = params.limit ?? this.getDefaultLimit();

    const searchParams = new URLSearchParams();
    searchParams.set("limit", String(limit));
    if (params.offset !== undefined && params.offset >= 0) {
      searchParams.set("offset", String(params.offset));
    }
    if (params.title?.trim()) searchParams.set("title", params.title.trim());
    if (params.location?.trim()) searchParams.set("location", params.location.trim());
    if (params.company?.trim()) searchParams.set("company", params.company.trim());
    if (params.experience?.trim()) searchParams.set("experience", params.experience.trim());
    if (params.jobType?.trim()) searchParams.set("job_type", params.jobType.trim());

    const url = `${baseUrl}/jobs?${searchParams.toString()}`;
    let res: Response | null = null;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        res = await fetch(url, {
          method: "GET",
          headers: {
            Accept: "application/json",
            "X-Api-Key": apiKey,
          },
          signal: AbortSignal.timeout(15000),
        });

        if (res.status === 401 || res.status === 403) {
          throw new Error(`IndianAPI authentication failed (${res.status})`);
        }
        if ((res.status === 429 || res.status >= 500) && attempt < this.maxRetries) {
          const delayMs = 200 * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        break;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error("IndianAPI request failed");
        if (lastError.message.includes("authentication failed") || attempt >= this.maxRetries) {
          throw lastError;
        }
        const delayMs = 200 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    if (!res) {
      throw lastError ?? new Error("IndianAPI request failed");
    }
    if (res.status === 429) {
      throw new Error("IndianAPI rate limit exceeded (429)");
    }
    if (!res.ok) {
      throw new Error(`IndianAPI returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as
      | IndianApiJobItem[]
      | { jobs?: IndianApiJobItem[]; data?: IndianApiJobItem[] };

    const items = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.jobs)
        ? payload.jobs
        : Array.isArray(payload?.data)
          ? payload.data
          : [];

    const jobs: RawJob[] = items
      .filter((item) => item && item.id !== undefined && item.id !== null)
      .map((item) => {
        const title = (item.title || item.job_title || "Untitled Role").trim();
        const company = (item.company || "Unknown Company").trim();

        const rawLocation = item.location?.trim();
        const cityState = [item.city?.trim(), item.state?.trim()]
          .filter((v): v is string => Boolean(v && v.toLowerCase() !== "not specified"))
          .join(", ");
        const locationText =
          rawLocation && rawLocation.toLowerCase() !== "not specified"
            ? rawLocation
            : cityState || "India";

        const expText =
          item.experience?.trim() && item.experience.toLowerCase() !== "not specified"
            ? item.experience.trim()
            : item.experience_min !== undefined && item.experience_min !== null
              ? `${item.experience_min}-${item.experience_max ?? item.experience_min} years experience`
              : undefined;

        const skillsText = Array.isArray(item.skills)
          ? item.skills.join(", ")
          : typeof item.skills === "string" && item.skills.toLowerCase() !== "not specified"
            ? item.skills
            : undefined;

        const descriptionParts = [
          item.job_description?.trim(),
          item.role_and_responsibility?.trim() &&
          item.role_and_responsibility.toLowerCase() !== "not specified"
            ? `Responsibilities:\n${item.role_and_responsibility.trim()}`
            : undefined,
          item.education_and_skills?.trim() &&
          item.education_and_skills.toLowerCase() !== "not specified"
            ? `Education & Skills:\n${item.education_and_skills.trim()}`
            : undefined,
          skillsText ? `Skills: ${skillsText}` : undefined,
          item.about_company?.trim() && item.about_company.toLowerCase() !== "not specified"
            ? `About Company:\n${item.about_company.trim()}`
            : undefined,
          expText ? `Experience Required: ${expText}` : undefined,
          item.salary?.trim() && item.salary.toLowerCase() !== "not disclosed" && item.salary.toLowerCase() !== "not specified"
            ? `Salary: ${item.salary.trim()}`
            : undefined,
        ].filter((part): part is string => Boolean(part));

        const employmentHint = item.job_type?.trim() || item.job_type_inferred?.trim() || undefined;
        const combinedHints = `${employmentHint ?? ""} ${item.remote_type ?? ""} ${locationText} ${title}`.toLowerCase();
        const sourceUrl = sanitizeApplyUrl(item.apply_link || item.apply_url || item.url);

        return {
          sourceName: this.source,
          sourceJobId: String(item.id),
          sourceUrl,
          title,
          company,
          descriptionHtmlOrText: descriptionParts.join("\n\n"),
          locationText,
          postedAt: item.posted_date?.trim() || undefined,
          employmentTypeHint: employmentHint,
          isRemoteHint: /\bremote\b/.test(combinedHints),
        };
      });

    return { jobs };
  }

  async fetchBoard(input: { boardId: string; companyName?: string }): Promise<{ jobs: RawJob[] }> {
    const key = input.boardId.trim().toLowerCase();
    if (!key || key === "india-all" || key === "all-india" || key === "default") {
      return this.searchJobs();
    }
    if (key.startsWith("location:")) {
      return this.searchJobs({ location: input.boardId.slice("location:".length).trim() });
    }
    if (key.startsWith("title:")) {
      return this.searchJobs({ title: input.boardId.slice("title:".length).trim() });
    }
    if (key.startsWith("company:")) {
      return this.searchJobs({ company: input.boardId.slice("company:".length).trim() });
    }
    return this.searchJobs({ title: input.boardId });
  }
}
