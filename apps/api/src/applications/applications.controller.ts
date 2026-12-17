import { Body, Controller, Get, Inject, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "../auth/auth.guard";
import { ApplicationsService } from "./applications.service";

@ApiTags("applications")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("applications")
export class ApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly apps: ApplicationsService) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.apps.createApplication(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.apps.listApplications(user.id);
  }

  @Get(":applicationId")
  getOne(@CurrentUser() user: AuthenticatedUser, @Param("applicationId") applicationId: string) {
    return this.apps.getOwnedApplication(user.id, applicationId);
  }

  @Patch(":applicationId")
  updateDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param("applicationId") applicationId: string,
    @Body()
    body: {
      resumeVersionId?: string;
      coverLetter?: string;
      answers?: Array<{ question: string; answer: string }>;
      notes?: string;
    }
  ) {
    return this.apps.updateDraft(user.id, applicationId, body);
  }

  @Post(":applicationId/approve")
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param("applicationId") applicationId: string,
    @Body() body: unknown
  ) {
    return this.apps.approveApplication(user.id, applicationId, body);
  }

  @Post(":applicationId/redirect")
  trackRedirect(
    @CurrentUser() user: AuthenticatedUser,
    @Param("applicationId") applicationId: string
  ) {
    return this.apps.trackRedirect(user.id, applicationId);
  }

  @Post(":applicationId/submit")
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param("applicationId") applicationId: string,
    @Body() body: unknown
  ) {
    return this.apps.submitApplication(user.id, applicationId, body);
  }

  @Post(":applicationId/mark-applied")
  markAppliedDirect(
    @CurrentUser() user: AuthenticatedUser,
    @Param("applicationId") applicationId: string,
    @Body() body?: { externalConfirmationRef?: string }
  ) {
    return this.apps.markAppliedDirect(user.id, applicationId, body?.externalConfirmationRef);
  }

  @Patch(":applicationId/status")
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param("applicationId") applicationId: string,
    @Body() body: { status: string; notes?: string }
  ) {
    return this.apps.updateStatus(user.id, applicationId, body.status, body.notes);
  }
}
