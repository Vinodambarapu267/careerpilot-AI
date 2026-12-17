# CareerPilot AI (TruthfulApply) — Complete Project Specification & Architecture

**Version:** 2.2.0 (Simplified Individual Job-Seeker SaaS)  
**Last Updated:** 2026-12-17  
**Repository Type:** Turborepo + pnpm Monorepo (TypeScript)

---

## 1. Product Overview & Core Principles

**CareerPilot AI (TruthfulApply)** is an India-first, individual job-seeker SaaS platform for job discovery, persona-based matching, evidence-based resume tailoring, DOCX formatting preservation, and application tracking.

### Core Product Guarantees
1. **Individual Job-Seeker Focus:** Clean, distraction-free experience for individual candidates (no organization multi-tenancy or payment/subscription paywalls).
2. **Truthful Resume Tailoring:** Never fabricates skills, employment, metrics, or qualifications. Unverified skills can be suggested with missing-evidence notices and require explicit candidate approval before insertion.
3. **OOXML Formatting & Blank-Page Safety:** Preserves original DOCX styles, run-level formatting, tables, headers, footers, hyperlinks, and images, and removes root-cause blank pages without deleting intentional content or page breaks.
4. **Official Employer Redirects:** Applications redirect candidates to verified official employer application URLs rather than scraping or bypassing portal protections.
5. **India-First Discovery:** Defaults to India (`IN`) with Indian cities, INR/LPA/CTC salary normalization, and fresher-to-senior experience support, while permitting international filtering.

---

## 2. Monorepo Architecture

```text
.
├── apps/
│   ├── api/                 # NestJS REST API (port 3001, prefix /api/v1)
│   ├── web/                 # Next.js 15 App Router frontend (port 3000)
│   └── worker/              # BullMQ background job processor (Redis-backed)
├── packages/
│   ├── ai/                  # Multi-provider AI router (Gemini + OpenAI) & PII redaction
│   ├── contracts/           # Shared Zod schemas, skill taxonomy, matching engine (v2.2.0)
│   ├── database/            # Prisma ORM schema, migrations, and seed scripts (PostgreSQL)
│   ├── document/            # DOCX OOXML editor, preservation checker, blank-page remover, PDF tools
│   └── job-sources/         # Job source connectors, normalizer, deduplication, external search links
├── docs/
│   └── audit/               # Audit, migration, regression, and test execution reports
├── infrastructure/          # Scripts and infrastructure configs
├── .env.example             # Environment variable template
├── package.json             # Root workspace scripts (pnpm@12.26.0, turbo@2.3.3, node>=20)
└── turbo.json               # Turborepo task pipeline
```

### Technology Stack
- **Frontend:** Next.js 15.5.29 (App Router), React, TypeScript, Tailwind CSS, `lucide-react`
- **Backend API:** NestJS, TypeScript, `@nestjs/throttler` (rate limiting), Zod validation
- **Background Worker:** BullMQ + `ioredis` (Redis)
- **Database:** PostgreSQL + Prisma ORM (`v6.19.3`)
- **Document Processing:** `jszip`, `fast-xml-parser`, `mammoth`, `docx`, `pdf-lib`, `pdfjs-dist`, `file-type`
- **AI Providers:** Google Gemini (`gemini-2.5-flash`), OpenAI (`gpt-4o-mini` fallback)
- **Testing:** Vitest (`v2.1.8`) across packages and API

---

## 3. Database Schema (`packages/database/prisma/schema.prisma`)

