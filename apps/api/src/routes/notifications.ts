/**
 * Notifications Router
 * =====================
 * HTTP endpoints for managing in-app notifications (Req 9.4–9.6):
 *
 *   GET    /api/v1/notifications
 *     — Returns all notifications for the authenticated user, newest first.
 *       Unread notifications are included so the client can display a badge count.
 *
 *   PATCH  /api/v1/notifications/:id/read
 *     — Marks a single notification as read (Req 9.6).
 *       Returns 404 if the notification does not belong to the requesting user.
 *
 *   PATCH  /api/v1/notifications/read-all
 *     — Marks ALL unread notifications for the authenticated user as read.
 *       Returns the count of notifications that were updated.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *
 * Offline delivery (Req 9.4):
 *   Notifications are persisted to the Notification table when created
 *   (in notification.service.ts). This endpoint delivers them to the client
 *   when they reconnect and fetch their notification list.
 *
 * Read status update timing (Req 9.6):
 *   The PATCH endpoints update the `read` field in PostgreSQL directly.
 *   Under normal conditions this completes well within the 1-second requirement.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for notification endpoints.
 * Mounted at `/api/v1/notifications` in routes/index.ts.
 */
const notificationsRouter = Router();

// ---------------------------------------------------------------------------
// GET / — List all notifications for the authenticated user
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/notifications
 *
 * Returns all notifications for the authenticated user, ordered by
 * `createdAt` DESC (newest first). Includes both read and unread notifications
 * so the client can display the full notification history.
 *
 * Query parameters:
 *   unreadOnly=true — if present, returns only unread notifications
 *
 * Response 200:
 *   {
 *     data: {
 *       notifications: Notification[],
 *       unreadCount: number
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 */
notificationsRouter.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;

      // Optional filter: return only unread notifications
      const unreadOnly = req.query['unreadOnly'] === 'true';

      logger.info('Fetching notifications', { userId, unreadOnly });

      // Fetch notifications for this user, newest first
      const notifications = await prisma.notification.findMany({
        where: {
          userId,
          // Apply unread filter if requested
          ...(unreadOnly ? { read: false } : {}),
        },
        orderBy: { createdAt: 'desc' },
      });

      // Count unread notifications for the badge indicator
      const unreadCount = await prisma.notification.count({
        where: { userId, read: false },
      });

      res.json({
        data: {
          notifications,
          unreadCount,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// PATCH /read-all — Mark all notifications as read
// ---------------------------------------------------------------------------
// NOTE: This route MUST be registered BEFORE /:id/read to prevent Express
// from matching "read-all" as the :id parameter.

/**
 * PATCH /api/v1/notifications/read-all
 *
 * Marks ALL unread notifications for the authenticated user as read (Req 9.6).
 * Returns the count of notifications that were updated.
 *
 * Response 200:
 *   { data: { updatedCount: number } }
 *
 * Errors:
 *   401 — not authenticated
 */
notificationsRouter.patch(
  '/read-all',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;

      logger.info('Marking all notifications as read', { userId });

      // Update all unread notifications for this user in a single query
      const result = await prisma.notification.updateMany({
        where: { userId, read: false },
        data: { read: true },
      });

      logger.info('All notifications marked as read', {
        userId,
        updatedCount: result.count,
      });

      res.json({
        data: { updatedCount: result.count },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// PATCH /:id/read — Mark a single notification as read
// ---------------------------------------------------------------------------

/**
 * PATCH /api/v1/notifications/:id/read
 *
 * Marks a single notification as read (Req 9.6).
 * The notification must belong to the authenticated user.
 *
 * Response 200:
 *   { data: { notification } }
 *
 * Errors:
 *   401 — not authenticated
 *   404 — notification not found or does not belong to this user
 */
notificationsRouter.patch(
  '/:id/read',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      const notificationId = req.params['id'];

      if (!notificationId) {
        res.status(400).json({ error: 'Notification ID is required' });
        return;
      }

      logger.info('Marking notification as read', { userId, notificationId });

      // Verify the notification exists and belongs to this user before updating
      const existing = await prisma.notification.findUnique({
        where: { id: notificationId },
        select: { id: true, userId: true },
      });

      if (!existing || existing.userId !== userId) {
        // Return 404 regardless of whether the notification exists but belongs
        // to another user — avoids leaking information about other users' notifications
        res.status(404).json({ error: 'Notification not found' });
        return;
      }

      // Mark the notification as read (Req 9.6)
      const notification = await prisma.notification.update({
        where: { id: notificationId },
        data: { read: true },
      });

      logger.info('Notification marked as read', { userId, notificationId });

      res.json({ data: { notification } });
    } catch (err) {
      next(err);
    }
  },
);

export default notificationsRouter;
