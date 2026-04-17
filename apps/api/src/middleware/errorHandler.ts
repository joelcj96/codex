/**
 * Global Error Handler Middleware
 * ================================
 * Catches all unhandled errors thrown by route handlers and other middleware.
 *
 * Behaviour (Req 11.5):
 *   1. Reads the correlation ID from the request headers (set by the
 *      correlationId middleware earlier in the pipeline).
 *   2. Logs the full error — message, stack trace, and correlation ID — using
 *      the Winston logger so it can be found in log aggregation tools.
 *   3. Returns a sanitised HTTP 500 response containing only:
 *        { error: "Internal server error", correlationId: "<uuid>" }
 *      The raw error message and stack trace are NEVER sent to the client to
 *      avoid leaking implementation details or sensitive data.
 *
 * Express 5 note:
 *   In Express 5, async route handlers automatically forward thrown errors to
 *   the next error handler — no need for try/catch in every route. This
 *   middleware is the single catch-all for those forwarded errors.
 *
 * Placement:
 *   This middleware MUST be registered AFTER all routes and non-error
 *   middleware. Express identifies error handlers by their 4-argument signature
 *   (err, req, res, next).
 */

import { type Request, type Response, type NextFunction } from 'express';
import { logger } from '../lib/logger.js';

/**
 * Express 4-argument error handler.
 *
 * @param err   - The error that was thrown or passed to next(err)
 * @param req   - The Express request object
 * @param res   - The Express response object
 * @param _next - The next middleware function (required by Express signature but unused)
 */
export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  // Read the correlation ID injected by the correlationId middleware.
  // Fall back to 'unknown' if the middleware was somehow skipped.
  const correlationId =
    (req.headers['x-correlation-id'] as string | undefined) ?? 'unknown';

  // Log the full error with correlation ID for server-side debugging.
  // The stack trace is included so engineers can pinpoint the source.
  logger.error('Unhandled error', {
    correlationId,
    error: err.message,
    stack: err.stack,
    method: req.method,
    path: req.path,
  });

  // Return a sanitised error response — never expose the raw error to clients
  res.status(500).json({
    error: 'Internal server error',
    correlationId,
  });
}

export default errorHandler;
