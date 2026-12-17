# AI Job Application Platform

**Upload your resume once. Discover relevant jobs from curated public ATS boards. Understand why they match. Enhance your original `.docx` resume with evidence-backed edits. Apply through official employer portals with explicit confirmation.**

---

## 1. Architecture & Technology Stack

- **Frontend**: Next.js 15 (App Router) + React + TypeScript + Tailwind CSS (`apps/web`, port `3000`)
- **Backend API**: NestJS + TypeScript modular REST API (`/api/v1`, Swagger `/api/docs`, `apps/api`, port `3001`)
- **Background Workers**: BullMQ + Redis (`apps/worker`)
- **Database & ORM**: PostgreSQL 17 + Prisma ORM (`packages/database`)
- **AI Providers**: Google Gemini (`@google/genai`, active when `GEMINI_API_KEY` is set) + OpenAI adapter (`openai`, disabled by default) behind `AIRouter` (`packages/ai`)
- **Document Processing**: `mammoth`, `pdfjs-dist`, `jszip`, `fast-xml-parser`, `docx` (`packages/document`)
- **Job Sources**: Greenhouse, Lever, Ashby public board connectors + offline sample feed (`packages/job-sources`)
- **Validation & Testing**: Zod (`packages/contracts`), Vitest

---

## 2. Implemented Workflows & Honest Limitations

### Assisted Application Workflow (No Silent Auto-Apply)
- Public ATS endpoints (Greenhouse, Lever, Ashby) are **read-only** (`applicationSubmission: false`, `globalSearch: false`).
- **Assisted portal flow**: Clicking **Apply on Official Site** opens the employer's official `sourceUrl` in a new tab. **Opening the portal never automatically changes application status to `APPLIED` or `SUBMITTED`.**
- You must explicitly click **Confirm I Submitted on Portal** (or update the status) after completing your application on the employer's site.
- Automated `DIRECT_CONNECTOR` submission is blocked unless a job source explicitly permits it (`directApplyPermitted: true`).

### ₹0 Initial API Budget Target vs. Operating Costs
- **₹0/month** is the **initial development API spending target**, not a guarantee of zero total operating costs in production.
- **Google Gemini Free Tier**: Active when `GEMINI_API_KEY` is configured. Check Google's live pricing and terms — free-tier submissions may be used by Google to improve products, so **use synthetic or redacted resumes during development**.
- **OpenAI Adapter**: Implemented in `packages/ai` but **strictly disabled** by default (`OPENAI_ENABLED=false`, `AI_FALLBACK_ENABLED=false`, `AI_GLOBAL_DAILY_BUDGET_USD=0`). A Gemini `429`/quota error will never silently fall back to paid OpenAI calls.
- **Offline Deterministic Fallbacks**: When `GEMINI_API_KEY` is blank, resume extraction and JD/evidence matching run locally using deterministic NLP rules at ₹0.

### Job-Match Scoring & Non-Overlapping Experience Filters
- **Stage 1 (Hard Eligibility Constraints)**: Evaluates target/work-authorization countries, minimum experience, employment type, excluded skills, and excluded companies separately from the score.
- **Stage 2 (7-Dimension Compatibility Score)**:
  - Required skills coverage (`35%`)
  - Experience alignment (`20%`, fresher-friendly for `<=1 yr` roles with internships/projects)
  - Responsibilities & relevant work (`15%`)
  - Preferred skills (`10%`)
  - Location & work-mode preference (`10%`)
  - Education & certifications (`5%`)
  - Role & domain relevance (`5%`)
- **Disclaimer**: Match scores indicate profile-to-job compatibility against your verified canonical profile — **not** hiring probability.
- **Experience Filter Bands (Non-Overlapping)**: Fresher/Entry (`0–1 yrs`), Junior (`1–3 yrs`), Mid-level (`3–5 yrs`), Senior (`5+ yrs`).

### Document-Preservation-First Resume Tailoring
- **Original Resume Immutability**: Uploaded `.docx`/`.pdf` files are stored privately with SHA-256 checksums and are never overwritten.
- **OOXML Preservation**: `packages/document` parses `word/document.xml` into stable `sectionId` and `paragraphId` references, applies **only user-accepted/edited proposals** (`Accept`, `Reject`, `Edit Manually`, `Restore Original`) to a copy of the original `.docx`, and validates that sections, styles, tables, headers, footers, hyperlinks, and images remain intact.
- **Honest Limitation**: Complex Word layouts (e.g., textboxes, SmartArt, or `.pdf` uploads) cannot be edited in-place with OOXML layout preservation. Silent template conversion is **disabled** — tailoring requires an uploaded `.docx` resume and explicitly reports any layout limitation instead of silently switching templates.
- **Visual Validation**: When LibreOffice (`soffice`) is installed, original and tailored `.docx` files are rendered to PDF to compare page counts; when absent, `visualValidationStatus` reports `SKIPPED_NO_LIBREOFFICE`.

