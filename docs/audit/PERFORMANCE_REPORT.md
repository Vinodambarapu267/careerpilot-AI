# Performance Report — CareerPilot AI

**Audit Date:** 16–17 December 2026

## 1. Bottlenecks Identified & Fixed
1. **Unbounded Session Lookups (`apps/api/src/auth/auth.guard.ts`):** Every authenticated request queried `prisma.session.findUnique` with full `include: { user: true }`. Added a 15-second TTL in-memory session cache (max 500 entries) and narrowed `select` to `id`, `email`, `fullName`, `status`, `expiresAt`, `revokedAt`.
2. **Repeated Profile Snapshot Rebuilds (`apps/api/src/profiles/profiles.service.ts`):** Added a 30-second TTL snapshot cache invalidated automatically in `createProfileVersion()`.
3. **Sequential N+1 Matching Recalculation (`apps/api/src/matching/matching.service.ts`):** Replaced sequential `evaluateMatchForJob` loops with single `findMany` + chunked `Promise.all` upserts (chunks of 25), and bounded `listUserMatches` with `take: 50`.
4. **Missing Database Indexes (`packages/database/prisma/migrations/20261216010000_latency_indexes/migration.sql`):** Added `Job_isAvailable_countryCode_postedAt_idx` and `JobSkill_normalizedName_idx`.

## 2. Measured Live API Latencies (`127.0.0.1:3001` against PostgreSQL)
| Endpoint | Measured Latency | Status |
| :--- | :--- | :--- |
| `GET /api/v1/sources/health` | **8ms** | `200` |
| `GET /api/v1/organizations/:id/shared-resumes` | **10ms** | `200` |
| `GET /api/v1/profile` (unauthenticated) | **15ms** | `401` |
| `POST /api/v1/account/deletion-request` | **16ms** | `201` |
| `GET /api/v1/jobs/recommended` | **25ms** | `200` |
| `GET /api/v1/jobs/explore` | **26ms** | `200` |
| `GET /api/v1/billing/entitlements` | **29ms** | `200` |
| `POST /api/v1/organizations` | **31ms** | `201` |
| `GET /api/v1/profile` (warm) | **43ms** | `200` |
| `POST /api/v1/jobs/search` | **66ms** | `201` |
| `POST /api/v1/auth/login` | **67ms** | `201` |
| `PATCH /api/v1/profile` | **165ms** | `200` |
| `POST /api/v1/auth/register` | **185ms** | `201` |

All measured endpoints are under **200ms** in warm steady-state execution.
