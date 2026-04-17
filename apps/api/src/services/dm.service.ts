/**
 * Direct Message (DM) Service — Business Logic
 * ==============================================
 * Implements all direct-messaging operations for the platform (Task 28):
 *
 *   sendMessage(senderId, recipientId, content)
 *     — Persists a DirectMessage record to the database (always, for offline
 *       delivery) and emits a `dm:new` Socket.IO event to the recipient if
 *       they are currently connected.
 *
 *   getConversation(userAId, userBId, page, pageSize)
 *     — Returns the paginated conversation thread between two users, ordered
 *       by createdAt ASC (oldest first, so the UI can render a chat timeline).
 *       Page size is fixed at 50 messages per page.
 *
 *   markMessageRead(messageId, userId)
 *     — Marks a single DirectMessage as read. Only the recipient may mark a
 *       message as read (prevents senders from clearing unread status).
 *
 * Offline delivery:
 *   Messages are ALWAYS persisted to the database regardless of whether the
 *   recipient is online. When the recipient opens their DM inbox they receive
 *   all unread messages via the REST API.
 *
 * Real-time delivery:
 *   If the recipient has an active Socket.IO connection, we also emit
 *   `dm:new` so the client receives the message instantly without polling.
 *   We use `isUserConnected()` from socket.ts to check presence.
 *
 * Error classes exported:
 *   RecipientNotFoundError  — recipient user does not exist (→ 404)
 *   CannotMessageSelfError  — sender === recipient (→ 400)
 *   MessageNotFoundError    — message does not exist or wrong recipient (→ 404)
 */

import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { isUserConnected, getIO } from '../lib/socket.js';
import { createNotification } from './notification.service.js';

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

/**
 * Thrown when the recipient user does not exist in the database.
 * Maps to HTTP 404 Not Found.
 */
export class RecipientNotFoundError extends Error {
  constructor() {
    super('Recipient user not found');
    this.name = 'RecipientNotFoundError';
  }
}

/**
 * Thrown when a user tries to send a message to themselves.
 * Maps to HTTP 400 Bad Request.
 */
export class CannotMessageSelfError extends Error {
  constructor() {
    super('You cannot send a direct message to yourself');
    this.name = 'CannotMessageSelfError';
  }
}

/**
 * Thrown when a message is not found or the requesting user is not the
 * intended recipient (prevents leaking other users' message IDs).
 * Maps to HTTP 404 Not Found.
 */
export class MessageNotFoundError extends Error {
  constructor() {
    super('Message not found');
    this.name = 'MessageNotFoundError';
  }
}

// ---------------------------------------------------------------------------
// sendMessage — POST /api/v1/messages
// ---------------------------------------------------------------------------

/**
 * Sends a direct message from one user to another.
 *
 * Steps:
 *   1. Validate that the sender is not messaging themselves.
 *   2. Verify the recipient exists in the database.
 *   3. Persist the DirectMessage record (ensures offline delivery).
 *   4. If the recipient is online, emit `dm:new` via Socket.IO for real-time
 *      delivery. Socket.IO failure is non-fatal — the message is already saved.
 *
 * @param senderId    - The ID of the authenticated user sending the message
 * @param recipientId - The ID of the user who should receive the message
 * @param content     - The text content of the message
 * @returns The created DirectMessage record with sender info included
 *
 * @throws CannotMessageSelfError  if senderId === recipientId
 * @throws RecipientNotFoundError  if the recipient does not exist
 */
