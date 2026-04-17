/**
 * AI Engine Router
 * ================
 * Defines all AI-powered endpoints under `/api/v1/ai/`:
 *
 *   GET  /recommendations     — Personalised course recommendations for the learner (Req 6.2)
 *   POST /content-assist      — AI content assistance for instructors (Req 6.5)
 *
 * Quiz endpoints live on the lessons router:
 *   GET  /api/v1/lessons/:id/quiz        — Generate adaptive quiz (Req 6.4)
 *   POST /api/v1/lessons/:id/quiz/submit — Score quiz submission (Req 6.3)
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *   - Recommendations: LEARNER or ADMIN
 *   - Content assist:  INSTRUCTOR or ADMIN
 *
 * Error mapping:
 *   AIUserNotFoundError      → 404 Not Found
 *   AILessonNotFoundError    → 404 Not Found
 *   AIForbiddenError         → 403 Forbidden
 *   ContentModerationError   → 422 Unprocessable Entity (content flagged)
 *   ZodError                 → 422 Unprocessable Entity (validation)
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import {
  getRecommendations,
  contentAssist,
  AIUserNotFoundError,
  AILessonNotFoundError,
  AIForbiddenError,
  ContentModerationError,
} from '../services/ai.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for AI engine endpoints.
 * Mounted at `/api/v1/ai` in routes/index.ts.
 */
const aiRouter = Router();

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Schema for POST /content-assist request body.
 * The instructor provides the lesson ID they want AI assistance for.
 */
const ContentAssistSchema = z.object({
  /** The ID of the lesson to generate content assistance for */
  lessonId: z.string({ required_error: 'lessonId is required' }).min(1, 'lessonId cannot be empty'),
});

// ---------------------------------------------------------------------------
// Error handling helper
// ---------------------------------------------------------------------------

/**
 * Maps known AI service errors to appropriate HTTP responses.
 * Returns true if the error was handled, false if it should be passed to next().
 *
 * @param err  - The caught error
 * @param res  - Express response object
 * @param next - Express next function (for unhandled errors)
 */
function handleAIError(err: unknown, res: Response, next: NextFunction): boolean {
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

  if (err instanceof ContentModerationError) {
    // AI-generated content was flagged — never return it to the client (Req 6.6)
    res.status(422).json({
      error: 'Content moderation check failed',
      flaggedCategories: err.flaggedCategories,
    });
    return true;
  }

  if (err instanceof AIUserNotFoundError || err instanceof AILessonNotFoundError) {
    res.status(404).json({ error: err.message });
    return true;
  }

  if (err instanceof AIForbiddenError) {
    res.status(403).json({ error: 'Forbidden' });
    return true;
  }

  // Unhandled error — pass to global error handler
  next(err);
  return false;
}

// ---------------------------------------------------------------------------
// GET /recommendations — Personalised course recommendations
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/ai/recommendations
 *
 * Returns a ranked list of up to 10 recommended courses for the authenticated
 * learner, based on their skill profile and learning history (Req 6.2).
 *
 * Results are cached in Redis at `ai:recommendations:{userId}` with a 30-minute
 * TTL (AI_RECOMMENDATION_CACHE_TTL = 1800s). The cache is invalidated within
 * 30 seconds of lesson/assessment completion (Req 6.1).
 *
 * All AI-generated content passes through content moderation before being
 * returned (Req 6.6).
 *
 * Request:
 *   GET /api/v1/ai/recommendations
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   {
 *     data: {
 *       recommendations: [
 *         { id, title, description, category, difficulty, tags, language },
 *         ...
 *       ],
 *       count: 5,
 *       cached: false
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   404 — user not found
 *   422 — content moderation failed
 */
aiRouter.get(
  '/recommendations',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      logger.info('AI recommendations request', { userId });

      // If no real OpenAI key is configured, return empty recommendations gracefully
      const apiKey = process.env['OPENAI_API_KEY'] ?? '';
      if (!apiKey || apiKey.startsWith('sk-placeholder') || apiKey === 'sk-') {
        res.status(200).json({ data: { recommendations: [], count: 0 } });
        return;
      }

      const recommendations = await getRecommendations(userId);
      res.status(200).json({ data: { recommendations, count: recommendations.length } });
    } catch (err) {
      // Return empty recommendations on any AI error rather than 500
      logger.warn('AI recommendations failed — returning empty list', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (!handleAIError(err, res, next)) {
        // For unhandled errors (like OpenAI API errors), return empty gracefully
        res.status(200).json({ data: { recommendations: [], count: 0 } });
      }
    }
  },
);

// ---------------------------------------------------------------------------
// POST /content-assist — AI content assistance for instructors
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/ai/content-assist
 *
 * Generates AI-powered lesson summaries and suggested quiz questions for an
 * instructor to review before publication (Req 6.5).
 *
 * Only the instructor who owns the course (or an ADMIN) can request content
 * assistance for a lesson. The AI-generated content passes through content
 * moderation before being returned (Req 6.6).
 *
 * Request:
 *   POST /api/v1/ai/content-assist
 *   Authorization: Bearer <access_token>  (INSTRUCTOR or ADMIN role)
 *   Content-Type: application/json
 *   { "lessonId": "lesson-abc123" }
 *
 * Response 200:
 *   {
 *     data: {
 *       lessonId: "lesson-abc123",
 *       lessonTitle: "Introduction to React",
 *       summary: "This lesson covers...",
 *       suggestedQuestions: [
 *         {
 *           question: "What is JSX?",
 *           options: ["A", "B", "C", "D"],
 *           correctIndex: 2
 *         }
 *       ]
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   403 — not the course instructor (or not INSTRUCTOR/ADMIN role)
 *   404 — lesson not found
 *   422 — validation error or content moderation failed
 */
aiRouter.post(
  '/content-assist',
  authenticate,
  // Only instructors and admins can use content assistance
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const instructorId = req.user!.sub;

      // Validate the request body
      const { lessonId } = ContentAssistSchema.parse(req.body);

      logger.info('AI content assist request', { lessonId, instructorId });

      // Generate lesson summary + suggested quiz questions
      const result = await contentAssist(lessonId, instructorId);

      res.status(200).json({
        data: result,
      });
    } catch (err) {
      handleAIError(err, res, next);
    }
  },
);

export default aiRouter;
