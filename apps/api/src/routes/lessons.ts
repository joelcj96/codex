/**
 * Lessons Router
 * ==============
 * Defines all lesson learning endpoints under `/api/v1/lessons/`:
 *
 *   GET  /:id              — fetch lesson content + learner's last progress (Req 5.1, 5.3)
 *   POST /:id/progress     — save playback position checkpoint (Req 5.6)
 *   POST /:id/complete     — mark lesson complete, award XP, trigger course completion (Req 5.2, 5.4)
 *   GET  /:id/quiz         — generate adaptive quiz questions via AI (Req 6.4)
 *   POST /:id/quiz/submit  — score quiz submission, detect struggling learners (Req 6.3)
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *   Only LEARNER and ADMIN roles can access lesson content.
 *
 * Error mapping:
 *   LessonNotFoundError      → 404 Not Found
 *   NotEnrolledError         → 403 Forbidden
 *   AILessonNotFoundError    → 404 Not Found
 *   ContentModerationError   → 422 Unprocessable Entity
 *   ZodError                 → 422 Unprocessable Entity
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import {
  getLesson,
  saveProgress,
  completeLesson,
  LessonNotFoundError,
  NotEnrolledError,
} from '../services/learning.service.js';
import {
  generateQuiz,
  submitQuiz,
  AILessonNotFoundError,
  ContentModerationError,
} from '../services/ai.service.js';
import { logger } from '../lib/logger.js';
import type { JwtPayload } from '../services/auth.service.js';

// Helper to safely extract string params in Express 5 (params typed as string | string[])
const param = (req: Request, key: string): string => String(req.params[key]);
const userId = (req: Request): string => (req.user as JwtPayload).sub;

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for lesson endpoints.
 * Mounted at `/api/v1/lessons` in routes/index.ts.
 */
const lessonsRouter = Router();

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Schema for POST /:id/progress request body.
 * playbackPosition is optional — non-video lessons may not have a position.
 */
const SaveProgressSchema = z.object({
  /** Current video/audio playback position in seconds (Req 5.3). Optional for text/quiz lessons. */
  playbackPosition: z
    .number({ invalid_type_error: 'playbackPosition must be a number' })
    .int('playbackPosition must be an integer')
    .min(0, 'playbackPosition must be non-negative')
    .optional(),
});

/**
 * Schema for POST /:id/quiz/submit request body.
 * The learner submits their answers and the original questions for scoring.
 */
const QuizSubmitSchema = z.object({
  /**
   * Array of 0-based answer indices chosen by the learner.
   * Must have the same length as the questions array.
   */
  answers: z
    .array(z.number().int().min(0))
    .min(1, 'answers must not be empty'),
  /**
   * The original quiz questions returned by GET /:id/quiz.
   * Sent back by the client so the server can score without re-generating.
   */
  questions: z
    .array(
      z.object({
        question: z.string(),
        options: z.array(z.string()),
        correctIndex: z.number().int().min(0),
      }),
    )
    .min(1, 'questions must not be empty'),
});

// ---------------------------------------------------------------------------
// Error handling helper
// ---------------------------------------------------------------------------

/**
 * Maps known learning service errors to appropriate HTTP responses.
 * Returns true if the error was handled, false if it should be passed to next().
 *
 * @param err  - The caught error
 * @param res  - Express response object
 * @param next - Express next function (for unhandled errors)
 */
function handleLearningError(
  err: unknown,
  res: Response,
  next: NextFunction,
): boolean {
  if (err instanceof ZodError) {
    // Validation error — return field-level error map
    res.status(422).json({
      error: 'Validation failed',
      fields: Object.fromEntries(
        err.errors.map((e) => [e.path.join('.'), e.message]),
      ),
    });
    return true;
  }

  if (err instanceof LessonNotFoundError || err instanceof AILessonNotFoundError) {
    // Lesson does not exist — 404
    res.status(404).json({ error: 'Lesson not found' });
    return true;
  }

  if (err instanceof NotEnrolledError) {
    // Learner is not enrolled in the course — 403 Forbidden
    res.status(403).json({ error: 'Not enrolled in this course' });
    return true;
  }

  if (err instanceof ContentModerationError) {
    // AI-generated content was flagged — never return it to the client (Req 6.6)
    res.status(422).json({
      error: 'Content moderation check failed',
      flaggedCategories: err.flaggedCategories,
    });
    return true;
  }

  // Unhandled error — pass to global error handler
  next(err);
  return false;
}

