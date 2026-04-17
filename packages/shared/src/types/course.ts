/**
 * Course and lesson shared types.
 * Mirrors the Prisma schema models for use in API responses and frontend state.
 */

/** Difficulty levels available for courses (Req 2.1) */
export type Difficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

/** Content types supported for lessons (Req 2.5) */
export type ContentType = 'VIDEO' | 'AUDIO' | 'TEXT' | 'QUIZ';

/** Progress status for a learner's lesson (Req 5.1, 5.2) */
export type ProgressStatus = 'IN_PROGRESS' | 'COMPLETED';

/** Summary of a course as returned in search results */
export interface CourseSummary {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  /**
   * Optional fee for a verified certificate in USD ($10–$50).
   * Null means no paid verified certificate is offered for this course.
   * All courses are FREE to enroll in — this only affects the verified cert.
   */
  certificatePrice: number | null;
  language: string;
  tags: string[];
  published: boolean;
  instructorId: string;
  instructorName: string;
  createdAt: string; // ISO 8601
}

/** Full course detail including lessons */
export interface CourseDetail extends CourseSummary {
  lessons: LessonSummary[];
}

/** Minimal lesson info for course detail view */
export interface LessonSummary {
  id: string;
  title: string;
  contentType: ContentType;
  order: number;
}

/** Lesson progress record for a learner */
export interface LessonProgressRecord {
  lessonId: string;
  status: ProgressStatus;
  /** Last saved video playback position in seconds (Req 5.3) */
  playbackPosition: number | null;
  startedAt: string; // ISO 8601
  completedAt: string | null; // ISO 8601
  lastCheckpoint: string; // ISO 8601
}
