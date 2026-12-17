import { Injectable, OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";

export interface CacheStats {
  enabled: boolean;
  connected: boolean;
  hits: number;
  misses: number;
  sets: number;
  errors: number;
  hitRatioPct: number;
}

@Injectable()
export class RedisCacheService implements OnModuleDestroy {
  private client: Redis | null = null;
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private hits = 0;
  private misses = 0;
  private sets = 0;
  private errors = 0;

  constructor() {
    const url = process.env.REDIS_URL || "redis://127.0.0.1:6380";
    try {
      this.client = new Redis(url, {
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        lazyConnect: true,
        connectTimeout: 1500,
      });
      this.client.on("error", () => {
        this.errors++;
      });
      this.client.connect().catch(() => undefined);
    } catch {
      this.client = null;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.client || this.client.status !== "ready") return null;
    try {
      const raw = await this.client.get(key);
      if (!raw) {
        this.misses++;
        return null;
      }
      this.hits++;
      return JSON.parse(raw) as T;
    } catch {
      this.errors++;
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.client || this.client.status !== "ready") return;
    try {
      await this.client.set(key, JSON.stringify(value), "EX", Math.max(1, ttlSeconds));
      this.sets++;
    } catch {
      this.errors++;
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.client || this.client.status !== "ready" || keys.length === 0) return;
    try {
      await this.client.del(...keys);
    } catch {
      this.errors++;
    }
  }

  async getNamespaceVersion(namespace: string): Promise<string> {
    if (!this.client || this.client.status !== "ready") return "1";
    try {
      const v = await this.client.get(`nsver:${namespace}`);
      return v || "1";
    } catch {
      return "1";
    }
  }

  async bumpNamespaceVersion(namespace: string): Promise<void> {
    if (!this.client || this.client.status !== "ready") return;
    try {
      await this.client.incr(`nsver:${namespace}`);
    } catch {
      this.errors++;
    }
  }

  /**
   * Cache-aside with in-flight request coalescing to prevent cache stampedes.
   */
  async getOrSet<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.getJson<T>(key);
    if (cached !== null) return cached;

    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    const promise = (async () => {
      try {
        const fresh = await loader();
        await this.setJson(key, fresh, ttlSeconds);
        return fresh;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  getStats(): CacheStats {
    const total = this.hits + this.misses;
    return {
      enabled: this.client !== null,
      connected: this.client?.status === "ready",
      hits: this.hits,
      misses: this.misses,
      sets: this.sets,
      errors: this.errors,
      hitRatioPct: total > 0 ? Number(((this.hits / total) * 100).toFixed(2)) : 0,
    };
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }
}
