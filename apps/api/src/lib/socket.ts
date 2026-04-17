/**
 * Socket.IO Server Singleton
 * ==========================
 * Creates and exports a single Socket.IO server instance that is attached to
 * the Node.js HTTP server in `index.ts`.
 *
 * Responsibilities:
 *   - Create the Socket.IO server with CORS settings matching the Express app
 *   - Authenticate every incoming connection via JWT (Req 9.1)
 *     — Reads the token from `socket.handshake.auth.token` or the
 *       `Authorization: Bearer <token>` header
 *     — Disconnects with code 4001 on auth failure (design doc)
 *   - Maintain a userId → Set<socketId> map so we can push to a specific user
 *     from anywhere in the codebase (e.g. notification.service.ts)
 *   - Export `getIO()` so other modules can emit events without circular deps
 *   - Track online/offline presence in Redis (Task 29):
 *     — On connect: set `presence:{userId}` = "online" with 30s TTL
 *     — On disconnect: delete `presence:{userId}` from Redis
 *     — Emit `presence:update` to the user's followers on status change
 *
 * Usage:
 *   // In index.ts — attach to the HTTP server once:
 *   import { initSocketIO } from './lib/socket.js';
 *   const io = initSocketIO(httpServer);
 *
 *   // Anywhere else — get the already-initialised instance:
 *   import { getIO } from './lib/socket.js';
 *   getIO().to(userId).emit('notification:new', { notification });
 *
 * Auth failure code 4001:
 *   Socket.IO allows custom disconnect codes via socket.disconnect(true) after
 *   calling socket.conn.close(). We use the standard approach of calling
 *   next(new Error('AUTH_FAILED')) which causes Socket.IO to emit an
 *   `connect_error` on the client side, then immediately disconnect.
 *   The error message is set to '4001' so the client can distinguish auth
 *   failures from other connection errors.
 */

import { Server, type Socket } from 'socket.io';
import type { Server as HttpServer } from 'http';
import { verifyAccessToken } from '../services/auth.service.js';
import { logger } from './logger.js';
import { getRedis } from './redis.js';
import { prisma } from './prisma.js';

// ---------------------------------------------------------------------------
// Presence constants (Task 29)
// ---------------------------------------------------------------------------

/**
 * Redis key prefix for user presence records.
 * Full key: `presence:{userId}` → "online"
 */
const PRESENCE_KEY_PREFIX = 'presence:';

/**
 * TTL for presence keys in seconds.
 * The client must send a heartbeat within this window to stay "online".
 * 30 seconds matches the design spec.
 */
const PRESENCE_TTL_SECONDS = 30;

// ---------------------------------------------------------------------------
// Module-level singleton — set once by initSocketIO(), read by getIO()
// ---------------------------------------------------------------------------

/** The single Socket.IO server instance for this process */
let _io: Server | undefined;

/**
 * Map from userId → Set of connected socketIds.
 * Used to check whether a user is currently online and to emit to all their
 * active connections (e.g. multiple browser tabs).
 *
 * Lifecycle:
 *   - On connect: add socketId to the user's set
 *   - On disconnect: remove socketId; delete the key if the set becomes empty
 */
const userSockets = new Map<string, Set<string>>();

