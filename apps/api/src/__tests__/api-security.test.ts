import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  document: {
    findFirst: vi.fn(),
  },
  application: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  applicationEvent: {
    create: vi.fn(),
  },
  applicationApproval: {
    findFirst: vi.fn().mockResolvedValue(null),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("@repo/database", () => ({
  prisma: mockPrisma,
}));

import { computeApprovalPayloadHash } from "@repo/contracts";
import { ApplicationsService } from "../applications/applications.service";
import { DocumentsService } from "../documents/documents.service";
import { JobsController } from "../jobs/jobs.controller";

describe("API security & approval integrity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects cross-user document access", async () => {
    mockPrisma.document.findFirst.mockResolvedValue(null);
    const docsService = new DocumentsService(
      {} as any,
      { record: vi.fn() } as any,
      {} as any,
      {} as any,
      {} as any
    );

    await expect(docsService.getOwnedDocument("user-b", "doc-owned-by-a")).rejects.toBeInstanceOf(
      NotFoundException
    );
    expect(mockPrisma.document.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: "doc-owned-by-a", userId: "user-b" }) })
    );
  });

  it("blocks application submission if payload changed after approval", async () => {
    const staleHash = computeApprovalPayloadHash({
      userId: "user-a",
      jobId: "job-1",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/1",
      resumeVersionId: "rv-1",
      coverLetter: "Original cover letter",
      answers: [{ question: "Notice?", answer: "Immediate" }],
    });

    mockPrisma.application.findFirst.mockResolvedValue({
      id: "app-1",
      userId: "user-a",
      jobId: "job-1",
      resumeVersionId: "rv-1",
      coverLetter: "Tampered or edited cover letter",
      status: "APPROVED",
      job: {
        isAvailable: true,
        directApplyPermitted: false,
        sources: [{ sourceUrl: "https://boards.greenhouse.io/acme/jobs/1" }],
      },
      answers: [{ question: "Notice?", answer: "Immediate" }],
      approvals: [{ id: "appr-1", isValid: true, payloadHash: staleHash }],
      events: [],
    });

    const appService = new ApplicationsService({ record: vi.fn() } as any);

    await expect(
      appService.submitApplication("user-a", "app-1", {
        idempotencyKey: "idem-key-123456",
        mode: "MANUAL_CONFIRMED",
      })
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("blocks direct automated submission when source does not permit it", async () => {
    const validHash = computeApprovalPayloadHash({
      userId: "user-a",
      jobId: "job-1",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/1",
      resumeVersionId: "rv-1",
      coverLetter: "Hello",
      answers: [],
    });

    mockPrisma.application.findFirst.mockResolvedValue({
      id: "app-1",
      userId: "user-a",
      jobId: "job-1",
      resumeVersionId: "rv-1",
      coverLetter: "Hello",
      status: "APPROVED",
      job: {
        isAvailable: true,
        directApplyPermitted: false,
        sources: [{ sourceUrl: "https://boards.greenhouse.io/acme/jobs/1" }],
      },
      answers: [],
      approvals: [{ id: "appr-1", isValid: true, payloadHash: validHash }],
      events: [],
    });

    const appService = new ApplicationsService({ record: vi.fn() } as any);

    await expect(
      appService.submitApplication("user-a", "app-1", {
        idempotencyKey: "idem-key-123456",
        mode: "DIRECT_CONNECTOR",
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("tracks official portal redirect without auto-marking application as applied or submitted", async () => {
    mockPrisma.application.findFirst.mockResolvedValue({
      id: "app-redirect-1",
      userId: "user-a",
      jobId: "job-1",
      resumeVersionId: "rv-1",
      status: "APPROVED",
      job: {
        isAvailable: true,
        sources: [{ sourceUrl: "https://careers.company.in/jobs/123" }],
      },
      answers: [],
      approvals: [],
      events: [],
    });
    mockPrisma.applicationEvent.create.mockResolvedValue({ id: "ev-1", eventType: "REDIRECTED" });

    const appService = new ApplicationsService({ record: vi.fn() } as any);
    const res = await appService.trackRedirect("user-a", "app-redirect-1");

    expect(res.redirectUrl).toBe("https://careers.company.in/jobs/123");
    expect(res.markedApplied).toBe(false);
    expect(res.status).toBe("APPROVED");
    expect(mockPrisma.application.update).not.toHaveBeenCalled();
  });

  it("enforces fail-closed admin RBAC on source management and manual sync endpoints", () => {
    const prevAdmin = process.env.ADMIN_EMAILS;
    try {
      delete process.env.ADMIN_EMAILS;
      const mockJobsService = {
        getSourceHealth: vi.fn().mockReturnValue({ boards: [] }),
        syncBoards: vi.fn().mockReturnValue({ ok: true }),
      } as any;
      const controller = new JobsController(mockJobsService);

      // Fail-closed when ADMIN_EMAILS is unset
      expect(() =>
        controller.getSourceHealth({ id: "u1", email: "candidate@example.com", fullName: "Candidate", sessionId: "s1" })
      ).toThrow(ForbiddenException);

      // Candidate blocked when ADMIN_EMAILS is set
      process.env.ADMIN_EMAILS = "admin@careerpilot.in";
      expect(() =>
        controller.syncBoards({ id: "u1", email: "candidate@example.com", fullName: "Candidate", sessionId: "s1" })
      ).toThrow(ForbiddenException);

      // Authorized admin allowed
      expect(
        controller.getSourceHealth({ id: "u2", email: "admin@careerpilot.in", fullName: "Admin", sessionId: "s2" })
      ).toEqual({ boards: [] });
    } finally {
      if (prevAdmin === undefined) delete process.env.ADMIN_EMAILS;
      else process.env.ADMIN_EMAILS = prevAdmin;
    }
  });
});
