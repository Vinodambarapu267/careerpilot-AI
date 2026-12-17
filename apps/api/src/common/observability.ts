import { randomUUID } from "node:crypto";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import type { NextFunction, Request, Response } from "express";

const MAX_SAMPLES = 500;
const routeDurations = new Map<string, number[]>();
const statusCounts = { ok: 0, clientErr: 0, serverErr: 0 };

const elHistogram = monitorEventLoopDelay({ resolution: 20 });
elHistogram.enable();

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

export function observabilityMiddleware(req: Request, res: Response, next: NextFunction) {
  const reqId = (req.headers["x-request-id"] as string) || randomUUID();
  res.setHeader("x-request-id", reqId);

  const start = performance.now();
  const origEnd = res.end.bind(res);
  res.end = ((...args: any[]) => {
    const ms = performance.now() - start;
    if (!res.headersSent) {
      res.setHeader("x-response-time-ms", ms.toFixed(2));
    }

    const routeKey = `${req.method} ${req.path}`;
    let arr = routeDurations.get(routeKey);
    if (!arr) {
      if (routeDurations.size > 200) routeDurations.clear();
      arr = [];
      routeDurations.set(routeKey, arr);
    }
    arr.push(ms);
    if (arr.length > MAX_SAMPLES) arr.shift();

    if (res.statusCode >= 500) statusCounts.serverErr++;
    else if (res.statusCode >= 400) statusCounts.clientErr++;
    else statusCounts.ok++;

    return origEnd(...args);
  }) as any;

  next();
}

export function getObservabilityMetrics() {
  const mem = process.memoryUsage();
  const routes: Record<string, { count: number; p50Ms: number; p95Ms: number; p99Ms: number }> = {};

  for (const [route, samples] of routeDurations.entries()) {
    const sorted = [...samples].sort((a, b) => a - b);
    routes[route] = {
      count: sorted.length,
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
      p99Ms: percentile(sorted, 99),
    };
  }

  return {
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
    },
    eventLoopLagMs: {
      p50: Number((elHistogram.percentile(50) / 1e6).toFixed(2)),
      p95: Number((elHistogram.percentile(95) / 1e6).toFixed(2)),
      p99: Number((elHistogram.percentile(99) / 1e6).toFixed(2)),
    },
    statusCounts: { ...statusCounts },
    routes,
  };
}