// ---------------------------------------------------------------------------
// GET /youtube-search — Search YouTube for a lesson video
// (MUST be registered before /:id to avoid route conflict)
// ---------------------------------------------------------------------------

lessonsRouter.get(
  '/youtube-search',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query['q'] as string;
      if (!query) { res.status(400).json({ error: 'q is required' }); return; }

      const apiKey = process.env['YOUTUBE_API_KEY'];
      if (!apiKey) { res.status(200).json({ data: { videoId: null } }); return; }

      const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&videoDuration=long&videoEmbeddable=true&safeSearch=strict&relevanceLanguage=en&regionCode=US&maxResults=3&key=${apiKey}`;

      const ytRes = await fetch(url);
      if (!ytRes.ok) { res.status(200).json({ data: { videoId: null } }); return; }

      const data = await ytRes.json() as { items?: Array<{ id: { videoId: string } }> };
      const videoId = data.items?.[0]?.id?.videoId ?? null;

      res.status(200).json({ data: { videoId } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id — Fetch lesson content + learner's progress
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/lessons/:id
 *
 * Returns the lesson content and the learner's last LessonProgress record,
 * including the playbackPosition for video resume (Req 5.1, 5.3).
 *
 * Opening a lesson automatically creates or updates a LessonProgress record
 * with status=IN_PROGRESS and records the start timestamp (Req 5.1).
 *
 * Request:
 *   GET /api/v1/lessons/:id
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   {
 *     data: {
 *       lesson: { id, courseId, title, contentType, contentUrl, textContent, order },
 *       progress: { id, status, playbackPosition, startedAt, completedAt, lastCheckpoint }
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   403 — not enrolled in the course
 *   404 — lesson not found
 */
lessonsRouter.get(
  '/:id',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // req.user is guaranteed by the authenticate middleware
      const learnerId = userId(req);
      const lessonId = param(req, 'id');

      logger.info('Lesson open request', { lessonId, learnerId });

      // Fetch lesson content + upsert IN_PROGRESS progress record (Req 5.1)
      const { lesson, progress } = await getLesson(lessonId, learnerId);

      res.status(200).json({
        data: { lesson, progress },
      });
    } catch (err) {
      handleLearningError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /:id/progress — Save playback position checkpoint
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/lessons/:id/progress
 *
 * Saves the learner's current playback position and updates the lastCheckpoint
 * timestamp (auto-save checkpoint, Req 5.6).
 *
 * Called by the frontend every 30 seconds while the learner is watching a
 * video lesson. If the session is interrupted, progress is preserved up to
 * the last checkpoint (Req 5.6).
 *
 * This endpoint does NOT change the lesson status — use POST /:id/complete
 * to mark a lesson as done.
 *
 * Request:
 *   POST /api/v1/lessons/:id/progress
 *   Authorization: Bearer <access_token>
 *   Content-Type: application/json
 *   { "playbackPosition": 120 }
 *
 * Response 200:
 *   { data: { progress: { id, status, playbackPosition, lastCheckpoint, ... } } }
 *
 * Errors:
 *   401 — not authenticated
 *   403 — not enrolled in the course
 *   404 — lesson not found
 *   422 — invalid playbackPosition value
 */
lessonsRouter.post(
  '/:id/progress',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = userId(req);
      const lessonId = param(req, 'id');

      // Validate the request body
      const { playbackPosition } = SaveProgressSchema.parse(req.body);

      logger.info('Progress checkpoint save request', {
        lessonId,
        learnerId,
        playbackPosition,
      });

      // Upsert progress with new playbackPosition and lastCheckpoint (Req 5.6)
      const progress = await saveProgress(lessonId, learnerId, playbackPosition);

      res.status(200).json({
        data: { progress },
      });
    } catch (err) {
      handleLearningError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /:id/complete — Mark lesson as complete
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/lessons/:id/complete
 *
 * Marks a lesson as COMPLETED, updates the course completion %, and awards
 * +10 XP via the gamification stub (Req 5.2).
 *
 * If all lessons in the course are now complete:
 *   - Marks Enrollment.completedAt (Req 5.4)
 *   - Awards a completion Badge via the gamification stub (Req 5.4)
 *   - Awards +100 XP for course completion (Req 7.1)
 *   - Generates a free unverified Certificate record (Req 5.4)
 *
 * Request:
 *   POST /api/v1/lessons/:id/complete
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   {
 *     data: {
 *       progress: { id, status: "COMPLETED", completedAt, ... },
 *       completionPercent: 75,
 *       courseCompleted: false,
 *       certificate: null | { id, verified: false, issuedAt }
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   403 — not enrolled in the course
 *   404 — lesson not found
 */
lessonsRouter.post(
  '/:id/complete',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = userId(req);
      const lessonId = param(req, 'id');

      logger.info('Lesson complete request', { lessonId, learnerId });

      // Mark lesson complete, award XP, and trigger course completion if applicable
      const result = await completeLesson(lessonId, learnerId);

      res.status(200).json({
        data: result,
      });
    } catch (err) {
      handleLearningError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id/quiz — Generate adaptive quiz questions
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/lessons/:id/quiz
 *
 * Generates adaptive multiple-choice quiz questions for the lesson using
 * GPT-4o, calibrated to the learner's current skill level (Req 6.4).
 *
 * All AI-generated content passes through content moderation before being
 * returned to the learner (Req 6.6).
 *
 * Request:
 *   GET /api/v1/lessons/:id/quiz
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   {
 *     data: {
 *       lessonId: "lesson-abc",
 *       lessonTitle: "Introduction to React",
 *       questions: [
 *         {
 *           question: "What is JSX?",
 *           options: ["A template engine", "A syntax extension", "A CSS framework", "A database"],
 *           correctIndex: 1
 *         }
 *       ]
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   404 — lesson not found
 *   422 — content moderation failed
 */
lessonsRouter.get(
  '/:id/quiz',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = userId(req);
      const lessonId = param(req, 'id');

      logger.info('Quiz generation request', { lessonId, learnerId });

      // Generate adaptive quiz questions via GPT-4o (Req 6.4)
      // Content moderation is applied inside generateQuiz() (Req 6.6)
      const quiz = await generateQuiz(lessonId, learnerId);

      res.status(200).json({
        data: quiz,
      });
    } catch (err) {
      handleLearningError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /:id/quiz/submit — Score quiz submission
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/lessons/:id/quiz/submit
 *
 * Scores a quiz submission and detects struggling learners (Req 6.3).
 *
 * Scoring:
 *   score% = (correctAnswers / totalQuestions) * 100
 *
 * Struggle detection (Req 6.3):
 *   If the learner scores below 60% on 2 consecutive quizzes for the same
 *   lesson, supplementary lessons from the same course are surfaced.
 *
 * Request:
 *   POST /api/v1/lessons/:id/quiz/submit
 *   Authorization: Bearer <access_token>
 *   Content-Type: application/json
 *   {
 *     "answers": [1, 0, 2, 3, 1],
 *     "questions": [
 *       { "question": "...", "options": [...], "correctIndex": 1 },
 *       ...
 *     ]
 *   }
 *
 * Response 200:
 *   {
 *     data: {
 *       scorePercent: 80,
 *       correctAnswers: 4,
 *       totalQuestions: 5,
 *       passed: true,
 *       isStruggling: false,
 *       supplementaryLessons: []
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   422 — validation error (missing answers or questions)
 */
lessonsRouter.post(
  '/:id/quiz/submit',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = userId(req);
      const lessonId = param(req, 'id');

      // Validate the request body — answers and questions are required
      const { answers, questions } = QuizSubmitSchema.parse(req.body);

      logger.info('Quiz submission request', {
        lessonId,
        learnerId,
        answerCount: answers.length,
      });

      // Score the submission and detect struggling learners (Req 6.3)
      const result = await submitQuiz(lessonId, learnerId, answers, questions);

      res.status(200).json({
        data: result,
      });
    } catch (err) {
      handleLearningError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /:id/set-video — Persist a YouTube videoId to the lesson record
// ---------------------------------------------------------------------------

lessonsRouter.post(
  '/:id/set-video',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lessonId = param(req, 'id');
      const { videoId } = req.body as { videoId?: string };
      if (!videoId) { res.status(400).json({ error: 'videoId is required' }); return; }

      const { prisma } = await import('../lib/prisma.js');
      await prisma.lesson.update({
        where: { id: lessonId },
        data: { contentUrl: `https://www.youtube.com/embed/${videoId}` },
      });

      res.status(200).json({ data: { ok: true } });
    } catch (err) {
      next(err);
    }
  },
);

export default lessonsRouter;
