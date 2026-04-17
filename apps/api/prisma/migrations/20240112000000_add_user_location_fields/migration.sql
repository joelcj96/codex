-- =============================================================================
-- Migration: 20240112000000_add_user_location_fields
-- Add city/country fields to User for talent discovery and profile location
-- =============================================================================

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "country" TEXT;
