-- =============================================================================
-- Migration: 20240109000000_add_jobs
-- Adds JobPosting and JobApplication tables for the talent marketplace.
-- =============================================================================
-- Design decisions:
--   - JobType enum: REMOTE | ONSITE | HYBRID
--   - ApplicationStatus enum: PENDING | REVIEWED | ACCEPTED | REJECTED
--   - skills stored as a text array for flexible filtering
--   - Unique constraint on (jobId, applicantId) prevents duplicate applications
-- =============================================================================

-- Create the JobType enum
CREATE TYPE "JobType" AS ENUM ('REMOTE', 'ONSITE', 'HYBRID');

-- Create the ApplicationStatus enum
CREATE TYPE "ApplicationStatus" AS ENUM ('PENDING', 'REVIEWED', 'ACCEPTED', 'REJECTED');

-- Create the JobPosting table
CREATE TABLE "JobPosting" (
  -- Primary key — cuid generated at the application layer
  "id"          TEXT         NOT NULL,
  -- The user who created this job posting (INSTRUCTOR or ADMIN)
  "employerId"  TEXT         NOT NULL,
  "title"       TEXT         NOT NULL,
  "description" TEXT         NOT NULL,
  -- Required skills (e.g. ["React", "TypeScript"])
  "skills"      TEXT[]       NOT NULL DEFAULT '{}',
  -- Salary range as a string (e.g. "$80k–$120k")
  "salaryRange" TEXT,
  -- Location (city, country, or "Remote")
  "location"    TEXT,
  "type"        "JobType"    NOT NULL DEFAULT 'REMOTE',
  -- Whether this posting is currently accepting applications
  "isActive"    BOOLEAN      NOT NULL DEFAULT true,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "JobPosting_pkey" PRIMARY KEY ("id")
);

-- Index for fast lookup of all job postings by an employer
CREATE INDEX "JobPosting_employerId_idx" ON "JobPosting"("employerId");

-- Create the JobApplication table
CREATE TABLE "JobApplication" (
  -- Primary key — cuid generated at the application layer
  "id"          TEXT                NOT NULL,
  "jobId"       TEXT                NOT NULL,
  "applicantId" TEXT                NOT NULL,
  -- Optional cover letter text
  "coverLetter" TEXT,
  "status"      "ApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt"   TIMESTAMP(3)        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3)        NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "JobApplication_pkey" PRIMARY KEY ("id")
);

-- Foreign key: JobApplication.jobId → JobPosting.id
ALTER TABLE "JobApplication"
  ADD CONSTRAINT "JobApplication_jobId_fkey"
  FOREIGN KEY ("jobId")
  REFERENCES "JobPosting"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Unique constraint: a learner can only apply to a job once
CREATE UNIQUE INDEX "JobApplication_jobId_applicantId_key"
  ON "JobApplication"("jobId", "applicantId");

-- Index for fast lookup of all applications by an applicant
CREATE INDEX "JobApplication_applicantId_idx"
  ON "JobApplication"("applicantId");
