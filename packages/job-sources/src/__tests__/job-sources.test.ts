import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AshbyConnector,
  buildExternalPortalSearches,
  deduplicateNormalizedJobs,
  GreenhouseConnector,
  IndianApiJobsConnector,
  LeverConnector,
  normalizeRawJob,
} from "../index";

describe("job-sources IndianAPI connector and normalization", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("declares honest capabilities on IndianApiJobsConnector", () => {
    const connector = new IndianApiJobsConnector({ apiKey: "test-key" });
    expect(connector.source).toBe("indianapi");
    expect(connector.capabilities.searchKnownBoards).toBe(true);
    expect(connector.capabilities.globalSearch).toBe(true);
    expect(connector.capabilities.applicationSubmission).toBe(false);
  });

  it("throws a clear error when INDIANAPI_API_KEY is missing", async () => {
    const prevKey = process.env.INDIANAPI_API_KEY;
    delete process.env.INDIANAPI_API_KEY;
    try {
      const connector = new IndianApiJobsConnector({ apiKey: "" });
      await expect(connector.searchJobs()).rejects.toThrow(/INDIANAPI_API_KEY/i);
    } finally {
      if (prevKey !== undefined) {
        process.env.INDIANAPI_API_KEY = prevKey;
      }
    }
  });

  it("fetches jobs from IndianAPI with X-Api-Key header and query parameters", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          id: 101,
          title: "Java Backend Developer",
          job_title: "Java Developer",
          company: "FinServe India",
          about_company: "Fintech platform in Bengaluru.",
          job_description: "Build microservices with Java, Spring Boot, and PostgreSQL.",
          job_type: "Full Time",
          location: "Bangalore, Karnataka",
          experience: "1-3 Years",
          salary: "₹10,00,000 - ₹15,00,000",
          posted_date: "2026-12-15",
          apply_url: "https://example.com/jobs/101",
        },
      ],
    });
    vi.stubGlobal("fetch", fetchMock);

    const connector = new IndianApiJobsConnector({
      apiKey: "secret-indianapi-key",
      baseUrl: "https://jobs.indianapi.in",
    });

    const res = await connector.searchJobs({
      limit: 25,
      title: "Java",
      location: "Bangalore",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).toBe(
      "https://jobs.indianapi.in/jobs?limit=25&title=Java&location=Bangalore"
    );
    expect(calledInit.headers["X-Api-Key"]).toBe("secret-indianapi-key");

    expect(res.jobs).toHaveLength(1);
    expect(res.jobs[0]).toMatchObject({
      sourceName: "indianapi",
      sourceJobId: "101",
      sourceUrl: "https://example.com/jobs/101",
      title: "Java Backend Developer",
      company: "FinServe India",
      locationText: "Bangalore, Karnataka",
      postedAt: "2026-12-15",
      employmentTypeHint: "Full Time",
    });

    const normalized = normalizeRawJob(res.jobs[0]);
    expect(normalized.countryCode).toBe("IN");
    expect(normalized.city).toBe("Bengaluru");
    expect(normalized.experienceMinYears).toBe(1);
    expect(normalized.experienceMaxYears).toBe(3);
    expect(normalized.requiredSkills).toContain("java");
    expect(normalized.requiredSkills).toContain("spring boot");
  });

  it("normalizes job fields and preserves multiple sources when deduplicating", () => {
    const j1 = normalizeRawJob({
      sourceName: "indianapi",
      sourceJobId: "in-101",
      sourceUrl: "https://example.com/jobs/101",
      title: "Junior Software Engineer",
      company: "Acme",
      descriptionHtmlOrText:
        "<p>Build apps with TypeScript, React, and PostgreSQL. 0-2 years experience.</p>",
      locationText: "Bengaluru, India (Hybrid)",
    });

    const j2 = normalizeRawJob({
      sourceName: "sample",
      sourceJobId: "smp-999",
      sourceUrl: "https://example.com/sample/999",
      title: "Junior Software Engineer",
      company: "Acme",
      descriptionHtmlOrText: "TypeScript, React, PostgreSQL",
      locationText: "Bengaluru, India (Hybrid)",
    });

    expect(j1.countryCode).toBe("IN");
    expect(j1.city).toBe("Bengaluru");
    expect(j1.workMode).toBe("HYBRID");
    expect(j1.experienceMinYears).toBe(0);
    expect(j1.requiredSkills).toContain("typescript");

    const deduped = deduplicateNormalizedJobs([j1, j2]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].additionalSources).toHaveLength(1);
    expect(deduped[0].additionalSources[0].sourceName).toBe("sample");
  });

  it("keeps workMode UNKNOWN and does not substitute updatedAt for postedAt", () => {
    const normalized = normalizeRawJob({
      sourceName: "indianapi",
      sourceJobId: "in-202",
      sourceUrl: "https://example.com/jobs/202",
      title: "Backend Engineer",
      company: "TechIndia",
      descriptionHtmlOrText: "Java and Spring Boot",
      locationText: "Pune, Maharashtra",
      updatedAt: "2026-12-15T10:00:00Z",
    });

    expect(normalized.workMode).toBe("UNKNOWN");
    expect(normalized.postedAt).toBeNull();
    expect(normalized.sourceUpdatedAt).toBeInstanceOf(Date);
  });

  it("rejects unsafe apply URLs and retries transient 503 errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [
          {
            id: 303,
            title: "Software Engineer",
            company: "Acme",
            location: "Hyderabad",
            apply_link: "javascript:alert(1)",
          },
        ],
      });
    vi.stubGlobal("fetch", fetchMock);

    const connector = new IndianApiJobsConnector({ apiKey: "k", maxRetries: 1 });
    const res = await connector.searchJobs({ limit: 5 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.jobs[0].sourceUrl).toBe("");
  });

  it("does not retry on 401 authentication failure", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401 });
    vi.stubGlobal("fetch", fetchMock);

    const connector = new IndianApiJobsConnector({ apiKey: "bad-key", maxRetries: 2 });
    await expect(connector.searchJobs()).rejects.toThrow(/authentication failed/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("normalizes INR LPA and monthly salaries without inventing undisclosed values", () => {
    const lpaJob = normalizeRawJob({
      sourceName: "indianapi",
      sourceJobId: "sal-1",
      sourceUrl: "https://example.com/1",
      title: "Java Developer",
      company: "FinTech",
      descriptionHtmlOrText: "Package: 6-10 LPA in Bengaluru.",
      locationText: "Bengaluru, India",
    });
    expect(lpaJob.salaryMin).toBe(600000);
    expect(lpaJob.salaryMax).toBe(1000000);
    expect(lpaJob.salaryCurrency).toBe("INR");

    const monthlyJob = normalizeRawJob({
      sourceName: "indianapi",
      sourceJobId: "sal-2",
      sourceUrl: "https://example.com/2",
      title: "Java Intern",
      company: "StartUp",
      descriptionHtmlOrText: "Stipend ₹40,000/month.",
      locationText: "Pune, India",
    });
    expect(monthlyJob.salaryMin).toBe(480000);
    expect(monthlyJob.salaryCurrency).toBe("INR");

    const undisclosedJob = normalizeRawJob({
      sourceName: "indianapi",
      sourceJobId: "sal-3",
      sourceUrl: "https://example.com/3",
      title: "Java Developer",
      company: "Corp",
      descriptionHtmlOrText: "Salary: Not Disclosed.",
      locationText: "India",
    });
    expect(undisclosedJob.salaryMin).toBeNull();
    expect(undisclosedJob.salaryCurrency).toBeNull();
  });

  it("builds safe HTTPS external portal and company career search links", () => {
    const links = buildExternalPortalSearches({
      query: "Java Spring Boot",
      location: "Bengaluru",
      experienceMin: 1,
    });

    expect(links.length).toBeGreaterThanOrEqual(8);
    for (const link of links) {
      expect(link.resultType).toBe("EXTERNAL_SEARCH_ONLY");
      expect(link.searchUrl.startsWith("https://")).toBe(true);
    }

    const naukri = links.find((l) => l.sourceId === "naukri");
    expect(naukri?.searchUrl).toBe(
      "https://www.naukri.com/java-spring-boot-jobs-in-bengaluru?experience=1"
    );

    const linkedin = links.find((l) => l.sourceId === "linkedin");
    expect(linkedin?.searchUrl).toContain("keywords=Java%20Spring%20Boot");
    expect(linkedin?.searchUrl).toContain("location=Bengaluru");
  });

  it("supports Greenhouse, Lever, and Ashby ATS connectors alongside IndianAPI", async () => {
    const gh = new GreenhouseConnector();
    const lever = new LeverConnector();
    const ashby = new AshbyConnector();

    for (const c of [gh, lever, ashby]) {
      expect(c.capabilities.searchKnownBoards).toBe(true);
      expect(c.capabilities.globalSearch).toBe(false);
    }

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          jobs: [
            {
              id: 11,
              title: "Java Engineer",
              absolute_url: "https://boards.greenhouse.io/razorpay/jobs/11",
              content: "Java and Spring Boot",
              updated_at: "2026-12-15T00:00:00Z",
              location: { name: "Bengaluru, India" },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [
          {
            id: "lev-22",
            text: "Backend Engineer",
            hostedUrl: "https://jobs.lever.co/postman/lev-22",
            descriptionPlain: "Node.js and PostgreSQL",
            categories: { location: "Bengaluru" },
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          jobs: [
            {
              id: "ash-33",
              title: "Product Engineer",
              jobUrl: "https://jobs.ashbyhq.com/linear/ash-33",
              descriptionPlain: "TypeScript",
              location: "Remote",
              isRemote: true,
            },
          ],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const ghRes = await gh.fetchBoard({ boardId: "razorpay", companyName: "Razorpay" });
    const leverRes = await lever.fetchBoard({ boardId: "postman", companyName: "Postman" });
    const ashbyRes = await ashby.fetchBoard({ boardId: "linear", companyName: "Linear" });

    expect(ghRes.jobs[0].sourceName).toBe("greenhouse");
    expect(ghRes.jobs[0].updatedAt).toBe("2026-12-15T00:00:00Z");
    expect(leverRes.jobs[0].sourceName).toBe("lever");
    expect(ashbyRes.jobs[0].sourceName).toBe("ashby");
    expect(ashbyRes.jobs[0].isRemoteHint).toBe(true);
  });
});