---

## 3. Setup Instructions

### Prerequisites
- Node.js `>=20`
- `pnpm` (`npm install -g pnpm`)
- Docker Desktop (for PostgreSQL 17 & Redis 7)

> **pnpm Build Scripts Note**: `pnpm-workspace.yaml` explicitly configures `allowBuilds` for `@nestjs/core`, `@prisma/client`, `@prisma/engines`, `esbuild`, `msgpackr-extract`, and `prisma` (with `@scarf/scarf: false`) so `pnpm install` runs cleanly under pnpm v10/v12 strict dependency build policies.

### Windows (PowerShell)
```powershell
pnpm install
Copy-Item .env.example .env
docker compose up -d
pnpm db:generate
pnpm db:push
pnpm db:seed
pnpm sample:generate
pnpm dev
```

### macOS / Linux (bash/zsh)
```bash
pnpm install
cp .env.example .env
docker compose up -d
pnpm db:generate
pnpm db:push
pnpm db:seed
pnpm sample:generate
pnpm dev
```

- **Web App**: http://localhost:3000
- **API**: http://localhost:3001/api/v1
- **Swagger / OpenAPI Docs**: http://localhost:3001/api/docs

---

## 4. Environment Variables & Infrastructure Ports

| Variable | Default in `.env.example` | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgresql://postgres:postgres@127.0.0.1:5433/job_platform` | PostgreSQL 17 (port `5433` avoids Windows local `5432` conflicts) |
| `REDIS_URL` | `redis://127.0.0.1:6380` | Redis 7 for BullMQ (port `6380` avoids Windows local `6379` conflicts) |
| `AUTH_SECRET` | `dev-only-change-me-...` | Session signing secret (use 32+ random chars in production) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | *(empty)* | Optional Google OAuth 2.0 (`http://localhost:3001/api/v1/auth/google/callback`) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | *(empty)* / `gemini-2.5-flash` | Optional Gemini free-tier AI provider |
| `OPENAI_ENABLED` / `AI_FALLBACK_ENABLED` / `AI_GLOBAL_DAILY_BUDGET_USD` | `false` / `false` / `0` | Paid fallback guardrails |
| `STORAGE_PROVIDER` / `LOCAL_PRIVATE_STORAGE_PATH` | `local` / `./.private-storage` | Private file storage |
| `EMAIL_PROVIDER` | `console` | Console logging locally; `resend` for hosted email |

---

## 5. Database, Prisma Workflows, Security & Privacy

- **Prisma Workflows**:
  - `pnpm db:generate`: generates `@prisma/client` from `packages/database/prisma/schema.prisma`
  - `pnpm db:push`: syncs schema to local dev PostgreSQL
  - `pnpm db:migrate`: creates versioned SQL migrations (`prisma migrate dev`) for team/production workflows
  - `pnpm db:seed`: seeds synthetic fresher (`aarav.fresher@example.test`) and senior (`priya.senior@example.test`) accounts (password: `TestPass123!`) plus curated job boards and sample jobs.
- **Database Architecture**: UUID primary keys, strict `userId` ownership on profiles, documents, resume versions, applications, notifications, and audit logs, plus immutable `ProfileVersion` and `ApplicationApproval` payload hashes.
- **Security & Privacy**:
  - Magic-byte signature validation on uploads (`%PDF-` and OOXML `PK` ZIP structure).
  - Private storage outside the web root with authenticated downloads only.
  - PII redaction (`redactSensitivePII`) strips Aadhaar, PAN, emails, and phone numbers before sending text to external LLMs.
  - Untrusted resume/JD text is wrapped in passive data delimiters (`wrapUntrustedContent`).
  - Users can export all data (`GET /api/v1/account/export`) or request deletion (`POST /api/v1/account/deletion-request`) from `/settings`.

---

## 6. Key API Endpoints (`/api/v1`)