### Identity & Candidate Persona Models
| Model | Purpose |
|---|---|
| `User` | Individual user account (`email`, `passwordHash`, `fullName`, Google OAuth metadata, privacy settings) |
| `Session` | Authenticated user session tokens and expiry |
| `CandidateProfile` | Candidate persona: `primaryTargetRole`, `acceptedAlternativeRoles`, `roleFamily`, `seniorityLevel`, `currentCountry`, `currentCity`, `targetCountries`, `targetLocations`, `preferredWorkModes`, `preferredEmploymentTypes`, `totalExperienceYears`, `isFresher`, `salaryCurrency`, `expectedSalaryMin`, `expectedSalaryMax`, `excludedSkills`, `excludedCompanies`, `workAuthorizationCountries` |
| `ProfileVersion` | Immutable versioned snapshots (`snapshot` JSON) of the verified candidate profile |
| `ProfileSkill` | Candidate skills with `verified` flag, `provenance` (`USER_ENTERED`, `RESUME_EXTRACTED`, `USER_CONFIRMED`), and `evidenceIds` |
| `Experience` & `ExperienceBullet` | Verified work/internship intervals (`startDate`, `endDate`, `isCurrent`, `isInternship`) and bullet points |
| `Education` | Academic qualifications kept separate from professional employment |
| `Project` | Academic/personal projects kept separate from professional employment |
| `Certification` | Candidate certifications |

### Documents, Evidence & Resume Tailoring Models
| Model | Purpose |
|---|---|
| `Document` | Uploaded private resume/JD files (`storageKey`, `mimeType`, `sha256`, `isPrimary`) |
| `DocumentExtraction` | Parsed raw text and structured extraction from uploaded documents |
| `Evidence` | Traceable evidence spans linking profile claims to source documents |
| `ResumeVersion` | Unlimited immutable resume version history (`parentVersionId`, `contentHash`, `storageKey`, `targetJobId`, `tailoringSessionId`) |
| `TailoringSession` | Independent or job-linked tailoring sessions (`jdRawText`, `jdTitle`, `jdCompany`, `comparisonReport`) |
| `ResumeChange` | Individual suggested/accepted/rejected/edited resume proposals (`section`, `originalText`, `proposedText`, `status`, `evidenceStatus`) |

### Job Discovery, Matching & Application Models
| Model | Purpose |
|---|---|
| `JobSourceBoard` | Registered and auto-discovered company career boards / ATS feeds (`source`, `companyName`, `careersUrl`, `approvalStatus`, `healthStatus`, `enabled`) |
| `Job` | Normalized job listings (`title`, `company`, `description`, `responsibilities`, `experienceMinYears`, `experienceMaxYears`, `countryCode`, `city`, `workMode`, `employmentType`, `salaryMin`, `salaryMax`, `salaryCurrency`, `isAvailable`, `postedAt`, `discoveredAt`, `lastVerifiedAt`) |
| `JobSource` | Provenance links per job (`sourceName`, `externalJobId`, `sourceUrl`) |
| `JobSkill` | Normalized job skills separated by `requirementType` (`REQUIRED` / `PREFERRED`) |
| `SavedSearch` | Saved candidate search queries |
| `SavedJob` | Candidate-bookmarked jobs |
| `MatchResult` | Cached matching evaluation (`score`, `eligibilityDecision`, `breakdown`, `explanation`) |
| `Application`, `ApplicationAnswer`, `ApplicationApproval`, `ApplicationEvent` | Application tracking lifecycle, user-managed status, and official redirect audit events |
| `Notification` | In-app notifications |
| `AIUsageLog` | AI token/request/cost tracking per user and provider |
| `AuditLog` | Security and system audit trail |

---

## 4. Shared Contracts & Unified Matching Engine (`packages/contracts`)

### Matching Engine (`packages/contracts/src/matching.ts`, `v2.2.0`)
The shared `evaluateJobMatch` function powers Recommended Jobs, Job Search, Dashboard recommendations, and background matching.

