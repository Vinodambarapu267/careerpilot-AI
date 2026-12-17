# Security Audit — CareerPilot AI

**Audit Date:** 16 December 2026

## 1. Verified Controls
- **Authentication & Sessions:** `AuthGuard` hashes session tokens with SHA-256, checks `revokedAt`, `expiresAt`, and `SUSPENDED` status, and returns `401` on unauthenticated `/profile` requests (verified in live E2E).
- **Secret Protection:** `INDIANAPI_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, and `RESEND_API_KEY` are read strictly server-side; `.env` is excluded from Git and clean archives.
- **Organization & Resume Sharing Isolation:** `OrganizationsService.listSharedResumesForOrg()` verifies `OWNER`/`ADMIN`/`RECRUITER` membership and filters strictly by `consentStatus: "ACTIVE"`. Joining an organization does not share private resumes (verified in live E2E: `[]` by default) and `revokeResumeShare()` immediately revokes access.
- **Admin RBAC & Rate Limiting:** Sync and company-discovery endpoints enforce `@Throttle({ default: { limit: 5, ttl: 60000 } })` and `assertAdminIfConfigured(user)` (`ADMIN_EMAILS`).
- **Upload & URL Validation:** `validateUploadedResume()` checks file magic bytes; `IndianApiJobsConnector` and `buildExternalPortalSearches()` enforce `http:`/`https:` URL validation (`javascript:` URLs rejected in unit tests).

## 2. Residual Security Recommendations
- Set `ADMIN_EMAILS` in production `.env` so source-sync and company-approval routes are restricted to designated admin accounts.
- Enable `MALWARE_SCAN_ENABLED=true` with a ClamAV/scanner integration for untrusted public resume uploads in production.
