-- =============================================================================
-- Migration: 20240104000000_add_study_rooms
-- Adds StudyRoom and StudyRoomParticipant tables for collaborative study sessions.
-- =============================================================================
-- Design decisions:
--   - StudyRoom has an optional courseId to link rooms to specific courses
--   - StudyRoomParticipant tracks join/leave timestamps for session history
--   - maxParticipants defaults to 10 to prevent overcrowded rooms
--   - isActive flag allows soft-closing rooms without deleting history
-- =============================================================================

-- Create the StudyRoom table
CREATE TABLE "StudyRoom" (
  -- Primary key — cuid generated at the application layer
  "id"              TEXT         NOT NULL,
  -- Display name for the room
  "name"            TEXT         NOT NULL,
  -- Optional description of the room's purpose
  "description"     TEXT,
  -- Optional link to a specific course
  "courseId"        TEXT,
  -- The user who created the room (host)
  "hostId"          TEXT         NOT NULL,
  -- Whether the room is currently active
  "isActive"        BOOLEAN      NOT NULL DEFAULT true,
  -- Maximum number of participants allowed
  "maxParticipants" INTEGER      NOT NULL DEFAULT 10,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "StudyRoom_pkey" PRIMARY KEY ("id")
);

-- Create the StudyRoomParticipant table
CREATE TABLE "StudyRoomParticipant" (
  -- Primary key — cuid generated at the application layer
  "id"       TEXT         NOT NULL,
  -- The room this participant is in
  "roomId"   TEXT         NOT NULL,
  -- The user who joined
  "userId"   TEXT         NOT NULL,
  -- When the user joined
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- When the user left (null if still in the room)
  "leftAt"   TIMESTAMP(3),

  CONSTRAINT "StudyRoomParticipant_pkey" PRIMARY KEY ("id")
);

-- Foreign key: StudyRoomParticipant.roomId → StudyRoom.id
ALTER TABLE "StudyRoomParticipant"
  ADD CONSTRAINT "StudyRoomParticipant_roomId_fkey"
  FOREIGN KEY ("roomId")
  REFERENCES "StudyRoom"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Index for fast lookup of all participants in a room
CREATE INDEX "StudyRoomParticipant_roomId_idx"
  ON "StudyRoomParticipant"("roomId");

-- Index for fast lookup of all rooms a user has joined
CREATE INDEX "StudyRoomParticipant_userId_idx"
  ON "StudyRoomParticipant"("userId");
