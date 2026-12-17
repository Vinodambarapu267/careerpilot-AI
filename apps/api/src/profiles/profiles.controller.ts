import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "../auth/auth.guard";
import { ProfilesService } from "./profiles.service";

@ApiTags("profile")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("profile")
export class ProfilesController {
  constructor(@Inject(ProfilesService) private readonly profiles: ProfilesService) {}

  @Get()
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.getOrCreateProfile(user.id);
  }

  @Patch()
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.profiles.updateProfile(user.id, body);
  }

  @Get("versions")
  getVersions(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.getVersions(user.id);
  }

  @Post("skills")
  addSkill(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.profiles.addSkill(user.id, body);
  }

  @Delete("skills/:skillId")
  deleteSkill(@CurrentUser() user: AuthenticatedUser, @Param("skillId") skillId: string) {
    return this.profiles.deleteSkill(user.id, skillId);
  }

  @Post("experience")
  addExperience(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.profiles.addExperience(user.id, body);
  }

  @Delete("experience/:experienceId")
  deleteExperience(
    @CurrentUser() user: AuthenticatedUser,
    @Param("experienceId") experienceId: string
  ) {
    return this.profiles.deleteExperience(user.id, experienceId);
  }

  @Post("education")
  addEducation(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.profiles.addEducation(user.id, body);
  }

  @Delete("education/:educationId")
  deleteEducation(
    @CurrentUser() user: AuthenticatedUser,
    @Param("educationId") educationId: string
  ) {
    return this.profiles.deleteEducation(user.id, educationId);
  }

  @Post("projects")
  addProject(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.profiles.addProject(user.id, body);
  }

  @Delete("projects/:projectId")
  deleteProject(
    @CurrentUser() user: AuthenticatedUser,
    @Param("projectId") projectId: string
  ) {
    return this.profiles.deleteProject(user.id, projectId);
  }

  @Post("certifications")
  addCertification(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.profiles.addCertification(user.id, body);
  }

  @Delete("certifications/:certId")
  deleteCertification(@CurrentUser() user: AuthenticatedUser, @Param("certId") certId: string) {
    return this.profiles.deleteCertification(user.id, certId);
  }
}
