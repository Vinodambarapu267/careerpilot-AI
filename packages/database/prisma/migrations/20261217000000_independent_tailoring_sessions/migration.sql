ALTER TABLE "ResumeVersion"
  ALTER COLUMN "jobId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "tailoringSessionId" TEXT;

CREATE TABLE IF NOT EXISTS "TailoringSession" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "sourceDocumentId" TEXT,
  "jobTitle" TEXT,
  "companyName" TEXT,
  "location" TEXT,
  "jdText" TEXT NOT NULL,
  "jdAnalysis" JSONB NOT NULL,
  "comparisonReport" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "TailoringSession_userId_createdAt_idx"
  ON "TailoringSession" ("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "ResumeVersion_userId_tailoringSessionId_idx"
  ON "ResumeVersion" ("userId", "tailoringSessionId");
