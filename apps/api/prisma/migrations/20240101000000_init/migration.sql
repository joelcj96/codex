-- =============================================================================
-- Migration: 20240101000000_init
-- Initial database schema for the AI E-Learning Platform
-- =============================================================================
-- This migration:
--   1. Enables the pg_trgm extension for trigram-based full-text search (Req 3.1)
--   2. Creates all 16 application tables
--   3. Adds the tsvector column and trigger on the Course table (Req 3.1)
--   4. Creates indexes for common query patterns
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Extensions
-- ---------------------------------------------------------------------------

-- pg_trgm: enables trigram similarity matching and GIN/GIST indexes for
-- fast LIKE / ILIKE queries and full-text search on Course (Req 3.1).
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ---------------------------------------------------------------------------
-- 2. Enumerations
-- ---------------------------------------------------------------------------

-- User roles for RBAC (Req 1.10)
CREATE TYPE "Role" AS ENUM ('LEARNER', 'INSTRUCTOR', 'ADMIN');

-- Course difficulty levels (Req 2.1)
CREATE TYPE "Difficulty" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');

-- Lesson content types (Req 2.5)
CREATE TYPE "ContentType" AS ENUM ('VIDEO', 'AUDIO', 'TEXT', 'QUIZ');

-- Payment transaction states (Req 4.3–4.6)
CREATE TYPE "TxStatus" AS ENUM ('PENDING', 'COMPLETED', 'REFUNDED', 'FAILED');

-- Lesson progress states (Req 5.1–5.2)
CREATE TYPE "ProgressStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- Notification types (Req 9.5)
CREATE TYPE "NotificationType" AS ENUM (
  'NEW_FOLLOWER',
  'COURSE_ENROLLMENT',
  'BADGE_AWARD',
  'NEW_MESSAGE',
  'AI_RECOMMENDATION',
  'LEVEL_UP'
);

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------

