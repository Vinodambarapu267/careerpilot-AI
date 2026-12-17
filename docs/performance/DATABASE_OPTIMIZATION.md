# Database Optimization Report

## PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)` Findings

Query tested against `job_platform_postgres`:
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, title, company, "countryCode", "workMode", "postedAt"
FROM "Job"
WHERE "isAvailable" = true AND "countryCode" = 'IN'
ORDER BY "postedAt" DESC NULLS LAST
LIMIT 20;
```

Observed plan (90 rows total: 56 `IN`, 34 non-`IN`):
- **Execution Time:** `4.604 ms` (`Seq Scan` + `top-N heapsort`, `Memory: 30kB`, `Buffers: shared hit=19`).
- **Existing Indexes Verified:**
  - `Job`: `@@index([isAvailable, countryCode, postedAt])`, `@@index([countryCode, workMode])`, `@@index([postedAt])`, `@@index([company])`
  - `JobSkill`: `@@index([jobId])`, `@@index([normalizedName])`
  - `MatchResult`: `@@index([userId, score])`
  - `Application`: `@@index([userId, status])`
  - `Notification`: `@@index([userId, readAt])`

Because the existing composite index `@@index([isAvailable, countryCode, postedAt])` already covers the primary India-first job query (and PostgreSQL only chose `Seq Scan` due to small table size of 90 rows), no blind indexes were added.
