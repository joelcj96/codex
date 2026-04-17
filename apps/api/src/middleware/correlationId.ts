/**
 * Correlation ID Middleware
 * =========================
 * Injects a unique `x-correlation-id` header into every request and response.
 *
 * Why correlation IDs? (Req 11.5)
 *   When a request fails with an HTTP 500, the client receives a correlation ID
 *   in the response body. The same ID is logged on the server side. This allows
 *   support engineers to search logs for the exact ID and find the full error
 *   context — stack trace, request details, timing — without exposing sensitive
 *   internals to the client.
 *
 * Behaviour:
 *   1. If the incoming request already has an `x-correlation-id` header (e.g.
 *      set by an upstream proxy or the client for distributed tracing), that
 *      value is reused.
 *   2. Otherwise, a new UUID v4 is generated.
 *   3. The ID is attached to `req.headers['x-correlation-id']` so downstream
 *      middleware and route handlers can read it.
 *   4. The ID is also set on the response header so clients can correlate their
 *      request with server logs.
 */

import { type Request, type Response, type NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

/**
 * Express middleware that ensures every request has a correlation ID.
 *
 * Reads `x-correlation-id` from the incoming request headers; if absent,
 * generates a new UUID v4. Writes the ID back to both the request and
 * response headers.
 */
export function correlationIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Reuse an existing correlation ID from the client or upstream proxy,
  // or generate a fresh one if none was provided.
  const existingId = req.headers['x-correlation-id'];
  const correlationId =
    typeof existingId === 'string' && existingId.length > 0
      ? existingId
      : uuidv4();

  // Attach to the request so error handlers and route handlers can read it
  req.headers['x-correlation-id'] = correlationId;

  // Echo the ID back in the response so clients can correlate their request
  res.setHeader('x-correlation-id', correlationId);

  next();
}

export default correlationIdMiddleware;
