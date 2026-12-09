-- Review membership is independent of historical correctness and mastery statistics.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "reviewState" JSONB;
