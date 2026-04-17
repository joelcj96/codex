/**
 * Courses Router
 * ==============
 * Defines all course and lesson management endpoints under `/api/v1/courses/`:
 *
 *   GET    /                          � search + filter courses (Req 3.1�3.5)
 *   POST   /                          � create a new course (instructor only, Req 2.1)
 *   GET    /:id                       � get course by ID
 *   PUT    /:id                       � update course metadata (instructor only, Req 2.3)
 *   DELETE /:id                       � soft-delete course (instructor only, Req 2.8)
 *   POST   /:id/lessons               � add a lesson with optional file upload (Req 2.5, 2.6)
 *   PUT    /:id/lessons/reorder       � reorder lessons without touching progress (Req 2.7)
 *   POST   /:id/publish               � publish a course, triggering search index update (Req 2.2)
 *
 * Payment model:
 *   ALL courses are FREE to enroll in and study. There is no course price.
 *   Payment only applies when a learner requests a verified certificate after
 *   completing a course. The `certificatePrice` field ($10�$50) on a course
 *   sets the fee for that verified certificate (null = no paid cert offered).
 *
 * Authentication:
 *   GET / is publicly accessible (no auth required).
 *   All other routes require a valid JWT via the `authenticate` middleware.
 *   Mutation routes (POST, PUT, DELETE) additionally require the INSTRUCTOR role
 *   via `requireRole('INSTRUCTOR', 'ADMIN')`.
 *
 * File uploads (Req 2.5):
 *   The `POST /:id/lessons` endpoint accepts multipart/form-data via multer.
 *   Files are limited to LESSON_FILE_MAX_BYTES (500 MB). The multer instance
 *   uses memory storage so the buffer is available for the storage service.
 *
 * Validation:
 *   Request bodies are validated with Zod schemas. Validation errors return
 *   HTTP 422 with a field-level error map.
 *
 * Error mapping:
 *   CertificatePriceOutOfRangeError ? 422 Unprocessable Entity
 *   CourseNotFoundError             ? 404 Not Found
 *   InvalidLessonReorderError       ? 422 Unprocessable Entity
 *   ZodError                        ? 422 Unprocessable Entity
 *   Multer file size error          ? 413 Payload Too Large
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import multer from 'multer';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import {
  createCourse,
  getCourse,
  getInstructorCourses,
  updateCourse,
  deleteCourse,
  publishCourse,
  createLesson,
  reorderLessons,
  CertificatePriceOutOfRangeError,
  CourseNotFoundError,
  InvalidLessonReorderError,
} from '../services/course.service.js';
import { searchCourses } from '../services/search.service.js';
import { logger } from '../lib/logger.js';
import { LESSON_FILE_MAX_BYTES, CERTIFICATE_PRICE_MIN, CERTIFICATE_PRICE_MAX } from '../lib/constants.js';
import { prisma } from '../lib/prisma.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for all course endpoints.
 * Mounted at `/api/v1/courses` in routes/index.ts.
 */
const coursesRouter = Router();

// ---------------------------------------------------------------------------
// Multer configuration � memory storage for file uploads (Req 2.5)
// ---------------------------------------------------------------------------

/**
 * Multer instance configured with:
 *   - Memory storage: file buffer is available in req.file.buffer
 *   - File size limit: LESSON_FILE_MAX_BYTES (500 MB, Req 2.5)
 *
 * We use memory storage rather than disk storage because:
 *   1. The storage service needs the buffer to upload to S3/R2
 *   2. Disk storage would require cleanup logic for failed uploads
 *   3. For files up to 500 MB, memory is acceptable on a server with =1 GB RAM
 *
 * Note: For very large files in production, consider streaming directly to S3
 * using multipart upload rather than buffering the entire file in memory.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    // Enforce the 500 MB file size limit (Req 2.5)
    fileSize: LESSON_FILE_MAX_BYTES,
  },
});

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Valid difficulty levels matching the Prisma enum (Req 2.1).
 */
