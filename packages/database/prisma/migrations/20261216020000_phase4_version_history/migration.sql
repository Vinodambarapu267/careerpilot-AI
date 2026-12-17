ALTER TABLE "ResumeVersion"
  ADD COLUMN IF NOT EXISTS "parentVersionId" TEXT,
  ADD COLUMN IF NOT EXISTS "changeSummary" TEXT;

CREATE INDEX IF NOT EXISTS "ResumeVersion_parentVersionId_idx"
  ON "ResumeVersion" ("parentVersionId");
