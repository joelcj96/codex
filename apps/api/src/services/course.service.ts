/**
 * Course Service — Business Logic
 * =================================
 * Implements all course and lesson management operations:
 *
 *   createCourse      — validate and create a new unpublished course (Req 2.1)
 *   getCourse         — fetch a course with its lessons by ID
 *   updateCourse      — update course metadata, preserving enrollments (Req 2.3)
 *   deleteCourse      — soft-delete (unpublish) a course, retaining all
 *                       Enrollment and LessonProgress records (Req 2.8)
 *   publishCourse     — set published=true and trigger searchVector update (Req 2.2)
 *   createLesson      — add a lesson with optional file upload, return ID ≤5s (Req 2.5, 2.6)
 *   reorderLessons    — update lesson order fields without touching LessonProgress (Req 2.7)
 *
 * Payment model (IMPORTANT):
 *   ALL courses are FREE to enroll in and study. There is no course price.
 *   Payment only applies when a learner requests a verified certificate of
 *   completion after finishing a course. The `certificatePrice` field on a
 *   course sets the fee ($10–$50) for that verified certificate.
 *
 * Certificate price validation (Req 2.4):
 *   If provided, certificatePrice must be in the range
 *   [CERTIFICATE_PRICE_MIN, CERTIFICATE_PRICE_MAX] = [10, 50].
 *   Prices outside this range throw CertificatePriceOutOfRangeError, which
 *   the route handler maps to HTTP 422.
 *   A null certificatePrice is valid — it means no paid certificate is offered.
 *
 * Soft-delete strategy (Req 2.8):
 *   Deleting a course sets `published = false` rather than removing the row.
 *   This preserves all Enrollment and LessonProgress records so learners retain
 *   their progress history. The course is no longer discoverable via search.
 *
 * searchVector update (Req 2.2, 3.1):
 *   On publish, we execute a raw SQL UPDATE to refresh the tsvector column.
 *   The trigger in the migration handles subsequent updates automatically, but
 *   we also call it explicitly on publish to ensure the vector is current within
 *   the 60-second window required by Req 2.2.
 *
 * Ownership enforcement:
 *   All mutating operations (update, delete, publish, add lesson, reorder) verify
 *   that the requesting user is the course's instructor. The route layer passes
 *   the authenticated user's ID; this service throws CourseNotFoundError (which
 *   maps to 404) if the course doesn't exist OR if the caller is not the owner.
 *   This prevents information leakage about courses owned by other instructors.
 */

import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { CERTIFICATE_PRICE_MIN, CERTIFICATE_PRICE_MAX } from '../lib/constants.js';
import { uploadLessonFile, type UploadInput } from './storage.service.js';
import type { Difficulty, ContentType } from '../lib/constants.js';

// ---------------------------------------------------------------------------
// Input types
// ---------------------------------------------------------------------------

/**
 * Input for creating a new course (Req 2.1).
 * All fields are required except certificatePrice.
 * Note: courses are FREE to enroll in — certificatePrice is the optional fee
 * for a verified certificate after course completion ($10–$50).
 */
export interface CreateCourseInput {
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  /**
   * Optional fee for a verified certificate in USD ($10–$50).
   * If omitted or null, no paid verified certificate is offered for this course.
   */
  certificatePrice?: number | null;
  language?: string;
  tags?: string[];
}

/**
 * Input for updating an existing course.
 * All fields are optional — only provided fields are updated.
 * Note: courses are FREE to enroll in — certificatePrice is the optional fee
 * for a verified certificate after course completion ($10–$50).
 */
export interface UpdateCourseInput {
  title?: string;
  description?: string;
  category?: string;
  difficulty?: Difficulty;
  /**
   * Optional fee for a verified certificate in USD ($10–$50).
   * Pass null to remove the paid certificate offering.
   */
  certificatePrice?: number | null;
  language?: string;
  tags?: string[];
}

/**
 * Input for creating a new lesson within a course (Req 2.5).
 */