#### Eligibility Gates (Hard Constraints)
Before ranking, every job is evaluated against:
1. **Job Availability & Application URL:** Rejects unavailable/expired jobs or missing/invalid application URLs.
2. **Role & Role-Family Compatibility:** Checks `primaryTargetRole`, `acceptedAlternativeRoles`, and `roleFamily` compatibility (prevents unrelated roles with stray keyword overlap).
3. **Seniority Compatibility:** Prevents senior/architect roles from matching fresher profiles without required experience.
4. **Mandatory Core Skills:** Requires verified candidate skill overlap when `requiredSkills` are present (0 verified skill matches on a job with required skills -> `INELIGIBLE`). Preferred skills are never treated as hard rejection gates.
5. **Experience Compatibility:** Computes verified professional employment intervals (merging overlapping intervals, keeping internships and projects separate). Jobs with unknown experience requirements are marked `REVIEW` / unknown rather than auto-rejected.
6. **Location & Work-Mode Constraints:** Distinguishes India-based remote/hybrid/onsite from overseas onsite jobs.
7. **Candidate Exclusions:** Enforces `excludedSkills` and `excludedCompanies`.

#### Unified Overall-Relevance Classification
- **Eligibility Decisions (`EligibilityDecisionEnum`):** `ELIGIBLE`, `REVIEW`, `INELIGIBLE` (no rigid 4-skill cutoff).
- **Match Tiers (`MatchTierEnum`):**
  - `STRONG_MATCH` (eligible, score >= 75)
  - `GOOD_MATCH` (eligible, score >= 55)
  - `POTENTIAL_MATCH` (eligible, score < 55)
  - `NOT_ELIGIBLE` (failed hard eligibility gates)
- **Configurable Weighted Scoring:**
  - Role compatibility: 30%
  - Required skill match: 30%
  - Experience compatibility: 25%
  - Preferred skill match: 10%
  - Location / work-mode preferences: 5%
- **Skill Normalization & Evidence Rules:**
  - Normalizes aliases (e.g., `js` -> `JavaScript`, `nodejs` -> `Node.js`, `postgres` -> `PostgreSQL`) without double-counting aliases.
  - Distinguishes `Java` from `JavaScript`.
  - Unverified / project-only skills do not count as verified professional skills.
  - Clearly states match score represents job relevance, not hiring probability.

---

## 5. Multi-Source Job Discovery (`packages/job-sources`)

### Connectors (`packages/job-sources/src/connectors/`)
- **`indianapi.connector.ts`:** Primary India-first Jobs API connector (`https://jobs.indianapi.in`), handling pagination, rate limits, error handling, and provenance.
- **`greenhouse.connector.ts`:** Public Greenhouse ATS board connector.
- **`lever.connector.ts`:** Public Lever ATS board connector.
- **`ashby.connector.ts`:** Public Ashby ATS board connector.
- **`sample.connector.ts`:** Development/test sample connector.

### Normalization, Deduplication & External Search
- **`normalizer.ts`:** Normalizes titles, locations, Indian cities/states, INR/LPA/CTC/monthly salaries, skill aliases, experience bounds, and keeps `postedAt`, `discoveredAt`, and `lastVerifiedAt` distinct.
- **Deduplication (`deduplicateNormalizedJobs`):** Deduplicates across external IDs, canonical URLs, company, normalized title, and location while preserving source provenance.
- **`external-search.ts`:** Generates clearly labeled `EXTERNAL_SEARCH_ONLY` portal search links (e.g., Naukri, LinkedIn, Indeed, Glassdoor, Foundit, company career portals) without bypassing CAPTCHAs, logins, or anti-bot protections.

---

## 6. Document Processing, DOCX Preservation & Blank-Page Removal (`packages/document`)

| File | Responsibility |
|---|---|
| `extract.ts` | Validates MIME/magic bytes and extracts text from DOCX (`mammoth`) and PDF (`pdfjs-dist`). |
| `docx-editor.ts` | Section-aware OOXML editor; applies accepted proposals to exact text ranges while preserving paragraph/run properties (`w:rPr`, bold, italic, fonts, sizes, colors). |
| `preservation.ts` | 17-point OOXML integrity suite verifying tables, headers, footers, hyperlinks, images, styles, sections, and checksums. |
| `docx-blank-pages.ts` | Root-cause blank-page removal: removes leading, redundant middle, and trailing empty paragraphs/breaks in DOCX (`w:p`, `w:br`) and blank PDF pages (`pdf-lib` / `pdfjs-dist`) while preserving intentional page breaks, `w:sectPr`, and visual/drawing pages. |
| `render.ts` & `validation.ts` | PDF rendering helpers and DOCX/PDF structural validation. |