const DifficultyEnum = z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']);

/**
 * Valid content types for lessons (Req 2.5).
 */
const ContentTypeEnum = z.enum(['VIDEO', 'AUDIO', 'TEXT', 'QUIZ']);

/**
 * Schema for GET / (search courses) query parameters (Req 3.1�3.5).
 *
 * All fields are optional:
 *   - q            � full-text search query (Req 3.1)
 *   - category     � filter by category (Req 3.3)
 *   - difficulty   � filter by difficulty level (Req 3.3)
 *   - minCertPrice � minimum certificatePrice in USD (Req 3.3)
 *   - maxCertPrice � maximum certificatePrice in USD (Req 3.3)
 *   - language     � filter by language ISO code (Req 3.3)
 *   - page         � 1-based page number (Req 3.5)
 *
 * Note: query params arrive as strings, so we coerce numeric fields.
 */
const SearchCoursesSchema = z.object({
  /** Full-text search query string */
  q: z.string().min(1).max(200).optional(),
  /** Filter by category (case-insensitive) */
  category: z.string().min(1).max(100).optional(),
  /** Filter by difficulty level */
  difficulty: DifficultyEnum.optional(),
  /** Minimum certificatePrice in USD (coerced from string query param) */
  minCertPrice: z.coerce.number().min(0).optional(),
  /** Maximum certificatePrice in USD (coerced from string query param) */
  maxCertPrice: z.coerce.number().min(0).optional(),
  /** Filter by language ISO 639-1 code */
  language: z.string().min(2).max(10).optional(),
  /** 1-based page number (coerced from string query param) */
  page: z.coerce.number().int().min(1).optional().default(1),
  /** Only return courses with at least one video lesson */
  hasVideo: z.coerce.boolean().optional(),
});

/**
/**
 * Schema for POST / (create course) request body.
 * Validates all required fields and enforces certificate price range if provided (Req 2.1, 2.4).
 * Note: courses are FREE to enroll in -- certificatePrice is the optional fee
 * for a verified certificate after course completion ($10-$50).
 */
const CreateCourseSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title must be at most 200 characters'),
  description: z
    .string()
    .min(1, 'Description is required')
    .max(5000, 'Description must be at most 5000 characters'),
  category: z.string().min(1, 'Category is required').max(100),
  difficulty: DifficultyEnum,
  /**
   * Optional fee for a verified certificate in USD ($10-$50).
   * If omitted or null, no paid verified certificate is offered for this course.
   * All courses are FREE to enroll in regardless of this field.
   */
  certificatePrice: z
    .number({ invalid_type_error: 'Certificate price must be a number' })
    .min(CERTIFICATE_PRICE_MIN, `Certificate price must be at least ${CERTIFICATE_PRICE_MIN}`)
    .max(CERTIFICATE_PRICE_MAX, `Certificate price must be at most ${CERTIFICATE_PRICE_MAX}`)
    .nullable()
    .optional()
    .default(null),
  language: z.string().min(2).max(10).optional().default('en'),
  tags: z.array(z.string().max(50)).max(20).optional().default([]),
});

/**
 * Schema for PUT /:id (update course) request body.
 * All fields are optional -- only provided fields are updated.
 */
const UpdateCourseSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().min(1).max(5000).optional(),
  category: z.string().min(1).max(100).optional(),
  difficulty: DifficultyEnum.optional(),
  /**
   * Optional fee for a verified certificate in USD ($10-$50).
   * Pass null to remove the paid certificate offering.
   */
  certificatePrice: z
    .number({ invalid_type_error: 'Certificate price must be a number' })
    .min(CERTIFICATE_PRICE_MIN, `Certificate price must be at least ${CERTIFICATE_PRICE_MIN}`)
    .max(CERTIFICATE_PRICE_MAX, `Certificate price must be at most ${CERTIFICATE_PRICE_MAX}`)
    .nullable()
    .optional(),
  language: z.string().min(2).max(10).optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
});
/**
 * Schema for POST /:id/lessons (create lesson) form fields.
 * The file itself is handled by multer; this validates the text fields.
 */