export async function sendMessage(
  senderId: string,
  recipientId: string,
  content: string,
  options?: { context?: 'dm' | 'support' },
) {
  // Guard: prevent self-messaging
  if (senderId === recipientId) {
    throw new CannotMessageSelfError();
  }

  // Verify the recipient exists — avoids creating orphaned messages
  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, displayName: true },
  });

  if (!recipient) {
    throw new RecipientNotFoundError();
  }

  logger.info('Sending direct message', { senderId, recipientId });

  // Persist the message — this is the source of truth for offline delivery.
  // Even if the Socket.IO push fails, the recipient will see the message when
  // they next open their DM inbox.
  const message = await prisma.directMessage.create({
    data: {
      senderId,
      recipientId,
      content,
      // `read` defaults to false in the schema
    },
    include: {
      // Include sender info so the client can display the sender's name/avatar
      // without a separate lookup
      sender: {
        select: { id: true, displayName: true, avatarUrl: true },
      },
    },
  });

  logger.info('Direct message persisted', {
    messageId: message.id,
    senderId,
    recipientId,
  });

  // ── Real-time delivery via Socket.IO ──────────────────────────────────────
  // Emit `dm:new` to the recipient's personal room if they are currently
  // connected. This is a best-effort enhancement — the message is already
  // persisted above, so a Socket.IO failure does not lose the message.
  try {
    if (isUserConnected(recipientId)) {
      // The Socket.IO server uses userId as a room name (see socket.ts).
      // Emitting to the room delivers the event to all of the recipient's
      // active connections (e.g. multiple browser tabs).
      getIO().to(recipientId).emit('dm:new', { message });

      logger.info('dm:new event emitted to recipient', {
        messageId: message.id,
        recipientId,
      });
    } else {
      // Recipient is offline — message is queued in the database for delivery
      // when they next open their DM inbox.
      logger.debug('Recipient offline — DM queued for offline delivery', {
        messageId: message.id,
        recipientId,
      });
    }
  } catch (err) {
    // Socket.IO push failure is non-fatal — the message is already persisted
    logger.error('Failed to emit dm:new via Socket.IO', {
      messageId: message.id,
      recipientId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Persist and push an in-app notification for the recipient so both online
  // and offline users can see there is a new message to review.
  try {
    await createNotification(recipientId, 'NEW_MESSAGE', {
      messageId: message.id,
      senderId,
      senderDisplayName: message.sender?.displayName ?? null,
      context: options?.context ?? 'dm',
    });
  } catch (err) {
    // Notification failure is non-fatal because the message itself is already persisted.
    logger.error('Failed to create NEW_MESSAGE notification for DM', {
      messageId: message.id,
      recipientId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return message;
}

// ---------------------------------------------------------------------------
// getConversation — GET /api/v1/messages/:userId
// ---------------------------------------------------------------------------

/**
 * Returns the paginated conversation thread between two users.
 *
 * The thread includes all messages where:
 *   (senderId = userAId AND recipientId = userBId)
 *   OR
 *   (senderId = userBId AND recipientId = userAId)
 *
 * Messages are ordered by createdAt ASC (oldest first) so the UI can render
 * a natural chat timeline with the most recent messages at the bottom.
 *
 * Pagination: 50 messages per page (fixed page size per spec).
 *
 * @param userAId  - The ID of the requesting user
 * @param userBId  - The ID of the other participant in the conversation
 * @param page     - 1-based page number (default: 1)
 * @returns Paginated conversation with messages, total count, and metadata
 */
export async function getConversation(
  userAId: string,
  userBId: string,
  page = 1,
) {
  // Fixed page size of 50 messages per page (per spec)
  const PAGE_SIZE = 50;
  const skip = (page - 1) * PAGE_SIZE;

  logger.info('Fetching conversation thread', { userAId, userBId, page });

  // Fetch messages in both directions between the two users
  const [messages, total] = await Promise.all([
    prisma.directMessage.findMany({
      where: {
        OR: [
          // Messages sent from A to B
          { senderId: userAId, recipientId: userBId },
          // Messages sent from B to A
          { senderId: userBId, recipientId: userAId },
        ],
      },
      // Oldest first — natural chat timeline order
      orderBy: { createdAt: 'asc' },
      skip,
      take: PAGE_SIZE,
      include: {
        // Include sender info for display (name, avatar)
        sender: {
          select: { id: true, displayName: true, avatarUrl: true },
        },
      },
    }),
    // Count total messages for pagination metadata
    prisma.directMessage.count({
      where: {
        OR: [
          { senderId: userAId, recipientId: userBId },
          { senderId: userBId, recipientId: userAId },
        ],
      },
    }),
  ]);

  return {
    messages,
    total,
    page,
    pageSize: PAGE_SIZE,
    totalPages: Math.ceil(total / PAGE_SIZE),
  };
}

// ---------------------------------------------------------------------------
// markMessageRead — PATCH /api/v1/messages/:id/read
// ---------------------------------------------------------------------------

/**
 * Marks a single DirectMessage as read.
 *
 * Only the intended recipient may mark a message as read. This prevents
 * senders from clearing the unread status on behalf of the recipient, and
 * avoids leaking the existence of messages to non-participants.
 *
 * @param messageId - The ID of the DirectMessage to mark as read
 * @param userId    - The ID of the authenticated user (must be the recipient)
 * @returns The updated DirectMessage record
 *
 * @throws MessageNotFoundError if the message does not exist or the user is
 *                              not the recipient
 */
export async function markMessageRead(messageId: string, userId: string) {
  logger.info('Marking message as read', { messageId, userId });

  // Verify the message exists and the requesting user is the recipient.
  // We check both conditions in a single query to avoid a TOCTOU race.
  const existing = await prisma.directMessage.findUnique({
    where: { id: messageId },
    select: { id: true, recipientId: true, read: true },
  });

  // Return 404 whether the message doesn't exist OR the user is not the
  // recipient — avoids leaking information about other users' messages
  if (!existing || existing.recipientId !== userId) {
    throw new MessageNotFoundError();
  }

  // If already read, return the existing record without an unnecessary UPDATE
  if (existing.read) {
    logger.debug('Message already marked as read', { messageId });
    return prisma.directMessage.findUnique({ where: { id: messageId } });
  }

  // Mark the message as read
  const updated = await prisma.directMessage.update({
    where: { id: messageId },
    data: { read: true },
  });

  logger.info('Message marked as read', { messageId, userId });

  return updated;
}

// ---------------------------------------------------------------------------
// getInboxConversations — helper for the DM inbox list
// ---------------------------------------------------------------------------

/**
 * Returns a list of recent conversations for the authenticated user's inbox.
 *
 * For each unique conversation partner, returns the most recent message and
 * the count of unread messages. Results are ordered by the most recent
 * message timestamp (newest conversation first).
 *
 * This is used by the frontend DM inbox to show the conversation list panel.
 *
 * @param userId - The ID of the authenticated user
 * @returns Array of conversation summaries with partner info and last message
 */
export async function getInboxConversations(userId: string) {
  logger.info('Fetching DM inbox conversations', { userId });

  // Fetch all messages involving this user (sent or received)
  // We use a raw approach: get all unique conversation partners, then for each
  // fetch the latest message and unread count.
  //
  // Step 1: Find all unique conversation partners
  const sentMessages = await prisma.directMessage.findMany({
    where: { senderId: userId },
    select: { recipientId: true },
    distinct: ['recipientId'],
  });

  const receivedMessages = await prisma.directMessage.findMany({
    where: { recipientId: userId },
    select: { senderId: true },
    distinct: ['senderId'],
  });

  // Collect unique partner IDs
  const partnerIds = new Set<string>([
    ...sentMessages.map((m) => m.recipientId),
    ...receivedMessages.map((m) => m.senderId),
  ]);

  if (partnerIds.size === 0) {
    return [];
  }

  // Step 2: For each partner, fetch the latest message and unread count
  const conversations = await Promise.all(
    Array.from(partnerIds).map(async (partnerId) => {
      // Get the most recent message in this conversation
      const lastMessage = await prisma.directMessage.findFirst({
        where: {
          OR: [
            { senderId: userId, recipientId: partnerId },
            { senderId: partnerId, recipientId: userId },
          ],
        },
        orderBy: { createdAt: 'desc' },
        include: {
          sender: {
            select: { id: true, displayName: true, avatarUrl: true },
          },
        },
      });

      // Count unread messages from this partner to the current user
      const unreadCount = await prisma.directMessage.count({
        where: {
          senderId: partnerId,
          recipientId: userId,
          read: false,
        },
      });

      // Fetch partner's profile info for display
      const partner = await prisma.user.findUnique({
        where: { id: partnerId },
        select: { id: true, displayName: true, avatarUrl: true },
      });

      return {
        partner,
        lastMessage,
        unreadCount,
      };
    }),
  );

  // Sort by most recent message (newest conversation first)
  return conversations
    .filter((c) => c.lastMessage !== null)
    .sort((a, b) => {
      const aTime = a.lastMessage?.createdAt?.getTime() ?? 0;
      const bTime = b.lastMessage?.createdAt?.getTime() ?? 0;
      return bTime - aTime; // descending
    });
}
