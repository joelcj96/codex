/**
 * API v1 Route Registry
 * =====================
 * Mounts all service route modules under the `/api/v1/` prefix (Req 11.1).
 *
 * Why a central route registry?
 *   Keeping all route registrations in one place makes it easy to see the
 *   full API surface at a glance, enforce the `/api/v1/` prefix consistently,
 *   and add new service routers without touching `app.ts`.
 *
 * Structure:
 *   Each service has its own Express Router defined in a dedicated file under
 *   `src/routes/`. This file imports those routers and mounts them here.
 *
 * Adding a new service router:
 *   1. Create `src/routes/<service>.ts` exporting a default Express Router.
 *   2. Import it here and call `router.use('/<service>', <serviceRouter>)`.
 */

import { Router, type Request, type Response } from 'express';
// Phase 1 routers
import authRouter from './auth.js';
import coursesRouter from './courses.js';
import enrollmentsRouter from './enrollments.js';
import certificatesRouter from './certificates.js';
import webhooksRouter from './webhooks.js';
import lessonsRouter from './lessons.js';
import usersRouter from './users.js';
import aiRouter from './ai.js';
import leaderboardRouter from './leaderboard.js';
import socialRouter from './social.js';
import channelsRouter from './channels.js';
import notificationsRouter from './notifications.js';
import messagesRouter from './messages.js';
// Phase 2 routers (Tasks 31–37)
import studyRoomsRouter from './study-rooms.js';
import bundlesRouter from './bundles.js';
import pathwaysRouter from './pathways.js';
import projectsRouter from './projects.js';
import jobsRouter from './jobs.js';
import adminRouter from './admin.js';
import supportRouter from './support.js';
import engagementRouter from './engagement.js';
import quizRouter from './quiz.js';

// Create the top-level v1 router that all service routers will be mounted on
const router = Router();

// ---------------------------------------------------------------------------
// Health check endpoint
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/health
 *
 * Returns a simple JSON response indicating the API is running.
 * Used by load balancers, container orchestrators, and monitoring tools to
 * verify the service is alive.
 */
router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: 'v1',
  });
});

// ---------------------------------------------------------------------------
// Service route modules
// ---------------------------------------------------------------------------
// Each service router is mounted here as it is implemented.
// All routes registered on this router are automatically prefixed with
// /api/v1/ by the app.ts mount: app.use('/api/v1', apiV1Router)

/**
 * Auth Service routes (Task 4)
 * Handles registration, login, token refresh, and logout.
 * Mounted at /api/v1/auth
 */
router.use('/auth', authRouter);

/**
 * Course Service routes (Task 7)
 * Handles course CRUD, lesson uploads, reordering, and publishing.
 * Mounted at /api/v1/courses
 */
router.use('/courses', coursesRouter);

/**
 * Enrollment routes (Task 9)
 * Handles free course enrollment — POST /api/v1/courses/:id/enroll.
 * Mounted at /api/v1/courses (shares the courses prefix for the enroll sub-route)
 */
router.use('/courses', enrollmentsRouter);

/**
 * Certificate routes (Task 9)
 * Handles verified certificate purchase (with optional discount code), refund, and retrieval.
 * Mounted at /api/v1/certificates
 */
router.use('/certificates', certificatesRouter);

/**
 * Webhook routes (Task 9)
 * Handles payment provider webhook events for certificate processing.
 * Mounted at /api/v1/webhooks
 */
router.use('/webhooks', webhooksRouter);

/**
 * Lesson routes (Task 11)
 * Handles lesson content retrieval, progress checkpoints, and lesson completion.
 * Mounted at /api/v1/lessons
 */
router.use('/lessons', lessonsRouter);

/**
 * User profile routes (Tasks 11, 29, 30, 33)
 * Handles learner profile dashboard, presence lookup, suggestions, and locale.
 * Mounted at /api/v1/users
 */
router.use('/users', usersRouter);

/**
 * AI Engine routes (Task 12)
 * Handles AI recommendations and instructor content assistance.
 * Mounted at /api/v1/ai
 */
router.use('/ai', aiRouter);

/**
 * Leaderboard routes (Task 13)
 * Handles the weekly XP leaderboard backed by Redis sorted set.
 * Mounted at /api/v1/leaderboard
 */
router.use('/leaderboard', leaderboardRouter);

/**
 * Social Graph routes (Task 15)
 * Handles follow/unfollow, feed, posts, comments, and reactions.
 * Mounted at /api/v1 (shares root prefix for /users/:id/follow, /feed, /posts)
 */
router.use('/', socialRouter);

/**
 * Channels routes (Task 15)
 * Handles course-specific channel creation for instructors.
 * Mounted at /api/v1/channels
 */
router.use('/channels', channelsRouter);

/**
 * Notifications routes (Task 16)
 * Handles in-app notification retrieval and read-status updates.
 * Mounted at /api/v1/notifications
 */
router.use('/notifications', notificationsRouter);

/**
 * Direct Messages routes (Task 28)
 * Handles DM send, conversation thread retrieval, and read-status updates.
 * Mounted at /api/v1/messages
 */
router.use('/messages', messagesRouter);

/**
 * Study Rooms routes (Task 31)
 * Handles collaborative study room creation, joining, and leaving.
 * Mounted at /api/v1/study-rooms
 */
router.use('/study-rooms', studyRoomsRouter);

/**
 * Bundles routes (Task 32)
 * Handles course bundle listing and purchase.
 * Mounted at /api/v1/bundles
 */
router.use('/bundles', bundlesRouter);

/**
 * Pathways routes (Task 34)
 * Handles learning pathway listing, detail, and enrollment.
 * Mounted at /api/v1/pathways
 */
router.use('/pathways', pathwaysRouter);

/**
 * Projects routes (Task 35)
 * Handles project submission, portfolio, and peer reviews.
 * Mounted at /api/v1 (shares root prefix for /courses/:id/projects, /users/:id/portfolio, /projects/:id/review)
 */
router.use('/', projectsRouter);

/**
 * Jobs routes (Task 36)
 * Handles job board and talent marketplace.
 * Mounted at /api/v1 (shares root prefix for /jobs and /talent)
 */
router.use('/', jobsRouter);

/**
 * Admin routes (Tasks 32, 37)
 * Handles admin-only user management, course moderation, analytics, and payments.
 * Mounted at /api/v1/admin
 */
router.use('/admin', adminRouter);

/**
 * Support routes
 * Handles user support thread and admin replies.
 * Mounted at /api/v1/support
 */
router.use('/support', supportRouter);

/**
 * Engagement routes
 * Handles daily missions, comeback prompts, sprint suggestions, and rewards snapshot.
 * Mounted at /api/v1/engagement
 */
router.use('/engagement', engagementRouter);

/**
 * Quiz & Exam routes
 * Handles lesson practice quizzes and course final exams.
 * Mounted at /api/v1/quiz
 */
router.use('/quiz', quizRouter);

export default router;