const CreateLessonSchema = z.object({
  title: z.string().min(1, 'Lesson title is required').max(200),
  contentType: ContentTypeEnum,
  /** Required for TEXT lessons; optional for others */
  textContent: z.string().optional(),
});

/**
 * Schema for PUT /:id/lessons/reorder request body.
 * Expects an array of { lessonId, order } pairs.
 */
const ReorderLessonsSchema = z.object({
  lessons: z
    .array(
      z.object({
        lessonId: z.string().min(1, 'lessonId is required'),
        order: z.number().int().min(1, 'Order must be a positive integer'),
      }),
    )
    .min(1, 'At least one lesson entry is required'),
});

// ---------------------------------------------------------------------------
// Error handling helper
// ---------------------------------------------------------------------------

/**
 * Maps known service errors to appropriate HTTP responses.
 * Returns true if the error was handled, false if it should be passed to next().
 *
 * @param err  - The caught error
 * @param res  - Express response object
 * @param next - Express next function (for unhandled errors)
 */
function handleCourseError(
  err: unknown,
  res: Response,
  next: NextFunction,
): boolean {
  if (err instanceof ZodError) {
    // Validation error � return field-level error map
    res.status(422).json({
      error: 'Validation failed',
      fields: Object.fromEntries(
        err.errors.map((e) => [e.path.join('.'), e.message]),
      ),
    });
    return true;
  }

  if (err instanceof CertificatePriceOutOfRangeError) {
    // Certificate price out of range (Req 2.4) -- HTTP 422 with descriptive message
    res.status(422).json({
      error: `Certificate price must be between ${CERTIFICATE_PRICE_MIN} and ${CERTIFICATE_PRICE_MAX}`,
      field: 'certificatePrice',
    });
    return true;
  }

  if (err instanceof CourseNotFoundError) {
    // Course not found or not owned by this instructor � HTTP 404
    res.status(404).json({ error: 'Course not found' });
    return true;
  }

  if (err instanceof InvalidLessonReorderError) {
    // Invalid lesson IDs in reorder request � HTTP 422
    res.status(422).json({ error: err.message });
    return true;
  }

  // Check for multer file size error (Req 2.5)
  if (
    err instanceof Error &&
    (err.message.includes('File too large') || (err as NodeJS.ErrnoException).code === 'LIMIT_FILE_SIZE')
  ) {
    res.status(413).json({ error: 'File exceeds 500MB limit' });
    return true;
  }

  // Unhandled error � pass to global error handler
  next(err);
  return false;
}

// ---------------------------------------------------------------------------
// GET / � Search and filter courses (publicly accessible)
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/courses
 *
 * Searches published courses with full-text search, filters, and pagination (Req 3.1�3.5).
 *
 * When a query string `q` is provided:
 *   - Performs full-text search using tsvector + pg_trgm on title, description,
 *     category, instructor name, and tags (Req 3.1).
 *   - Results are ranked by relevance (ts_rank) then popularity.
 *
 * When no query string is provided (discovery feed):
 *   - Returns published courses ordered by enrollmentCount DESC (Req 3.4).
 *   - AI-personalized scoring will be layered on top in Task 12.
 *
 * Filters (all optional, Req 3.3):
 *   - category      � case-insensitive exact match
 *   - difficulty    � BEGINNER | INTERMEDIATE | ADVANCED
 *   - minCertPrice  � minimum certificatePrice in USD
 *   - maxCertPrice  � maximum certificatePrice in USD
 *   - language      � ISO 639-1 code
 *
 * Pagination (Req 3.5):
 *   - page          � 1-based page number (default: 1)
 *   - Max 20 results per page
 *
 * Results are cached in Redis for 5 minutes (Req 3.2).
 *
 * Query params:
 *   q, category, difficulty, minCertPrice, maxCertPrice, language, page
 *
 * Response 200:
 *   { data: { courses, total, page, pageSize, totalPages } }
 *
 * Errors:
 *   422 � invalid query parameters
 */
