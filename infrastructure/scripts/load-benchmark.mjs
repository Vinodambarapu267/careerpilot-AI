import { performance } from "node:perf_hooks";

const BASE_URL = process.env.API_BASE_URL || "http://127.0.0.1:3001/api/v1";
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY || 20);
const DURATION_MS = Number(process.env.BENCH_DURATION_MS || 8000);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function ensureBenchmarkUser() {
  const email = process.env.BENCH_EMAIL || "bench-perf@careerpilot.local";
  const password = process.env.BENCH_PASSWORD || "BenchPass123!";
  let res = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    res = await fetch(`${BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, fullName: "Benchmark Candidate" }),
    });
  }
  if (!res.ok) {
    throw new Error(`Auth failed: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.sessionToken;
}

async function benchEndpoint(name, path, options = {}) {
  const latencies = [];
  let errors = 0;
  const start = performance.now();
  const deadline = start + DURATION_MS;

  async function worker() {
    while (performance.now() < deadline) {
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE_URL}${path}`, options);
        await res.arrayBuffer();
        if (!res.ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedSec = (performance.now() - start) / 1000;
  latencies.sort((a, b) => a - b);
  const sum = latencies.reduce((a, b) => a + b, 0);

  return {
    name,
    requests: latencies.length,
    errors,
    errorRatePct: latencies.length ? Number(((errors / latencies.length) * 100).toFixed(2)) : 0,
    rps: Number((latencies.length / elapsedSec).toFixed(1)),
    avgMs: latencies.length ? Number((sum / latencies.length).toFixed(2)) : 0,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  };
}

async function main() {
  const token = await ensureBenchmarkUser();
  const authHeaders = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const scenarios = [
    ["GET /health", "/health", { method: "GET" }],
    ["GET /me", "/me", { method: "GET", headers: authHeaders }],
    ["GET /profile", "/profile", { method: "GET", headers: authHeaders }],
    ["GET /jobs", "/jobs", { method: "GET", headers: authHeaders }],
    ["GET /jobs/recommended", "/jobs/recommended", { method: "GET", headers: authHeaders }],
    [
      "POST /jobs/search",
      "/jobs/search",
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ countryCode: "IN", recommendedOnly: true, page: 1, pageSize: 20 }),
      },
    ],
    ["GET /matches", "/matches", { method: "GET", headers: authHeaders }],
    ["GET /applications", "/applications", { method: "GET", headers: authHeaders }],
    ["GET /notifications", "/notifications", { method: "GET", headers: authHeaders }],
  ];

  const results = [];
  for (const [name, path, opts] of scenarios) {
    results.push(await benchEndpoint(name, path, opts));
  }

  console.log(JSON.stringify({ concurrency: CONCURRENCY, durationMs: DURATION_MS, results }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
