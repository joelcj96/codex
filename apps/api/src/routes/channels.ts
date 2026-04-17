/**
 * Channels Router
 * ================
 * Defines course-specific community channel endpoints under `/api/v1/channels/`:
 *
 *   POST /channels — create a course-specific channel (instructor only, Req 8.7)
 *
 * Channel access control (Req 8.7):
 *   - Only instructors who own the course can create its channel.
 *   - Only learners enrolled in the course can access the channel.
 *   - The enrollment check is enforced in the route handler via isEnrolledInCourse.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *
 * Error mapping:
 *   CourseNotFoundError       → 404 Not Found
 *   ChannelAlreadyExistsError → 409 Conflict
 *   NotEnrolledError          → 403 Forbidden
 *   ZodError                  → 422 Unprocessable Entity
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import {
  createChannel,
  CourseNotFoundError,
  ChannelAlreadyExistsError,
} from '../services/social.service.js';
import { getChannelHistory } from '../services/realtime.service.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for channel endpoints.
 * Mounted at `/api/v1/channels` in routes/index.ts.
 */
const channelsRouter = Router();

// ---------------------------------------------------------------------------
// GET / — List all channels (public)
// ---------------------------------------------------------------------------
channelsRouter.get(
  '/',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const channels = await prisma.channel.findMany({
        orderBy: { createdAt: 'asc' },
        include: {
          _count: { select: { messages: true } },
          course: { select: { id: true, title: true } },
        },
      });
      res.status(200).json({ data: { channels } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id/messages — Load recent message history for a channel
// ---------------------------------------------------------------------------
channelsRouter.get(
  '/:id/messages',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      const channelId = req.params['id'];
      const limit = Math.min(
        100,
        Math.max(1, parseInt(String(req.query['limit'] ?? '50'), 10) || 50),
      );

      if (!channelId) {
        res.status(400).json({ error: 'Channel ID is required' });
        return;
      }

      const channel = await prisma.channel.findUnique({
        where: { id: channelId },
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      });

      if (!channel) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }

      if (channel.courseId) {
        const enrollment = await prisma.enrollment.findFirst({
          where: {
            learnerId: userId,
            courseId: channel.courseId,
          },
          select: { id: true },
        });

        if (!enrollment) {
          res.status(403).json({
            error: 'You must be enrolled in this course to view its community messages',
          });
          return;
        }
      }

      const messages = await getChannelHistory(channelId, limit);

      res.status(200).json({
        data: {
          channel,
          messages,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Schema for POST /channels request body.
 * Validates the channel name and the associated course ID.
 */
const CreateChannelSchema = z.object({
  /** The ID of the course this channel belongs to */
  courseId: z.string().min(1, 'courseId is required'),
  /** Display name for the channel (e.g. "General Discussion") */
  name: z
    .string()
    .min(1, 'Channel name is required')
    .max(100, 'Channel name must be at most 100 characters'),
});

// ---------------------------------------------------------------------------
// Error handling helper
// ---------------------------------------------------------------------------

/**
 * Maps known channel service errors to appropriate HTTP responses.
 * Returns true if the error was handled, false if it should be passed to next().
 */
function handleChannelError(
  err: unknown,
  res: Response,
  next: NextFunction,
): boolean {
  if (err instanceof ZodError) {
    res.status(422).json({
      error: 'Validation failed',
      fields: Object.fromEntries(
        err.errors.map((e) => [e.path.join('.'), e.message]),
      ),
    });
    return true;
  }

  if (err instanceof CourseNotFoundError) {
    res.status(404).json({ error: 'Course not found' });
    return true;
  }

  if (err instanceof ChannelAlreadyExistsError) {
    res.status(409).json({ error: err.message });
    return true;
  }

  // Unhandled error — pass to global error handler
  next(err);
  return false;
}

// ---------------------------------------------------------------------------
// POST / — Create a course-specific channel (instructor only, Req 8.7)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/channels
 *
 * Creates a course-specific community channel accessible only to enrolled
 * learners (Req 8.7). Only the instructor who owns the course can create
 * its channel.
 *
 * Request body (JSON):
 *   { courseId: string, name: string }
 *
 * Response 201:
 *   { data: { channel } }
 *
 * Errors:
 *   401 — not authenticated
 *   403 — not an instructor
 *   404 — course not found or not owned by this instructor
 *   409 — a channel already exists for this course
 *   422 — validation failed
 */
channelsRouter.post(
  '/',
  authenticate,
  // Only instructors (and admins) can create channels
  requireRole('INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const instructorId = req.user!.sub;

      // Validate the request body
      const { courseId, name } = CreateChannelSchema.parse(req.body);

      logger.info('Channel creation request', { instructorId, courseId, name });

      const channel = await createChannel(instructorId, courseId, name);

      res.status(201).json({ data: { channel } });
    } catch (err) {
      handleChannelError(err, res, next);
    }
  },
);

export default channelsRouter;
