-- =============================================================================
-- Migration: 20240107000000_add_pathways
-- Adds Pathway and PathwayEnrollment tables for learning career tracks.
-- =============================================================================
-- Design decisions:
--   - milestones stored as JSONB for flexible structure: [{courseId, order, title}]
--   - slug is unique for clean URLs (e.g. /pathways/become-a-web-developer)
--   - PathwayEnrollment tracks currentMilestone as an integer index
--   - Unique constraint on (learnerId, pathwayId) prevents duplicate enrollments
-- =============================================================================

-- Create the Pathway table
CREATE TABLE "Pathway" (
  -- Primary key — cuid generated at the application layer
  "id"             TEXT         NOT NULL,
  "title"          TEXT         NOT NULL,
  "description"    TEXT         NOT NULL,
  -- URL-friendly slug (e.g. "become-a-web-developer")
  "slug"           TEXT         NOT NULL,
  -- Ordered milestone courses: [{ courseId, order, title }]
  "milestones"     JSONB        NOT NULL DEFAULT '[]',
  -- Estimated total hours to complete the pathway
  "estimatedHours" INTEGER      NOT NULL DEFAULT 0,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Pathway_pkey" PRIMARY KEY ("id")
);

-- Unique constraint on slug for clean URLs
CREATE UNIQUE INDEX "Pathway_slug_key" ON "Pathway"("slug");

-- Create the PathwayEnrollment table
CREATE TABLE "PathwayEnrollment" (
  -- Primary key — cuid generated at the application layer
  "id"               TEXT         NOT NULL,
  "learnerId"        TEXT         NOT NULL,
  "pathwayId"        TEXT         NOT NULL,
  -- Index of the current milestone (0-based)
  "currentMilestone" INTEGER      NOT NULL DEFAULT 0,
  -- Set when the learner completes all milestones
  "completedAt"      TIMESTAMP(3),
  "enrolledAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PathwayEnrollment_pkey" PRIMARY KEY ("id")
);

-- Foreign key: PathwayEnrollment.pathwayId → Pathway.id
ALTER TABLE "PathwayEnrollment"
  ADD CONSTRAINT "PathwayEnrollment_pathwayId_fkey"
  FOREIGN KEY ("pathwayId")
  REFERENCES "Pathway"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Unique constraint: a learner can only enroll in a pathway once
CREATE UNIQUE INDEX "PathwayEnrollment_learnerId_pathwayId_key"
  ON "PathwayEnrollment"("learnerId", "pathwayId");

-- Index for fast lookup of all pathways a learner is enrolled in
CREATE INDEX "PathwayEnrollment_learnerId_idx"
  ON "PathwayEnrollment"("learnerId");
