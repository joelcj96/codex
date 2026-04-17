/**
 * Realtime Service — Channel Messaging and Typing Indicators
 * ===========================================================
 * Handles all Socket.IO event logic for the Realtime_Service (Req 9.1–9.3, 9.7):
 *
 *   registerChannelHandlers(socket)
 *     — Registers `channel:join`, `channel:leave`, `channel:message`,
 *       `typing:start`, and `typing:stop` event handlers on a connected socket.
 *
 *   getChannelHistory(channelId, limit)
 *     — Returns the last N messages for a channel (for reconnect history load).
 *
 * Channel access control (Req 8.7):
 *   Before joining a channel, we verify that the user is enrolled in the
 *   associated course (if the channel is course-specific). General channels
 *   (courseId = null) are open to all authenticated users.
 *
 * Message delivery guarantee (Req 9.2):
 *   Messages are persisted to the database BEFORE being broadcast so that
 *   even if the broadcast fails, the message is not lost. The broadcast uses
 *   Socket.IO's room mechanism — all sockets that have joined the channel room
 *   receive the event.
 *
 * Message retention (Req 9.3):
 *   Messages are stored in the Message table. The 30-day retention window is
 *   enforced by the `getChannelHistory` query's `createdAt` filter.
 *
 * Typing indicators (Req 9.2 — UX feature):
 *   `typing:start` and `typing:stop` are broadcast to all OTHER members of the
 *   channel room (excluding the sender) so the UI can show "User is typing…".
 *
 * Socket room naming convention:
 *   Each channel maps to a Socket.IO room named `channel:{channelId}`.
 *   This keeps channel rooms isolated from user-specific rooms used for
 *   notification delivery.
 */

import type { Socket } from 'socket.io';
import { prisma } from '../lib/prisma.js';
import { getIO } from '../lib/socket.js';
import { isEnrolledInCourse } from './social.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Type augmentation — the auth middleware attaches userId to the socket
// ---------------------------------------------------------------------------

/** Extended socket type with the userId attached by the JWT auth middleware */
type AuthSocket = Socket & { userId: string; userRole: string };

type ChannelMessagePayload = {
  id: string;
  channelId: string;
  content: string;
  senderId: string;
  senderName: string;
  createdAt: Date;
};

// ---------------------------------------------------------------------------
// Room name helper
// ---------------------------------------------------------------------------

/**
 * Returns the Socket.IO room name for a given channel.
 * Convention: `channel:{channelId}`
 *
 * @param channelId - The channel's database ID
 */
function channelRoom(channelId: string): string {
  return `channel:${channelId}`;
}

// ---------------------------------------------------------------------------
// registerChannelHandlers
// ---------------------------------------------------------------------------

/**
 * Registers all channel-related Socket.IO event handlers on a connected socket.
 *
 * Call this once per connection from the `connection` event handler in
 * `realtime.service.ts` or directly from `index.ts` after `initSocketIO`.
 *
 * Events handled:
 *   channel:join    — join a channel room (with enrollment check for course channels)
 *   channel:leave   — leave a channel room
 *   channel:message — persist + broadcast a message to the channel room
 *   typing:start    — broadcast typing indicator to other channel members
 *   typing:stop     — broadcast typing-stopped indicator to other channel members
 *
 * @param socket - The authenticated Socket.IO socket
 */
