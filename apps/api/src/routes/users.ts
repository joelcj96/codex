/**
 * Users Router
 * ============
 * Defines user profile endpoints under `/api/v1/users/`:
 *
 *   GET /api/v1/users/presence?ids=...
 *     — Batch presence lookup for a list of user IDs (Task 29).
 *       Returns online/offline status for each requested user ID.
 *
 *   GET /api/v1/users/suggestions
 *     — Returns up to 10 suggested users to follow (Task 30).
 *       Algorithm: overlapping interests + same courses + similar XP level.
 *       Results are cached in Redis for 1 hour.
 *
 *   PUT /api/v1/users/me/locale
 *     — Updates the authenticated user's preferred language (Task 33).
 *
 *   PUT /api/v1/users/me/profile
 *     — Updates the authenticated user's own profile fields:
 *       bio, avatarUrl, interests, and learningGoals.
 *       Requires a valid JWT (authenticate middleware).
 *
 *   POST /api/v1/users/me/avatar
 *     — Uploads a profile image file and updates avatarUrl.
 *
 *   GET /api/v1/users/:id/profile
 *     — Returns the learner's profile dashboard data:
 *       completion %, XP, streak, badges, interests, and learningGoals (Req 5.5).
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *
 * Error mapping:
 *   UserNotFoundError → 404 Not Found
 *   ZodError          → 422 Unprocessable Entity
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import multer from 'multer';
import { authenticate } from '../middleware/authenticate.js';
import {
  getUserProfile,
  UserNotFoundError,
} from '../services/learning.service.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { getBatchPresence } from '../lib/socket.js';
import { getRedis } from '../lib/redis.js';
import { uploadLessonFile } from '../services/storage.service.js';
import { POST_IMAGE_MAX_BYTES } from '../lib/constants.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for user profile endpoints.
 * Mounted at `/api/v1/users` in routes/index.ts.
 */
const usersRouter = Router();

// Avatar upload middleware
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: POST_IMAGE_MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
      return;
    }
    cb(new Error('Only image files are allowed'));
  },
});

// ---------------------------------------------------------------------------
// GET /presence — Batch presence lookup (Task 29)
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/users/presence?ids=id1,id2,id3
 *
 * Returns the online/offline presence status for a batch of user IDs.
 * Presence is tracked in Redis with a 30-second TTL (refreshed by heartbeat).
 *
 * Query params:
 *   ids — comma-separated list of user IDs (max 50)
 *
 * Response 200:
 *   { data: { presence: { "userId1": "online", "userId2": "offline", ... } } }
 *
 * Response 400:
 *   { error: "ids query parameter is required" }
 */
