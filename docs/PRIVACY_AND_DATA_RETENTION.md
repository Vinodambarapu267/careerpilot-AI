# Privacy, Data Retention & Deletion Specification

1. **Data Inventory & Storage:**
   - Candidate profile, resumes, versions, applications, notifications, and audit logs are stored in PostgreSQL (`DATABASE_URL`).
   - Uploaded documents and generated DOCX/PDF files are stored in private storage (`STORAGE_PROVIDER=local` or `s3` / R2).
2. **PII Redaction & External AI Processing:**
   - `packages/ai/src/redaction.ts` redacts PII before outbound AI requests.
   - AI processing requires `aiConsentGrantedAt` (managed via `PATCH /account/privacy-settings`).
3. **Export & Deletion:**
   - `GET /account/export` exports candidate-owned profile, documents, resume versions, and application records.
   - `POST /account/deletion-request` transitions `User.status` to `DELETION_REQUESTED` and records `ACCOUNT_DELETION_REQUESTED` in `AuditLog`.
4. **India Region Preference:**
   - Deployment targets India-region PostgreSQL and S3/R2 buckets in production; actual region depends on configured `DATABASE_URL` and `S3_REGION`.
