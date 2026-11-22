-- Add the standalone Big Data Practical exam without affecting existing exam records.
ALTER TYPE "ExamId" ADD VALUE IF NOT EXISTS 'bigdata_practical';
