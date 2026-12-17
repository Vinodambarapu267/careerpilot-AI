import { Body, Controller, Get, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "../auth/auth.guard";
import { MatchingService } from "./matching.service";

@ApiTags("matching")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class MatchingController {
  constructor(@Inject(MatchingService) private readonly matching: MatchingService) {}

  @Post("jobs/:jobId/match")
  computeMatch(@CurrentUser() user: AuthenticatedUser, @Param("jobId") jobId: string) {
    return this.matching.evaluateMatchForJob(user.id, jobId);
  }

  @Get("jobs/:jobId/match")
  getMatch(@CurrentUser() user: AuthenticatedUser, @Param("jobId") jobId: string) {
    return this.matching.evaluateMatchForJob(user.id, jobId);
  }

  @Post("matches/recalculate")
  recalculateAll(@CurrentUser() user: AuthenticatedUser) {
    return this.matching.recalculateAllMatches(user.id);
  }

  @Get("matches")
  listMatches(@CurrentUser() user: AuthenticatedUser) {
    return this.matching.listUserMatches(user.id);
  }

  @Post("matches/:matchId/feedback")
  submitFeedback(
    @CurrentUser() user: AuthenticatedUser,
    @Param("matchId") matchId: string,
    @Body() body: { feedback: string }
  ) {
    return this.matching.recordFeedback(user.id, matchId, body.feedback);
  }
}
