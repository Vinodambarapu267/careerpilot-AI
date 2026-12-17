# Requirement Traceability Matrix

| Requirement | Implementation Location | Verification / Test Evidence | Status |
|---|---|---|---|
| Individual accounts & no orgs/billing | `apps/api/src/auth/*`, `apps/web/src/components/AppShell.tsx` | `pnpm --filter web build` (18 routes, no `/organizations` or `/billing`) | `[x]` |
| Fail-closed admin RBAC for sources & manual sync | `apps/api/src/jobs/jobs.controller.ts` (`assertAdmin`), `apps/web/src/app/admin/sources/page.tsx` | `apps/api/src/__tests__/api-security.test.ts` | `[x]` |
| Auth rate limiting & OAuth state validation | `apps/api/src/auth/auth.controller.ts` (`@Throttle`, `oauth_state`) | `apps/api/src/__tests__/api-security.test.ts` | `[x]` |
| Redirect-only application tracking | `apps/api/src/applications/applications.controller.ts` (`POST /applications/:id/redirect`, `mark-applied`) | `apps/api/src/__tests__/api-security.test.ts` | `[x]` |
| Canonical 5-state evidence lifecycle | `packages/contracts/src/jd-nlp.ts` (`STRONG`, `MODERATE`, `SUGGESTED`, `MISSING`, `CONFLICTING`) | `packages/contracts/src/__tests__/nlp-evidence.test.ts` | `[x]` |
| Unified persona matching (`v2.2.0`) | `packages/contracts/src/matching.ts`, `apps/api/src/jobs/jobs.service.ts` | `packages/contracts/src/__tests__/matching-persona.test.ts`, `apps/api/src/__tests__/jobs-search.test.ts` | `[x]` |
| Source capability registry & external search separation | `packages/job-sources/src/external-search.ts` (`SOURCE_CAPABILITY_REGISTRY`) | `packages/job-sources/src/__tests__/job-sources.test.ts` | `[x]` |
| Independent resume tailoring (`/tailor-resume`) | `apps/api/src/resumes/resumes.controller.ts`, `apps/web/src/app/tailor-resume/page.tsx` | `apps/api/src/__tests__/independent-tailoring.test.ts` | `[x]` |
| DOCX OOXML preservation & blank-page removal | `packages/document/src/docx-editor.ts`, `preservation.ts`, `docx-blank-pages.ts` | `packages/document/src/__tests__/document.test.ts`, `preservation-suite.test.ts`, `blank-pages.test.ts` | `[x]` |
| Saved searches & version immutability guard | `apps/api/src/jobs/jobs.controller.ts`, `apps/api/src/resumes/resumes.service.ts` | `pnpm --filter api typecheck`, `pnpm --filter api test` | `[x]` |
| Notification preferences API | `apps/api/src/account/account.controller.ts` (`GET/PATCH /notifications/preferences`) | `pnpm --filter api typecheck` | `[x]` |
| Playwright E2E & LibreOffice visual rendering | No Playwright suite configured; LibreOffice optional in dev | Reported honestly as not run / skipped when unavailable | `[ ]` |