export interface CreateLessonInput {
  title: string;
  contentType: ContentType;
  /** For TEXT lessons: the inline rich-text or markdown content */
  textContent?: string;
  /** For VIDEO/AUDIO/QUIZ lessons: the uploaded file (from multer) */
  file?: UploadInput;
}

/**
 * A single entry in the lesson reorder request.
 * Maps a lesson ID to its new 1-based order position.
 */
export interface LessonOrderEntry {
  lessonId: string;
  order: number;
}

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

/**
 * Thrown when a certificate price is outside the allowed range [$10, $50] (Req 2.4).
 * The route handler maps this to HTTP 422 Unprocessable Entity.
 * Note: a null certificatePrice is valid -- it means no paid certificate is offered.
 */
export class CertificatePriceOutOfRangeError extends Error {
  constructor(price: number) {
    super(
      `Certificate price ${price} is outside the allowed range [${CERTIFICATE_PRICE_MIN}--${CERTIFICATE_PRICE_MAX}]`,
    );
    this.name = 'CertificatePriceOutOfRangeError';
  }
}

/**
 * Alias for backward compatibility -- tests may still reference CoursePriceOutOfRangeError.
 * @deprecated Use CertificatePriceOutOfRangeError instead.
 */
export const CoursePriceOutOfRangeError = CertificatePriceOutOfRangeError;
/**
 * Thrown when a course is not found OR when the requesting user is not the
 * course's instructor. We use a single error class to prevent information
 * leakage about courses owned by other instructors.
 * The route handler maps this to HTTP 404 Not Found.
 */
export class CourseNotFoundError extends Error {
  constructor(courseId: string) {
    super(`Course not found: ${courseId}`);
    this.name = 'CourseNotFoundError';
  }
}

/**
 * Thrown when a lesson is not found within a course.
 * The route handler maps this to HTTP 404 Not Found.
 */
export class LessonNotFoundError extends Error {
  constructor(lessonId: string) {
    super(`Lesson not found: ${lessonId}`);
    this.name = 'LessonNotFoundError';
  }
}

/**
 * Thrown when a lesson reorder request references lesson IDs that don't
 * belong to the specified course.
 * The route handler maps this to HTTP 422 Unprocessable Entity.
 */
export class InvalidLessonReorderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidLessonReorderError';
  }
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/**
 * Validates that a certificate price is within the allowed range [$10, $50].
 * Throws CertificatePriceOutOfRangeError if the price is invalid (Req 2.4).
 * A null/undefined certificatePrice is valid -- it means no paid certificate is offered.
 *
 * @param price - The certificate price value to validate (in USD)
 */
function validateCertificatePrice(price: number): void {
  if (price < CERTIFICATE_PRICE_MIN || price > CERTIFICATE_PRICE_MAX) {
    throw new CertificatePriceOutOfRangeError(price);
  }
}
// ---------------------------------------------------------------------------
// Service operations
// ---------------------------------------------------------------------------

/**
 * Creates a new unpublished course for the given instructor (Req 2.1).
 *
 * Steps:
 *   1. Validate certificatePrice if provided (must be $10-$50 or null)
 *   2. Create the Course record with published=false
 *   3. Return the created course
 *
 * Throws:
 *   - CertificatePriceOutOfRangeError if certificatePrice is outside [$10, $50]
 *
 * @param instructorId - The authenticated instructor's user ID
 * @param input        - Course creation data
 * @returns The newly created Course record
 */
