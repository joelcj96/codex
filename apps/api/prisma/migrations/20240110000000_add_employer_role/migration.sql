-- =============================================================================
-- Migration: 20240110000000_add_employer_role
-- Add EMPLOYER role to support employer registration and dashboards
-- =============================================================================

-- Add EMPLOYER value to the Role enum
ALTER TYPE "Role" ADD VALUE 'EMPLOYER' BEFORE 'ADMIN';
