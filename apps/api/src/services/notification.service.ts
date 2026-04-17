/**
 * Notification Service
 * =====================
 * Creates in-app notification records in the database AND pushes them to
 * connected clients via Socket.IO in real time (Req 9.4, 9.5).
 *
 * Responsibilities:
 *   createNotification(userId, type, payload)
 *     — Persists a Notification record to the database (always)
 *     — If the user is currently connected via Socket.IO, also emits
 *       `notification:new` to their socket(s) immediately (Req 9.4)
 *
 * Notification types (from Prisma NotificationType enum):
 *   LEVEL_UP           — learner crossed an XP level threshold (Req 7.2)
 *   BADGE_AWARD        — learner earned a new badge (Req 7.4)
 *   NEW_FOLLOWER       — someone followed this user (Req 8.2)
 *   COURSE_ENROLLMENT  — a learner enrolled in the user's course
 *   NEW_MESSAGE        — a new message arrived in a channel
 *   AI_RECOMMENDATION  — AI engine surfaced new course recommendations
 *
 * Offline delivery (Req 9.4):
 *   Notifications are ALWAYS persisted to the database, regardless of whether
 *   the user is online. When the user reconnects and calls
 *   GET /api/v1/notifications, they receive all unread notifications.
 *
 * Real-time delivery (Req 9.4):
 *   If the user has an active Socket.IO connection, we also emit
 *   `notification:new` so the client receives it instantly without polling.
 *   We use `isUserConnected()` from socket.ts to check presence.
 *
 * Circular dependency avoidance:
 *   socket.ts imports auth.service.ts (for verifyAccessToken).
 *   notification.service.ts imports socket.ts (for getIO / isUserConnected).
 *   auth.service.ts does NOT import notification.service.ts, so there is no
 *   circular dependency.
 */

import { type NotificationType, type Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { isUserConnected, getIO } from '../lib/socket.js';

// ---------------------------------------------------------------------------
// createNotification
// ---------------------------------------------------------------------------

/**
 * Creates a Notification record for a user and optionally pushes it via
 * Socket.IO if the user is currently connected.
 *
 * The notification is ALWAYS persisted to the database so it can be delivered
 * when the user reconnects (Req 9.4). Socket.IO push is a best-effort
 * real-time enhancement on top of the persistent queue.
 *
 * @param userId  - The ID of the user who should receive the notification
 * @param type    - The NotificationType enum value (e.g. LEVEL_UP, BADGE_AWARD)
 * @param payload - Flexible JSON payload with event-specific data
 *                  e.g. { level: 3 } for LEVEL_UP
 *                  e.g. { badgeName: "First Steps" } for BADGE_AWARD
 * @returns The created Notification record
 *
 * @example
 *   // Notify a learner they levelled up to level 3
 *   await createNotification(userId, 'LEVEL_UP', { level: 3 });
 *
 *   // Notify a learner they earned a badge
 *   await createNotification(userId, 'BADGE_AWARD', { badgeName: 'First Steps' });
 */
export async function createNotification(
  userId: string,
  type: NotificationType,
  // Use Prisma.InputJsonValue so the type is compatible with the Prisma Json field.
  // Record<string, unknown> is not assignable to InputJsonValue because Prisma's
  // Json type requires a specific readonly array shape for arrays.
  payload: Prisma.InputJsonValue,
) {
  logger.info('Creating notification', { userId, type, payload });

  // Step 1: Persist the notification record — unread by default (Req 9.4)
  // This ensures offline users receive the notification on reconnect.
  const notification = await prisma.notification.create({
    data: {
      userId,
      type,
      payload,
      // read defaults to false in the schema — user must explicitly mark as read
    },
  });

  logger.info('Notification persisted', {
    notificationId: notification.id,
    userId,
    type,
  });

  // Step 2: Push to the user's active Socket.IO connection(s) if online (Req 9.4)
  // We wrap this in a try/catch so a Socket.IO failure never prevents the
  // notification from being persisted.
  try {
    if (isUserConnected(userId)) {
      // Emit to the user's personal room (userId is used as the room name)
      // The Socket.IO server uses userId as a room so we can target a specific user
      // across multiple tabs/devices.
      getIO().to(userId).emit('notification:new', { notification });

      logger.info('Notification pushed via Socket.IO', {
        notificationId: notification.id,
        userId,
        type,
      });
    } else {
      // User is offline — notification is queued in the database for delivery
      // on next connection (Req 9.4)
      logger.debug('User offline — notification queued for offline delivery', {
        notificationId: notification.id,
        userId,
        type,
      });
    }
  } catch (err) {
    // Socket.IO push failure is non-fatal — the notification is already persisted
    logger.error('Failed to push notification via Socket.IO', {
      notificationId: notification.id,
      userId,
      type,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return notification;
}