function getAllowedOrigins(): string[] {
  const rawOrigins = [
    process.env['CORS_ORIGINS'] ?? '',
    process.env['NEXT_PUBLIC_APP_URL'] ?? '',
  ];

  return Array.from(
    new Set(
      rawOrigins
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  );
}

// ---------------------------------------------------------------------------
// Initialisation
// ---------------------------------------------------------------------------

/**
 * Creates the Socket.IO server, attaches it to the HTTP server, and registers
 * the JWT authentication middleware.
 *
 * Must be called exactly once, in `index.ts`, after the HTTP server is created.
 *
 * @param httpServer - The Node.js HTTP server returned by `app.listen()`
 * @returns The initialised Socket.IO server instance
 */
export function initSocketIO(httpServer: HttpServer): Server {
  // Determine allowed CORS origin — mirrors the Express CORS config in app.ts
  const allowedOrigins = getAllowedOrigins();
  const corsOrigin =
    process.env['NODE_ENV'] === 'production' && allowedOrigins.length > 0
      ? allowedOrigins
      : true; // Allow all origins in development/test

  _io = new Server(httpServer, {
    // CORS settings — must match the Express CORS config so the browser
    // doesn't block the WebSocket upgrade request
    cors: {
      origin: corsOrigin,
      credentials: true,
    },
    // Use WebSocket transport first, fall back to long-polling
    transports: ['websocket', 'polling'],
  });

  // ── JWT authentication middleware ─────────────────────────────────────────
  // Runs before every connection is accepted. If the token is missing or
  // invalid, we call next(error) which causes Socket.IO to reject the
  // connection and emit `connect_error` on the client.
  _io.use((socket: Socket, next) => {
    // Accept token from either:
    //   1. socket.handshake.auth.token  (preferred — set by the Socket.IO client)
    //   2. Authorization: Bearer <token> header (fallback for non-browser clients)
    const token: string | undefined =
      (socket.handshake.auth as Record<string, string | undefined>)['token'] ??
      extractBearerToken(socket.handshake.headers['authorization']);

    if (!token) {
      logger.warn('Socket.IO connection rejected — no token provided', {
        socketId: socket.id,
      });
      // Code 4001 signals auth failure to the client
      return next(new Error('4001'));
    }

    try {
      // Verify the JWT — throws if invalid or expired
      const payload = verifyAccessToken(token);

      // Attach the decoded payload to the socket so event handlers can read it
      // without re-verifying the token on every event
      (socket as Socket & { userId: string; userRole: string }).userId = payload.sub;
      (socket as Socket & { userId: string; userRole: string }).userRole = payload.role;

      logger.debug('Socket.IO connection authenticated', {
        socketId: socket.id,
        userId: payload.sub,
      });

      next(); // Accept the connection
    } catch (err) {
      logger.warn('Socket.IO connection rejected — invalid token', {
        socketId: socket.id,
        error: err instanceof Error ? err.message : String(err),
      });
      // Code 4001 signals auth failure to the client
      next(new Error('4001'));
    }
  });

  // ── Connection lifecycle ──────────────────────────────────────────────────
  _io.on('connection', (socket: Socket) => {
    // The userId was attached by the auth middleware above
    const userId = (socket as Socket & { userId: string }).userId;

    logger.info('Socket.IO client connected', { socketId: socket.id, userId });

    // Register this socket in the userId → socketIds map
    if (!userSockets.has(userId)) {
      userSockets.set(userId, new Set());
    }
    userSockets.get(userId)!.add(socket.id);

    // ── Presence tracking (Task 29) ───────────────────────────────────────
    // Set the user's presence key in Redis with a 30-second TTL.
    // The client must send a heartbeat (presence:heartbeat event) to refresh
    // the TTL and stay "online". On disconnect, the key is deleted immediately.
    setUserPresence(userId, 'online').catch((err) => {
      logger.error('Failed to set user presence on connect', {
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    // ── Heartbeat handler (Task 29) ───────────────────────────────────────
    // The client emits `presence:heartbeat` every ~20 seconds to refresh the
    // 30-second TTL and keep the user marked as "online".
    socket.on('presence:heartbeat', () => {
      setUserPresence(userId, 'online').catch((err) => {
        logger.error('Failed to refresh user presence heartbeat', {
          userId,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    });

    // ── Disconnect cleanup ────────────────────────────────────────────────
    socket.on('disconnect', (reason) => {
      logger.info('Socket.IO client disconnected', {
        socketId: socket.id,
        userId,
        reason,
      });

      // Remove this socket from the user's set
      const sockets = userSockets.get(userId);
      if (sockets) {
        sockets.delete(socket.id);
        // Clean up the map entry if the user has no more active connections
        if (sockets.size === 0) {
          userSockets.delete(userId);

          // Only remove presence from Redis when the user has NO remaining connections.
          // This handles the case where a user has multiple browser tabs open.
          clearUserPresence(userId).catch((err) => {
            logger.error('Failed to clear user presence on disconnect', {
              userId,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        }
      }
    });
  });

  logger.info('Socket.IO server initialised');

  return _io;
}

// ---------------------------------------------------------------------------
// Accessor
// ---------------------------------------------------------------------------

/**
 * Returns the initialised Socket.IO server instance.
 *
 * Throws if `initSocketIO()` has not been called yet (i.e. called before the
 * HTTP server is started). In tests, call `setIOForTesting()` instead.
 */
export function getIO(): Server {
  if (!_io) {
    throw new Error(
      'Socket.IO server has not been initialised. Call initSocketIO(httpServer) first.',
    );
  }
  return _io;
}

/**
 * Injects a mock Socket.IO server for unit tests.
 * This avoids the need to start a real HTTP server in tests.
 *
 * @param mockIO - A mock or stub Server instance
 */
export function setIOForTesting(mockIO: Server): void {
  _io = mockIO;
}

// ---------------------------------------------------------------------------
// User presence helpers
// ---------------------------------------------------------------------------

/**
 * Returns true if the given user has at least one active Socket.IO connection.
 *
 * Used by notification.service.ts to decide whether to push in real time or
 * only persist to the database for offline delivery (Req 9.4).
 *
 * @param userId - The user's database ID
 */
export function isUserConnected(userId: string): boolean {
  const sockets = userSockets.get(userId);
  return sockets !== undefined && sockets.size > 0;
}

/**
 * Returns the set of active socket IDs for a user, or an empty set if offline.
 *
 * @param userId - The user's database ID
 */
export function getUserSocketIds(userId: string): Set<string> {
  return userSockets.get(userId) ?? new Set();
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Extracts the Bearer token from an Authorization header value.
 *
 * @param header - The raw Authorization header string (e.g. "Bearer eyJ...")
 * @returns The token string, or undefined if the header is missing/malformed
 */
function extractBearerToken(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const parts = header.split(' ');
  if (parts.length === 2 && parts[0]?.toLowerCase() === 'bearer') {
    return parts[1];
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Presence helpers (Task 29)
// ---------------------------------------------------------------------------

/**
 * Sets the user's presence status in Redis with a 30-second TTL.
 * Also emits a `presence:update` event to the user's followers so their
 * clients can update the online indicator in real time.
 *
 * @param userId - The user's database ID
 * @param status - The presence status ("online")
 */
async function setUserPresence(userId: string, status: string): Promise<void> {
  try {
    const redis = await getRedis();
    // Set presence key with TTL — key expires automatically if no heartbeat
    await redis.set(`${PRESENCE_KEY_PREFIX}${userId}`, status, {
      EX: PRESENCE_TTL_SECONDS,
    });

    // Notify followers about the presence change in real time
    await emitPresenceUpdateToFollowers(userId, status);
  } catch (err) {
    // Log but don't crash — presence is non-critical
    logger.warn('setUserPresence failed', {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Removes the user's presence key from Redis and notifies followers that
 * the user has gone offline.
 *
 * @param userId - The user's database ID
 */
async function clearUserPresence(userId: string): Promise<void> {
  try {
    const redis = await getRedis();
    // Delete the presence key immediately on disconnect
    await redis.del(`${PRESENCE_KEY_PREFIX}${userId}`);

    // Notify followers that the user is now offline
    await emitPresenceUpdateToFollowers(userId, 'offline');
  } catch (err) {
    logger.warn('clearUserPresence failed', {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Emits a `presence:update` Socket.IO event to all followers of the given user.
 * This allows follower clients to update the online/offline indicator in real time.
 *
 * @param userId - The user whose presence changed
 * @param status - The new presence status ("online" | "offline")
 */
async function emitPresenceUpdateToFollowers(
  userId: string,
  status: string,
): Promise<void> {
  if (!_io) return; // Socket.IO not yet initialised (e.g. during tests)

  try {
    // Fetch the IDs of all users who follow this user
    const followers = await prisma.follow.findMany({
      where: { followingId: userId },
      select: { followerId: true },
    });

    // Emit the presence update to each follower who is currently connected
    for (const { followerId } of followers) {
      const followerSockets = userSockets.get(followerId);
      if (followerSockets && followerSockets.size > 0) {
        // Emit to all of the follower's active connections
        for (const socketId of followerSockets) {
          _io.to(socketId).emit('presence:update', { userId, status });
        }
      }
    }
  } catch (err) {
    logger.warn('emitPresenceUpdateToFollowers failed', {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Batch-looks up presence status for multiple user IDs from Redis.
 * Returns a map of userId → "online" | "offline".
 *
 * Used by the GET /api/v1/users/presence endpoint (Task 29).
 *
 * @param userIds - Array of user IDs to look up
 * @returns Record mapping each userId to its presence status
 */
export async function getBatchPresence(
  userIds: string[],
): Promise<Record<string, 'online' | 'offline'>> {
  if (userIds.length === 0) return {};

  try {
    const redis = await getRedis();
    // Use mGet for a single round-trip to Redis
    const keys = userIds.map((id) => `${PRESENCE_KEY_PREFIX}${id}`);
    const values = await redis.mGet(keys);

    // Build the result map — null means the key doesn't exist (user is offline)
    const result: Record<string, 'online' | 'offline'> = {};
    for (let i = 0; i < userIds.length; i++) {
      result[userIds[i]!] = values[i] === 'online' ? 'online' : 'offline';
    }
    return result;
  } catch (err) {
    logger.warn('getBatchPresence failed — returning all offline', {
      error: err instanceof Error ? err.message : String(err),
    });
    // Fail-open: return all offline if Redis is unavailable
    return Object.fromEntries(userIds.map((id) => [id, 'offline']));
  }
}
