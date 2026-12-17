import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  ApplicationStatus,
  ApplicationStatusEnum,
  ApproveApplicationSchema,
  computeApprovalPayloadHash,
  CreateApplicationSchema,
  SubmitApplicationSchema,
} from "@repo/contracts";
import { prisma } from "@repo/database";
import { AuditService } from "../common/audit.service";

@Injectable()
export class ApplicationsService {
  constructor(@Inject(AuditService) private readonly audit: AuditService) {}

  async createApplication(userId: string, rawBody: unknown) {
    const input = CreateApplicationSchema.parse(rawBody);
    const job = await prisma.job.findUnique({
      where: { id: input.jobId },
      include: { sources: true },
    });
    if (!job) throw new NotFoundException("Job not found.");

    const resumeVersion = await prisma.resumeVersion.findFirst({
      where: { id: input.resumeVersionId, userId },
    });
    if (!resumeVersion) throw new NotFoundException("Resume version not found for current user.");

    const existingActive = await prisma.application.findFirst({
      where: {
        userId,
        jobId: input.jobId,
        status: { in: ["APPROVED", "SUBMITTED", "ASSESSMENT", "INTERVIEW", "OFFER"] },
      },
    });
    if (existingActive) {
      throw new ConflictException(
        "An active or submitted application already exists for this job."
      );
    }

    const created = await prisma.application.create({
      data: {
        userId,
        jobId: input.jobId,
        resumeVersionId: input.resumeVersionId,
        coverLetter: input.coverLetter ?? null,
        status: "AWAITING_APPROVAL",
        submissionMode: job.directApplyPermitted ? "DIRECT_CONNECTOR" : "MANUAL_ASSISTED",
        notes: input.notes,
        answers: {
          create: input.answers.map((a) => ({ question: a.question, answer: a.answer })),
        },
        events: {
          create: [
            {
              eventType: "CREATED",
              details: { resumeVersionId: input.resumeVersionId },
            },
          ],
        },
      },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
      },
    });

    await this.audit.record({
      userId,
      action: "APPLICATION_CREATED",
      resourceType: "Application",
      resourceId: created.id,
    });

