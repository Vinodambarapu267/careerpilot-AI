import { existsSync } from "node:fs";
import { resolve } from "node:path";

for (const candidate of [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "../../.env"),
  resolve(__dirname, "../../../.env"),
]) {
  if (existsSync(candidate) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(candidate);
    break;
  }
}

import { Queue, Worker, Job as BullJob } from "bullmq";
import { prisma } from "@repo/database";
import { evaluateJobMatch, normalizeSkillName } from "@repo/contracts";
import {
  deduplicateNormalizedJobs,
  IndianApiJobsConnector,
  IndianApiSearchParams,
  normalizeRawJob,
} from "@repo/job-sources";

const redisConnection = {
  url: process.env.REDIS_URL || "redis://127.0.0.1:6380",
  maxRetriesPerRequest: null,
};

function createWorkers() {
  const docWorker = new Worker(
    "document-processing",
    async (job: BullJob<{ documentId: string; userId: string }>) => {
      const doc = await prisma.document.findFirst({
        where: { id: job.data.documentId, userId: job.data.userId },
      });
      if (!doc) {
        console.warn(`[worker:document-processing] Document ${job.data.documentId} not owned or missing`);
        return;
      }
      await prisma.auditLog.create({
        data: {
          userId: job.data.userId,
          action: "WORKER_DOCUMENT_VERIFIED",
          resourceType: "Document",
          resourceId: doc.id,
        },
      });
    },
    { connection: redisConnection, concurrency: 2 }
  );

  const matchWorker = new Worker(
    "job-matching",
    async (job: BullJob<{ userId: string; jobId: string }>) => {
      const targetJob = await prisma.job.findUnique({
        where: { id: job.data.jobId },
        include: { skills: true },
      });
      const profile = await prisma.candidateProfile.findUnique({
        where: { userId: job.data.userId },
        include: {
          user: true,
          skills: true,
          experiences: { include: { bullets: true } },
          education: true,
          projects: true,
          certifications: true,
          versions: { orderBy: { version: "desc" }, take: 1 },
        },
      });
      if (!targetJob || !profile || !profile.versions[0]) return;

      const snapshot = profile.versions[0].snapshot as any;
      const result = evaluateJobMatch(snapshot, {
        id: targetJob.id,
        title: targetJob.title,
        company: targetJob.company,
        description: targetJob.description,
        requiredSkills: targetJob.skills
          .filter((s) => s.requirementType === "REQUIRED")
          .map((s) => s.skillName),
        preferredSkills: targetJob.skills
          .filter((s) => s.requirementType === "PREFERRED")
          .map((s) => s.skillName),
        responsibilities: targetJob.responsibilities,
        experienceMinYears: targetJob.experienceMinYears,
        experienceMaxYears: targetJob.experienceMaxYears,
        countryCode: targetJob.countryCode,
        city: targetJob.city,
        workMode: targetJob.workMode,
        employmentType: targetJob.employmentType,
        remoteEligibleCountries: targetJob.remoteEligibleCountries,
        isAvailable: targetJob.isAvailable,
      });

      await prisma.matchResult.upsert({
        where: {
          userId_jobId_profileVersionId: {
            userId: job.data.userId,
            jobId: targetJob.id,
            profileVersionId: profile.versions[0].id,
          },
        },
        update: {
          score: result.overallScore,
          eligibilityDecision: result.eligibilityDecision,
          matchingVersion: result.matchingVersion,
          breakdown: result as object,
        },
        create: {
          userId: job.data.userId,
          jobId: targetJob.id,
          profileVersionId: profile.versions[0].id,
          score: result.overallScore,
          eligibilityDecision: result.eligibilityDecision,
          matchingVersion: result.matchingVersion,
          breakdown: result as object,
        },
      });
    },
    { connection: redisConnection, concurrency: 4 }
  );

  const notificationWorker = new Worker(
    "notifications",
    async (
      job: BullJob<{
        userId: string;
        title: string;
        body: string;
        type: string;
        dedupKey?: string;
      }>
    ) => {
      const user = await prisma.user.findUnique({
        where: { id: job.data.userId },
        select: { email: true, notifyEmailEnabled: true, notifyInAppEnabled: true },
      });
      if (!user) return;

      if (job.data.dedupKey) {
        const existing = await prisma.notification.findUnique({
          where: { dedupKey: job.data.dedupKey },
          select: { id: true },
        });
        if (existing) return;
      }

      if (user.notifyInAppEnabled) {
        await prisma.notification.create({
          data: {
            userId: job.data.userId,
            type: job.data.type,
            channel: "IN_APP",
            deliveryStatus: "DELIVERED",
            dedupKey: job.data.dedupKey,
            title: job.data.title,
            body: job.data.body,
          },
        });
      }

      if (user.notifyEmailEnabled && process.env.EMAIL_PROVIDER === "resend" && process.env.RESEND_API_KEY) {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM || "noreply@careerpilot.local",
            to: [user.email],
            subject: job.data.title,
            text: job.data.body,
          }),
          signal: AbortSignal.timeout(10000),
        }).catch((err) => {
          console.error("[worker:notifications] Email send failed:", err instanceof Error ? err.message : err);
        });
      } else if (user.notifyEmailEnabled && process.env.NODE_ENV !== "production") {
        console.info(JSON.stringify({ level: "info", event: "EMAIL_CONSOLE", userId: job.data.userId }));
      }
    },
    { connection: redisConnection, concurrency: 2 }
  );

  const jobSyncWorker = new Worker(
    "job-sync",
    async (job: BullJob<IndianApiSearchParams>) => {
      if (process.env.INDIANAPI_JOBS_ENABLED === "false") {
        console.info(JSON.stringify({ level: "info", event: "JOB_SYNC_SKIPPED_DISABLED" }));
        return;
      }

      const connector = new IndianApiJobsConnector();
      const { jobs } = await connector.searchJobs(job.data ?? {});
      const normalized = jobs.map(normalizeRawJob);
      const deduped = deduplicateNormalizedJobs(normalized);

      let upserted = 0;
      for (const item of deduped) {
        const record = item.primary;
        const existing = await prisma.job.findUnique({
          where: { contentFingerprint: record.contentFingerprint },
        });
        if (!existing) {
          await prisma.job.create({
            data: {
              title: record.title,
              normalizedTitle: record.normalizedTitle,
              company: record.company,
              description: record.description,
              responsibilities: record.responsibilities,
              experienceMinYears: record.experienceMinYears,
              experienceMaxYears: record.experienceMaxYears,
              employmentType: record.employmentType,
              workMode: record.workMode,
              locationText: record.locationText,
              city: record.city,
              countryCode: record.countryCode,
              salaryMin: record.salaryMin,
              salaryMax: record.salaryMax,
              salaryCurrency: record.salaryCurrency,
              postedAt: record.postedAt,
              sourceUpdatedAt: record.sourceUpdatedAt,
              lastSeenAt: new Date(),
              lastVerifiedAt: record.lastVerifiedAt,
              contentFingerprint: record.contentFingerprint,
              sources: {
                create: [
                  {
                    sourceName: record.sourceName,
                    sourceJobId: record.sourceJobId,
                    sourceUrl: record.sourceUrl,
                  },
                  ...item.additionalSources,
                ],
              },
              skills: {
                create: [
                  ...record.requiredSkills.map((s) => ({
                    skillName: s,
                    normalizedName: normalizeSkillName(s),
                    requirementType: "REQUIRED",
                  })),
                  ...record.preferredSkills.map((s) => ({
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
              sourceUpdatedAt: record.sourceUpdatedAt ?? existing.sourceUpdatedAt,
              isAvailable: true,
            },
          });
        }
      }

      await prisma.jobSourceBoard.updateMany({
        where: { source: "indianapi", enabled: true },
        data: { lastFetchedAt: new Date(), lastSuccessAt: new Date(), lastErrorCode: null },
      });

      // Only mark jobs with an explicit past application deadline as unavailable
      await prisma.job.updateMany({
        where: { isAvailable: true, deadlineAt: { lt: new Date() } },
        data: { isAvailable: false },
      });

      console.info(
        JSON.stringify({ level: "info", event: "JOB_SYNC_COMPLETED", fetched: jobs.length, upserted })
      );
    },
    { connection: redisConnection, concurrency: 1 }
  );

  for (const w of [docWorker, matchWorker, notificationWorker, jobSyncWorker]) {
    w.on("failed", (job, err) => {
      console.error(`[worker:${w.name}] Job ${job?.id} failed (attempt ${job?.attemptsMade}):`, err.message);
    });
  }

  return [docWorker, matchWorker, notificationWorker, jobSyncWorker];
}

async function scheduleDailyJobSync(): Promise<Queue | null> {
  if (process.env.INDIANAPI_JOBS_ENABLED === "false" || !process.env.INDIANAPI_API_KEY?.trim()) {
    return null;
  }

  const jobSyncQueue = new Queue("job-sync", { connection: redisConnection });
  await jobSyncQueue.upsertJobScheduler(
    "indianapi-six-hour-job-sync",
    { pattern: "0 */6 * * *", tz: "Asia/Kolkata" },
    {
      name: "indianapi-6h-sync",
      data: {},
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: 50,
        removeOnFail: 50,
      },
    }
  );
  return jobSyncQueue;
}

async function main() {
  console.info(JSON.stringify({ level: "info", msg: "Starting BullMQ workers" }));
  const workers = createWorkers();
  const jobSyncQueue = await scheduleDailyJobSync();

  const shutdown = async () => {
    console.info(JSON.stringify({ level: "info", msg: "Shutting down workers" }));
    await Promise.all([
      ...workers.map((w) => w.close()),
      ...(jobSyncQueue ? [jobSyncQueue.close()] : []),
    ]);
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Worker startup error:", err);
  process.exit(1);
});
