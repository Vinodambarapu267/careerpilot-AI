import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { createHash } from "node:crypto";
import { evaluateJobMatch, JobSearchFilterSchema, normalizeSkillName } from "@repo/contracts";
import { Prisma, prisma } from "@repo/database";
import {
  AshbyConnector,
  buildExternalPortalSearches,
  deduplicateNormalizedJobs,
  GreenhouseConnector,
  IndianApiJobsConnector,
  IndianApiSearchParams,
  JobSourceConnector,
  LeverConnector,
  normalizeRawJob,
  RawJob,
  SampleBoardConnector,
} from "@repo/job-sources";
import { RedisCacheService } from "../common/cache.service";
import { ProfilesService } from "../profiles/profiles.service";

@Injectable()
export class JobsService {
  private readonly connectors: Record<string, JobSourceConnector>;
  private readonly indianApiConnector: IndianApiJobsConnector;

  constructor(
    @Optional() @Inject(ProfilesService) private readonly profiles?: ProfilesService,
    @Optional() @Inject(RedisCacheService) private readonly cache?: RedisCacheService
  ) {
    this.indianApiConnector = new IndianApiJobsConnector();
    this.connectors = {
      indianapi: this.indianApiConnector,
      greenhouse: new GreenhouseConnector(),
      lever: new LeverConnector(),
      ashby: new AshbyConnector(),
      sample: new SampleBoardConnector(),
    };
  }

  async listBoards() {
    const boards = await prisma.jobSourceBoard.findMany({ orderBy: { companyName: "asc" } });
    return boards;
  }

  async getSourceHealth() {
    const boards = await this.listBoards();
    const portalStatus = [
      {
        source: "indianapi",
        displayName: "IndianAPI Jobs API",
        status: process.env.INDIANAPI_JOBS_ENABLED === "false" ? "DISABLED" : "INTEGRATED",
        accessMethod: "Official API (X-Api-Key)",
        schedule: "Every 6 hours (Asia/Kolkata)",
        configured: Boolean(process.env.INDIANAPI_API_KEY?.trim()),
      },
      {
        source: "greenhouse",
        displayName: "Greenhouse ATS (Company Career Boards)",
        status: process.env.GREENHOUSE_ENABLED === "false" ? "DISABLED" : "INTEGRATED_ATS",
        accessMethod: "Public ATS Board API (OFFICIAL_COMPANY_JOB)",
        schedule: "On-demand / Board sync",
        configured: true,
      },
      {
        source: "lever",
        displayName: "Lever ATS (Company Career Boards)",
        status: process.env.LEVER_ENABLED === "false" ? "DISABLED" : "INTEGRATED_ATS",
        accessMethod: "Public ATS Postings API (OFFICIAL_COMPANY_JOB)",
        schedule: "On-demand / Board sync",
        configured: true,
      },
      {
        source: "ashby",
        displayName: "Ashby ATS (Company Career Boards)",
        status: process.env.ASHBY_ENABLED === "false" ? "DISABLED" : "INTEGRATED_ATS",
        accessMethod: "Public ATS Job Board API (OFFICIAL_COMPANY_JOB)",
        schedule: "On-demand / Board sync",
        configured: true,
      },
      {
        source: "sample",
        displayName: "Sample Local Fixture",
        status: "INTEGRATED_SAMPLE",
        accessMethod: "Local JSON fixture",
        schedule: "Manual",
        configured: true,
      },
      {
        source: "naukri",
        displayName: "Naukri",
        status: "EXTERNAL_SEARCH_ONLY",
        accessMethod: "External portal search link (no public listing API)",
        schedule: "On-demand outbound search",
        configured: true,
      },
      {
        source: "linkedin",
        displayName: "LinkedIn Jobs",
        status: "EXTERNAL_SEARCH_ONLY",
        accessMethod: "External portal search link (no public listing API)",
        schedule: "On-demand outbound search",
        configured: true,
      },
      {
        source: "indeed",
        displayName: "Indeed India",
        status: "EXTERNAL_SEARCH_ONLY",
        accessMethod: "External portal search link (no public listing API)",
        schedule: "On-demand outbound search",
        configured: true,
      },
      {
        source: "glassdoor",
        displayName: "Glassdoor India",
        status: "EXTERNAL_SEARCH_ONLY",
        accessMethod: "External portal search link (no public listing API)",
        schedule: "On-demand outbound search",
        configured: true,
      },
      {
        source: "foundit",
        displayName: "Foundit",
        status: "EXTERNAL_SEARCH_ONLY",
        accessMethod: "External portal search link",
        schedule: "On-demand outbound search",
        configured: true,
      },
      {
        source: "company-portals",
        displayName: "Company Career Portals (Razorpay, Zoho, Flipkart, TCS, Infosys)",
        status: "EXTERNAL_SEARCH_ONLY",
        accessMethod: "Official career portal links",
        schedule: "On-demand outbound search",
        configured: true,
      },
    ];
    return { boards, portalStatus };
  }

