/**
 * Bundles Router
 * ==============
 * Handles course bundle endpoints (Task 32).
 *
 *   GET /api/v1/bundles
 *     — List all active course bundles.
 *
 *   POST /api/v1/bundles/:id/purchase
 *     — Initiate a hosted checkout session for a bundle purchase.
 *
 *   POST /api/v1/bundles/:id/verify-payment
 *     — Verify hosted checkout result and enroll learner in bundle courses.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import {
  listBundles,
  purchaseBundle,
  verifyBundlePayment,
  BundleNotFoundError,
} from '../services/bundle.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for bundle endpoints.
 * Mounted at `/api/v1/bundles` in routes/index.ts.
 */
const bundlesRouter = Router();

// ---------------------------------------------------------------------------
// GET /api/v1/bundles — List available bundles
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/bundles
 *
 * Returns all active course bundles available for purchase.
 *
 * Response 200:
 *   { data: { bundles: [{ id, name, description, price, courseIds, isActive, createdAt }] } }
 */
bundlesRouter.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const bundles = await listBundles();
      res.status(200).json({ data: { bundles } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/bundles/:id/purchase — Purchase a bundle
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/bundles/:id/purchase
 *
 * Initiates hosted checkout for purchasing a course bundle.
 *
 * Response 200:
 *   { data: { sessionUrl: string, sessionId: string } }
 *
 * Response 404:
 *   { error: "Bundle not found" }
 */
bundlesRouter.post(
  '/:id/purchase',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = req.user!.sub;
      const learnerEmail = req.user!.email;
      const bundleId = req.params['id']!;

      logger.info('Bundle purchase request', { learnerId, bundleId });

      const result = await purchaseBundle(learnerId, bundleId, learnerEmail);

      res.status(200).json({ data: result });
    } catch (err) {
      if (err instanceof BundleNotFoundError) {
        res.status(404).json({ error: 'Bundle not found' });
        return;
      }
      next(err);
    }
  },
);

bundlesRouter.post(
  '/:id/verify-payment',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = req.user!.sub;
      const bundleId = req.params['id']!;
      const txRef = req.body?.txRef as string | undefined;

      if (!txRef) {
        res.status(422).json({ error: 'txRef is required' });
        return;
      }

      await verifyBundlePayment(learnerId, bundleId, txRef);
      res.status(200).json({ data: { verified: true } });
    } catch (err) {
      if (err instanceof BundleNotFoundError) {
        res.status(404).json({ error: 'Bundle not found' });
        return;
      }
      next(err);
    }
  },
);

export default bundlesRouter;
