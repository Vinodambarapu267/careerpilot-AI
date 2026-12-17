import { Injectable } from "@nestjs/common";
import { prisma } from "@repo/database";

@Injectable()
export class AuditService {
  async record(input: {
    userId?: string;
    action: string;
    resourceType: string;
    resourceId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await prisma.auditLog.create({
      data: {
        userId: input.userId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadata: (input.metadata ?? {}) as object,
      },
    });
  }
}