  async discoverCompanySource(input: {
    companyName: string;
    officialDomain?: string;
    careersUrl: string;
    source?: string;
    boardKey?: string;
    countryCode?: string;
    supportedLocations?: string[];
  }) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(input.careersUrl.trim());
    } catch {
      throw new BadRequestException("Invalid careersUrl; must be a valid https:// URL.");
    }
    if (parsedUrl.protocol !== "https:") {
      throw new BadRequestException("Only https:// career portal URLs are permitted.");
    }

    let detectedSource = input.source?.trim().toLowerCase();
    let detectedBoardKey = input.boardKey?.trim();

    if (!detectedSource || !detectedBoardKey) {
      const host = parsedUrl.hostname.toLowerCase();
      const parts = parsedUrl.pathname.split("/").filter(Boolean);
      if (host.includes("greenhouse.io") && parts[0]) {
        detectedSource = "greenhouse";
        detectedBoardKey = parts[0];
      } else if (host.includes("lever.co") && parts[0]) {
        detectedSource = "lever";
        detectedBoardKey = parts[0];
      } else if (host.includes("ashbyhq.com") && parts[0]) {
        detectedSource = "ashby";
        detectedBoardKey = parts[0];
      } else {
        detectedSource = detectedSource || "external_careers";
        detectedBoardKey =
          detectedBoardKey ||
          input.companyName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
      }
    }

    const accessMethod = ["greenhouse", "lever", "ashby"].includes(detectedSource)
      ? "PUBLIC_ATS_API"
      : "EXTERNAL_SEARCH_ONLY";

    // Auto-discovered sources ALWAYS start PENDING and disabled until admin approval
    return prisma.jobSourceBoard.upsert({
      where: { source_boardKey: { source: detectedSource, boardKey: detectedBoardKey } },
      update: {
        companyName: input.companyName.trim(),
        officialDomain: input.officialDomain?.trim() || parsedUrl.hostname,
        careersUrl: parsedUrl.toString(),
        countryCode: (input.countryCode || "IN").toUpperCase().slice(0, 2),
        supportedLocations: input.supportedLocations ?? [],
      },
      create: {
        source: detectedSource,
        boardKey: detectedBoardKey,
        companyName: input.companyName.trim(),
        officialDomain: input.officialDomain?.trim() || parsedUrl.hostname,
        countryCode: (input.countryCode || "IN").toUpperCase().slice(0, 2),
        supportedLocations: input.supportedLocations ?? [],
        careersUrl: parsedUrl.toString(),
        integrationType: accessMethod,
        accessMethod,
        approvalStatus: "PENDING",
        discoveryMethod: "AUTO_DISCOVERED",
        healthStatus: "UNKNOWN",
        enabled: false,
        termsReviewStatus: "PENDING",
      },
    });
  }

  async approveCompanySource(boardId: string) {
    const board = await prisma.jobSourceBoard.findUnique({ where: { id: boardId } });
    if (!board) throw new NotFoundException("Source board not found.");
    if (!board.careersUrl.startsWith("https://")) {
      throw new BadRequestException("Cannot approve a source without an https:// careers URL.");
    }
    return prisma.jobSourceBoard.update({
      where: { id: boardId },
      data: {
        approvalStatus: "APPROVED",
        enabled: true,
        termsReviewedAt: new Date(),
        termsReviewStatus: "APPROVED",
        nextSyncAt: new Date(Date.now() + 6 * 60 * 60 * 1000),
      },
    });
  }

  async disableCompanySource(boardId: string) {
    const board = await prisma.jobSourceBoard.findUnique({ where: { id: boardId } });
    if (!board) throw new NotFoundException("Source board not found.");
    return prisma.jobSourceBoard.update({
      where: { id: boardId },
      data: {
        approvalStatus: "DISABLED",
        enabled: false,
        healthStatus: "DISABLED",
      },
    });
  }

  async updateCompanySource(
    boardId: string,
    input: {
      companyName?: string;
      officialDomain?: string;
      careersUrl?: string;
      countryCode?: string;
      supportedLocations?: string[];
      rateLimitPolicy?: string;
    }
  ) {
    const board = await prisma.jobSourceBoard.findUnique({ where: { id: boardId } });
    if (!board) throw new NotFoundException("Source board not found.");
    if (input.careersUrl && !input.careersUrl.startsWith("https://")) {
      throw new BadRequestException("careersUrl must start with https://");
    }
    return prisma.jobSourceBoard.update({
      where: { id: boardId },
      data: {
        ...(input.companyName ? { companyName: input.companyName.trim() } : {}),
        ...(input.officialDomain !== undefined ? { officialDomain: input.officialDomain } : {}),
        ...(input.careersUrl ? { careersUrl: input.careersUrl.trim() } : {}),
        ...(input.countryCode ? { countryCode: input.countryCode.toUpperCase().slice(0, 2) } : {}),
        ...(input.supportedLocations ? { supportedLocations: input.supportedLocations } : {}),
        ...(input.rateLimitPolicy ? { rateLimitPolicy: input.rateLimitPolicy } : {}),
      },
    });
  }

  async syncBoards(boardIds?: string[]) {
    const boards = await prisma.jobSourceBoard.findMany({
      where: {
        enabled: true,
        approvalStatus: "APPROVED",
        ...(boardIds?.length ? { id: { in: boardIds } } : {}),
      },
    });

    const allRaw: RawJob[] = [];
    const results: Array<{ boardKey: string; source: string; fetched: number; error?: string }> = [];

    for (const board of boards) {
      const disabledByEnv =
        (board.source === "indianapi" && process.env.INDIANAPI_JOBS_ENABLED === "false") ||
        (board.source === "greenhouse" && process.env.GREENHOUSE_ENABLED === "false") ||
        (board.source === "lever" && process.env.LEVER_ENABLED === "false") ||
        (board.source === "ashby" && process.env.ASHBY_ENABLED === "false");

      if (disabledByEnv) {
        results.push({
          boardKey: board.boardKey,
          source: board.source,
          fetched: 0,
          error: `${board.source} connector disabled`,
        });
        continue;
      }

      const connector = this.connectors[board.source];
      if (!connector) {
        results.push({ boardKey: board.boardKey, source: board.source, fetched: 0, error: "Unsupported connector" });
        continue;
      }

      try {
        const res = await connector.fetchBoard({
          boardId: board.boardKey,
          companyName: board.companyName,
        });
        allRaw.push(...res.jobs);
        await prisma.jobSourceBoard.update({
          where: { id: board.id },
          data: {
            lastFetchedAt: new Date(),
            lastSuccessAt: new Date(),
            nextSyncAt: new Date(Date.now() + 6 * 60 * 60 * 1000),
            healthStatus: "HEALTHY",
            lastErrorCode: null,
          },
        });
        results.push({ boardKey: board.boardKey, source: board.source, fetched: res.jobs.length });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "FETCH_FAILED";
        await prisma.jobSourceBoard.update({
          where: { id: board.id },
          data: {
            lastFetchedAt: new Date(),
            healthStatus: "DEGRADED",
            lastErrorCode: msg.slice(0, 120),
          },
        });
        results.push({ boardKey: board.boardKey, source: board.source, fetched: 0, error: msg });
      }
    }

    const upserted = await this.upsertNormalizedJobs(allRaw);
    return { boardsProcessed: boards.length, upserted, results };
  }

  async syncIndianJobs(params: IndianApiSearchParams = {}) {
    if (process.env.INDIANAPI_JOBS_ENABLED === "false") {
      return { fetched: 0, upserted: 0, error: "IndianAPI connector disabled" };
    }
    const res = await this.indianApiConnector.searchJobs(params);
    const upserted = await this.upsertNormalizedJobs(res.jobs);
    return { fetched: res.jobs.length, upserted };
  }

  private async upsertNormalizedJobs(allRaw: RawJob[]): Promise<number> {
    const normalized = allRaw.map(normalizeRawJob);
    const deduped = deduplicateNormalizedJobs(normalized);

    let upserted = 0;
    for (const item of deduped) {
      const job = item.primary;
      const existing = await prisma.job.findUnique({
        where: { contentFingerprint: job.contentFingerprint },
      });

      if (!existing) {
        await prisma.job.create({
          data: {
            title: job.title,
            normalizedTitle: job.normalizedTitle,
            company: job.company,
            description: job.description,
            responsibilities: job.responsibilities,
            experienceMinYears: job.experienceMinYears,
            experienceMaxYears: job.experienceMaxYears,
            employmentType: job.employmentType,
            workMode: job.workMode,
            locationText: job.locationText,
            city: job.city,
            countryCode: job.countryCode,
            salaryMin: job.salaryMin,
            salaryMax: job.salaryMax,
            salaryCurrency: job.salaryCurrency,
            postedAt: job.postedAt,
            sourceUpdatedAt: job.sourceUpdatedAt,
            lastSeenAt: new Date(),
            lastVerifiedAt: job.lastVerifiedAt,
            contentFingerprint: job.contentFingerprint,
            sources: {
              create: [
                {
                  sourceName: job.sourceName,
                  sourceJobId: job.sourceJobId,
                  sourceUrl: job.sourceUrl,
                },
                ...item.additionalSources,
              ],
            },
            skills: {
              create: [
                ...job.requiredSkills.map((s) => ({
                  skillName: s,
                  normalizedName: normalizeSkillName(s),
                  requirementType: "REQUIRED",
                })),
                ...job.preferredSkills.map((s) => ({
                  skillName: s,
                  normalizedName: normalizeSkillName(s),
                  requirementType: "PREFERRED",
                })),
              ],
            },
          },
        });
        upserted++;
      } else {
        await prisma.job.update({
          where: { id: existing.id },
          data: {
            lastSeenAt: new Date(),
            lastVerifiedAt: new Date(),
            sourceUpdatedAt: job.sourceUpdatedAt ?? existing.sourceUpdatedAt,
            isAvailable: true,
          },
        });
      }
    }

    if (upserted > 0) {
      await this.cache?.bumpNamespaceVersion("jobs");
    }
    return upserted;
  }

  async searchJobs(userId: string, rawFilters: unknown) {
    const filters = JobSearchFilterSchema.parse(rawFilters ?? {});
    if (this.cache) {
      const [jobsVer, profVer] = await Promise.all([
        this.cache.getNamespaceVersion("jobs"),
        this.cache.getNamespaceVersion(`profile:${userId}`),
      ]);
      const filterHash = createHash("sha256").update(JSON.stringify(filters)).digest("hex").slice(0, 20);
      const cacheKey = `jobs:search:jv${jobsVer}:pv${profVer}:${userId}:${filterHash}`;
      return this.cache.getOrSet(cacheKey, 60, () => this.executeSearchJobs(userId, filters));
    }
    return this.executeSearchJobs(userId, filters);
  }

  private async executeSearchJobs(userId: string, filters: ReturnType<typeof JobSearchFilterSchema.parse>) {
    const andConditions: Prisma.JobWhereInput[] = [{ isAvailable: true }];

    if (filters.query) {
      andConditions.push({
        OR: [
          { title: { contains: filters.query, mode: "insensitive" } },
          { company: { contains: filters.query, mode: "insensitive" } },
          { description: { contains: filters.query, mode: "insensitive" } },
        ],
      });
    }
    const effectiveCountryCode =
      filters.countryCode ?? (!filters.broadenSearch && !filters.savedOnly ? "IN" : undefined);
    if (effectiveCountryCode) {
      andConditions.push({ countryCode: effectiveCountryCode.toUpperCase() });
    }
    if (filters.city) {
      andConditions.push({ city: { contains: filters.city, mode: "insensitive" } });
    }
    if (filters.locations.length > 0) {
      andConditions.push({
        OR: filters.locations.map((loc) => ({
          OR: [
            { city: { contains: loc, mode: "insensitive" } },
            { locationText: { contains: loc, mode: "insensitive" } },
          ],
        })),
      });
    }
    if (filters.workMode) {
      andConditions.push({ workMode: filters.workMode });
    }
    if (filters.employmentType) {
      andConditions.push({ employmentType: filters.employmentType });
    }
    if (filters.company) {
      andConditions.push({ company: { contains: filters.company, mode: "insensitive" } });
    }
    if (filters.postedWithinDays) {
      andConditions.push({
        OR: [
          {
            postedAt: {
              gte: new Date(Date.now() - filters.postedWithinDays * 24 * 60 * 60 * 1000),
            },
          },
          {
            AND: [
              { postedAt: null },
              {
                discoveredAt: {
                  gte: new Date(Date.now() - filters.postedWithinDays * 24 * 60 * 60 * 1000),
                },
              },
            ],
          },
        ],
      });
    }
    if (filters.experienceMin !== undefined) {
      andConditions.push({
        OR: [{ experienceMaxYears: { gte: filters.experienceMin } }, { experienceMaxYears: null }],
      });
    }
    if (filters.experienceMax !== undefined) {
      andConditions.push({
        OR: [{ experienceMinYears: { lte: filters.experienceMax } }, { experienceMinYears: null }],
      });
    }
    if (filters.minSalary !== undefined) {
      andConditions.push({
        OR: [{ salaryMax: { gte: filters.minSalary } }, { salaryMin: { gte: filters.minSalary } }],
      });
    }
    if (filters.salaryCurrency) {
      andConditions.push({
        salaryCurrency: { equals: filters.salaryCurrency, mode: "insensitive" },
      });
    }
    if (filters.requiredSkills.length > 0) {
      const normalized = filters.requiredSkills.map(normalizeSkillName);
      if (filters.skillMatchMode === "ALL") {
        for (const skill of normalized) {
          andConditions.push({ skills: { some: { normalizedName: skill } } });
        }
      } else {
        andConditions.push({ skills: { some: { normalizedName: { in: normalized } } } });
      }
    }
    if (filters.excludedSkills.length > 0) {
      const excluded = filters.excludedSkills.map(normalizeSkillName);
      andConditions.push({ NOT: { skills: { some: { normalizedName: { in: excluded } } } } });
    }
    if (filters.savedOnly) {
      andConditions.push({ savedBy: { some: { userId } } });
    }

    const where: Prisma.JobWhereInput = { AND: andConditions };
    const skip = (filters.page - 1) * filters.pageSize;

    const enforceRelevance = !filters.broadenSearch && !filters.savedOnly;
    const needsFullSetMatching =
      Boolean(this.profiles) &&
      (enforceRelevance ||
        filters.recommendedOnly ||
        filters.minMatchScore !== undefined ||
        filters.sortBy === "highest_match" ||
        filters.sortBy === "relevance" ||
        filters.sortBy === "experience_fit");

    const externalQuery =
      filters.query ||
      (filters.requiredSkills.length > 0 ? filters.requiredSkills.join(" ") : undefined);
    const externalLocation = filters.city || filters.locations[0] || "India";
    const externalSearches = buildExternalPortalSearches({
      query: externalQuery,
      location: externalLocation,
      company: filters.company,
      experienceMin: filters.experienceMin,
    });

    if (needsFullSetMatching && this.profiles) {
      const [{ snapshot }, allCandidateJobs] = await Promise.all([
        this.profiles.toVerifiedSnapshot(userId),
        prisma.job.findMany({
          where,
          take: 500,
          orderBy: [{ postedAt: "desc" }, { discoveredAt: "desc" }],
          select: {
            id: true,
            title: true,
            company: true,
            description: true,
            responsibilities: true,
            experienceMinYears: true,
            experienceMaxYears: true,
            countryCode: true,
            city: true,
            workMode: true,
            employmentType: true,
            remoteEligibleCountries: true,
            educationRequirements: true,
            isAvailable: true,
            locationText: true,
            salaryMin: true,
            salaryMax: true,
            salaryCurrency: true,
            postedAt: true,
            discoveredAt: true,
            lastVerifiedAt: true,
            sources: true,
            skills: true,
            matchResults: { where: { userId }, orderBy: { createdAt: "desc" }, take: 1 },
            savedBy: { where: { userId } },
          },
        }),
      ]);

      const evaluated = allCandidateJobs.map((job) => {
        const explanation = evaluateJobMatch(snapshot, {
          id: job.id,
          title: job.title,
          company: job.company,
          description: job.description,
          requiredSkills: job.skills
            .filter((s) => s.requirementType === "REQUIRED")
            .map((s) => s.skillName),
          preferredSkills: job.skills
            .filter((s) => s.requirementType === "PREFERRED")
            .map((s) => s.skillName),
          responsibilities: job.responsibilities,
          experienceMinYears: job.experienceMinYears,
          experienceMaxYears: job.experienceMaxYears,
          countryCode: job.countryCode,
          city: job.city,
          workMode: job.workMode,
          employmentType: job.employmentType,
          remoteEligibleCountries: job.remoteEligibleCountries,
          educationRequirements: job.educationRequirements,
          isAvailable: job.isAvailable,
          sourceUrl: job.sources[0]?.sourceUrl ?? null,
        });

        return {
          ...job,
          liveMatch: explanation,
          matchResults: [
            {
              id: job.matchResults[0]?.id ?? `live-${job.id}`,
              score: explanation.overallScore,
              eligibilityDecision: explanation.eligibilityDecision,
              matchingVersion: explanation.matchingVersion,
              breakdown: explanation,
            },
          ],
        };
      });

      let eligible = evaluated;
      if (enforceRelevance || filters.recommendedOnly) {
        eligible = eligible.filter((j) => j.liveMatch.eligibilityDecision === "ELIGIBLE");
      }
      if (filters.minMatchScore !== undefined) {
        eligible = eligible.filter((j) => j.liveMatch.overallScore >= filters.minMatchScore!);
      }

      if (filters.sortBy === "highest_match" || filters.sortBy === "relevance") {
        eligible.sort((a, b) => b.liveMatch.overallScore - a.liveMatch.overallScore);
      } else if (filters.sortBy === "experience_fit") {
        eligible.sort(
          (a, b) =>
            (a.experienceMinYears ?? Number.MAX_SAFE_INTEGER) -
            (b.experienceMinYears ?? Number.MAX_SAFE_INTEGER)
        );
      } else {
        eligible.sort(
          (a, b) =>
            new Date(b.postedAt ?? b.discoveredAt).getTime() -
            new Date(a.postedAt ?? a.discoveredAt).getTime()
        );
      }

      return {
        page: filters.page,
        pageSize: filters.pageSize,
        total: eligible.length,
        relaxedFilters: filters.broadenSearch
          ? ["role_eligibility_gate", "india_default_country"]
          : [],
        items: eligible.slice(skip, skip + filters.pageSize),
        externalSearches,
      };
    }

    const orderBy: Prisma.JobOrderByWithRelationInput[] =
      filters.sortBy === "lowest_experience"
        ? [{ experienceMinYears: "asc" }, { postedAt: "desc" }]
        : [{ postedAt: "desc" }, { discoveredAt: "desc" }];

    const [total, jobs] = await Promise.all([
      prisma.job.count({ where }),
      prisma.job.findMany({
        where,
        skip,
        take: filters.pageSize,
        orderBy,
        include: {
          sources: true,
          skills: true,
          matchResults: { where: { userId }, orderBy: { createdAt: "desc" }, take: 1 },
          savedBy: { where: { userId } },
        },
      }),
    ]);

    return {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      relaxedFilters: filters.broadenSearch
        ? ["role_eligibility_gate", "india_default_country"]
        : [],
      items: jobs,
      externalSearches,
    };
  }

  async getRecommendedJobs(userId: string, page = 1, pageSize = 20) {
    return this.searchJobs(userId, {
      recommendedOnly: true,
      sortBy: "relevance",
      page,
      pageSize,
    });
  }

  async getJobById(userId: string, jobId: string) {
    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: {
        sources: true,
        skills: true,
        matchResults: { where: { userId }, orderBy: { createdAt: "desc" }, take: 1 },
        savedBy: { where: { userId } },
      },
    });
    if (!job) throw new NotFoundException("Job not found.");
    return job;
  }

  async toggleSaveJob(userId: string, jobId: string) {
    const job = await prisma.job.findUnique({ where: { id: jobId }, select: { id: true } });
    if (!job) throw new NotFoundException("Job not found.");
    const existing = await prisma.savedJob.findUnique({
      where: { userId_jobId: { userId, jobId } },
    });
    if (existing) {
      await prisma.savedJob.delete({ where: { id: existing.id } });
      await this.cache?.bumpNamespaceVersion(`profile:${userId}`);
      return { saved: false };
    }
    await prisma.savedJob.create({ data: { userId, jobId } });
    await this.cache?.bumpNamespaceVersion(`profile:${userId}`);
    return { saved: true };
  }

  async listSavedJobs(userId: string) {
    return prisma.savedJob.findMany({
      where: { userId },
      include: {
        job: {
          include: {
            sources: true,
            skills: true,
            matchResults: { where: { userId }, orderBy: { createdAt: "desc" }, take: 1 },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async listSavedSearches(userId: string) {
    return prisma.savedSearch.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  async createSavedSearch(
    userId: string,
    input: { name: string; filters: Record<string, unknown>; frequency?: string }
  ) {
    const cleanName = (input.name || "").trim();
    if (!cleanName) {
      throw new BadRequestException("Saved search name is required.");
    }
    return prisma.savedSearch.create({
      data: {
        userId,
        name: cleanName.slice(0, 120),
        filters: (input.filters ?? {}) as object,
        frequency: input.frequency || "DAILY",
      },
    });
  }

  async deleteSavedSearch(userId: string, searchId: string) {
    const existing = await prisma.savedSearch.findFirst({
      where: { id: searchId, userId },
    });
    if (!existing) throw new NotFoundException("Saved search not found.");
    await prisma.savedSearch.delete({ where: { id: existing.id } });
    return { deleted: true };
  }
}