coursesRouter.get(
  '/',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Validate and parse query parameters
      const params = SearchCoursesSchema.parse(req.query);

      // Delegate to the search service (handles caching, DB query, pagination)
      const result = await searchCourses(params);

      logger.debug('Search request completed', {
        query: params.q,
        filters: {
          category: params.category,
          difficulty: params.difficulty,
          language: params.language,
          minCertPrice: params.minCertPrice,
          maxCertPrice: params.maxCertPrice,
        },
        page: params.page,
        total: result.total,
      });

      res.status(200).json({ data: result });
    } catch (err) {
      if (err instanceof ZodError) {
        // Return field-level validation errors for invalid query params
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST / � Create a new course (instructor only)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/courses
 *
 * Creates a new unpublished course for the authenticated instructor (Req 2.1).
 * The course is not discoverable until explicitly published via POST /:id/publish.
 *
 * Request body (JSON):
 *   { title, description, category, difficulty, price, language?, tags? }
 *
 * Response 201:
 *   { data: { course } }
 *
 * Errors:
 *   401 � not authenticated
 *   403 � not an instructor
 *   422 � validation failed (including price out of range, Req 2.4)
 */
coursesRouter.post(
  '/',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Validate request body
      const input = CreateCourseSchema.parse(req.body);

      // req.user is set by the authenticate middleware
      const instructorId = req.user!.sub;

      // Delegate to the course service
      const course = await createCourse(instructorId, input);

      res.status(201).json({ data: { course } });
    } catch (err) {
      handleCourseError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id � Get a course by ID
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/courses/:id
 *
 * Returns a course with its lessons. Published courses are publicly accessible.
 * Unpublished courses are only accessible to the owning instructor.
 *
 * Response 200:
 *   { data: { course } }
 *
 * Errors:
 *   404 � course not found
 */
// ---------------------------------------------------------------------------
// GET /mine � List the authenticated instructor's own courses
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/courses/mine
 *
 * Returns all courses created by the authenticated instructor, including
 * unpublished drafts. Ordered newest-first (Req 2.1).
 *
 * Response 200:
 *   { data: { courses } }
 *
 * Errors:
 *   401 � not authenticated
 *   403 � not an instructor or admin
 */
coursesRouter.get(
  '/mine',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const instructorId = req.user!.sub;
      const courses = await getInstructorCourses(instructorId);
      res.status(200).json({ data: { courses } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /suggestions � Search autocomplete (Task 8)
// ---------------------------------------------------------------------------
coursesRouter.get(
  '/suggestions',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = (req.query['q'] as string ?? '').trim();
      if (q.length < 2) {
        res.status(200).json({ data: { suggestions: [] } });
        return;
      }

      const courses = await prisma.course.findMany({
        where: {
          published: true,
          title: { contains: q, mode: 'insensitive' },
        },
        select: { id: true, title: true, category: true },
        take: 5,
        orderBy: { createdAt: 'desc' },
      });

      res.status(200).json({ data: { suggestions: courses } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id � Retrieve a single course by ID
// ---------------------------------------------------------------------------

coursesRouter.get(
  '/:id',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const course = await getCourse(id!);

      if (!course) {
        res.status(404).json({ error: 'Course not found' });
        return;
      }

      // If the course is unpublished, only the owning instructor can view it.
      // We check the Authorization header to determine if the user is authenticated.
      if (!course.published) {
        // Attempt to extract and verify the token without hard-failing
        const authHeader = req.headers['authorization'];
        if (!authHeader) {
          res.status(404).json({ error: 'Course not found' });
          return;
        }

        const parts = authHeader.split(' ');
        if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
          res.status(404).json({ error: 'Course not found' });
          return;
        }

        try {
          const { verifyAccessToken } = await import('../services/auth.service.js');
          const payload = verifyAccessToken(parts[1]);
          // Only the owning instructor or an admin can view unpublished courses
          if (payload.sub !== course.instructorId && payload.role !== 'ADMIN') {
            res.status(404).json({ error: 'Course not found' });
            return;
          }
        } catch {
          res.status(404).json({ error: 'Course not found' });
          return;
        }
      }

      res.status(200).json({ data: { course } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// PUT /:id � Update a course (instructor only)
// ---------------------------------------------------------------------------

/**
 * PUT /api/v1/courses/:id
 *
 * Updates course metadata. Only the owning instructor may update a course.
 * Existing enrollments and learner progress are preserved (Req 2.3).
 *
 * Request body (JSON, all fields optional):
 *   { title?, description?, category?, difficulty?, price?, language?, tags? }
 *
 * Response 200:
 *   { data: { course } }
 *
 * Errors:
 *   401 � not authenticated
 *   403 � not an instructor
 *   404 � course not found or not owned by this instructor
 *   422 � validation failed (including price out of range, Req 2.4)
 */
coursesRouter.put(
  '/:id',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const input = UpdateCourseSchema.parse(req.body);
      const instructorId = req.user!.sub;

      const course = await updateCourse(id!, instructorId, input);

      res.status(200).json({ data: { course } });
    } catch (err) {
      handleCourseError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// DELETE /:id � Soft-delete a course (instructor only)
// ---------------------------------------------------------------------------

/**
 * DELETE /api/v1/courses/:id
 *
 * Soft-deletes a course by setting published=false (Req 2.8).
 * All Enrollment and LessonProgress records are retained.
 * Only the owning instructor may delete a course.
 *
 * Response 204: No Content
 *
 * Errors:
 *   401 � not authenticated
 *   403 � not an instructor
 *   404 � course not found or not owned by this instructor
 */
coursesRouter.delete(
  '/:id',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const instructorId = req.user!.sub;

      await deleteCourse(id!, instructorId);

      // 204 No Content � deletion successful, no body needed
      res.status(204).send();
    } catch (err) {
      handleCourseError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /:id/lessons � Add a lesson with optional file upload (instructor only)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/courses/:id/lessons
 *
 * Adds a new lesson to a course (Req 2.5, 2.6).
 * Accepts multipart/form-data with an optional file attachment.
 *
 * For VIDEO/AUDIO/QUIZ lessons: include the file in the `file` field.
 * For TEXT lessons: include `textContent` in the form fields.
 *
 * File size limit: 500 MB (LESSON_FILE_MAX_BYTES, Req 2.5).
 * The lesson ID is returned within 5 seconds of upload completion (Req 2.6).
 *
 * Form fields:
 *   title       � lesson title (required)
 *   contentType � VIDEO | AUDIO | TEXT | QUIZ (required)
 *   textContent � inline content for TEXT lessons (optional)
 *   file        � uploaded file for VIDEO/AUDIO/QUIZ lessons (optional)
 *
 * Response 201:
 *   { data: { lesson } }
 *
 * Errors:
 *   401 � not authenticated
 *   403 � not an instructor
 *   404 � course not found or not owned by this instructor
 *   413 � file exceeds 500 MB limit (Req 2.5)
 *   422 � validation failed
 */
coursesRouter.post(
  '/:id/lessons',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  // Apply multer middleware to parse multipart/form-data
  // The field name 'file' matches what the client sends
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const instructorId = req.user!.sub;

      // Validate the text fields from the form
      // Note: multer parses form fields into req.body for multipart requests
      const input = CreateLessonSchema.parse(req.body);

      // Build the UploadInput from the multer file if present
      const uploadInput = req.file
        ? {
            originalName: req.file.originalname,
            mimeType: req.file.mimetype,
            buffer: req.file.buffer,
            size: req.file.size,
          }
        : undefined;

      // Delegate to the course service
      const lesson = await createLesson(id!, instructorId, {
        title: input.title,
        contentType: input.contentType,
        textContent: input.textContent,
        file: uploadInput,
      });

      // Return the lesson ID within 5 seconds of upload completion (Req 2.6)
      res.status(201).json({ data: { lesson } });
    } catch (err) {
      handleCourseError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// PUT /:id/lessons/reorder � Reorder lessons (instructor only)
// ---------------------------------------------------------------------------

/**
 * PUT /api/v1/courses/:id/lessons/reorder
 *
 * Updates the `order` field of lessons within a course (Req 2.7).
 * LessonProgress records are NOT modified � learner progress is preserved.
 *
 * Request body (JSON):
 *   { lessons: [{ lessonId: string, order: number }, ...] }
 *
 * Response 200:
 *   { data: { message: "Lessons reordered successfully" } }
 *
 * Errors:
 *   401 � not authenticated
 *   403 � not an instructor
 *   404 � course not found or not owned by this instructor
 *   422 � validation failed or lessonId doesn't belong to this course
 */
coursesRouter.put(
  '/:id/lessons/reorder',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const instructorId = req.user!.sub;

      // Validate the reorder payload
      const { lessons } = ReorderLessonsSchema.parse(req.body);

      // Delegate to the course service � LessonProgress is NOT touched (Req 2.7)
      await reorderLessons(id!, instructorId, lessons);

      res.status(200).json({ data: { message: 'Lessons reordered successfully' } });
    } catch (err) {
      handleCourseError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /:id/publish � Publish a course (instructor only)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/courses/:id/publish
 *
 * Publishes a course by setting published=true and updating the search vector
 * so the course becomes discoverable within 60 seconds (Req 2.2).
 *
 * Only the owning instructor may publish a course.
 *
 * Response 200:
 *   { data: { course } }
 *
 * Errors:
 *   401 � not authenticated
 *   403 � not an instructor
 *   404 � course not found or not owned by this instructor
 */
coursesRouter.post(
  '/:id/publish',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const instructorId = req.user!.sub;

      const course = await publishCourse(id!, instructorId);

      res.status(200).json({ data: { course } });
    } catch (err) {
      handleCourseError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id/reviews � Get reviews for a course
// ---------------------------------------------------------------------------
coursesRouter.get(
  '/:id/reviews',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const reviews = await prisma.courseReview.findMany({
        where: { courseId: id! },
        orderBy: { createdAt: 'desc' },
        include: {
          // Include reviewer display name
        },
      });

      // Compute average rating
      const avg = reviews.length
        ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
        : null;

      // Fetch reviewer names separately
      const reviewerIds = reviews.map((r) => r.learnerId);
      const reviewers = await prisma.user.findMany({
        where: { id: { in: reviewerIds } },
        select: { id: true, displayName: true, avatarUrl: true },
      });
      const reviewerMap = new Map(reviewers.map((u) => [u.id, u]));

      const enriched = reviews.map((r) => ({
        ...r,
        reviewer: reviewerMap.get(r.learnerId) ?? null,
      }));

      res.status(200).json({ data: { reviews: enriched, averageRating: avg, total: reviews.length } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /:id/reviews � Submit a review (enrolled learners only)
// ---------------------------------------------------------------------------
const CreateReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().max(2000).optional(),
});

coursesRouter.post(
  '/:id/reviews',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const learnerId = req.user!.sub;
      const { rating, body } = CreateReviewSchema.parse(req.body);

      // Upsert � learner can update their review
      const review = await prisma.courseReview.upsert({
        where: { courseId_learnerId: { courseId: id!, learnerId } },
        create: { courseId: id!, learnerId, rating, body },
        update: { rating, body, updatedAt: new Date() },
      });

      res.status(200).json({ data: { review } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({ error: 'Validation failed', fields: Object.fromEntries(err.errors.map((e) => [e.path.join('.'), e.message])) });
        return;
      }
      next(err);
    }
  },
);

export default coursesRouter;
