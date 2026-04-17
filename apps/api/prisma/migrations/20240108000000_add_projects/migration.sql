-- =============================================================================
-- Migration: 20240108000000_add_projects
-- Adds Project and PeerReview tables for project-based learning.
-- =============================================================================
-- Design decisions:
--   - ProjectStatus enum: SUBMITTED | REVIEWED
--   - aiScore (0–100) and aiFeedback store OpenAI-generated feedback
--   - peerScore is a float average of all peer review ratings
--   - PeerReview has a unique constraint on (projectId, reviewerId) to prevent
--     a reviewer from submitting multiple reviews for the same project
-- =============================================================================

-- Create the ProjectStatus enum
CREATE TYPE "ProjectStatus" AS ENUM ('SUBMITTED', 'REVIEWED');

-- Create the Project table
CREATE TABLE "Project" (
  -- Primary key — cuid generated at the application layer
  "id"            TEXT            NOT NULL,
  "courseId"      TEXT            NOT NULL,
  "learnerId"     TEXT            NOT NULL,
  "title"         TEXT            NOT NULL,
  "description"   TEXT            NOT NULL,
  -- URL to the submitted project (GitHub repo, deployed app, etc.)
  "submissionUrl" TEXT            NOT NULL,
  "status"        "ProjectStatus" NOT NULL DEFAULT 'SUBMITTED',
  -- AI-generated score (0–100) from OpenAI feedback
  "aiScore"       INTEGER,
  -- AI-generated structured feedback text
  "aiFeedback"    TEXT,
  -- Average score from peer reviews (0–5)
  "peerScore"     DOUBLE PRECISION,
  "createdAt"     TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- Index for fast lookup of all projects by a learner
CREATE INDEX "Project_learnerId_idx" ON "Project"("learnerId");

-- Index for fast lookup of all projects for a course
CREATE INDEX "Project_courseId_idx" ON "Project"("courseId");

-- Create the PeerReview table
CREATE TABLE "PeerReview" (
  -- Primary key — cuid generated at the application layer
  "id"         TEXT         NOT NULL,
  "projectId"  TEXT         NOT NULL,
  "reviewerId" TEXT         NOT NULL,
  -- Rating from 1 to 5
  "rating"     INTEGER      NOT NULL,
  -- Written feedback from the reviewer
  "feedback"   TEXT         NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PeerReview_pkey" PRIMARY KEY ("id")
);

-- Foreign key: PeerReview.projectId → Project.id
ALTER TABLE "PeerReview"
  ADD CONSTRAINT "PeerReview_projectId_fkey"
  FOREIGN KEY ("projectId")
  REFERENCES "Project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Unique constraint: a reviewer can only review a project once
CREATE UNIQUE INDEX "PeerReview_projectId_reviewerId_key"
  ON "PeerReview"("projectId", "reviewerId");
