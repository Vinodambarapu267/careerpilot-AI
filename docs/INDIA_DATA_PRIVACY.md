# CareerPilot AI — India-Region Data Architecture & Privacy Inventory

## 1. Primary Data Region Policy
- **Primary Database (PostgreSQL):** Hosted in India region for production deployments (`DATABASE_URL` configured for Mumbai/Hyderabad region).
- **Queue / Cache (Redis):** Co-located in the same India region as PostgreSQL (`REDIS_URL`).
- **Document Storage:** Private local storage (`LOCAL_PRIVATE_STORAGE_PATH`) or India-region S3/R2 bucket (`S3_REGION`), never public-read.

## 2. Third-Party Processor & Data-Flow Inventory
| Processor | Purpose | Data Shared | Residency / Notes |
| :--- | :--- | :--- | :--- |
| **IndianAPI (`jobs.indianapi.in`)** | India job discovery | Search query parameters only (no candidate PII or resumes) | Server-side `X-Api-Key` |
| **Greenhouse / Lever / Ashby** | Public company ATS boards | Public board IDs only (no candidate PII) | Server-side fetch |
| **Google Gemini / OpenAI (Optional)** | Resume/JD NLP & suggestions | Redacted resume/JD text per user consent (`aiConsentGrantedAt`) | Subject to provider region; PII redaction applied (`packages/ai/src/redaction.ts`) |
| **Resend (Optional)** | Email notifications | Recipient email + notification subject/body | Configurable via `EMAIL_PROVIDER=console|resend` |

## 3. Access Control, Retention & Deletion
- Personal resumes are private by default; joining an `Organization` never shares resumes automatically.
- Organization access requires an `ACTIVE` `ResumeShare` consent record and can be revoked at any time (`POST /resumes/share/:shareId/revoke`).
- `DELETE /account` removes user records, documents, and private storage objects cleanly.
