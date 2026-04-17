-- =============================================================================
-- Migration: 20240111000000_expand_job_types
-- Expand JobType enum with additional employment types
-- =============================================================================

ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'FULL_TIME';
ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'PART_TIME';
ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'CONTRACT';
ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'INTERNSHIP';
ALTER TYPE "JobType" ADD VALUE IF NOT EXISTS 'FREELANCE';
