-- =============================================================================
-- Migration: 20240102000000_add_user_interests
-- Adds `interests` and `learningGoals` array columns to the User table.
-- =============================================================================
-- These fields power:
--   1. The onboarding flow — new users are prompted to fill them in after
--      registration (onboardingRequired flag in the auth response).
--   2. AI recommendation personalisation — interests are injected into the
--      GPT-4o prompt so courses matching the learner's topics rank higher.
--   3. The public profile page — interests and goals are displayed alongside
--      XP, badges, and course progress.
-- =============================================================================

-- Add `interests` column: array of topic strings (e.g. ["TypeScript", "ML"]).
-- Defaults to an empty array so existing rows are not affected.
ALTER TABLE "User"
  ADD COLUMN "interests" TEXT[] NOT NULL DEFAULT '{}';

-- Add `learningGoals` column: array of goal strings.
-- Defaults to an empty array so existing rows are not affected.
ALTER TABLE "User"
  ADD COLUMN "learningGoals" TEXT[] NOT NULL DEFAULT '{}';
