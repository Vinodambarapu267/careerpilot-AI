# Job Source Coverage & Classification

Defined programmatically in `packages/job-sources/src/external-search.ts` (`SOURCE_CAPABILITY_REGISTRY`):

| Source | Classification | Country Coverage | Permission / Access Basis | Sync Schedule | Production Eligible |
|---|---|---|---|---|---|
| `indianapi` (IndianAPI Jobs) | `OFFICIAL_API` | `IN` | Authenticated `INDIANAPI_API_KEY` | Every 6 hours (`Asia/Kolkata`) | Yes |
| `greenhouse` | `PUBLIC_ATS_FEED` | `IN`, `GLOBAL` | Official public Greenhouse Job Board API (admin-approved boards) | Every 6 hours (`Asia/Kolkata`) | Yes |
| `lever` | `PUBLIC_ATS_FEED` | `IN`, `GLOBAL` | Official public Lever Postings API (admin-approved boards) | Every 6 hours (`Asia/Kolkata`) | Yes |
| `ashby` | `PUBLIC_ATS_FEED` | `IN`, `GLOBAL` | Official public Ashby Job Posting API (admin-approved boards) | Every 6 hours (`Asia/Kolkata`) | Yes |
| `naukri`, `linkedin`, `indeed`, `glassdoor`, `foundit` | `EXTERNAL_SEARCH_ONLY` | `IN` / `GLOBAL` | Outbound search URL only; login/anti-bot/TOS respected | Not indexed | No (shown in separate External Search section) |
| `sample` | `SAMPLE_DEV_ONLY` | `IN` | Local development/test fixture | Manual/dev only | No |
