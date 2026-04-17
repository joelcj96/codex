-- =============================================================================
-- Migration: 20240105000000_add_discount_bundles
-- Adds DiscountCode and Bundle tables for payment enhancements.
-- =============================================================================
-- Design decisions:
--   - DiscountCode supports both percentage and fixed-amount discounts
--   - Bundle stores courseIds as a text array (PostgreSQL native array)
--   - usedCount is tracked to enforce maxUses limits
--   - isActive flag allows disabling codes/bundles without deletion
-- =============================================================================

-- Create the DiscountCode table
CREATE TABLE "DiscountCode" (
  -- Primary key — cuid generated at the application layer
  "id"          TEXT         NOT NULL,
  -- The code string the learner enters (must be unique, case-insensitive)
  "code"        TEXT         NOT NULL,
  -- Discount percentage (0–100) — null if using fixedAmount
  "percentage"  INTEGER,
  -- Fixed discount amount in USD — null if using percentage
  "fixedAmount" DECIMAL(7,2),
  -- Maximum number of times this code can be used (null = unlimited)
  "maxUses"     INTEGER,
  -- Number of times this code has been used so far
  "usedCount"   INTEGER      NOT NULL DEFAULT 0,
  -- Whether this code is currently active
  "isActive"    BOOLEAN      NOT NULL DEFAULT true,
  -- Optional expiry date
  "expiresAt"   TIMESTAMP(3),
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DiscountCode_pkey" PRIMARY KEY ("id")
);

-- Unique constraint on code (case-sensitive — application layer uppercases codes)
CREATE UNIQUE INDEX "DiscountCode_code_key" ON "DiscountCode"("code");

-- Create the Bundle table
CREATE TABLE "Bundle" (
  -- Primary key — cuid generated at the application layer
  "id"          TEXT         NOT NULL,
  -- Display name for the bundle
  "name"        TEXT         NOT NULL,
  "description" TEXT         NOT NULL,
  -- The discounted price for the entire bundle in USD
  "price"       DECIMAL(7,2) NOT NULL,
  -- Array of course IDs included in this bundle
  "courseIds"   TEXT[]       NOT NULL DEFAULT '{}',
  -- Whether this bundle is currently available for purchase
  "isActive"    BOOLEAN      NOT NULL DEFAULT true,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Bundle_pkey" PRIMARY KEY ("id")
);
