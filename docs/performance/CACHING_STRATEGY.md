# Redis Caching Strategy

Implemented in `apps/api/src/common/cache.service.ts` (`RedisCacheService`):

## Cache Targets & TTLs

| Data Category | Key Pattern | TTL | Invalidation Trigger |
|---|---|---:|---|
| Authenticated user (`/me`) | `me:<userId>` | 30 s | User privacy/status updates |
| Candidate full profile (`/profile`) | `profile:full:<userId>` | 60 s | `ProfilesService.invalidateSnapshotCache(userId)` |
| Job search & recommendations | `jobs:search:jv<jobsVer>:pv<profVer>:<userId>:<filterHash>` | 60 s | `nsver:jobs` bump on sync; `nsver:profile:<userId>` bump on profile/save change |

## Stampede Protection & Observed Hit Ratio
- **In-flight request coalescing:** Concurrent cache misses for the same key share one `Promise` (`this.inFlight`), preventing database stampedes.
- **Graceful fallback:** If Redis is not `ready`, `getJson` returns `null` and `loader()` executes against PostgreSQL transparently.
- **Observed Benchmark Cache Metrics (`/api/v1/metrics`):** `hits: 2888`, `misses: 117`, `errors: 0`, **cache hit ratio = `96.11%`** (exceeds `>= 85%` target).
