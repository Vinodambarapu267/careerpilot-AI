# Application Lifecycle & Redirect-Only Specification

CareerPilot AI does **not** submit applications on behalf of candidates or auto-mark applications as `APPLIED` / `SUBMITTED` when opening an employer link.

1. **Bookmark (`SavedJob`):** `POST /jobs/:jobId/save` bookmarks a job without creating an `Application` record.
2. **Draft & Approval (`Application`):** `POST /applications` creates a tracking record (`AWAITING_APPROVAL`), and `POST /applications/:id/approve` freezes an approval hash.
3. **Official Employer Redirect (`REDIRECTED`):** `POST /applications/:id/redirect` (and `POST /applications/:id/submit`) validates the official `sourceUrl`, logs an `ApplicationEvent` (`eventType: "REDIRECTED"`) and `AuditLog` (`APPLICATION_REDIRECTED`), and returns `{ redirectUrl, redirectedAt, status, markedApplied: false }`.
4. **Explicit Candidate Confirmation (`APPLIED`):** Only `POST /applications/:id/mark-applied` or `PATCH /applications/:id/status` called explicitly by the candidate transitions the status to `APPLIED` or subsequent stages (`ASSESSMENT`, `INTERVIEW`, `OFFER`).
