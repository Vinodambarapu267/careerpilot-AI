import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { Queue } from "bullmq";

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly queues = new Map<string, Queue>();
  private readonly redisConnection = {
    url: process.env.REDIS_URL || "redis://127.0.0.1:6380",
    maxRetriesPerRequest: null,
  };

  getQueue(name: string): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, {
        connection: this.redisConnection,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      });
      this.queues.set(name, q);
    }
    return q;
  }

  async enqueue(queueName: string, jobName: string, data: Record<string, unknown>, jobId?: string) {
    try {
      const q = this.getQueue(queueName);
      await q.add(jobName, data, jobId ? { jobId } : undefined);
      return { queued: true };
    } catch {
      // Allows API to degrade gracefully if Redis isn't running during simple local smoke tests
      return { queued: false };
    }
  }

  async onModuleDestroy() {
    await Promise.all(Array.from(this.queues.values()).map((q) => q.close()));
  }
}
