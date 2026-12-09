-- Expand existing exam IDs and preserve exact (fractional) exam scores.
ALTER TYPE "ExamId" ADD VALUE IF NOT EXISTS 'network_practical';
ALTER TYPE "ExamId" ADD VALUE IF NOT EXISTS 'linux_master2_stage2';
ALTER TABLE "ExamAttempt" ALTER COLUMN "score" TYPE DOUBLE PRECISION USING "score"::double precision;
ALTER TABLE "ExamAttempt" ADD COLUMN IF NOT EXISTS "choiceOrderByQid" JSONB;
ALTER TABLE "InProgressSession" ADD COLUMN IF NOT EXISTS "sessionMeta" JSONB;
