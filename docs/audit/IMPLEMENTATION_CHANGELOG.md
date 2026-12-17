# Implementation Changelog

## Deleted
- `apps/web/src/app/organizations/`
- `apps/web/src/app/billing/`
- `apps/api/src/organizations/`
- `apps/api/src/billing/`
- `apps/api/src/__tests__/saas-org-entitlements.test.ts`

## Added
- `packages/database/prisma/migrations/20261217010000_simplify_remove_org_billing/migration.sql`
- `docs/audit/PRODUCT_SIMPLIFICATION_REPORT.md`
- `docs/audit/REMOVED_FEATURES.md`
- `docs/audit/DATABASE_MIGRATION_REPORT.md`
- `docs/audit/TEST_EXECUTION_REPORT.md`
- `docs/audit/REGRESSION_REPORT.md`
- `docs/audit/IMPLEMENTATION_CHANGELOG.md`

## Modified
- `apps/api/src/app.module.ts` — Removed `OrganizationsController`, `OrganizationsService`, `EntitlementsController`, `EntitlementsService`.
- `packages/database/prisma/schema.prisma` — Removed Organization and Billing models and `User` relations.
- `packages/database/prisma/seed.ts` — Removed `subscriptionPlan` (`FREE`/`PREMIUM`) seed upserts.
- `packages/contracts/src/schemas.ts` — Removed `EXPLORE`, `source`, `feedType`, `minimumSkillThreshold`; added `MatchTierEnum` and `matchTier` (`v2.2.0`).
- `packages/contracts/src/matching.ts` — Removed rigid 4-skill threshold (`DEFAULT_MINIMUM_VERIFIED_SKILLS`); implemented unified relevance + `matchTier` (`STRONG_MATCH`, `GOOD_MATCH`, `POTENTIAL_MATCH`, `NOT_ELIGIBLE`).
- `apps/api/src/jobs/jobs.service.ts` — Removed `filters.source`, `EXPLORE` branching, and `getExploreJobs()`.
- `apps/api/src/jobs/jobs.controller.ts` — Removed `GET /jobs/explore`.
- `apps/web/src/components/AppShell.tsx` — Removed `Organizations` and `Plans & Quotas` nav items.
- `apps/web/src/app/jobs/page.tsx` — Removed `Source Health` panel/discover controls, `Sync India Jobs` button, `Source` filter dropdown, and `Recommended (4+) / Explore (1–3)` split; replaced with unified `Recommended Jobs` / `All Matching Jobs` and `matchTier` badges.
- `packages/contracts/src/__tests__/matching-persona.test.ts` — Updated assertions for unified overall relevance and `matchTier`.
- `apps/api/src/__tests__/jobs-search.test.ts` — Updated assertions for unified `getRecommendedJobs` without `getExploreJobs`.
