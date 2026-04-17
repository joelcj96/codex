-- Migration: 20240114000000_add_quiz_exam_system
-- Adds QuizQuestion, QuizAttempt, CourseExam, ExamQuestion, ExamAttempt

CREATE TABLE "QuizQuestion" (
  "id"           TEXT         NOT NULL,
  "lessonId"     TEXT         NOT NULL,
  "question"     TEXT         NOT NULL,
  "options"      TEXT[]       NOT NULL,
  "correctIndex" INTEGER      NOT NULL,
  "explanation"  TEXT         NOT NULL,
  "topic"        TEXT         NOT NULL,
  "order"        INTEGER      NOT NULL DEFAULT 0,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuizQuestion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "QuizQuestion_lessonId_idx" ON "QuizQuestion"("lessonId");

CREATE TABLE "QuizAttempt" (
  "id"            TEXT         NOT NULL,
  "learnerId"     TEXT         NOT NULL,
  "questionId"    TEXT         NOT NULL,
  "selectedIndex" INTEGER      NOT NULL,
  "isCorrect"     BOOLEAN      NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuizAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "QuizAttempt_learnerId_questionId_idx" ON "QuizAttempt"("learnerId", "questionId");

CREATE TABLE "CourseExam" (
  "id"        TEXT         NOT NULL,
  "courseId"  TEXT         NOT NULL,
  "title"     TEXT         NOT NULL DEFAULT 'Final Exam',
  "passMark"  INTEGER      NOT NULL DEFAULT 70,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CourseExam_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CourseExam_courseId_key" ON "CourseExam"("courseId");

CREATE TABLE "ExamQuestion" (
  "id"           TEXT         NOT NULL,
  "examId"       TEXT         NOT NULL,
  "question"     TEXT         NOT NULL,
  "options"      TEXT[]       NOT NULL,
  "correctIndex" INTEGER      NOT NULL,
  "explanation"  TEXT         NOT NULL,
  "topic"        TEXT         NOT NULL,
  "order"        INTEGER      NOT NULL DEFAULT 0,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExamQuestion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ExamQuestion_examId_idx" ON "ExamQuestion"("examId");

CREATE TABLE "ExamAttempt" (
  "id"         TEXT         NOT NULL,
  "learnerId"  TEXT         NOT NULL,
  "examId"     TEXT         NOT NULL,
  "score"      INTEGER      NOT NULL,
  "passed"     BOOLEAN      NOT NULL,
  "answers"    JSONB        NOT NULL,
  "feedback"   JSONB        NOT NULL,
  "attemptNum" INTEGER      NOT NULL DEFAULT 1,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExamAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ExamAttempt_learnerId_examId_idx" ON "ExamAttempt"("learnerId", "examId");

ALTER TABLE "QuizQuestion" ADD CONSTRAINT "QuizQuestion_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_questionId_fkey"
  FOREIGN KEY ("questionId") REFERENCES "QuizQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CourseExam" ADD CONSTRAINT "CourseExam_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExamQuestion" ADD CONSTRAINT "ExamQuestion_examId_fkey"
  FOREIGN KEY ("examId") REFERENCES "CourseExam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExamAttempt" ADD CONSTRAINT "ExamAttempt_examId_fkey"
  FOREIGN KEY ("examId") REFERENCES "CourseExam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