usersRouter.get(
  '/presence',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const idsParam = req.query['ids'] as string | undefined;

      if (!idsParam) {
        res.status(400).json({ error: 'ids query parameter is required' });
        return;
      }

      // Parse and deduplicate the comma-separated list of user IDs
      const userIds = [...new Set(
        idsParam
          .split(',')
          .map((id) => id.trim())
          .filter((id) => id.length > 0),
      )];

      // Limit to 50 IDs per request to prevent abuse
      if (userIds.length > 50) {
        res.status(400).json({ error: 'Maximum 50 user IDs per request' });
        return;
      }

      logger.debug('Batch presence lookup', { count: userIds.length });

      // Fetch presence from Redis in a single round-trip
      const presence = await getBatchPresence(userIds);

      res.status(200).json({ data: { presence } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /suggestions — Suggested connections (Task 30)
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/users/suggestions
 *
 * Returns up to 10 suggested users to follow, ranked by overlap score.
 *
 * Algorithm:
 *   1. Find users with overlapping interests (+2 points per shared interest)
 *   2. Find users enrolled in the same courses (+3 points per shared course)
 *   3. Find users with similar XP level (+1 point if within 2 levels)
 *   4. Exclude users already followed and the requesting user themselves
 *   5. Sort by total score descending, return top 10
 *
 * Results are cached in Redis for 1 hour (key: `suggestions:{userId}`).
 *
 * Response 200:
 *   { data: { suggestions: [{ id, displayName, avatarUrl, bio, score }] } }
 */
usersRouter.get(
  '/suggestions',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      const cacheKey = `suggestions:${userId}`;

      // ── Check Redis cache first ─────────────────────────────────────────
      try {
        const redis = await getRedis();
        const cached = await redis.get(cacheKey);
        if (cached) {
          logger.debug('Returning cached suggestions', { userId });
          res.status(200).json({ data: { suggestions: JSON.parse(cached) } });
          return;
        }
      } catch (redisErr) {
        // Redis unavailable — proceed without cache
        logger.warn('Redis unavailable for suggestions cache', {
          error: redisErr instanceof Error ? redisErr.message : String(redisErr),
        });
      }

      // ── Fetch data needed for scoring ───────────────────────────────────

      // Get the requesting user's profile (interests, XP level, enrollments)
      const currentUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          interests: true,
          xpRecord: { select: { level: true } },
          enrollments: { select: { courseId: true } },
          following: { select: { followingId: true } },
        },
      });

      if (!currentUser) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      // Build sets for fast intersection checks
      const myInterests = new Set(currentUser.interests);
      const myCourseIds = new Set(currentUser.enrollments.map((e) => e.courseId));
      const myLevel = currentUser.xpRecord?.level ?? 1;
      // IDs of users already followed (to exclude from suggestions)
      const alreadyFollowing = new Set(currentUser.following.map((f) => f.followingId));

      // Fetch all other users (excluding self and already-followed)
      const candidates = await prisma.user.findMany({
        where: {
          id: { notIn: [userId, ...alreadyFollowing] },
        },
        select: {
          id: true,
          displayName: true,
          avatarUrl: true,
          bio: true,
          interests: true,
          xpRecord: { select: { level: true } },
          enrollments: { select: { courseId: true } },
        },
        // Limit candidates to avoid scanning the entire user table
        take: 200,
      });

      // ── Score each candidate ────────────────────────────────────────────
      const scored = candidates.map((candidate) => {
        let score = 0;

        // +2 per shared interest
        for (const interest of candidate.interests) {
          if (myInterests.has(interest)) score += 2;
        }

        // +3 per shared enrolled course
        for (const enrollment of candidate.enrollments) {
          if (myCourseIds.has(enrollment.courseId)) score += 3;
        }

        // +1 if within 2 XP levels
        const candidateLevel = candidate.xpRecord?.level ?? 1;
        if (Math.abs(candidateLevel - myLevel) <= 2) score += 1;

        return {
          id: candidate.id,
          displayName: candidate.displayName,
          avatarUrl: candidate.avatarUrl,
          bio: candidate.bio,
          score,
        };
      });

      // Sort by score descending, take top 10
      const suggestions = scored
        .filter((s) => s.score > 0) // Only suggest users with some overlap
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);

      // ── Cache in Redis for 1 hour ───────────────────────────────────────
      try {
        const redis = await getRedis();
        await redis.set(cacheKey, JSON.stringify(suggestions), { EX: 3600 });
      } catch (redisErr) {
        logger.warn('Failed to cache suggestions', {
          error: redisErr instanceof Error ? redisErr.message : String(redisErr),
        });
      }

      logger.info('Suggestions computed', { userId, count: suggestions.length });

      res.status(200).json({ data: { suggestions } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// PUT /me/locale — Update preferred language (Task 33)
// ---------------------------------------------------------------------------

/**
 * Zod schema for locale update.
 * English-only mode: only "en" is accepted.
 */
const UpdateLocaleSchema = z.object({
  /** ISO 639-1 locale code — English only */
  locale: z.enum(['en'], {
    errorMap: () => ({ message: 'locale must be: en' }),
  }),
});

/**
 * PUT /api/v1/users/me/locale
 *
 * Updates the authenticated user's preferred language.
 * Supported locales: "en" (English), "fr" (French), "sw" (Swahili).
 *
 * Request:
 *   PUT /api/v1/users/me/locale
 *   Authorization: Bearer <access_token>
 *   Content-Type: application/json
 *   { "locale": "fr" }
 *
 * Response 200:
 *   { data: { user: { id, locale } } }
 *
 * Response 422:
 *   { error: "Validation failed", fields: { locale: "..." } }
 */
usersRouter.put(
  '/me/locale',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;

      // Validate the locale value
      const { locale } = UpdateLocaleSchema.parse(req.body);

      logger.info('Updating user locale', { userId, locale });

      // Update the user's locale in the database
      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: { locale },
        select: { id: true, locale: true },
      });

      res.status(200).json({ data: { user: updatedUser } });
    } catch (err) {
      if (err instanceof ZodError) {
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
// POST /me/avatar — Upload authenticated user's profile picture
// ---------------------------------------------------------------------------

usersRouter.post(
  '/me/avatar',
  authenticate,
  avatarUpload.single('avatar'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;

      if (!req.file) {
        res.status(400).json({ error: 'avatar file is required' });
        return;
      }

      const uploadResult = await uploadLessonFile(`avatars/${userId}`, {
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        buffer: req.file.buffer,
        size: req.file.size,
      });

      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: { avatarUrl: uploadResult.url },
        select: { id: true, avatarUrl: true, updatedAt: true },
      });

      res.status(200).json({ data: { user: updatedUser } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Zod validation schema for PUT /me/profile
// ---------------------------------------------------------------------------

/**
 * Validates the request body for the profile update endpoint.
 * All fields are optional — the client can update any subset of fields.
 *
 * Constraints:
 *   - bio:           max 500 characters (prevents excessively long bios)
 *   - avatarUrl:     must be a valid URL if provided
 *   - interests:     array of non-empty strings, max 20 items
 *   - learningGoals: array of non-empty strings, max 10 items
 */
const UpdateProfileSchema = z.object({
  /** Public display name shown across the app */
  displayName: z.string().min(1, 'displayName is required').max(100).optional(),

  /** Short biography displayed on the public profile page */
  bio: z.string().max(500, 'Bio must be 500 characters or fewer').optional(),

  /** URL to the user's avatar image (must be a valid URL) */
  avatarUrl: z.string().url('avatarUrl must be a valid URL').optional().nullable(),

  /** Optional city for profile and talent discovery */
  city: z.string().max(100, 'city must be 100 characters or fewer').optional().nullable(),

  /** Optional country for profile and talent discovery */
  country: z.string().max(100, 'country must be 100 characters or fewer').optional().nullable(),

  /**
   * Topics the learner is interested in.
   * Used by the AI recommendation engine to personalise course suggestions.
   * e.g. ["TypeScript", "Machine Learning", "System Design"]
   */
  interests: z
    .array(z.string().min(1, 'Each interest must be a non-empty string'))
    .max(20, 'You can specify at most 20 interests')
    .optional(),

  /**
   * The learner's stated learning goals.
   * e.g. ["Get a job as a backend developer", "Build a SaaS product"]
   */
  learningGoals: z
    .array(z.string().min(1, 'Each learning goal must be a non-empty string'))
    .max(10, 'You can specify at most 10 learning goals')
    .optional(),
});

// ---------------------------------------------------------------------------
// PUT /me/profile — Update authenticated user's profile
// ---------------------------------------------------------------------------

/**
 * PUT /api/v1/users/me/profile
 *
 * Updates the authenticated user's own profile fields.
 * Only the fields provided in the request body are updated (partial update).
 *
 * IMPORTANT: This route must be registered BEFORE `/:id/profile` so that
 * Express does not interpret "me" as a user ID parameter.
 *
 * Request:
 *   PUT /api/v1/users/me/profile
 *   Authorization: Bearer <access_token>
 *   Content-Type: application/json
 *   {
 *     "bio":           "Full-stack developer learning AI",   // optional
 *     "avatarUrl":     "https://example.com/avatar.png",    // optional
 *     "interests":     ["TypeScript", "Machine Learning"],  // optional
 *     "learningGoals": ["Build a SaaS product"]             // optional
 *   }
 *
 * Response 200:
 *   {
 *     data: {
 *       user: {
 *         id, displayName, avatarUrl, bio, interests, learningGoals, updatedAt
 *       }
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   422 — validation failed (e.g. bio too long, invalid URL)
 */
usersRouter.put(
  '/me/profile',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // The authenticated user's ID comes from the JWT payload (set by authenticate)
      const userId = req.user!.sub;

      logger.info('Profile update request', { userId });

      // Validate the request body — all fields are optional
      const updates = UpdateProfileSchema.parse(req.body);

      // Build the Prisma update payload — only include fields that were provided
      // This ensures we don't accidentally overwrite fields with undefined
      const updateData: {
        displayName?: string;
        bio?: string;
        avatarUrl?: string | null;
        city?: string | null;
        country?: string | null;
        interests?: string[];
        learningGoals?: string[];
      } = {};

      if (updates.displayName !== undefined) updateData.displayName = updates.displayName;
      if (updates.bio !== undefined) updateData.bio = updates.bio;
      if (updates.avatarUrl !== undefined) updateData.avatarUrl = updates.avatarUrl;
      if (updates.city !== undefined) updateData.city = updates.city;
      if (updates.country !== undefined) updateData.country = updates.country;
      if (updates.interests !== undefined) updateData.interests = updates.interests;
      if (updates.learningGoals !== undefined) updateData.learningGoals = updates.learningGoals;

      // Persist the changes to the database
      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: updateData,
        // Only return the fields relevant to the profile — never return passwordHash
        select: {
          id: true,
          displayName: true,
          avatarUrl: true,
          bio: true,
          city: true,
          country: true,
          interests: true,
          learningGoals: true,
          updatedAt: true,
        },
      });

      logger.info('Profile updated successfully', {
        userId,
        updatedFields: Object.keys(updateData),
      });

      res.status(200).json({
        data: { user: updatedUser },
      });
    } catch (err) {
      if (err instanceof ZodError) {
        // Map Zod validation errors to field-level messages
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      // Pass unexpected errors to the global error handler
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id/profile — Learner profile dashboard
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/users/:id/profile
 *
 * Returns the learner's full public profile dashboard data (Req 5.5):
 *   - completionPercent: average completion % across all enrolled courses
 *   - totalXP:           total XP earned
 *   - streak:            current daily learning streak
 *   - badges:            list of earned badges
 *   - enrollments:       per-course completion summary
 *   - interests:         topics the learner is interested in
 *   - learningGoals:     the learner's stated learning goals
 *
 * Any authenticated user can view any user's profile (public profile data).
 * Sensitive fields (email, passwordHash) are never included in the response.
 *
 * Request:
 *   GET /api/v1/users/:id/profile
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   {
 *     data: {
 *       profile: {
 *         id, displayName, avatarUrl, bio, role, createdAt,
 *         interests, learningGoals,
 *         completionPercent, totalXP, level, streak,
 *         badges: [{ id, name, description, iconUrl, awardedAt }],
 *         enrollments: [{ courseId, courseTitle, enrolledAt, completedAt, completionPercent }]
 *       }
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   404 — user not found
 */
usersRouter.get(
  '/:id/profile',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.params['id']!;

      logger.info('User profile request', {
        requestedUserId: userId,
        requestingUserId: req.user!.sub,
      });

      // Fetch the user's profile dashboard data (Req 5.5)
      // getUserProfile now includes interests and learningGoals
      const profile = await getUserProfile(userId, req.user!.sub);

      res.status(200).json({
        data: { profile },
      });
    } catch (err) {
      if (err instanceof UserNotFoundError) {
        // User does not exist — 404
        res.status(404).json({ error: 'User not found' });
        return;
      }
      // Pass unexpected errors to the global error handler
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id/enrollments — User's enrolled courses with progress
// ---------------------------------------------------------------------------

usersRouter.get(
  '/:id/enrollments',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.params['id'] as string;
      const enrollments = await prisma.enrollment.findMany({
        where: { learnerId: userId },
        orderBy: { enrolledAt: 'desc' },
        include: {
          course: {
            select: {
              id: true,
              title: true,
              category: true,
              difficulty: true,
              instructorId: true,
              instructor: { select: { displayName: true } },
              _count: { select: { lessons: true } },
            },
          },
        },
      });

      // For each enrollment, compute completion % and find next incomplete lesson
      const enriched = await Promise.all(enrollments.map(async (e) => {
        const totalLessons = e.course._count.lessons;
        const completedCount = await prisma.lessonProgress.count({
          where: {
            learnerId: userId,
            lesson: { courseId: e.courseId },
            completedAt: { not: null },
          },
        });
        const completionPct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;

        // Find next lesson to continue
        const completedLessonIds = await prisma.lessonProgress.findMany({
          where: { learnerId: userId, lesson: { courseId: e.courseId }, completedAt: { not: null } },
          select: { lessonId: true },
        });
        const completedIds = completedLessonIds.map((l: { lessonId: string }) => l.lessonId);
        const nextLesson = await prisma.lesson.findFirst({
          where: { courseId: e.courseId, ...(completedIds.length > 0 ? { id: { notIn: completedIds } } : {}) },
          orderBy: { order: 'asc' },
          select: { id: true },
        });

        return {
          ...e,
          completionPct,
          nextLessonId: nextLesson?.id ?? null,
        };
      }));

      res.status(200).json({ data: { enrollments: enriched } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:id/certificates — User's earned certificates
// ---------------------------------------------------------------------------

usersRouter.get(
  '/:id/certificates',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.params['id'] as string;
      const certificates = await prisma.certificate.findMany({
        where: { learnerId: userId },
        include: {
          course: { select: { title: true, category: true, difficulty: true, certificatePrice: true } },
        },
        orderBy: { issuedAt: 'desc' },
      });
      res.status(200).json({ data: { certificates } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET/PUT /me/notification-preferences — Notification preferences (Task 10)
// ---------------------------------------------------------------------------

const NotificationPrefsSchema = z.object({
  emailNewFollower: z.boolean().optional(),
  emailCourseEnrollment: z.boolean().optional(),
  emailBadgeAward: z.boolean().optional(),
  emailNewMessage: z.boolean().optional(),
  emailAiRecommendation: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
});

usersRouter.get(
  '/me/notification-preferences',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      // Store prefs in Redis as a simple JSON blob
      const redis = await getRedis();
      const raw = await redis.get(`notif-prefs:${userId}`).catch(() => null);
      const prefs = raw ? JSON.parse(raw) : {
        emailNewFollower: true,
        emailCourseEnrollment: true,
        emailBadgeAward: true,
        emailNewMessage: true,
        emailAiRecommendation: true,
        pushEnabled: true,
      };
      res.status(200).json({ data: { preferences: prefs } });
    } catch (err) {
      next(err);
    }
  },
);

usersRouter.put(
  '/me/notification-preferences',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      const updates = NotificationPrefsSchema.parse(req.body);
      const redis = await getRedis();
      const key = `notif-prefs:${userId}`;
      const raw = await redis.get(key).catch(() => null);
      const existing = raw ? JSON.parse(raw) : {
        emailNewFollower: true,
        emailCourseEnrollment: true,
        emailBadgeAward: true,
        emailNewMessage: true,
        emailAiRecommendation: true,
        pushEnabled: true,
      };
      const merged = { ...existing, ...updates };
      await redis.set(key, JSON.stringify(merged), { EX: 60 * 60 * 24 * 365 });
      res.status(200).json({ data: { preferences: merged } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({ error: 'Validation failed', fields: Object.fromEntries(err.errors.map((e) => [e.path.join('.'), e.message])) });
        return;
      }
      next(err);
    }
  },
);

export default usersRouter;
