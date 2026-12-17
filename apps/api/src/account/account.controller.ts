import { Body, Controller, Get, Inject, Optional, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { prisma } from "@repo/database";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "../auth/auth.guard";
import { AuditService } from "../common/audit.service";
import { RedisCacheService } from "../common/cache.service";
import { getObservabilityMetrics } from "../common/observability";

@ApiTags("system-and-account")
@Controller()
export class AccountController {
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Optional() @Inject(RedisCacheService) private readonly cache?: RedisCacheService
  ) {}

  @Get("health")
  async health() {
    let db = "ok";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      db = "unavailable";
    }
    return {
      status: db === "ok" ? "ok" : "degraded",
      database: db,
      aiPrimaryProvider: process.env.AI_PRIMARY_PROVIDER || "gemini",
      openaiEnabled: process.env.OPENAI_ENABLED === "true",
      paidFallbackEnabled: process.env.AI_FALLBACK_ENABLED === "true",
      timestamp: new Date().toISOString(),
    };
  }

  @Get("metrics")
  metrics() {
    return {
      ...getObservabilityMetrics(),
      cache: this.cache?.getStats() ?? { enabled: false },
    };
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Get("notifications")
  listNotifications(@CurrentUser() user: AuthenticatedUser) {
    return prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Patch("notifications/:id/read")
  markRead(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return prisma.notification.updateMany({
      where: { id, userId: user.id },
      data: { readAt: new Date() },
    });
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Get("notifications/preferences")
  async getNotificationPreferences(@CurrentUser() user: AuthenticatedUser) {
    const record = await prisma.user.findUnique({
      where: { id: user.id },
      select: { notifyEmailEnabled: true, notifyInAppEnabled: true },
    });
    return {
      notifyEmailEnabled: record?.notifyEmailEnabled ?? true,
      notifyInAppEnabled: record?.notifyInAppEnabled ?? true,
      essentialSecurityEmailsAlwaysEnabled: true,
    };
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Patch("notifications/preferences")
  async updateNotificationPreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { notifyEmailEnabled?: boolean; notifyInAppEnabled?: boolean }
  ) {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(body.notifyEmailEnabled !== undefined
          ? { notifyEmailEnabled: body.notifyEmailEnabled }
          : {}),
        ...(body.notifyInAppEnabled !== undefined
          ? { notifyInAppEnabled: body.notifyInAppEnabled }
          : {}),
      },
      select: { notifyEmailEnabled: true, notifyInAppEnabled: true },
    });
    await this.audit.record({
      userId: user.id,
      action: "NOTIFICATION_PREFERENCES_UPDATED",
      resourceType: "User",
      resourceId: user.id,
      metadata: updated,
    });
    return {
      ...updated,
      essentialSecurityEmailsAlwaysEnabled: true,
    };
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Get("usage")
  async getUsage(@CurrentUser() user: AuthenticatedUser) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [todayCount, logs] = await Promise.all([
      prisma.aIUsageLog.count({
        where: { userId: user.id, createdAt: { gte: startOfDay }, status: "SUCCESS" },
      }),
      prisma.aIUsageLog.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

    return {
      dailyLimit: Number(process.env.AI_MAX_REQUESTS_PER_USER_PER_DAY ?? "10"),
      usedToday: todayCount,
      primaryProvider: process.env.AI_PRIMARY_PROVIDER || "gemini",
      openaiEnabled: process.env.OPENAI_ENABLED === "true",
      paidFallbackEnabled: process.env.AI_FALLBACK_ENABLED === "true",
      globalDailyBudgetUsd: Number(process.env.AI_GLOBAL_DAILY_BUDGET_USD ?? "0"),
      recentLogs: logs,
    };
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Get("account/export")
  async exportData(@CurrentUser() user: AuthenticatedUser) {
    const [account, profile, documents, resumeVersions, applications, auditLogs] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: user.id },
          select: {
            id: true,
            email: true,
            fullName: true,
            status: true,
            aiConsentGrantedAt: true,
            createdAt: true,
          },
        }),
        prisma.candidateProfile.findUnique({
          where: { userId: user.id },
          include: {
            skills: true,
            experiences: { include: { bullets: true } },
            education: true,
            projects: true,
            certifications: true,
            versions: true,
          },
        }),
        prisma.document.findMany({ where: { userId: user.id } }),
        prisma.resumeVersion.findMany({ where: { userId: user.id } }),
        prisma.application.findMany({
          where: { userId: user.id },
          include: { answers: true, approvals: true, events: true },
        }),
        prisma.auditLog.findMany({ where: { userId: user.id }, take: 100 }),
      ]);

    await this.audit.record({
      userId: user.id,
      action: "ACCOUNT_DATA_EXPORTED",
      resourceType: "User",
      resourceId: user.id,
    });

    return {
      exportedAt: new Date().toISOString(),
      account,
      profile,
      documents,
      resumeVersions,
      applications,
      auditLogs,
    };
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Patch("account/privacy-settings")
  async updatePrivacy(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      aiConsentGranted?: boolean;
      notifyEmailEnabled?: boolean;
      notifyInAppEnabled?: boolean;
    }
  ) {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(body.aiConsentGranted !== undefined
          ? {
              aiConsentGrantedAt: body.aiConsentGranted ? new Date() : null,
              aiConsentVersion: body.aiConsentGranted ? "2026-12-08" : null,
            }
          : {}),
        ...(body.notifyEmailEnabled !== undefined
          ? { notifyEmailEnabled: body.notifyEmailEnabled }
          : {}),
        ...(body.notifyInAppEnabled !== undefined
          ? { notifyInAppEnabled: body.notifyInAppEnabled }
          : {}),
      },
      select: {
        id: true,
        aiConsentGrantedAt: true,
        aiConsentVersion: true,
        notifyEmailEnabled: true,
        notifyInAppEnabled: true,
      },
    });
    return updated;
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Post("account/deletion-request")
  async requestDeletion(@CurrentUser() user: AuthenticatedUser) {
    await prisma.user.update({
      where: { id: user.id },
      data: { status: "DELETION_REQUESTED" },
    });
    await this.audit.record({
      userId: user.id,
      action: "ACCOUNT_DELETION_REQUESTED",
      resourceType: "User",
      resourceId: user.id,
    });
    return {
      status: "DELETION_REQUESTED",
      message: "Account marked for deletion. Sessions will be revoked upon confirmation.",
    };
  }
}
