import { Throttle } from "@nestjs/throttler";
import { Body, Controller, Delete, ForbiddenException, Get, Inject, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "../auth/auth.guard";
import { JobsService } from "./jobs.service";

@ApiTags("jobs")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class JobsController {
  constructor(@Inject(JobsService) private readonly jobs: JobsService) {}

  private assertAdmin(user: AuthenticatedUser) {
    const raw = process.env.ADMIN_EMAILS?.trim();
    if (!raw) {
      throw new ForbiddenException("Administrator privileges required (ADMIN_EMAILS not configured).");
    }
    const allowed = raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.length === 0 || !allowed.includes(user.email.toLowerCase())) {
      throw new ForbiddenException("Administrator privileges required.");
    }
  }

  @Get("job-boards")
  listBoards(@CurrentUser() user: AuthenticatedUser) {
    this.assertAdmin(user);
    return this.jobs.listBoards();
  }

  @Get("sources/health")
  getSourceHealth(@CurrentUser() user: AuthenticatedUser) {
    this.assertAdmin(user);
    return this.jobs.getSourceHealth();
  }

  @Post("sources/discover")
  discoverCompanySource(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      companyName: string;
      officialDomain?: string;
      careersUrl: string;
      source?: string;
      boardKey?: string;
      countryCode?: string;
      supportedLocations?: string[];
    }
  ) {
    this.assertAdmin(user);
    return this.jobs.discoverCompanySource(body);
  }

  @Patch("sources/:boardId")
  updateCompanySource(
    @CurrentUser() user: AuthenticatedUser,
    @Param("boardId") boardId: string,
    @Body()
    body: {
      companyName?: string;
      officialDomain?: string;
      careersUrl?: string;
      countryCode?: string;
      supportedLocations?: string[];
      rateLimitPolicy?: string;
    }
  ) {
    this.assertAdmin(user);
    return this.jobs.updateCompanySource(boardId, body);
  }

  @Post("sources/:boardId/approve")
  approveCompanySource(@CurrentUser() user: AuthenticatedUser, @Param("boardId") boardId: string) {
    this.assertAdmin(user);
    return this.jobs.approveCompanySource(boardId);
  }

  @Post("sources/:boardId/disable")
  disableCompanySource(@CurrentUser() user: AuthenticatedUser, @Param("boardId") boardId: string) {
    this.assertAdmin(user);
    return this.jobs.disableCompanySource(boardId);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post("jobs/sync-boards")
  syncBoards(@CurrentUser() user: AuthenticatedUser, @Body() body?: { boardIds?: string[] }) {
    this.assertAdmin(user);
    return this.jobs.syncBoards(body?.boardIds);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post("jobs/sync-indianapi")
  syncIndianJobs(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body?: {
      limit?: number;
      title?: string;
      location?: string;
      company?: string;
      experience?: string;
      jobType?: string;
    }
  ) {
    this.assertAdmin(user);
    return this.jobs.syncIndianJobs(body);
  }

  @Get("jobs")
  listJobs(
    @CurrentUser() user: AuthenticatedUser,
    @Query("query") query?: string,
    @Query("countryCode") countryCode?: string,
    @Query("workMode") workMode?: string,
    @Query("employmentType") employmentType?: string,
    @Query("minMatchScore") minMatchScore?: string
  ) {
    return this.jobs.searchJobs(user.id, {
      query,
      countryCode,
      workMode: workMode || undefined,
      employmentType: employmentType || undefined,
      minMatchScore: minMatchScore ? Number(minMatchScore) : undefined,
    });
  }

  @Get("jobs/recommended")
  listRecommended(
    @CurrentUser() user: AuthenticatedUser,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.jobs.getRecommendedJobs(
      user.id,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 20
    );
  }

  @Post("jobs/search")
  searchJobs(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.jobs.searchJobs(user.id, body);
  }

  @Get("jobs/:jobId")
  getJob(@CurrentUser() user: AuthenticatedUser, @Param("jobId") jobId: string) {
    return this.jobs.getJobById(user.id, jobId);
  }

  @Post("jobs/:jobId/save")
  toggleSave(@CurrentUser() user: AuthenticatedUser, @Param("jobId") jobId: string) {
    return this.jobs.toggleSaveJob(user.id, jobId);
  }

  @Get("saved-jobs")
  listSaved(@CurrentUser() user: AuthenticatedUser) {
    return this.jobs.listSavedJobs(user.id);
  }

  @Get("saved-searches")
  listSavedSearches(@CurrentUser() user: AuthenticatedUser) {
    return this.jobs.listSavedSearches(user.id);
  }

  @Post("saved-searches")
  createSavedSearch(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { name: string; filters: Record<string, unknown>; frequency?: string }
  ) {
    return this.jobs.createSavedSearch(user.id, body);
  }

  @Delete("saved-searches/:searchId")
  deleteSavedSearch(
    @CurrentUser() user: AuthenticatedUser,
    @Param("searchId") searchId: string
  ) {
    return this.jobs.deleteSavedSearch(user.id, searchId);
  }
}
