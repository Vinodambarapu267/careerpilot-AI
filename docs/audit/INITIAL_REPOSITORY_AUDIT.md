# Initial Repository Audit — CareerPilot AI (TruthfulApply)

**Audit Date:** 16 December 2026  
**Repository:** `c:\Users\ambar\OneDrive\Desktop\my folder\job applying application`  
**Stack:** Next.js 15, React, TypeScript, NestJS, PostgreSQL (Prisma v6.19.3), Redis, BullMQ, Zod, Turborepo (`pnpm@12.26.0`)

## 1. Monorepo Architecture Inspected
- `apps/web`: Next.js 15 App Router frontend (`/jobs`, `/jobs/[id]`, `/profile`, `/resume-studio`, `/applications`, `/dashboard`, `/settings`, `/login`, `/register`).
- `apps/api`: NestJS REST API (`/api/v1`) with `AuthGuard`, `ProfilesService`, `DocumentsService`, `JobsService`, `MatchingService`, `ResumesService`, `ApplicationsService`, `OrganizationsService`, `EntitlementsService`, `AccountController`.
- `apps/worker`: BullMQ workers (`document-processing`, `job-matching`, `notifications`, `job-sync` scheduled `0 */6 * * *` `Asia/Kolkata`).
- `packages/contracts`: Zod schemas, canonical skill taxonomy, `jd-nlp.ts`, `experience.ts`, `roles.ts`, `matching.ts` (`v2.1.0`).
- `packages/document`: `extract.ts`, `docx-editor.ts`, `docx-blank-pages.ts`, `render.ts` (`pdfjs-dist` + `pdf-lib`), `preservation.ts`.
- `packages/job-sources`: `IndianApiJobsConnector`, `GreenhouseConnector`, `LeverConnector`, `AshbyConnector`, `SampleBoardConnector`, `normalizer.ts`, `external-search.ts`.
- `packages/database`: Prisma schema + 4 additive SQL migrations + `seed.ts`.
- `packages/ai`: Multi-provider router (`gemini.provider.ts`, `openai.provider.ts`, `redaction.ts`).

## 2. Audit Summary (Baseline Findings & Current Status)
- **Job Discovery:** Replaced single-provider ATS-only assumption with hybrid `IndianApiJobsConnector` + `GreenhouseConnector` + `LeverConnector` + `AshbyConnector` + `SampleBoardConnector` + `EXTERNAL_SEARCH_ONLY` links (`external-search.ts`), plus `PENDING` company discovery & admin approval.
- **Matching:** Upgraded from 7-dimension keyword scoring to `evaluateJobMatch` (`v2.1.0`) with strict `MINIMUM_MATCHED_SKILLS = 4`, `ELIGIBLE` vs `EXPLORE` (1–3 skills) vs `INELIGIBLE` gates, and pre-pagination evaluation.
- **Resume Studio & Document Pipeline:** Fixed unverified skill leakage, summary keyword stuffing, cross-category duplicate skills, OOXML run-flattening (`setParagraphTextPreservingStyle`), and leading/middle/trailing blank pages (`cleanupUnintendedBlankPageNodes` + `removeConfidentlyBlankPdfPages`).
- **Live E2E Discovery:** Live E2E testing caught a `409 Conflict` in `ProfilesService.createProfileVersion()` on a new user's first `PATCH /profile`, which was fixed and verified (`200 OK`).
