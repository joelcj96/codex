-- Migration: 20240113000000_add_course_reviews
-- Adds CourseReview model for star ratings and written reviews

CREATE TABLE "CourseReview" (
  "id"        TEXT         NOT NULL,
  "courseId"  TEXT         NOT NULL,
  "learnerId" TEXT         NOT NULL,
  "rating"    INTEGER      NOT NULL,
  "body"      TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CourseReview_pkey" PRIMARY KEY ("id")
);

-- One review per learner per course
CREATE UNIQUE INDEX "CourseReview_courseId_learnerId_key" ON "CourseReview"("courseId", "learnerId");

-- Fast lookup of all reviews for a course
CREATE INDEX "CourseReview_courseId_idx" ON "CourseReview"("courseId");

ALTER TABLE "CourseReview"
  ADD CONSTRAINT "CourseReview_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CourseReview"
  ADD CONSTRAINT "CourseReview_learnerId_fkey"
  FOREIGN KEY ("learnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
