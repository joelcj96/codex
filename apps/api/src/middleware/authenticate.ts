/**
 * JWT Authentication Middleware
 * ==============================
 * Verifies the Bearer token in the `Authorization` header and attaches the
 * decoded JWT payload to `req.user` for downstream route handlers.
 *
 * Usage:
 *   import { authenticate } from '../middleware/authenticate.js';
 *   router.get('/protected', authenticate, handler);
 *
 * RBAC (role-based access control):
 *   After `authenticate` verifies the token, use `requireRole` to restrict
 *   access to specific roles:
 *
 *   import { authenticate, requireRole } from '../middleware/authenticate.js';
 *   router.post('/courses', authenticate, requireRole('INSTRUCTOR', 'ADMIN'), handler);
 *
 * Token format:
 *   Authorization: Bearer <access_token>
 *
 * Error responses:
 *   401 — missing token, invalid token, or expired token
 *   403 — valid token but insufficient role
 */

import { type Request, type Response, type NextFunction } from 'express';
import { verifyAccessToken, type JwtPayload } from '../services/auth.service.js';
import { logger } from '../lib/logger.js';
import { getActiveRestriction } from '../services/moderation.service.js';

// ---------------------------------------------------------------------------
// Type augmentation — extend Express Request with the authenticated user
// ---------------------------------------------------------------------------

/**
 * Augments the Express Request type to include the authenticated user's
 * JWT payload. Available on `req.user` after the `authenticate` middleware runs.
 */
declare global {
  namespace Express {
    interface Request {
      /**
       * The decoded JWT payload for the authenticated user.
       * Set by the `authenticate` middleware; undefined on unauthenticated routes.
       */
      user?: JwtPayload;
    }
  }
}

// ---------------------------------------------------------------------------
// authenticate middleware
// ---------------------------------------------------------------------------

/**
 * Verifies the JWT access token from the `Authorization: Bearer <token>` header.
 *
 * On success: attaches the decoded payload to `req.user` and calls `next()`.
 * On failure: responds with 401 and does NOT call `next()`.
 *
 * This middleware does NOT check roles — use `requireRole` for that.
 */
export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Extract the Authorization header
  const authHeader = req.headers['authorization'];

  if (!authHeader) {
    res.status(401).json({ error: 'Authorization header is required' });
    return;
  }

  // Expect "Bearer <token>" format
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer') {
    res.status(401).json({ error: 'Authorization header must use Bearer scheme' });
    return;
  }

  const token = parts[1];
  if (!token) {
    res.status(401).json({ error: 'Bearer token is missing' });
    return;
  }

  // Verify the token signature and expiry
  try {
    const payload = verifyAccessToken(token);
    void (async () => {
      const moderation = await getActiveRestriction(payload.sub).catch(() => null);
      if (moderation) {
        res.status(403).json({
          error: moderation.action === 'BLOCK' ? 'Account blocked' : 'Account temporarily banned',
          message: moderation.message,
          action: moderation.action,
          ...(moderation.expiresAt ? { expiresAt: moderation.expiresAt } : {}),
        });
        return;
      }

      // Attach the decoded payload to the request for downstream handlers
      req.user = payload;
      next();
    })().catch(() => {
      res.status(401).json({ error: 'Invalid token' });
    });
  } catch (err) {
    // Distinguish expired tokens from other verification failures for better UX
    const isExpired =
      err instanceof Error && err.message.toLowerCase().includes('expired');

    logger.debug('JWT verification failed', {
      reason: isExpired ? 'expired' : 'invalid',
    });

    if (isExpired) {
      res.status(401).json({ error: 'Token expired' });
    } else {
      res.status(401).json({ error: 'Invalid token' });
    }
  }
}

// ---------------------------------------------------------------------------
// requireRole middleware factory
// ---------------------------------------------------------------------------

/**
 * Creates a middleware that restricts access to users with one of the
 * specified roles. Must be used AFTER `authenticate`.
 *
 * @param roles - One or more allowed roles (e.g. 'INSTRUCTOR', 'ADMIN')
 * @returns Express middleware that enforces the role requirement
 *
 * @example
 *   router.post('/courses', authenticate, requireRole('INSTRUCTOR', 'ADMIN'), handler);
 */
export function requireRole(...roles: string[]) {
  return function roleGuard(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    // req.user must be set by authenticate before this middleware runs
    if (!req.user) {
      // This should not happen if authenticate is applied first, but guard anyway
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    // Check if the user's role is in the allowed list
    if (!roles.includes(req.user.role)) {
      logger.debug('RBAC: access denied', {
        userId: req.user.sub,
        userRole: req.user.role,
        requiredRoles: roles,
      });
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    next();
  };
}
