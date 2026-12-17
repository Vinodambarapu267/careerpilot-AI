CREATE INDEX IF NOT EXISTS "Job_isAvailable_countryCode_postedAt_idx"
  ON "Job" ("isAvailable", "countryCode", "postedAt");

CREATE INDEX IF NOT EXISTS "JobSkill_normalizedName_idx"
  ON "JobSkill" ("normalizedName");
