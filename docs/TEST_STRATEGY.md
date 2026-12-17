# Test Strategy & Verification Matrix

1. **Static Analysis:** `pnpm typecheck` & `pnpm lint` across all 8 workspace packages (`@repo/ai`, `@repo/contracts`, `@repo/database`, `@repo/document`, `@repo/job-sources`, `api`, `web`, `worker`).
2. **Unit & Service Tests (`pnpm test` via Vitest):**
   - `@repo/contracts`: `matching-persona.test.ts`, `nlp-evidence.test.ts` (including 5-state evidence lifecycle), `contracts.test.ts`.
   - `@repo/job-sources`: `job-sources.test.ts` (connectors, normalizer, deduplication, external search).
   - `@repo/ai`: `ai-router.test.ts` (routing, quota, disabled fallback).
   - `@repo/document`: `document.test.ts`, `preservation-suite.test.ts` (17-point OOXML integrity), `blank-pages.test.ts` (DOCX/PDF blank first/middle/final page removal).
   - `api`: `jobs-search.test.ts`, `independent-tailoring.test.ts`, `api-security.test.ts` (IDOR, stale approval hash, redirect-only tracking, fail-closed admin RBAC).
3. **Production Builds:** `pnpm --filter api build`, `pnpm --filter worker build`, `pnpm --filter web build`.
4. **Honest Limitations:**
   - Visual DOCX-to-PDF comparison requires LibreOffice (`soffice`); when absent, `visualValidationStatus` reports `SKIPPED_NO_LIBREOFFICE`.
   - Browser E2E (Playwright) is not currently configured in the repository.