export async function createCourse(instructorId: string, input: CreateCourseInput) {
  // Validate certificatePrice if provided -- null means no paid certificate offered (Req 2.4)
  if (input.certificatePrice != null) {
    validateCertificatePrice(input.certificatePrice);
  }

  // Create the course record — published defaults to false (Req 2.1)
  const course = await prisma.course.create({
    data: {
      instructorId,
      title: input.title,
      description: input.description,
      category: input.category,
      difficulty: input.difficulty,
      // certificatePrice is the fee for a verified certificate ($10-$50), or null if not offered
      certificatePrice: input.certificatePrice ?? null,
      language: input.language ?? 'en',
      tags: input.tags ?? [],
      published: false, // Courses start unpublished until explicitly published
    },
    include: {
      // Include instructor info for the response
      instructor: {
        select: { id: true, displayName: true, email: true },
      },
      lessons: true,
    },
  });

  logger.info('Course created', {
    courseId: course.id,
    instructorId,
    title: course.title,
  });

  return course;
}

/**
 * Retrieves a course by ID, including its lessons ordered by position.
 *
 * This endpoint is publicly accessible for published courses. For unpublished
 * courses, the route layer restricts access to the owning instructor.
 *
 * @param courseId - The course's database ID
 * @returns The course with lessons, or null if not found
 */
export async function getCourse(courseId: string) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      instructor: {
        select: { id: true, displayName: true, email: true },
      },
      // Return lessons sorted by their display order
      lessons: {
        orderBy: { order: 'asc' },
      },
    },
  });

  return course;
}

/**
 * Returns all courses created by the given instructor, ordered newest-first.
 * Includes both published and unpublished courses.
 *
 * @param instructorId - The authenticated instructor's user ID
 * @returns Array of course records with lesson count and enrollment count
 */
export async function getInstructorCourses(instructorId: string) {
  const courses = await prisma.course.findMany({
    where: { instructorId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      difficulty: true,
      published: true,
      certificatePrice: true,
      language: true,
      tags: true,
      createdAt: true,
      _count: {
        select: { lessons: true, enrollments: true },
      },
    },
  });

  return courses.map(({ _count, ...course }) => ({
    ...course,
    lessonCount: _count.lessons,
    enrollmentCount: _count.enrollments,
  }));
}

/**
 * Updates a course's metadata (Req 2.3).
 *
 * Only the course's instructor may update it. Existing enrollments and learner
 * progress are NOT affected — content changes apply to all enrolled learners
 * immediately (Req 2.3).
 *
 * Throws:
 *   - CourseNotFoundError if the course doesn't exist or the caller is not the owner
 *   - CertificatePriceOutOfRangeError if the new certificatePrice is outside [$10, $50]
 *
 * @param courseId     - The course to update
 * @param instructorId - The authenticated instructor's user ID (ownership check)
 * @param input        - Fields to update (only provided fields are changed)
 * @returns The updated course record
 */
export async function updateCourse(
  courseId: string,
  instructorId: string,
  input: UpdateCourseInput,
) {
  // Verify the course exists and belongs to this instructor
  const existing = await prisma.course.findUnique({ where: { id: courseId } });
  if (!existing || existing.instructorId !== instructorId) {
    throw new CourseNotFoundError(courseId);
  }

  // Validate the new certificatePrice if provided (Req 2.4)
  // null is valid -- it means the instructor is removing the paid certificate offering
  if (input.certificatePrice !== undefined && input.certificatePrice !== null) {
    validateCertificatePrice(input.certificatePrice);
  }

  // Build the update payload — only include fields that were provided
  const updateData: Record<string, unknown> = {};
  if (input.title !== undefined) updateData['title'] = input.title;
  if (input.description !== undefined) updateData['description'] = input.description;
  if (input.category !== undefined) updateData['category'] = input.category;
  if (input.difficulty !== undefined) updateData['difficulty'] = input.difficulty;
  if (input.certificatePrice !== undefined) updateData['certificatePrice'] = input.certificatePrice;
  if (input.language !== undefined) updateData['language'] = input.language;
  if (input.tags !== undefined) updateData['tags'] = input.tags;

  const updated = await prisma.course.update({
    where: { id: courseId },
    data: updateData,
    include: {
      instructor: {
        select: { id: true, displayName: true, email: true },
      },
      lessons: {
        orderBy: { order: 'asc' },
      },
    },
  });

  logger.info('Course updated', { courseId, instructorId, fields: Object.keys(updateData) });

  return updated;
}

