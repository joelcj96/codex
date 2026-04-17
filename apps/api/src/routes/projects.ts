/**
 * Projects Router
 * ===============
 * Handles project-based learning and portfolio endpoints (Task 35).
 *
 *   POST /api/v1/courses/:id/projects
 *     — Submit a project for a course.
 *
 *   GET /api/v1/users/:id/portfolio
 *     — Get a user's public portfolio of submitted projects.
 *
 *   POST /api/v1/projects/:id/review
 *     — Submit a peer review for a project (enrolled learners only).
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import {
  submitProject,
  getPortfolio,
  reviewProject,
  ProjectNotFoundError,
  NotEnrolledInCourseError,
  CannotReviewOwnProjectError,
  AlreadyReviewedError,
} from '../services/project.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for project endpoints.
 * Mounted at `/api/v1` in routes/index.ts (shares prefix with courses and users).
 */
const projectsRouter = Router();

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Validates the request body for project submission.
 */
const SubmitProjectSchema = z.object({
  /** Project title */
  title: z.string().min(1, 'Title is required').max(200, 'Title must be 200 characters or fewer'),
  /** Project description */
  description: z.string().min(1, 'Description is required').max(2000),
  /** URL to the submitted project (GitHub repo, deployed app, etc.) */
  submissionUrl: z.string().url('submissionUrl must be a valid URL'),
});

/**
 * Validates the request body for peer review submission.
 */
const ReviewProjectSchema = z.object({
  /** Rating from 1 to 5 */
  rating: z.number().int().min(1, 'Rating must be at least 1').max(5, 'Rating must be at most 5'),
  /** Written feedback */
  feedback: z.string().min(10, 'Feedback must be at least 10 characters').max(2000),
});

// ---------------------------------------------------------------------------
// POST /api/v1/courses/:id/projects — Submit a project
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/courses/:id/projects
 *
 * Submits a project for the specified course.
 * AI feedback is generated asynchronously after submission.
 *
 * Request body:
 *   { title, description, submissionUrl }
 *
 * Response 201:
 *   { data: { project: { id, courseId, learnerId, title, status, ... } } }
 *
 * Response 422:
 *   { error: "Validation failed", fields: { ... } }
 */
projectsRouter.post(
  '/courses/:id/projects',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = req.user!.sub;
      const courseId = req.params['id']!;

      // Validate the request body
      const data = SubmitProjectSchema.parse(req.body);

      logger.info('Project submission request', { learnerId, courseId, title: data.title });

      const project = await submitProject(learnerId, courseId, data);

      res.status(201).json({ data: { project } });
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
// GET /api/v1/users/:id/portfolio — Public portfolio
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/users/:id/portfolio
 *
 * Returns a user's public portfolio of submitted projects.
 * Includes AI scores, peer scores, and review summaries.
 *
 * Response 200:
 *   { data: { projects: [{ id, title, description, submissionUrl, aiScore, peerScore, reviews, ... }] } }
 */
projectsRouter.get(
  '/users/:id/portfolio',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.params['id']!;

      logger.info('Portfolio request', { userId });

      const projects = await getPortfolio(userId);

      res.status(200).json({ data: { projects } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/projects/:id/review — Peer review
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/projects/:id/review
 *
 * Submits a peer review for a project.
 * The reviewer must be enrolled in the course the project belongs to.
 *
 * Request body:
 *   { rating: 1-5, feedback: string }
 *
 * Response 201:
 *   { data: { review: { id, projectId, reviewerId, rating, feedback, createdAt } } }
 *
 * Response 403:
 *   { error: "You must be enrolled in this course to review projects" }
 *   { error: "You cannot review your own project" }
 *
 * Response 404:
 *   { error: "Project not found" }
 *
 * Response 409:
 *   { error: "You have already reviewed this project" }
 */
projectsRouter.post(
  '/projects/:id/review',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const projectId = req.params['id']!;
      const reviewerId = req.user!.sub;

      // Validate the request body
      const { rating, feedback } = ReviewProjectSchema.parse(req.body);

      logger.info('Peer review submission', { projectId, reviewerId, rating });

      const review = await reviewProject(projectId, reviewerId, rating, feedback);

      res.status(201).json({ data: { review } });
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
      if (err instanceof ProjectNotFoundError) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      if (err instanceof NotEnrolledInCourseError) {
        res.status(403).json({ error: 'You must be enrolled in this course to review projects' });
        return;
      }
      if (err instanceof CannotReviewOwnProjectError) {
        res.status(403).json({ error: 'You cannot review your own project' });
        return;
      }
      if (err instanceof AlreadyReviewedError) {
        res.status(409).json({ error: 'You have already reviewed this project' });
        return;
      }
      next(err);
    }
  },
);

export default projectsRouter;