- **Auth**: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/google`, `GET /auth/google/callback`, `GET /me`
- **Profile**: `GET /profile`, `PATCH /profile`, `GET /profile/versions`, `POST /profile/skills`, `POST /profile/experience`, `POST /profile/education`, `POST /profile/projects`, `POST /profile/certifications`
- **Documents**: `POST /documents`, `GET /documents`, `GET /documents/:id/download`, `POST /documents/:id/extract`, `POST /documents/:id/confirm-extraction`, `DELETE /documents/:id`
- **Jobs & Matching**: `POST /jobs/search`, `POST /jobs/sync-boards`, `GET /jobs/:id`, `POST /jobs/:id/match`, `POST /matches/recalculate`
- **Resumes**: `POST /jobs/:jobId/tailored-resume`, `PATCH /resume-versions/:id/proposals/:proposalId`, `GET /resume-versions/:id/download`, `DELETE /resume-versions/:id`
- **Applications**: `POST /applications`, `GET /applications`, `POST /applications/:id/approve`, `POST /applications/:id/submit`, `POST /applications/:id/mark-applied`, `PATCH /applications/:id/status`

---

## 7. Testing & Known Limitations

Run typechecks, unit/security tests, and builds:
```bash
pnpm typecheck
pnpm test
pnpm build
```

- **Automated Test Suites**:
  - `packages/contracts`: skill normalization, matching engine, truthfulness guard, approval SHA-256 hashing, JD NLP classification, and non-conflation evidence mapping.
  - `packages/ai`: Gemini quota exhaustion non-fallback proof, OpenAI disabled guard, and PII redaction.
  - `packages/document`: magic-byte validation, PDF/DOCX extraction, `PersonFirstName_JobTitle_Resume` naming, and 17-point OOXML preservation & proposal rejection suite (tables, headers, footers, hyperlinks, images, sections).
  - `packages/job-sources`: read-only capability declarations and deduplication.
  - `apps/api`: cross-user ownership rejection, approval tampering invalidation, and direct-apply permission checks.
- **Known Limitations**:
  - `pgvector` semantic similarity in PostgreSQL is not yet wired to external embedding APIs in the zero-budget MVP; semantic similarity currently runs via in-process n-gram cosine similarity.
  - Playwright E2E browser specs are not yet added to the repository; API + unit/integration Vitest suites cover backend and document invariants.
  ---

## 8. Production Deployment (Vercel Web + Docker API/Worker)

### Architecture
- **Frontend (`apps/web`)**: Deploy on **Vercel** (`Root Directory: apps/web`, uses `apps/web/vercel.json`).
- **Backend API (`apps/api`) & Worker (`apps/worker`)**: Deploy using multi-stage non-root Dockerfiles:
  - [Dockerfile.api](file:///c:/Users/ambar/OneDrive/Desktop/my%20folder/job%20applying%20application/infrastructure/docker/Dockerfile.api)
  - [Dockerfile.worker](file:///c:/Users/ambar/OneDrive/Desktop/my%20folder/job%20applying%20application/infrastructure/docker/Dockerfile.worker)
- **PostgreSQL & Redis**: Managed PostgreSQL (e.g. Neon / Supabase / RDS) with connection pooling (`?connection_limit=20&pool_timeout=10` in `DATABASE_URL`) and automated daily backups; Managed Redis 7+ (e.g. Upstash / Render Redis).

### Step-by-Step Deployment
1. **Generate a strong `AUTH_SECRET`** locally:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. **Deploy `apps/api` & `apps/worker`** (Render, Railway, Fly.io, or VPS Docker):
   - Set `NODE_ENV=production`, `DATABASE_URL`, `REDIS_URL`, `AUTH_SECRET`, `WEB_URL=https://your-app.vercel.app`, `ALLOWED_ORIGINS=https://your-app.vercel.app`, `API_URL=https://api.yourdomain.com`, plus optional `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SENTRY_DSN`, `RESEND_API_KEY`.
   - Run database migrations once against production DB: `pnpm --filter @repo/database exec prisma migrate deploy`.
3. **Deploy `apps/web` to Vercel**:
   - Set `Root Directory` to `apps/web`.
   - Set `NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api/v1` and `WEB_URL=https://your-app.vercel.app`.
   - Vercel provisions HTTPS/SSL automatically on `*.vercel.app` and custom domains.
4. **Database Backup Note**: Enable automated daily snapshots + point-in-time recovery (PITR) on your managed PostgreSQL provider before accepting real user resumes.