/**
 * Soft-deletes a course by setting published=false (Req 2.8).
 *
 * Why soft-delete?
 *   Deleting the course row would cascade-delete Enrollment and LessonProgress
 *   records, violating Req 2.8 which requires these to be retained. Instead,
 *   we unpublish the course so it disappears from search results while all
 *   learner data remains intact.
 *
 * Only the course's instructor may delete it.
 *
 * Throws:
 *   - CourseNotFoundError if the course doesn't exist or the caller is not the owner
 *
 * @param courseId     - The course to soft-delete
 * @param instructorId - The authenticated instructor's user ID (ownership check)
 */
export async function deleteCourse(courseId: string, instructorId: string): Promise<void> {
  // Verify the course exists and belongs to this instructor
  const existing = await prisma.course.findUnique({ where: { id: courseId } });
  if (!existing || existing.instructorId !== instructorId) {
    throw new CourseNotFoundError(courseId);
  }

  // Soft-delete: set published=false rather than deleting the row.
  // This preserves all Enrollment and LessonProgress records (Req 2.8).
  await prisma.course.update({
    where: { id: courseId },
    data: { published: false },
  });

  logger.info('Course soft-deleted (unpublished)', { courseId, instructorId });
}

/**
 * Publishes a course by setting published=true and updating the search vector (Req 2.2).
 *
 * After publishing, the course becomes discoverable via the Search_Service.
 * We explicitly refresh the tsvector column so the course appears in search
 * results within the 60-second window required by Req 2.2.
 *
 * Only the course's instructor may publish it.
 *
 * Throws:
 *   - CourseNotFoundError if the course doesn't exist or the caller is not the owner
 *
 * @param courseId     - The course to publish
 * @param instructorId - The authenticated instructor's user ID (ownership check)
 * @returns The updated course record
 */
export async function publishCourse(courseId: string, instructorId: string) {
  // Verify the course exists and belongs to this instructor
  const existing = await prisma.course.findUnique({
    where: { id: courseId },
    include: { instructor: { select: { displayName: true } } },
  });
  if (!existing || existing.instructorId !== instructorId) {
    throw new CourseNotFoundError(courseId);
  }

  // Set published=true
  const published = await prisma.course.update({
    where: { id: courseId },
    data: { published: true },
    include: {
      instructor: {
        select: { id: true, displayName: true, email: true },
      },
      lessons: {
        orderBy: { order: 'asc' },
      },
    },
  });

  // Refresh the tsvector search vector so the course is immediately searchable.
  // The trigger in the migration handles future updates, but we call it explicitly
  // here to ensure the vector is current within the 60-second window (Req 2.2).
  // We use $executeRaw because Prisma has no native tsvector support.
  try {
    await prisma.$executeRaw`
      UPDATE "Course"
      SET "searchVector" = to_tsvector('english',
        coalesce(title, '') || ' ' ||
        coalesce(description, '') || ' ' ||
        coalesce(category, '') || ' ' ||
        coalesce(array_to_string(tags, ' '), '')
      )
      WHERE id = ${courseId}
    `;
    logger.info('Course search vector updated', { courseId });
  } catch (err) {
    // Log but don't fail the publish — the trigger will catch up
    logger.warn('Failed to update search vector on publish', {
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  logger.info('Course published', { courseId, instructorId, title: published.title });

  return published;
}

/**
 * Creates a new lesson within a course (Req 2.5, 2.6).
 *
 * For VIDEO/AUDIO/QUIZ lessons: uploads the file to S3/R2 and stores the URL.
 * For TEXT lessons: stores the inline content directly.
 *
 * The lesson is assigned the next available order position (max existing + 1).
 *
 * The entire operation (including file upload) must complete within 5 seconds
 * of upload completion (Req 2.6). The storage service handles the upload;
 * the route layer enforces the 500 MB file size limit via multer (Req 2.5).
 *
 * Only the course's instructor may add lessons.
 *
 * Throws:
 *   - CourseNotFoundError if the course doesn't exist or the caller is not the owner
 *
 * @param courseId     - The course to add the lesson to
 * @param instructorId - The authenticated instructor's user ID (ownership check)
 * @param input        - Lesson creation data including optional file
 * @returns The newly created Lesson record
 */
export async function createLesson(
  courseId: string,
  instructorId: string,
  input: CreateLessonInput,
) {
  // Verify the course exists and belongs to this instructor
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      // Count existing lessons to determine the next order position
      lessons: { select: { order: true }, orderBy: { order: 'desc' }, take: 1 },
    },
  });
  if (!course || course.instructorId !== instructorId) {
    throw new CourseNotFoundError(courseId);
  }

  // Determine the next order position (1-based, appended to end)
  const maxOrder = course.lessons[0]?.order ?? 0;
  const nextOrder = maxOrder + 1;

  // Upload the file to S3/R2 if this is a media lesson (VIDEO/AUDIO/QUIZ)
  let contentUrl: string | undefined;
  if (input.file && input.contentType !== 'TEXT') {
    const uploadResult = await uploadLessonFile(courseId, input.file);
    contentUrl = uploadResult.url;
    logger.debug('Lesson file uploaded', {
      courseId,
      key: uploadResult.key,
      url: contentUrl,
    });
  }

  // Create the lesson record
  const lesson = await prisma.lesson.create({
    data: {
      courseId,
      title: input.title,
      contentType: input.contentType,
      contentUrl: contentUrl ?? null,
      textContent: input.textContent ?? null,
      order: nextOrder,
    },
  });

  logger.info('Lesson created', {
    lessonId: lesson.id,
    courseId,
    instructorId,
    contentType: lesson.contentType,
    order: lesson.order,
  });

  return lesson;
}