-- User: core account table shared by all roles
CREATE TABLE "User" (
  "id"            TEXT         NOT NULL,
  "email"         TEXT         NOT NULL,
  "passwordHash"  TEXT,                          -- null for OAuth-only accounts
  "oauthProvider" TEXT,                          -- e.g. "google", "github"
  "oauthId"       TEXT,                          -- provider-specific user ID
  "role"          "Role"       NOT NULL DEFAULT 'LEARNER',
  "displayName"   TEXT         NOT NULL,
  "avatarUrl"     TEXT,
  "bio"           TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL,

  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- Unique email constraint
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- Course: instructor-created learning content
CREATE TABLE "Course" (
  "id"               TEXT         NOT NULL,
  "instructorId"     TEXT         NOT NULL,
  "title"            TEXT         NOT NULL,
  "description"      TEXT         NOT NULL,
  "category"         TEXT         NOT NULL,
  "difficulty"       "Difficulty" NOT NULL,
  "certificatePrice" DECIMAL(5,2),               -- optional verified cert fee $10-$50 (Req 2.4)
  "language"         TEXT         NOT NULL DEFAULT 'en',
  "tags"             TEXT[]       NOT NULL DEFAULT '{}',
  "published"        BOOLEAN      NOT NULL DEFAULT false,
  -- tsvector column for full-text search (Req 3.1); populated by trigger below
  "searchVector"     tsvector,
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"        TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- Lesson: a single content unit within a course
CREATE TABLE "Lesson" (
  "id"          TEXT          NOT NULL,
  "courseId"    TEXT          NOT NULL,
  "title"       TEXT          NOT NULL,
  "contentType" "ContentType" NOT NULL,
  "contentUrl"  TEXT,                            -- null for TEXT lessons
  "textContent" TEXT,                            -- null for VIDEO/AUDIO/QUIZ
  "order"       INTEGER       NOT NULL,
  "createdAt"   TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Lesson_pkey" PRIMARY KEY ("id")
);

-- Enrollment: grants a learner access to a course
CREATE TABLE "Enrollment" (
  "id"          TEXT         NOT NULL,
  "learnerId"   TEXT         NOT NULL,
  "courseId"    TEXT         NOT NULL,
  "enrolledAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),                    -- set when all lessons done

  CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

-- Unique: a learner can only enroll in a course once
CREATE UNIQUE INDEX "Enrollment_learnerId_courseId_key" ON "Enrollment"("learnerId", "courseId");

-- Certificate: issued on course completion (free unverified or paid verified)
CREATE TABLE "Certificate" (
  "id"           TEXT         NOT NULL,
  "learnerId"    TEXT         NOT NULL,
  "courseId"     TEXT         NOT NULL,
  "enrollmentId" TEXT         NOT NULL,
  "verified"     BOOLEAN      NOT NULL DEFAULT false,
  "issuedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Certificate_enrollmentId_key" ON "Certificate"("enrollmentId");
CREATE UNIQUE INDEX "Certificate_learnerId_courseId_key" ON "Certificate"("learnerId", "courseId");

-- Transaction: payment provider receipt (Req 4.5, 4.7)
CREATE TABLE "Transaction" (
  "id"            TEXT         NOT NULL,
  "certificateId" TEXT         NOT NULL,
  "amount"        DECIMAL(7,2) NOT NULL,
  "currency"      TEXT         NOT NULL DEFAULT 'USD',
  "providerTxId"  TEXT         NOT NULL,          -- Payment provider transaction ID
  "status"        "TxStatus"   NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "refundedAt"    TIMESTAMP(3),

  CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Transaction_certificateId_key" ON "Transaction"("certificateId");
CREATE UNIQUE INDEX "Transaction_providerTxId_key" ON "Transaction"("providerTxId");

-- LessonProgress: per-learner, per-lesson progress tracking (Req 5.1–5.6)
CREATE TABLE "LessonProgress" (
  "id"               TEXT             NOT NULL,
  "learnerId"        TEXT             NOT NULL,
  "lessonId"         TEXT             NOT NULL,
  "status"           "ProgressStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "playbackPosition" INTEGER,                    -- seconds (Req 5.3)
  "startedAt"        TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt"      TIMESTAMP(3),
  "lastCheckpoint"   TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LessonProgress_pkey" PRIMARY KEY ("id")
);

-- Unique: one progress record per learner per lesson
CREATE UNIQUE INDEX "LessonProgress_learnerId_lessonId_key" ON "LessonProgress"("learnerId", "lessonId");

-- XPRecord: gamification state per user (Req 7.1–7.5)
CREATE TABLE "XPRecord" (
  "id"               TEXT         NOT NULL,
  "userId"           TEXT         NOT NULL,
  "total"            INTEGER      NOT NULL DEFAULT 0,
  "level"            INTEGER      NOT NULL DEFAULT 1,
  "streak"           INTEGER      NOT NULL DEFAULT 0,
  "lastActivityDate" TIMESTAMP(3),

  CONSTRAINT "XPRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "XPRecord_userId_key" ON "XPRecord"("userId");

-- Badge: achievement definitions seeded at startup (Req 7.4)
CREATE TABLE "Badge" (
  "id"          TEXT NOT NULL,
  "name"        TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "iconUrl"     TEXT NOT NULL,
  "criteria"    JSONB NOT NULL,

  CONSTRAINT "Badge_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Badge_name_key" ON "Badge"("name");

-- UserBadge: records which badges a user has earned (Req 7.4)
CREATE TABLE "UserBadge" (
  "id"        TEXT         NOT NULL,
  "userId"    TEXT         NOT NULL,
  "badgeId"   TEXT         NOT NULL,
  "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "UserBadge_pkey" PRIMARY KEY ("id")
);

-- Unique: a user can only earn each badge once (idempotence, Req 7.4)
CREATE UNIQUE INDEX "UserBadge_userId_badgeId_key" ON "UserBadge"("userId", "badgeId");

-- Follow: directed social graph edge (Req 8.1)
CREATE TABLE "Follow" (
  "followerId"  TEXT         NOT NULL,
  "followingId" TEXT         NOT NULL,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Follow_pkey" PRIMARY KEY ("followerId", "followingId")
);

-- Post: social feed content (Req 8.4)
CREATE TABLE "Post" (
  "id"        TEXT         NOT NULL,
  "authorId"  TEXT         NOT NULL,
  "content"   TEXT         NOT NULL,
  "imageUrl"  TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- Comment: reply to a post (Req 8.6)
CREATE TABLE "Comment" (
  "id"        TEXT         NOT NULL,
  "postId"    TEXT         NOT NULL,
  "authorId"  TEXT         NOT NULL,
  "content"   TEXT         NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- Reaction: emoji reaction on a post (Req 8.6)
CREATE TABLE "Reaction" (
  "postId"    TEXT         NOT NULL,
  "userId"    TEXT         NOT NULL,
  "emoji"     TEXT         NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Reaction_pkey" PRIMARY KEY ("postId", "userId")
);

-- Channel: real-time chat room (Req 8.7, 9.1–9.3)
CREATE TABLE "Channel" (
  "id"        TEXT         NOT NULL,
  "courseId"  TEXT,                              -- null for general channels
  "name"      TEXT         NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Channel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Channel_courseId_key" ON "Channel"("courseId");

-- Message: persisted chat message (Req 9.3)
CREATE TABLE "Message" (
  "id"        TEXT         NOT NULL,
  "channelId" TEXT         NOT NULL,
  "senderId"  TEXT         NOT NULL,
  "content"   TEXT         NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- Notification: in-app notification (Req 9.4–9.6)
CREATE TABLE "Notification" (
  "id"        TEXT                 NOT NULL,
  "userId"    TEXT                 NOT NULL,
  "type"      "NotificationType"   NOT NULL,
  "payload"   JSONB                NOT NULL,
  "read"      BOOLEAN              NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3)         NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- FailedLogin: brute-force protection per account (Req 1.5–1.6)
CREATE TABLE "FailedLogin" (
  "userId"      TEXT         NOT NULL,
  "count"       INTEGER      NOT NULL DEFAULT 0,
  "lockedUntil" TIMESTAMP(3),
  "updatedAt"   TIMESTAMP(3) NOT NULL,

  CONSTRAINT "FailedLogin_pkey" PRIMARY KEY ("userId")
);

-- ---------------------------------------------------------------------------
-- 4. Foreign key constraints
-- ---------------------------------------------------------------------------

ALTER TABLE "Course"
  ADD CONSTRAINT "Course_instructorId_fkey"
  FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Lesson"
  ADD CONSTRAINT "Lesson_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_learnerId_fkey"
  FOREIGN KEY ("learnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Certificate"
  ADD CONSTRAINT "Certificate_learnerId_fkey"
  FOREIGN KEY ("learnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Certificate"
  ADD CONSTRAINT "Certificate_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Certificate"
  ADD CONSTRAINT "Certificate_enrollmentId_fkey"
  FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_certificateId_fkey"
  FOREIGN KEY ("certificateId") REFERENCES "Certificate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LessonProgress"
  ADD CONSTRAINT "LessonProgress_learnerId_fkey"
  FOREIGN KEY ("learnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LessonProgress"
  ADD CONSTRAINT "LessonProgress_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "XPRecord"
  ADD CONSTRAINT "XPRecord_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "UserBadge"
  ADD CONSTRAINT "UserBadge_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "UserBadge"
  ADD CONSTRAINT "UserBadge_badgeId_fkey"
  FOREIGN KEY ("badgeId") REFERENCES "Badge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Follow"
  ADD CONSTRAINT "Follow_followerId_fkey"
  FOREIGN KEY ("followerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Follow"
  ADD CONSTRAINT "Follow_followingId_fkey"
  FOREIGN KEY ("followingId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Post"
  ADD CONSTRAINT "Post_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Comment"
  ADD CONSTRAINT "Comment_postId_fkey"
  FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Reaction"
  ADD CONSTRAINT "Reaction_postId_fkey"
  FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Channel"
  ADD CONSTRAINT "Channel_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Message"
  ADD CONSTRAINT "Message_channelId_fkey"
  FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FailedLogin"
  ADD CONSTRAINT "FailedLogin_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 5. Full-text search: tsvector trigger on Course (Req 3.1)
-- ---------------------------------------------------------------------------
-- The trigger function rebuilds the searchVector column whenever a Course row
-- is inserted or updated. It combines:
--   - title       (weight A — highest relevance)
--   - description (weight B)
--   - category    (weight B)
--   - tags        (weight C — array joined to a space-separated string)
--
-- The pg_trgm extension (enabled above) allows GIN trigram indexes on text
-- columns for fast ILIKE queries in addition to the tsvector GIN index.
-- ---------------------------------------------------------------------------

-- Function that recomputes the tsvector for a Course row.
CREATE OR REPLACE FUNCTION course_search_vector_update()
RETURNS TRIGGER AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('english', coalesce(NEW."title", '')),       'A') ||
    setweight(to_tsvector('english', coalesce(NEW."description", '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW."category", '')),    'B') ||
    setweight(to_tsvector('english', array_to_string(NEW."tags", ' ')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: fires on INSERT and UPDATE of relevant columns.
CREATE TRIGGER course_search_vector_trigger
BEFORE INSERT OR UPDATE OF "title", "description", "category", "tags"
ON "Course"
FOR EACH ROW
EXECUTE FUNCTION course_search_vector_update();

-- GIN index on the tsvector column for fast full-text search queries.
CREATE INDEX "Course_searchVector_idx" ON "Course" USING GIN ("searchVector");

-- GIN trigram index on title for fast ILIKE / similarity queries (Req 3.1).
CREATE INDEX "Course_title_trgm_idx" ON "Course" USING GIN ("title" gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- 6. Additional performance indexes
-- ---------------------------------------------------------------------------

-- Notifications: fast lookup of unread notifications for a user (Req 9.4–9.6)
CREATE INDEX "Notification_userId_read_idx" ON "Notification"("userId", "read");

-- Messages: fast retrieval of recent messages in a channel (Req 9.3)
CREATE INDEX "Message_channelId_createdAt_idx" ON "Message"("channelId", "createdAt" DESC);

-- LessonProgress: fast lookup of a learner's progress across all lessons
CREATE INDEX "LessonProgress_learnerId_idx" ON "LessonProgress"("learnerId");

-- Enrollment: fast lookup of all courses a learner is enrolled in
CREATE INDEX "Enrollment_learnerId_idx" ON "Enrollment"("learnerId");

-- Post: fast feed generation ordered by recency (Req 8.3)
CREATE INDEX "Post_authorId_createdAt_idx" ON "Post"("authorId", "createdAt" DESC);

-- Follow: fast lookup of who a user follows (for feed generation)
CREATE INDEX "Follow_followerId_idx" ON "Follow"("followerId");