export function registerChannelHandlers(socket: AuthSocket): void {
  const userId = socket.userId;

  let cachedDisplayName: string | null = null;

  const getDisplayName = async (): Promise<string> => {
    if (cachedDisplayName) {
      return cachedDisplayName;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true },
    });

    cachedDisplayName = user?.displayName?.trim() || 'Member';
    return cachedDisplayName;
  };

  // ── channel:join ──────────────────────────────────────────────────────────
  /**
   * Client emits: { channelId: string }
   *
   * Server:
   *   1. Looks up the channel to find its associated courseId
   *   2. If course-specific, verifies the user is enrolled (Req 8.7)
   *   3. Joins the Socket.IO room for the channel
   *   4. Emits `channel:joined` back to the client as confirmation
   *
   * On access denied: emits `error` with { code: 'FORBIDDEN' }
   */
  socket.on('channel:join', async (data: { channelId: string }) => {
    const { channelId } = data ?? {};

    if (!channelId) {
      socket.emit('error', { code: 'INVALID_PAYLOAD', message: 'channelId is required' });
      return;
    }

    try {
      // Look up the channel to determine if it's course-specific
      const channel = await prisma.channel.findUnique({
        where: { id: channelId },
        select: { id: true, name: true, courseId: true },
      });

      if (!channel) {
        socket.emit('error', { code: 'NOT_FOUND', message: 'Channel not found' });
        return;
      }

      // Enforce enrollment check for course-specific channels (Req 8.7)
      if (channel.courseId) {
        const enrolled = await isEnrolledInCourse(userId, channel.courseId);
        if (!enrolled) {
          logger.warn('Socket channel join denied — not enrolled', {
            userId,
            channelId,
            courseId: channel.courseId,
          });
          socket.emit('error', {
            code: 'FORBIDDEN',
            message: 'You must be enrolled in this course to join its channel',
          });
          return;
        }
      }

      // Join the Socket.IO room for this channel
      await socket.join(channelRoom(channelId));

      logger.info('User joined channel room', { userId, channelId });

      // Confirm to the client that they have joined
      socket.emit('channel:joined', { channelId, name: channel.name });
    } catch (err) {
      logger.error('Error handling channel:join', {
        userId,
        channelId,
        error: err instanceof Error ? err.message : String(err),
      });
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to join channel' });
    }
  });

  // ── channel:leave ─────────────────────────────────────────────────────────
  /**
   * Client emits: { channelId: string }
   *
   * Server: leaves the Socket.IO room for the channel.
   * Emits `channel:left` back to the client as confirmation.
   */
  socket.on('channel:leave', async (data: { channelId: string }) => {
    const { channelId } = data ?? {};

    if (!channelId) {
      socket.emit('error', { code: 'INVALID_PAYLOAD', message: 'channelId is required' });
      return;
    }

    await socket.leave(channelRoom(channelId));

    logger.info('User left channel room', { userId, channelId });

    socket.emit('channel:left', { channelId });
  });

  // ── channel:message ───────────────────────────────────────────────────────
  /**
   * Client emits: { channelId: string, content: string }
   *
   * Server:
   *   1. Validates the payload
   *   2. Verifies the socket is in the channel room (i.e. has joined)
   *   3. Persists the message to the Message table (Req 9.3)
   *   4. Broadcasts the message to ALL members of the channel room,
   *      including the sender (Req 9.2 — within 200ms)
   *
   * The broadcast happens after persistence so the message is never lost.
   * Under normal conditions the full round-trip (persist + broadcast) completes
   * well within the 200ms requirement.
   */
  socket.on('channel:message', async (data: { channelId: string; content: string }) => {
    const { channelId, content } = data ?? {};

    if (!channelId || !content?.trim()) {
      socket.emit('error', {
        code: 'INVALID_PAYLOAD',
        message: 'channelId and content are required',
      });
      return;
    }

    // Verify the socket has joined this channel room
    if (!socket.rooms.has(channelRoom(channelId))) {
      socket.emit('error', {
        code: 'NOT_IN_CHANNEL',
        message: 'You must join the channel before sending messages',
      });
      return;
    }

    try {
      // Persist the message to the database BEFORE broadcasting (Req 9.3)
      const message = await prisma.message.create({
        data: {
          channelId,
          senderId: userId,
          content: content.trim(),
        },
      });

      const senderName = await getDisplayName();

      logger.info('Channel message persisted', {
        messageId: message.id,
        channelId,
        senderId: userId,
      });

      // Broadcast to ALL connected members of the channel room (Req 9.2)
      // Using getIO().to() broadcasts to the room from the server side,
      // which includes the sender's socket as well.
      getIO().to(channelRoom(channelId)).emit('channel:message', {
        message: {
          id: message.id,
          channelId: message.channelId,
          content: message.content,
          senderId: message.senderId,
          senderName,
          createdAt: message.createdAt,
        },
      });
    } catch (err) {
      logger.error('Error handling channel:message', {
        userId,
        channelId,
        error: err instanceof Error ? err.message : String(err),
      });
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to send message' });
    }
  });

  // ── typing:start ──────────────────────────────────────────────────────────
  /**
   * Client emits: { channelId: string }
   *
   * Server: broadcasts `channel:typing` to all OTHER members of the channel
   * room (excluding the sender) so the UI can show "User is typing…".
   *
   * We use `socket.to(room)` (not `io.to(room)`) to exclude the sender.
   */
  socket.on('typing:start', async (data: { channelId: string }) => {
    const { channelId } = data ?? {};

    if (!channelId) return;

    const displayName = await getDisplayName();

    // Broadcast to all OTHER members of the channel room
    socket.to(channelRoom(channelId)).emit('channel:typing', {
      userId,
      displayName,
      channelId,
      isTyping: true,
    });
  });

  // ── typing:stop ───────────────────────────────────────────────────────────
  /**
   * Client emits: { channelId: string }
   *
   * Server: broadcasts `channel:typing` with isTyping=false to all OTHER
   * members of the channel room.
   */
  socket.on('typing:stop', async (data: { channelId: string }) => {
    const { channelId } = data ?? {};

    if (!channelId) return;

    const displayName = await getDisplayName();

    // Broadcast typing-stopped to all OTHER members of the channel room
    socket.to(channelRoom(channelId)).emit('channel:typing', {
      userId,
      displayName,
      channelId,
      isTyping: false,
    });
  });
}

// ---------------------------------------------------------------------------
// getChannelHistory
// ---------------------------------------------------------------------------

/**
 * Returns the last `limit` messages for a channel, ordered oldest-first.
 *
 * Used when a client reconnects and needs to load recent message history
 * (Req 9.3 — messages retained for 30 days).
 *
 * The 30-day retention window is enforced by filtering on `createdAt`.
 *
 * @param channelId - The channel's database ID
 * @param limit     - Maximum number of messages to return (default: 50)
 * @returns Array of Message records, oldest first
 */
export async function getChannelHistory(channelId: string, limit = 50) {
  // Calculate the 30-day retention cutoff (Req 9.3)
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const messages = await prisma.message.findMany({
    where: {
      channelId,
      // Only return messages within the 30-day retention window
      createdAt: { gte: thirtyDaysAgo },
    },
    orderBy: { createdAt: 'desc' }, // Fetch newest first, then reverse
    take: limit,
  });

  const senderIds = Array.from(new Set(messages.map((message) => message.senderId)));
  const senders = senderIds.length > 0
    ? await prisma.user.findMany({
        where: { id: { in: senderIds } },
        select: { id: true, displayName: true },
      })
    : [];

  const senderNames = new Map(senders.map((sender) => [sender.id, sender.displayName]));

  // Reverse to return oldest-first (chronological order for display)
  return messages.reverse().map<ChannelMessagePayload>((message) => ({
    id: message.id,
    channelId: message.channelId,
    content: message.content,
    senderId: message.senderId,
    senderName: senderNames.get(message.senderId) ?? 'Member',
    createdAt: message.createdAt,
  }));
}