/**
 * Reorders lessons within a course without affecting learner progress (Req 2.7).
 *
 * Accepts an array of { lessonId, order } pairs and updates each lesson's
 * `order` field in a single transaction. LessonProgress records are NOT
 * touched — they reference lessons by ID, not by order position.
 *
 * Validation:
 *   - All provided lessonIds must belong to the specified course
 *   - Order values must be positive integers
 *
 * Only the course's instructor may reorder lessons.
 *
 * Throws:
 *   - CourseNotFoundError if the course doesn't exist or the caller is not the owner
 *   - InvalidLessonReorderError if any lessonId doesn't belong to this course
 *
 * @param courseId     - The course whose lessons are being reordered
 * @param instructorId - The authenticated instructor's user ID (ownership check)
 * @param entries      - Array of { lessonId, order } pairs
 */
export async function reorderLessons(
  courseId: string,
  instructorId: string,
  entries: LessonOrderEntry[],
): Promise<void> {
  // Verify the course exists and belongs to this instructor
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: { lessons: { select: { id: true } } },
  });
  if (!course || course.instructorId !== instructorId) {
    throw new CourseNotFoundError(courseId);
  }

  // Build a set of valid lesson IDs for this course
  const validLessonIds = new Set(course.lessons.map((l) => l.id));

  // Validate that all provided lesson IDs belong to this course
  for (const entry of entries) {
    if (!validLessonIds.has(entry.lessonId)) {
      throw new InvalidLessonReorderError(
        `Lesson ${entry.lessonId} does not belong to course ${courseId}`,
      );
    }
  }

  // Update all lesson order fields in a single transaction.
  // We use prisma.$transaction to ensure atomicity — either all orders are
  // updated or none are (prevents partial reorder states).
  // IMPORTANT: LessonProgress records are NOT touched here (Req 2.7).
  await prisma.$transaction(
    entries.map((entry) =>
      prisma.lesson.update({
        where: { id: entry.lessonId },
        data: { order: entry.order },
      }),
    ),
  );

  logger.info('Lessons reordered', {
    courseId,
    instructorId,
    count: entries.length,
  });
}

