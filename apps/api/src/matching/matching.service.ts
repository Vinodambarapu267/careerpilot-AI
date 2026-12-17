import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { evaluateJobMatch } from "@repo/contracts";
import { prisma } from "@repo/database";
import { ProfilesService } from "../profiles/profiles.service";

@Injectable()
export class MatchingService {
  constructor(@Inject(ProfilesService) private readonly profiles: ProfilesService) {}

  async evaluateMatchForJob(userId: string, jobId: string) {
    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: { skills: true, sources: true },
    });
    if (!job) throw new NotFoundException("Job not found.");

    const { snapshot, activeProfileVersionId } = await this.profiles.toVerifiedSnapshot(userId);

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

    return prisma.matchResult.upsert({
      where: {
        userId_jobId_profileVersionId: {
          userId,
          jobId: job.id,
          profileVersionId: activeProfileVersionId,
        },
      },
      update: {
        score: explanation.overallScore,
        eligibilityDecision: explanation.eligibilityDecision,
        matchingVersion: explanation.matchingVersion,
        breakdown: explanation as object,
      },
      create: {
        userId,
        jobId: job.id,
        profileVersionId: activeProfileVersionId,
        score: explanation.overallScore,
        eligibilityDecision: explanation.eligibilityDecision,
        matchingVersion: explanation.matchingVersion,
        breakdown: explanation as object,
      },
    });
  }

  async recalculateAllMatches(userId: string) {
    const [{ snapshot, activeProfileVersionId }, jobs] = await Promise.all([
      this.profiles.toVerifiedSnapshot(userId),
      prisma.job.findMany({
        where: { isAvailable: true },
        take: 250,
        orderBy: [{ postedAt: "desc" }, { discoveredAt: "desc" }],
        include: { skills: true, sources: true },
      }),
    ]);

    const chunkSize = 25;
    let recalculated = 0;
    for (let i = 0; i < jobs.length; i += chunkSize) {
      const chunk = jobs.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map((job) => {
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

          return prisma.matchResult.upsert({
            where: {
              userId_jobId_profileVersionId: {
                userId,
                jobId: job.id,
                profileVersionId: activeProfileVersionId,
              },
            },
            update: {
              score: explanation.overallScore,
              eligibilityDecision: explanation.eligibilityDecision,
              matchingVersion: explanation.matchingVersion,
              breakdown: explanation as object,
            },
            create: {
              userId,
              jobId: job.id,
              profileVersionId: activeProfileVersionId,
              score: explanation.overallScore,
              eligibilityDecision: explanation.eligibilityDecision,
              matchingVersion: explanation.matchingVersion,
              breakdown: explanation as object,
            },
          });
        })
      );
      recalculated += chunk.length;
    }

    return { recalculated };
  }

  async listUserMatches(userId: string) {
    return prisma.matchResult.findMany({
      where: { userId },
      orderBy: { score: "desc" },
      take: 50,
      include: {
        job: {
          include: { sources: true, skills: true },
        },
      },
    });
  }

  async recordFeedback(userId: string, matchId: string, feedback: string) {
    const existing = await prisma.matchResult.findFirst({
      where: { id: matchId, userId },
    });
    if (!existing) throw new NotFoundException("Match record not found.");
    return prisma.matchResult.update({
      where: { id: matchId },
      data: { userFeedback: feedback },
    });
  }
}
