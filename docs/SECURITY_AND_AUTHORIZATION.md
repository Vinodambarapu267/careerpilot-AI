# Security & Authorization Specification

1. **Authentication & Sessions (`apps/api/src/auth/`):**
   - Passwords hashed securely; sessions stored in `Session` table with expiry and revoked on `POST /auth/logout` and password reset.
   - HTTP-only `session_token` cookie (`sameSite: "lax"`, `secure` in production) + Bearer token support.
   - Google OAuth validates `oauth_state` cookie against query `state` to prevent CSRF.
   - Auth endpoints (`register`, `login`, `verify-email`, `forgot-password`, `reset-password`) are rate-limited via `@Throttle`.
2. **Candidate Ownership (IDOR/BOLA Prevention):**
   - Every candidate-owned resource (`Document`, `ResumeVersion`, `Application`, `SavedSearch`, `Notification`, `CandidateProfile`) scopes Prisma queries by `userId: user.id`.
3. **Fail-Closed Admin RBAC (`apps/api/src/jobs/jobs.controller.ts`):**
   - `assertAdmin(user)` requires `ADMIN_EMAILS` to be configured and `user.email` to match an allowlisted address; otherwise throws `403 Forbidden`.
   - Protects `GET /job-boards`, `GET /sources/health`, `POST /sources/discover`, `PATCH /sources/:boardId`, `POST /sources/:boardId/approve`, `POST /sources/:boardId/disable`, `POST /jobs/sync-boards`, and `POST /jobs/sync-indianapi`.
4. **Private Storage & Uploads:**
   - Upload size (`MAX_UPLOAD_SIZE_MB`) and magic-byte/MIME validation (`packages/document/src/extract.ts`); downloads require authenticated ownership.
