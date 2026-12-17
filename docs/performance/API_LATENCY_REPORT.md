# API Latency Report

## Server-Side Endpoint Percentiles (`GET /api/v1/metrics`, 25 Concurrent Workers)

| Endpoint | Baseline Client p95 | Post-Opt Server p50 | Post-Opt Server p95 | Post-Opt Server p99 | Post-Opt RPS |
|---|---:|---:|---:|---:|---:|
| `GET /health` | 813.72 ms | 32.46 ms | 49.25 ms | 56.71 ms | 654.7 |
| `GET /me` | 51.97 ms *(92% 429s)* | 19.12 ms | 67.22 ms | 98.97 ms | 470.3 |
| `GET /profile` | 107.04 ms *(84% 429s)* | 29.19 ms | 148.21 ms | 216.63 ms | 176.2 |
| `GET /jobs/recommended` | 1,326.01 ms | 73.41 ms | 256.19 ms | 301.74 ms | 144.4 |
| `POST /jobs/search` | 616.24 ms | 102.15 ms | 225.52 ms | 566.36 ms | 88.7 |
| `GET /matches` | 89.44 ms *(91% 429s)* | 313.93 ms | 808.23 ms | 916.43 ms | 28.7 |
| `GET /applications` | 17.40 ms *(97% 429s)* | 290.44 ms | 1,468.10 ms | 1,907.08 ms | 48.2 |
| `GET /notifications` | 25.93 ms *(96% 429s)* | 261.32 ms | 566.77 ms | 641.84 ms | 80.6 |

### Remaining Bottlenecks Observed
- Uncached user-specific list endpoints (`GET /matches`, `GET /applications`, `GET /notifications`) and `GET /jobs` (without default `recommendedOnly` cache hit) still query PostgreSQL directly on every request, exceeding `200 ms` p95 under 25 concurrent workers.
- Single-process local Node.js event-loop lag (`p95 = 89.52 ms`) under 25 concurrent workers contributes to tail latency.
