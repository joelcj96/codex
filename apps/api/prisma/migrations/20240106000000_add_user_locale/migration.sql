-- =============================================================================
-- Migration: 20240106000000_add_user_locale
-- Adds the `locale` field to the User table for multi-language support.
-- =============================================================================
-- Supported locales: "en" (English), "fr" (French), "sw" (Swahili).
-- Defaults to "en" for all existing users.
-- =============================================================================

-- Add the locale column to the User table with a default of "en"
ALTER TABLE "User"
  ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'en';
