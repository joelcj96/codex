/**
 * Leaderboard Router
 * ==================
 * Defines the weekly leaderboard endpoint under `/api/v1/leaderboard/`:
 *
 *   GET /api/v1/leaderboard/weekly
 *     — Returns the top learners ranked by XP earned in the current calendar
 *       week, sorted in descending order (highest XP first, Req 7.3).
 *
 * Data source:
 *   Redis sorted set `leaderboard:weekly` (key → userId, score → weekly XP).
 *   The set is populated by `awardXP()` in the Gamification Service via
 *   ZINCRBY. TTL is reset to 3600 s (60 min) on every XP award.
 *
 * Authentication:
 *   Requires a valid JWT via the `authenticate` middleware.
 *
 * Response shape:
 *   {
 *     data: {
 *       leaderboard: [
 *         { rank: 1, userId: "...", weeklyXP: 250 },
 *         { rank: 2, userId: "...", weeklyXP: 100 },
 *         ...
 *       ],
 *       cachedAt: "<ISO 8601 timestamp>"
 *     }
 *   }
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { getWeeklyLeaderboard } from '../services/gamification.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for leaderboard endpoints.
 * Mounted at `/api/v1/leaderboard` in routes/index.ts.
 */
const leaderboardRouter = Router();

// ---------------------------------------------------------------------------
// GET /weekly — Weekly leaderboard
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/leaderboard/weekly
 *
 * Returns the weekly leaderboard sorted in descending order by XP earned
 * during the current calendar week (Req 7.3).
 *
 * The leaderboard is backed by a Redis sorted set (`leaderboard:weekly`) with
 * a 60-minute TTL. Entries are added/incremented by the Gamification Service
 * whenever XP is awarded.
 *
 * Query parameters:
 *   limit (optional) — maximum number of entries to return (default: 50, max: 100)
 *
 * Request:
 *   GET /api/v1/leaderboard/weekly
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   {
 *     data: {
 *       leaderboard: [
 *         { rank: 1, userId: "cuid...", weeklyXP: 250 },
 *         { rank: 2, userId: "cuid...", weeklyXP: 100 }
 *       ],
 *       cachedAt: "2024-01-15T10:30:00.000Z"
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 *   500 — unexpected server error (Redis unavailable, etc.)
 */
leaderboardRouter.get(
  '/weekly',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Parse optional `limit` query parameter — cap at 100 to prevent abuse
      const rawLimit = req.query['limit'];
      const limit = rawLimit
        ? Math.min(Math.max(1, parseInt(String(rawLimit), 10) || 50), 100)
        : 50;

      logger.info('Weekly leaderboard request', {
        requestingUserId: req.user!.sub,
        limit,
      });

      // Fetch the leaderboard from Redis (descending order by weekly XP)
      const leaderboard = await getWeeklyLeaderboard(limit);

      // Return the leaderboard with a timestamp so clients know when it was fetched
      res.status(200).json({
        data: {
          leaderboard,
          // ISO 8601 timestamp indicating when this response was generated
          cachedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      // Pass unexpected errors to the global error handler (Req 11.5)
      next(err);
    }
  },
);

export default leaderboardRouter;
