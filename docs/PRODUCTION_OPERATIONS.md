# Production Operations Runbook

1. **Services:**
   - `apps/web` (Next.js 15, port `3000`)
   - `apps/api` (NestJS, port `3001`, health endpoint `GET /api/v1/health`)
   - `apps/worker` (BullMQ workers for `document-processing`, `job-matching`, and 6-hour `Asia/Kolkata` source sync)
   - PostgreSQL (`DATABASE_URL`) and Redis (`REDIS_URL`)
2. **Database Migrations:**
   - Always generate forward migrations (`pnpm db:migrate`) and preserve historical migration directories.
   - Regenerate Prisma client (`pnpm db:generate`) on schema updates.
3. **Secrets & Access:**
   - Never commit `.env` or expose secrets in `NEXT_PUBLIC_*` variables.
   - Configure `ADMIN_EMAILS` in production to restrict `/admin/sources` and `/api/v1/sources/*` + `/api/v1/jobs/sync-*` endpoints.
4. **Release Gates:**
   - Require `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` to exit `0` before deployment.
