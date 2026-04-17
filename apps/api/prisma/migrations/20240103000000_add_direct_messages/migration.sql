-- =============================================================================
-- Migration: 20240103000000_add_direct_messages
-- Adds the DirectMessage table for the DM (direct messaging) feature.
-- =============================================================================
-- DirectMessage stores one-to-one private messages between users.
-- Key design decisions:
--   - cuid() primary keys (consistent with all other tables)
--   - `read` column defaults to FALSE so new messages are always unread
--   - Composite index on (senderId, recipientId) for fast conversation queries
--   - Index on recipientId alone for fast inbox queries
--   - Foreign keys reference the User table for both sender and recipient
-- =============================================================================

-- Create the DirectMessage table
CREATE TABLE "DirectMessage" (
  -- Primary key — cuid generated at the application layer
  "id"          TEXT         NOT NULL,
  -- The user who sent this message
  "senderId"    TEXT         NOT NULL,
  -- The user who should receive this message
  "recipientId" TEXT         NOT NULL,
  -- The text content of the message
  "content"     TEXT         NOT NULL,
  -- Whether the recipient has read this message (false = unread)
  "read"        BOOLEAN      NOT NULL DEFAULT false,
  -- Timestamp when the message was created
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DirectMessage_pkey" PRIMARY KEY ("id")
);

-- Foreign key: senderId → User.id
-- ON DELETE CASCADE: if the sender's account is deleted, their messages are removed
ALTER TABLE "DirectMessage"
  ADD CONSTRAINT "DirectMessage_senderId_fkey"
  FOREIGN KEY ("senderId")
  REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Foreign key: recipientId → User.id
-- ON DELETE CASCADE: if the recipient's account is deleted, their messages are removed
ALTER TABLE "DirectMessage"
  ADD CONSTRAINT "DirectMessage_recipientId_fkey"
  FOREIGN KEY ("recipientId")
  REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Composite index on (senderId, recipientId) — speeds up conversation thread
-- queries that filter WHERE senderId = X AND recipientId = Y (or vice versa)
CREATE INDEX "DirectMessage_senderId_recipientId_idx"
  ON "DirectMessage"("senderId", "recipientId");

-- Index on recipientId alone — speeds up inbox queries that fetch all messages
-- sent TO a specific user (WHERE recipientId = X)
CREATE INDEX "DirectMessage_recipientId_idx"
  ON "DirectMessage"("recipientId");
