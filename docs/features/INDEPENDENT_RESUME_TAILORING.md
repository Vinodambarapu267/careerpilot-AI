# Independent Resume Tailoring — Feature Documentation

**Route:** `/tailor-resume` (`apps/web/src/app/tailor-resume/page.tsx`)  
**Navigation:** Sidebar link **Tailor Resume** in `AppShell.tsx`

## 1. Overview
Allows any authenticated candidate to tailor their resume to an arbitrary job description without requiring a `Job` record in CareerPilot AI's database, a company profile, or an application record.

## 2. Database & API Endpoints
- **Schema (`packages/database/prisma/schema.prisma`):**
  - `TailoringSession`: stores `userId`, `sourceDocumentId`, optional `jobTitle`/`companyName`/`location`, `jdText`, `jdAnalysis`, and `comparisonReport`.
  - `ResumeVersion`: `jobId` is nullable (`String?`); linked via `tailoringSessionId` so independent versions reuse the same approval, OOXML preservation, and version history pipeline.
- **API (`apps/api/src/resumes/resumes.controller.ts`):**
  - `POST /api/v1/tailoring-sessions/extract-jd`: Extracts text from uploaded `.docx`, `.pdf`, or `.txt` job description files.
  - `POST /api/v1/tailoring-sessions/analyze`: Runs `analyzeJobDescription`, `mapCandidateEvidence`, and `evaluateJobMatch` (`v2.1.0`) to return matched, partially supported, unverified, and missing requirements.
  - `POST /api/v1/tailoring-sessions`: Creates a `TailoringSession` and an initial `ResumeVersion` (`OOXML_PRESERVED`) with section-aware proposals.
  - `GET /api/v1/tailoring-sessions` & `GET /api/v1/tailoring-sessions/:sessionId`: Lists and inspects user-owned tailoring history.
  - Reuses `PATCH /api/v1/resume-versions/:id/proposals/:proposalId` and `GET /api/v1/resume-versions/:id/download?format=docx|pdf`.

## 3. Guardrails
- Original uploaded `.docx` remains immutable.
- Unverified skills are never auto-added; only `VERIFIED` or `PARTIALLY_SUPPORTED` skills are proposed under matching categories.
- User ownership is enforced on all sessions, documents, and resume versions.
