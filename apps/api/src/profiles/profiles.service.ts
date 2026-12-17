import { Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import {
  calculateVerifiedExperience,
  CandidateProfileInputSchema,
  CertificationSchema,
  EducationSchema,
  ExperienceSchema,
  normalizeSkillName,
  ProfileSkillSchema,
  ProjectSchema,
  SeniorityLevel,
  VerifiedProfileSnapshot,
} from "@repo/contracts";
import { prisma } from "@repo/database";
import { AuditService } from "../common/audit.service";
import { RedisCacheService } from "../common/cache.service";

@Injectable()
export class ProfilesService {
  private readonly snapshotCache = new Map<
    string,
    { snapshot: VerifiedProfileSnapshot; activeProfileVersionId: string; expiresAt: number }
  >();

  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Optional() @Inject(RedisCacheService) private readonly cache?: RedisCacheService
  ) {}

  invalidateSnapshotCache(userId: string) {
    this.snapshotCache.delete(userId);
    this.cache?.del(`profile:full:${userId}`).catch(() => undefined);
    this.cache?.bumpNamespaceVersion(`profile:${userId}`).catch(() => undefined);
  }

  async getOrCreateProfile(userId: string) {
    const loader = async () => {
      let profile = await prisma.candidateProfile.findUnique({
        where: { userId },
        include: {
          user: { select: { fullName: true, email: true } },
          skills: true,
          experiences: { include: { bullets: { orderBy: { sortOrder: "asc" } } } },
          education: true,
          projects: true,
          certifications: true,
          versions: { orderBy: { version: "desc" }, take: 5 },
        },
      });

      if (!profile) {
        profile = await prisma.candidateProfile.create({
          data: { userId },
          include: {
            user: { select: { fullName: true, email: true } },
            skills: true,
            experiences: { include: { bullets: { orderBy: { sortOrder: "asc" } } } },
            education: true,
            projects: true,
            certifications: true,
            versions: { orderBy: { version: "desc" }, take: 5 },
          },
        });
      }

      return profile;
    };

    return this.cache ? this.cache.getOrSet(`profile:full:${userId}`, 60, loader) : loader();
  }

  async toVerifiedSnapshot(userId: string): Promise<{
    snapshot: VerifiedProfileSnapshot;
    activeProfileVersionId: string;
  }> {
    const cached = this.snapshotCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        snapshot: cached.snapshot,
        activeProfileVersionId: cached.activeProfileVersionId,
      };
    }

    const profile = await this.getOrCreateProfile(userId);
    let latestVersion = profile.versions[0];

    const expCalc = calculateVerifiedExperience(
      profile.experiences.map((e) => ({
        startDate: e.startDate,
        endDate: e.endDate,
        isCurrent: e.isCurrent,
        isInternship: e.isInternship,
        verified: e.verified,
      }))
    );
    const computedExperienceYears =
      profile.experiences.length > 0
        ? expCalc.verifiedProfessionalYears
        : profile.totalExperienceYears;

    const snapshot: VerifiedProfileSnapshot = {
      fullName: profile.user.fullName,
      headline: profile.headline ?? undefined,
      summary: profile.summary ?? undefined,
      currentCountry: profile.currentCountry,
      currentCity: profile.currentCity ?? undefined,
      targetCountries: profile.targetCountries,
      targetLocations: profile.targetLocations,
      targetRoles: profile.targetRoles,
      primaryTargetRole: profile.primaryTargetRole ?? profile.targetRoles[0] ?? undefined,
      acceptedAlternativeRoles: profile.acceptedAlternativeRoles ?? [],
      roleFamily: profile.roleFamily ?? undefined,
      seniorityLevel: (profile.seniorityLevel as SeniorityLevel) ?? "UNKNOWN",
      preferredWorkModes: profile.preferredWorkModes,
      preferredEmploymentTypes: profile.preferredEmploymentTypes,
      totalExperienceYears: computedExperienceYears,
      isFresher: profile.isFresher,
      noticePeriodDays: profile.noticePeriodDays,
      expectedSalaryMin: profile.expectedSalaryMin,
      expectedSalaryMax: profile.expectedSalaryMax,
      salaryCurrency: profile.salaryCurrency,
      excludedSkills: profile.excludedSkills,
      excludedCompanies: profile.excludedCompanies,
      workAuthorizationCountries: profile.workAuthorizationCountries,
      portfolioUrl: profile.portfolioUrl ?? "",
      githubUrl: profile.githubUrl ?? "",
      linkedinUrl: profile.linkedinUrl ?? "",
      skills: profile.skills.map((s) => ({
        id: s.id,
        name: s.name,
        normalizedName: s.normalizedName,
        category: s.category ?? undefined,
        yearsOfUse: s.yearsOfUse ?? undefined,
        verified: s.verified,
        provenance: s.provenance,
        evidenceIds: s.evidenceIds,
      })),
      experiences: profile.experiences.map((e) => ({
        id: e.id,
        employer: e.employer,
        title: e.title,
        location: e.location ?? undefined,
        startDate: e.startDate,
        endDate: e.endDate,
        isCurrent: e.isCurrent,
        isInternship: e.isInternship,
        bullets: e.bullets.map((b) => b.text),
        evidenceIds: [],
        verified: e.verified,
        provenance: e.provenance,
      })),
      education: profile.education.map((ed) => ({
        id: ed.id,
        institution: ed.institution,
        qualification: ed.qualification,
        fieldOfStudy: ed.fieldOfStudy ?? undefined,
        dates: ed.dates ?? undefined,
        grade: ed.grade ?? undefined,
        verified: ed.verified,
        provenance: ed.provenance,
      })),
      projects: profile.projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        technologies: p.technologies,
        url: p.url ?? "",
        evidenceIds: p.evidenceIds,
        verified: p.verified,
        provenance: p.provenance,
      })),
      certifications: profile.certifications.map((c) => ({
        id: c.id,
        name: c.name,
        issuer: c.issuer ?? undefined,
        issueDate: c.issueDate ?? undefined,
        credentialUrl: c.credentialUrl ?? "",
        verified: c.verified,
        provenance: c.provenance,
      })),
    };

    if (!latestVersion) {
      latestVersion = await prisma.profileVersion.create({
        data: {
          profileId: profile.id,
          version: 1,
          snapshot: snapshot as object,
        },
      });
    }

    if (this.snapshotCache.size > 500) {
      this.snapshotCache.clear();
    }
    this.snapshotCache.set(userId, {
      snapshot,
      activeProfileVersionId: latestVersion.id,
      expiresAt: Date.now() + 30_000,
    });

    return { snapshot, activeProfileVersionId: latestVersion.id };
  }

  async createProfileVersion(userId: string) {
    this.invalidateSnapshotCache(userId);
    const profile = await this.getOrCreateProfile(userId);
    const { snapshot } = await this.toVerifiedSnapshot(userId);
    const maxRes = await prisma.profileVersion.aggregate({
      where: { profileId: profile.id },
      _max: { version: true },
    });
    const nextVersion = (maxRes._max.version ?? 0) + 1;
    await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { activeVersionNumber: nextVersion },
    });
    return prisma.profileVersion.create({
      data: {
        profileId: profile.id,
        version: nextVersion,
        snapshot: snapshot as object,
      },
    });
  }

  async updateProfile(userId: string, rawBody: unknown) {
    const input = CandidateProfileInputSchema.partial().parse(rawBody);
    const profile = await this.getOrCreateProfile(userId);

    if (input.fullName) {
      await prisma.user.update({
        where: { id: userId },
        data: { fullName: input.fullName },
      });
    }

    const { fullName: _omit, ...profileFields } = input;
    await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: profileFields,
    });

    await this.createProfileVersion(userId);
    await this.audit.record({
      userId,
      action: "PROFILE_UPDATED",
      resourceType: "CandidateProfile",
      resourceId: profile.id,
    });

    return this.getOrCreateProfile(userId);
  }

  async getVersions(userId: string) {
    const profile = await this.getOrCreateProfile(userId);
    return prisma.profileVersion.findMany({
      where: { profileId: profile.id },
      orderBy: { version: "desc" },
    });
  }

  async addSkill(userId: string, rawBody: unknown) {
    const input = ProfileSkillSchema.parse(rawBody);
    const profile = await this.getOrCreateProfile(userId);
    const created = await prisma.profileSkill.create({
      data: {
        profileId: profile.id,
        name: input.name.trim(),
        normalizedName: normalizeSkillName(input.name),
        category: input.category,
        yearsOfUse: input.yearsOfUse,
        verified: input.verified,
        provenance: input.provenance,
        evidenceIds: input.evidenceIds,
      },
    });
    await this.createProfileVersion(userId);
    return created;
  }

  async deleteSkill(userId: string, skillId: string) {
    const profile = await this.getOrCreateProfile(userId);
    const existing = await prisma.profileSkill.findFirst({
      where: { id: skillId, profileId: profile.id },
    });
    if (!existing) throw new NotFoundException("Skill not found for current user.");
    await prisma.profileSkill.delete({ where: { id: skillId } });
    await this.createProfileVersion(userId);
    return { deleted: true };
  }

  async addExperience(userId: string, rawBody: unknown) {
    const input = ExperienceSchema.parse(rawBody);
    const profile = await this.getOrCreateProfile(userId);
    const created = await prisma.experience.create({
      data: {
        profileId: profile.id,
        employer: input.employer,
        title: input.title,
        location: input.location,
        startDate: input.startDate,
        endDate: input.endDate,
        isCurrent: input.isCurrent,
        isInternship: input.isInternship,
        verified: input.verified,
        provenance: input.provenance,
        bullets: {
          create: input.bullets.map((text, idx) => ({ text, sortOrder: idx })),
        },
      },
      include: { bullets: true },
    });
    await this.createProfileVersion(userId);
    return created;
  }

  async deleteExperience(userId: string, experienceId: string) {
    const profile = await this.getOrCreateProfile(userId);
    const existing = await prisma.experience.findFirst({
      where: { id: experienceId, profileId: profile.id },
    });
    if (!existing) throw new NotFoundException("Experience not found for current user.");
    await prisma.experience.delete({ where: { id: experienceId } });
    await this.createProfileVersion(userId);
    return { deleted: true };
  }

  async addEducation(userId: string, rawBody: unknown) {
    const input = EducationSchema.parse(rawBody);
    const profile = await this.getOrCreateProfile(userId);
    const created = await prisma.education.create({
      data: {
        profileId: profile.id,
        institution: input.institution,
        qualification: input.qualification,
        fieldOfStudy: input.fieldOfStudy,
        dates: input.dates,
        grade: input.grade,
        verified: input.verified,
        provenance: input.provenance,
      },
    });
    await this.createProfileVersion(userId);
    return created;
  }

  async deleteEducation(userId: string, educationId: string) {
    const profile = await this.getOrCreateProfile(userId);
    const existing = await prisma.education.findFirst({
      where: { id: educationId, profileId: profile.id },
    });
    if (!existing) throw new NotFoundException("Education entry not found.");
    await prisma.education.delete({ where: { id: educationId } });
    await this.createProfileVersion(userId);
    return { deleted: true };
  }

  async addProject(userId: string, rawBody: unknown) {
    const input = ProjectSchema.parse(rawBody);
    const profile = await this.getOrCreateProfile(userId);
    const created = await prisma.project.create({
      data: {
        profileId: profile.id,
        name: input.name,
        description: input.description,
        technologies: input.technologies,
        url: input.url || null,
        verified: input.verified,
        provenance: input.provenance,
      },
    });
    await this.createProfileVersion(userId);
    return created;
  }

  async deleteProject(userId: string, projectId: string) {
    const profile = await this.getOrCreateProfile(userId);
    const existing = await prisma.project.findFirst({
      where: { id: projectId, profileId: profile.id },
    });
    if (!existing) throw new NotFoundException("Project not found.");
    await prisma.project.delete({ where: { id: projectId } });
    await this.createProfileVersion(userId);
    return { deleted: true };
  }

  async addCertification(userId: string, rawBody: unknown) {
    const input = CertificationSchema.parse(rawBody);
    const profile = await this.getOrCreateProfile(userId);
    const created = await prisma.certification.create({
      data: {
        profileId: profile.id,
        name: input.name,
        issuer: input.issuer,
        issueDate: input.issueDate,
        credentialUrl: input.credentialUrl || null,
        verified: input.verified,
        provenance: input.provenance,
      },
    });
    await this.createProfileVersion(userId);
    return created;
  }

  async deleteCertification(userId: string, certId: string) {
    const profile = await this.getOrCreateProfile(userId);
    const existing = await prisma.certification.findFirst({
      where: { id: certId, profileId: profile.id },
    });
    if (!existing) throw new NotFoundException("Certification not found.");
    await prisma.certification.delete({ where: { id: certId } });
    await this.createProfileVersion(userId);
    return { deleted: true };
  }
}
