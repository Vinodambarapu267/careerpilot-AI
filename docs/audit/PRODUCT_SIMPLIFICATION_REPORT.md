# Product Simplification Report

**Date:** 2026-12-17  
**Project:** CareerPilot AI (`TruthfulApply`)  
**Scope:** Individual job-seeker SaaS simplification (removal of Organizations, Payment/Billing, rigid 4-skill recommendation threshold, `Hide Source` filter, and user-facing `Sync India Jobs` button).

## 1. Summary of Changes

1. **Removed Organizations:** Deleted all organization UI routes (`/organizations`), backend modules (`OrganizationsController`, `OrganizationsService`), Prisma models (`Organization`, `OrganizationMember`, `OrganizationInvite`, `ResumeShare`), and navigation entries.
2. **Removed Payment & Billing:** Deleted all billing/plans UI routes (`/billing`), backend modules (`EntitlementsController`, `EntitlementsService`), Prisma models (`SubscriptionPlan`, `UserSubscription`), seed plan records, and entitlement/quota test suite (`saas-org-entitlements.test.ts`).
3. **Unified Overall-Relevance Matching (`v2.2.0`):** Removed the rigid `DEFAULT_MINIMUM_VERIFIED_SKILLS = 4` gate, `minimumSkillThreshold`, and `EXPLORE` feed separation (`GET /api/jobs/explore` and `getExploreJobs()`). Replaced them with unified overall-relevance matching (`ELIGIBLE` / `REVIEW` / `INELIGIBLE`) and explainable `matchTier` classification (`STRONG_MATCH`, `GOOD_MATCH`, `POTENTIAL_MATCH`, `NOT_ELIGIBLE`).
4. **Simplified Job Search UI (`/jobs`):** Removed the `Source Health` panel/discover controls, `Sync India Jobs` button (`handleSyncBoards`), `Source` filter dropdown, and `Recommended (4+) / Explore (1–3)` split buttons. Replaced with clean `Recommended Jobs` and `All Matching Jobs` tabs and match-tier badges while retaining internal source provenance (`IndianAPI`, company boards, etc.) and automated background 6-hour synchronization.
5. **Simplified Navigation (`AppShell.tsx`):** Removed `Organizations` and `Plans & Quotas` from `NAV_ITEMS`, leaving individual-seeker routes: `Overview`, `Find Jobs`, `Resume Studio`, `Tailor Resume`, `Applications`, `Profile & Docs`, and `Settings & Privacy`.
