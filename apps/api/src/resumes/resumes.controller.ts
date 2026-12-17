import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Response } from "express";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "../auth/auth.guard";
import { ResumesService } from "./resumes.service";

@ApiTags("resumes")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ResumesController {
  constructor(@Inject(ResumesService) private readonly resumes: ResumesService) {}

  @Post("jobs/:jobId/tailored-resume")
  generate(@CurrentUser() user: AuthenticatedUser, @Param("jobId") jobId: string) {
    return this.resumes.generateTailoredResume(user.id, jobId);
  }

  @Post("tailoring-sessions/extract-jd")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  extractJd(@UploadedFile() file: { buffer: Buffer; originalname: string } | undefined) {
    if (!file) {
      throw new BadRequestException("No job description file uploaded.");
    }
    return this.resumes.extractJdFromFile(file.buffer, file.originalname);
  }

  @Post("tailoring-sessions/analyze")
  analyzeIndependent(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: { jdText: string; jobTitle?: string; companyName?: string; location?: string }
  ) {
    return this.resumes.analyzeIndependentJd(user.id, body);
  }

  @Post("tailoring-sessions")
  createIndependent(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      jdText: string;
      jobTitle?: string;
      companyName?: string;
      location?: string;
      sourceDocumentId?: string;
    }
  ) {
    return this.resumes.createIndependentTailoredResume(user.id, body);
  }

  @Get("tailoring-sessions")
  listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.resumes.listTailoringSessions(user.id);
  }

  @Get("tailoring-sessions/:sessionId")
  getSession(@CurrentUser() user: AuthenticatedUser, @Param("sessionId") sessionId: string) {
    return this.resumes.getTailoringSession(user.id, sessionId);
  }

  @Get("resume-versions")
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.resumes.listResumeVersions(user.id);
  }

  @Get("resume-versions/compare")
  compare(
    @CurrentUser() user: AuthenticatedUser,
    @Query("versionA") versionA: string,
    @Query("versionB") versionB: string
  ) {
    return this.resumes.compareVersions(user.id, versionA, versionB);
  }

  @Post("resume-versions/:resumeVersionId/restore")
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param("resumeVersionId") resumeVersionId: string
  ) {
    return this.resumes.restoreVersion(user.id, resumeVersionId);
  }

  @Get("resume-versions/:resumeVersionId")
  getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param("resumeVersionId") resumeVersionId: string
  ) {
    return this.resumes.getOwnedVersion(user.id, resumeVersionId);
  }

  @Patch("resume-versions/:resumeVersionId/proposals/:proposalId")
  updateProposal(
    @CurrentUser() user: AuthenticatedUser,
    @Param("resumeVersionId") resumeVersionId: string,
    @Param("proposalId") proposalId: string,
    @Body()
    body: {
      approvalStatus: "PENDING" | "ACCEPTED" | "REJECTED" | "EDITED";
      userEditedText?: string;
    }
  ) {
    return this.resumes.updateProposalDecision(user.id, resumeVersionId, proposalId, body);
  }

  @Get("resume-versions/:resumeVersionId/diff")
  async getDiff(
    @CurrentUser() user: AuthenticatedUser,
    @Param("resumeVersionId") resumeVersionId: string
  ) {
    const version = await this.resumes.getOwnedVersion(user.id, resumeVersionId);
    return {
      id: version.id,
      layoutMode: version.layoutMode,
      layoutReport: version.layoutReport,
      changeReport: version.changeReport,
      changes: version.changes,
    };
  }

  @Get("resume-versions/:resumeVersionId/download")
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param("resumeVersionId") resumeVersionId: string,
    @Query("format") format: "docx" | "pdf" = "docx",
    @Res() res: Response
  ) {
    const file = await this.resumes.downloadVersion(user.id, resumeVersionId, format);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Delete("resume-versions/:resumeVersionId")
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("resumeVersionId") resumeVersionId: string
  ) {
    return this.resumes.deleteVersion(user.id, resumeVersionId);
  }
}