---

## 7. Multi-Provider AI Router (`packages/ai`)

- **`router.ts`:** Routes AI requests to primary provider (`gemini`, `gemini-2.5-flash`) with configurable fallback (`openai`, `gpt-4o-mini`).
- **`redaction.ts`:** Redacts PII before sending prompts to external AI providers.
- **Guardrails:** Configurable daily per-user request caps, max input character limits, max output tokens, and global daily budget controls.

---

## 8. Backend REST API (`apps/api`, prefix `/api/v1`)

### Authentication & Account
- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`
- `POST /auth/verify-email`, `POST /auth/forgot-password`, `POST /auth/reset-password`
- `GET /auth/providers`, `GET /auth/google`, `GET /auth/google/callback`
- `GET /me`, `GET /health`
- `GET /notifications`, `PATCH /notifications/:id/read`
- `GET /usage`, `GET /account/export`, `PATCH /account/privacy-settings`, `POST /account/deletion-request`

### Candidate Profile
- `GET /profile`, `PATCH /profile`, `GET /profile/versions`
- `POST /profile/skills`, `DELETE /profile/skills/:skillId`
- `POST /profile/experience`, `DELETE /profile/experience/:experienceId`
- `POST /profile/education`, `DELETE /profile/education/:educationId`
- `POST /profile/projects`, `DELETE /profile/projects/:projectId`
- `POST /profile/certifications`, `DELETE /profile/certifications/:certId`

### Documents
- `POST /documents`, `GET /documents`, `GET /documents/:documentId`, `GET /documents/:documentId/download`
- `POST /documents/:documentId/extract`, `POST /documents/:documentId/confirm-extraction`
- `POST /documents/:documentId/set-primary`, `DELETE /documents/:documentId`

### Jobs, Discovery & Matching
- `GET /jobs`, `GET /jobs/recommended`, `POST /jobs/search`, `GET /jobs/:jobId`
- `POST /jobs/:jobId/save`, `GET /saved-jobs`
- `POST /jobs/:jobId/match`, `GET /jobs/:jobId/match`, `POST /matches/recalculate`, `GET /matches`, `POST /matches/:matchId/feedback`
- Admin/System Source Management: `GET /job-boards`, `GET /sources/health`, `POST /sources/discover`, `PATCH /sources/:boardId`, `POST /sources/:boardId/approve`, `POST /sources/:boardId/disable`, `POST /jobs/sync-boards`, `POST /jobs/sync-indianapi`

### Resume Studio, Independent Tailoring & Version History
- `POST /jobs/:jobId/tailored-resume`
- `POST /tailoring-sessions/extract-jd`, `POST /tailoring-sessions/analyze`
- `POST /tailoring-sessions`, `GET /tailoring-sessions`, `GET /tailoring-sessions/:sessionId`
- `GET /resume-versions`, `GET /resume-versions/compare`, `GET /resume-versions/:resumeVersionId`
- `POST /resume-versions/:resumeVersionId/restore`
- `PATCH /resume-versions/:resumeVersionId/proposals/:proposalId` (Accept / Reject / Edit Manually / Restore Original)
- `GET /resume-versions/:resumeVersionId/diff`, `GET /resume-versions/:resumeVersionId/download`, `DELETE /resume-versions/:resumeVersionId`

### Applications
- `POST /applications`, `GET /applications`, `GET /applications/:applicationId`, `PATCH /applications/:applicationId`
- `POST /applications/:applicationId/approve`, `POST /applications/:applicationId/submit`, `POST /applications/:applicationId/mark-applied`, `PATCH /applications/:applicationId/status`

---

## 9. Frontend Web App (`apps/web`)

### Routes
| Route | Description |
|---|---|
| `/` | Landing / entry route |
| `/login`, `/register`, `/auth/callback` | Individual authentication & Google OAuth callback |
| `/dashboard` | Candidate overview, profile completeness, recent recommendations, and application summary |
| `/jobs` | Unified job discovery (`Recommended Jobs` & `All Matching Jobs`), India-first filters (query, country, city, work mode, employment type, experience, freshness, skills ANY/ALL, exclude skills, company, min match %, sort, broaden search, saved only), match-tier badges, and external portal search links |
| `/jobs/[id]` | Job detail view, full match explanation (matched/missing required & preferred skills, eligibility checks), official apply redirect, and Resume Studio launch |
| `/resume-studio` | Job-linked resume tailoring, proposal review (Accept/Reject/Edit/Restore), diff view, and formatted DOCX download |
| `/tailor-resume` | **Independent Resume Tailoring Form** — upload resume + paste or upload any JD, analyze requirements vs. evidence, review/approve proposals, generate & download tailored DOCX with version history |
| `/applications` | Saved jobs and application status tracker |
| `/profile` | Full candidate persona editor (target/alternative roles, role family, seniority, verified skills, work/internship experience, education, projects, certifications, locations, work modes, salary INR, exclusions) + resume upload/extraction |
| `/settings` | Privacy settings, data export, notifications, and account deletion |

---

## 10. Background Worker (`apps/worker/src/main.ts`)

BullMQ queues backed by Redis (`REDIS_URL`):
- **`document-processing`:** Verifies uploaded documents and writes audit logs.
- **`job-matching`:** Evaluates and persists `MatchResult` records for candidate-job pairs.
- **Scheduled Job Synchronization:** Recurring 6-hour synchronization (`Asia/Kolkata` timezone) across enabled connectors (`IndianAPI`, approved ATS boards) with exponential backoff, rate-limit handling, deduplication, and expired-job handling.

---

## 11. Environment Configuration (`.env.example`)

Key configuration groups:
- **Runtime & Origins:** `NODE_ENV`, `WEB_URL`, `API_URL`, `API_PORT`, `ALLOWED_ORIGINS`, `NEXT_PUBLIC_API_URL`, `ENABLE_SWAGGER`
- **Database & Queue:** `DATABASE_URL` (PostgreSQL), `REDIS_URL` (Redis)
- **Auth:** `AUTH_SECRET`, `AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **AI Router:** `AI_PRIMARY_PROVIDER`, `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_ENABLED`, `OPENAI_ENABLED`, `AI_MAX_REQUESTS_PER_USER_PER_DAY`, `AI_MAX_INPUT_CHARACTERS`, `AI_MAX_OUTPUT_TOKENS`, `AI_GLOBAL_DAILY_BUDGET_USD`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`
- **Job Sources:** `INDIANAPI_JOBS_ENABLED`, `INDIANAPI_API_KEY`, `INDIANAPI_JOBS_BASE_URL`, `INDIANAPI_JOBS_LIMIT`, `GREENHOUSE_ENABLED`, `LEVER_ENABLED`, `ASHBY_ENABLED`
- **Storage & Email:** `STORAGE_PROVIDER` (`local`/`s3`), `LOCAL_PRIVATE_STORAGE_PATH`, `S3_*`, `EMAIL_PROVIDER` (`console`/`resend`), `RESEND_API_KEY`, `EMAIL_FROM`
- **Security & Observability:** `MAX_UPLOAD_SIZE_MB`, `MALWARE_SCAN_ENABLED`, `LOG_LEVEL`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`

---

## 12. Local Development & Verification Commands

```bash
# Install dependencies
pnpm install

# Generate Prisma client & run migrations
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# Run development servers (web, api, worker)
pnpm dev

# Verification checks
pnpm typecheck   # TypeScript check across all 8 workspace packages
pnpm lint        # Lint check across all 8 workspace packages
pnpm test        # Vitest suite (11 test files, 48 tests)
pnpm build       # Production build for api, worker, and web
```
