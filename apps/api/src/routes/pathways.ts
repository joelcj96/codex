/**
 * Pathways Router
 * ===============
 * Handles learning pathway (career track) endpoints (Task 34).
 *
 *   GET /api/v1/pathways
 *     — List all available learning pathways.
 *
 *   GET /api/v1/pathways/:id
 *     — Get pathway detail with milestone courses and learner progress.
 *
 *   POST /api/v1/pathways/:id/enroll
 *     — Enroll the authenticated learner in a pathway.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import {
  listPathways,
  getPathway,
  enrollInPathway,
  PathwayNotFoundError,
  AlreadyEnrolledInPathwayError,
} from '../services/pathway.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for pathway endpoints.
 * Mounted at `/api/v1/pathways` in routes/index.ts.
 */
const pathwaysRouter = Router();

// ---------------------------------------------------------------------------
// GET /api/v1/pathways — List all pathways
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/pathways
 *
 * Returns all available learning pathways (career tracks).
 *
 * Response 200:
 *   { data: { pathways: [{ id, title, description, slug, estimatedHours, _count }] } }
 */
pathwaysRouter.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const pathways = await listPathways();
      res.status(200).json({ data: { pathways } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/pathways/:id — Pathway detail
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/pathways/:id
 *
 * Returns a pathway with its milestone courses and the authenticated
 * learner's progress through the pathway.
 *
 * Response 200:
 *   {
 *     data: {
 *       pathway: {
 *         id, title, description, slug, estimatedHours,
 *         milestones: [{ courseId, order, title, course: {...} }],
 *         enrollment: { currentMilestone, completedAt, enrolledAt } | null
 *       }
 *     }
 *   }
 *
 * Response 404:
 *   { error: "Pathway not found" }
 */
pathwaysRouter.get(
  '/:id',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const pathwayId = req.params['id']!;
      const learnerId = req.user!.sub;

      logger.info('Pathway detail request', { pathwayId, learnerId });

      // Include the learner's enrollment progress in the response
      const pathway = await getPathway(pathwayId, learnerId);

      res.status(200).json({ data: { pathway } });
    } catch (err) {
      if (err instanceof PathwayNotFoundError) {
        res.status(404).json({ error: 'Pathway not found' });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/pathways/:id/enroll — Enroll in a pathway
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/pathways/:id/enroll
 *
 * Enrolls the authenticated learner in the specified pathway.
 *
 * Response 201:
 *   { data: { enrollment: { id, learnerId, pathwayId, currentMilestone, enrolledAt } } }
 *
 * Response 404:
 *   { error: "Pathway not found" }
 *
 * Response 409:
 *   { error: "Already enrolled in this pathway" }
 */
pathwaysRouter.post(
  '/:id/enroll',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const pathwayId = req.params['id']!;
      const learnerId = req.user!.sub;

      logger.info('Pathway enrollment request', { pathwayId, learnerId });

      const enrollment = await enrollInPathway(learnerId, pathwayId);

      res.status(201).json({ data: { enrollment } });
    } catch (err) {
      if (err instanceof PathwayNotFoundError) {
        res.status(404).json({ error: 'Pathway not found' });
        return;
      }
      if (err instanceof AlreadyEnrolledInPathwayError) {
        res.status(409).json({ error: 'Already enrolled in this pathway' });
        return;
      }
      next(err);
    }
  },
);

export default pathwaysRouter;
