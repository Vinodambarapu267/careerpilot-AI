import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  document: {
    findFirst: vi.fn(),
  },
  application: {
    findFirst: vi.fn(),
    update: vi.fn(),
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
});
