# Performance Audit

**Date:** 2026-12-17  
**Environment:** Windows local dev (Node.js, NestJS API on port `3001`, PostgreSQL on port `5433`, Redis on port `6380`).

## 1. Identified Bottlenecks (Baseline)

1. **Global Throttler Saturation:** `ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }])` blocked authenticated read traffic after 120 requests/minute per IP, causing `92%–96%` HTTP `429` error rates on `/me`, `/profile`, `/matches`, `/applications`, and `/notifications` during concurrent load.
2. **Missing Redis Cache-Aside:** Every call to `GET /me`, `GET /profile`, `GET /jobs`, `GET /jobs/recommended`, and `POST /jobs/search` hit PostgreSQL directly and re-ran `evaluateJobMatch` across up to 500 jobs (`GET /jobs/recommended` baseline `p95 = 1,326.01 ms`).
3. **Unbounded Session Cache Eviction:** `AuthGuard` cleared the entire `sessionCache` map at 500 entries, risking thundering-herd cache misses.
4. **Compression & Keep-Alive:** `compression()` compressed every JSON response regardless of size, and HTTP `keepAliveTimeout` / `headersTimeout` were left at Node defaults.
5. **Missing Request Observability:** No `x-request-id`, `x-response-time-ms`, event-loop lag tracking, or cache hit/miss metrics endpoint.

## 2. Optimizations Implemented

- `apps/api/src/common/cache.service.ts`: Added `RedisCacheService` with cache-aside `getOrSet`, in-flight request coalescing (stampede protection), versioned namespaces (`nsver:jobs`, `nsver:profile:<userId>`), and hit/miss/error counters.
- `apps/api/src/common/observability.ts`: Added `observabilityMiddleware` (`x-request-id`, `x-response-time-ms`, bounded per-route p50/p95/p99 histograms, `monitorEventLoopDelay`).
- `apps/api/src/auth/auth.guard.ts`: Bounded `sessionCache` to 5,000 entries with single-entry FIFO eviction.
- `apps/api/src/main.ts`: Added `observabilityMiddleware`, `compression({ threshold: 4096 })`, `enableShutdownHooks()`, `keepAliveTimeout = 65_000`, and `headersTimeout = 66_000`.
- `apps/api/src/app.module.ts`: Tuned default `ThrottlerModule` read limit to `2000 / 60s` while preserving strict `@Throttle` limits on auth (`5–10 / 60s`) and admin sync (`5 / 60s`).
- `apps/api/src/jobs/jobs.service.ts`, `profiles/profiles.service.ts`, `auth/auth.service.ts`: Added Redis caching with automatic invalidation on profile updates, job syncs, and saved-job toggles.
- `apps/web/src/app/jobs/page.tsx`, `dashboard/page.tsx`: Added 300ms debounced search input and loading skeletons.
