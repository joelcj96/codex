/**
 * 404 Not Found Handler
 * =====================
 * Catches requests that did not match any registered route and returns a
 * consistent JSON 404 response.
 *
 * Why a dedicated 404 handler?
 *   Without this, Express would return an HTML "Cannot GET /path" response for
 *   unmatched routes. A JSON response is more appropriate for an API and
 *   consistent with the rest of the error response format.
 *
 * Placement:
 *   This middleware MUST be registered AFTER all route modules but BEFORE the
 *   global error handler. It acts as the final "catch-all" for unmatched paths.
 */

import { type Request, type Response } from 'express';

/**
 * Returns a 404 JSON response for any request that reaches this middleware,
 * meaning no earlier route handler matched the request path.
 */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.path}`,
  });
}

export default notFoundHandler;
