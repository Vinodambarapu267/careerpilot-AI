# Load Test Results

**Benchmark Script:** `infrastructure/scripts/load-benchmark.mjs`  
**Target:** `http://127.0.0.1:3001/api/v1` (single local Node.js API process, PostgreSQL 5433, Redis 6380)

## Baseline vs. Post-Optimization Summary

- **Baseline (`CONCURRENCY=10`, `3000 ms` per endpoint):**
  - `GET /health`: `p95 = 813.72 ms`, `35.6 RPS`
  - `GET /jobs/recommended`: `p95 = 1,326.01 ms`, `17.2 RPS`
  - `POST /jobs/search`: `p95 = 616.24 ms`, `22.9 RPS`
  - `GET /me`, `/profile`, `/matches`, `/applications`, `/notifications`: `84%–97%` HTTP `429` errors due to global `120 req/min` throttler.

- **Post-Optimization (`CONCURRENCY=25`, `3000 ms` per endpoint):**
  - `GET /health`: `p95 = 73.92 ms` (client) / `49.25 ms` (server), `654.7 RPS`, `0.05%` errors
  - `GET /me`: `p95 = 103.63 ms` (client) / `67.22 ms` (server), `470.3 RPS`, `0%` errors
  - `GET /profile`: `p95 = 387.91 ms` (client) / `148.21 ms` (server), `176.2 RPS`, `0%` errors
  - `GET /jobs/recommended`: `p95 = 337.50 ms` (client) / `256.19 ms` (server), `144.4 RPS`, `0%` errors
  - `POST /jobs/search`: `p95 = 402.09 ms` (client) / `225.52 ms` (server), `88.7 RPS`, `0%` errors
  - **Cache hit ratio:** `96.11%` (`2888` hits / `117` misses, `0` errors)
  - **Memory:** `heapUsed = 108 MB`, `rss = 42 MB`

## Scope Limitations
- Short `3,000 ms` per-endpoint runs were executed; 10-minute normal, 15-minute 200+ RPS mixed, and 60-minute endurance runs (`k6`/`Artillery`) were **not** executed (`k6`/`artillery`/`autocannon` not installed).
