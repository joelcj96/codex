/**
 * Webhooks Router
 * ================
 * Handles incoming webhook events from external providers.
 *
 *   POST /api/v1/webhooks/flutterwave
 *     — Receives and processes Flutterwave webhook events.
 *
 * Security:
 *   - Signature verification prevents replay attacks and spoofed events.
 *   - The FLUTTERWAVE_WEBHOOK_SECRET_HASH should be set in environment variables.
 *   - Raw card numbers and CVV values are NEVER stored (Req 4.7).
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { handleFlutterwaveWebhook } from '../services/payment.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for webhook endpoints.
 * Mounted at `/api/v1/webhooks` in routes/index.ts.
 */
const webhooksRouter = Router();

webhooksRouter.post(
  '/flutterwave',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const signature = req.headers['verif-hash'];
      const verificationHash = typeof signature === 'string' ? signature : undefined;
      const result = await handleFlutterwaveWebhook(req.body, verificationHash);
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof Error && err.message.includes('signature verification failed')) {
        logger.warn('Flutterwave webhook signature verification failed', { error: err.message });
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  },
);

export default webhooksRouter;