    return created;
  }

  async listApplications(userId: string) {
    return prisma.application.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" }, take: 1 },
        events: { orderBy: { createdAt: "desc" }, take: 5 },
      },
    });
  }

  async getOwnedApplication(userId: string, applicationId: string) {
    const app = await prisma.application.findFirst({
      where: { id: applicationId, userId },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!app) throw new NotFoundException("Application not found.");
    return app;
  }

  async updateDraft(
    userId: string,
    applicationId: string,
    body: {
      resumeVersionId?: string;
      coverLetter?: string;
      answers?: Array<{ question: string; answer: string }>;
      notes?: string;
    }
  ) {
    const app = await this.getOwnedApplication(userId, applicationId);
    if (app.status === "SUBMITTED") {
      throw new ConflictException("Cannot edit an already-submitted application.");
    }

    if (body.answers) {
      await prisma.applicationAnswer.deleteMany({ where: { applicationId: app.id } });
      await prisma.applicationAnswer.createMany({
        data: body.answers.map((a) => ({
          applicationId: app.id,
          question: a.question,
          answer: a.answer,
        })),
      });
    }

    // Any change to resumeVersionId, coverLetter, or answers invalidates prior approval
    const contentChanged =
      body.resumeVersionId !== undefined ||
      body.coverLetter !== undefined ||
      body.answers !== undefined;

    if (contentChanged) {
      await prisma.applicationApproval.updateMany({
        where: { applicationId: app.id, isValid: true },
        data: { isValid: false, invalidatedAt: new Date() },
      });
    }

    return prisma.application.update({
      where: { id: app.id },
      data: {
        ...(body.resumeVersionId ? { resumeVersionId: body.resumeVersionId } : {}),
        ...(body.coverLetter !== undefined ? { coverLetter: body.coverLetter } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(contentChanged ? { status: "AWAITING_APPROVAL" } : {}),
      },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
      },
    });
  }

  async approveApplication(userId: string, applicationId: string, rawBody: unknown) {
    ApproveApplicationSchema.parse(rawBody);
    const app = await this.getOwnedApplication(userId, applicationId);

    if (!app.job.isAvailable) {
      throw new ConflictException("Job listing is no longer marked available.");
    }

    const sourceUrl = app.job.sources[0]?.sourceUrl ?? "";
    const payloadHash = computeApprovalPayloadHash({
      userId,
      jobId: app.jobId,
      sourceUrl,
      resumeVersionId: app.resumeVersionId,
      coverLetter: app.coverLetter,
      answers: app.answers.map((a) => ({ question: a.question, answer: a.answer })),
    });

    await prisma.applicationApproval.updateMany({
      where: { applicationId: app.id, isValid: true },
      data: { isValid: false, invalidatedAt: new Date() },
    });

    const approval = await prisma.applicationApproval.create({
      data: {
        applicationId: app.id,
        userId,
        jobId: app.jobId,
        sourceUrl,
        resumeVersionId: app.resumeVersionId,
        answersSnapshot: app.answers.map((a) => ({
          question: a.question,
          answer: a.answer,
        })) as object,
        payloadHash,
        isValid: true,
      },
    });

    await prisma.resumeVersion.update({
      where: { id: app.resumeVersionId },
      data: { isApproved: true },
    });

    const updated = await prisma.application.update({
      where: { id: app.id },
      data: {
        status: "APPROVED",
        events: {
          create: {
            eventType: "APPROVED",
            details: { approvalId: approval.id, payloadHash },
          },
        },
      },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
      },
    });

    await this.audit.record({
      userId,
      action: "APPLICATION_APPROVED",
      resourceType: "Application",
      resourceId: app.id,
      metadata: { payloadHash },
    });

    return updated;
  }

  async trackRedirect(userId: string, applicationId: string) {
    const app = await this.getOwnedApplication(userId, applicationId);
    const sourceUrl = app.job.sources[0]?.sourceUrl ?? "";
    if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) {
      throw new BadRequestException("No valid official employer application URL is available for this job.");
    }

    const redirectedAt = new Date().toISOString();
    await prisma.applicationEvent.create({
      data: {
        applicationId: app.id,
        eventType: "REDIRECTED",
        details: { sourceUrl, redirectedAt, note: "Redirected to official employer portal; not marked applied." },
      },
    });

    await this.audit.record({
      userId,
      action: "APPLICATION_REDIRECTED",
      resourceType: "Application",
      resourceId: app.id,
      metadata: { sourceUrl, redirectedAt },
    });

    return {
      applicationId: app.id,
      redirectUrl: sourceUrl,
      redirectedAt,
      status: app.status,
      markedApplied: false,
    };
  }

  async submitApplication(userId: string, applicationId: string, rawBody: unknown) {
    const input = SubmitApplicationSchema.parse(rawBody);
    const app = await this.getOwnedApplication(userId, applicationId);

    const latestApproval = app.approvals.find((a) => a.isValid);
    if (!latestApproval) {
      throw new BadRequestException(
        "No valid explicit approval found. Please review and approve the current payload first."
      );
    }

    const sourceUrl = app.job.sources[0]?.sourceUrl ?? "";
    const currentHash = computeApprovalPayloadHash({
      userId,
      jobId: app.jobId,
      sourceUrl,
      resumeVersionId: app.resumeVersionId,
      coverLetter: app.coverLetter,
      answers: app.answers.map((a) => ({ question: a.question, answer: a.answer })),
    });

    if (currentHash !== latestApproval.payloadHash) {
      await prisma.applicationApproval.update({
        where: { id: latestApproval.id },
        data: { isValid: false, invalidatedAt: new Date() },
      });
      await prisma.application.update({
        where: { id: app.id },
        data: { status: "AWAITING_APPROVAL" },
      });
      throw new ConflictException(
        "Application payload changed after approval. Re-approval is required before redirect."
      );
    }

    if (input.mode === "DIRECT_CONNECTOR" && !app.job.directApplyPermitted) {
      throw new BadRequestException(
        "Direct automated submission is not permitted for this source. Use the official employer redirect."
      );
    }

    await prisma.applicationApproval.update({
      where: { id: latestApproval.id },
      data: { idempotencyKey: input.idempotencyKey },
    });

    // Redirect-only guarantee: opening/preparing official portal redirect never auto-marks APPLIED/SUBMITTED.
    const updated = await prisma.application.update({
      where: { id: app.id },
      data: {
        submissionMode: "MANUAL_ASSISTED",
        events: {
          create: {
            eventType: "REDIRECTED",
            details: {
              mode: "MANUAL_ASSISTED",
              payloadHash: currentHash,
              idempotencyKey: input.idempotencyKey,
              sourceUrl,
              note: "Redirect tracked; candidate must explicitly confirm submission via mark-applied.",
            },
          },
        },
      },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
      },
    });

    await this.audit.record({
      userId,
      action: "APPLICATION_REDIRECTED",
      resourceType: "Application",
      resourceId: app.id,
      metadata: { payloadHash: currentHash, idempotencyKey: input.idempotencyKey, sourceUrl },
    });

    return updated;
  }

  async updateStatus(userId: string, applicationId: string, rawStatus: string, notes?: string) {
    const status = ApplicationStatusEnum.parse(rawStatus) as ApplicationStatus;
    const app = await this.getOwnedApplication(userId, applicationId);

    const updated = await prisma.application.update({
      where: { id: app.id },
      data: {
        status,
        ...(notes !== undefined ? { notes } : {}),
        events: {
          create: {
            eventType: "STATUS_CHANGED",
            details: { from: app.status, to: status, notes },
          },
        },
      },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
      },
    });

    await this.audit.record({
      userId,
      action: "APPLICATION_STATUS_CHANGED",
      resourceType: "Application",
      resourceId: app.id,
      metadata: { status },
    });

    return updated;
  }

  async markAppliedDirect(
    userId: string,
    applicationId: string,
    externalConfirmationRef?: string
  ) {
    const app = await this.getOwnedApplication(userId, applicationId);
    const sourceUrl = app.job.sources[0]?.sourceUrl ?? "";

    const updated = await prisma.application.update({
      where: { id: app.id },
      data: {
        status: "SUBMITTED",
        submissionMode: "DIRECT_OFFICIAL_LINK",
        externalConfirmRef:
          externalConfirmationRef || `OFFICIAL-PORTAL-${new Date().toISOString().slice(0, 10)}`,
        events: {
          create: {
            eventType: "SUBMITTED_DIRECT_LINK",
            details: { sourceUrl },
          },
        },
      },
      include: {
        job: { include: { sources: true } },
        resumeVersion: true,
        answers: true,
        approvals: { orderBy: { approvedAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
      },
    });

    await this.audit.record({
      userId,
      action: "APPLICATION_MARKED_APPLIED_DIRECT",
      resourceType: "Application",
      resourceId: app.id,
      metadata: { sourceUrl },
    });

    return updated;
  }
}
