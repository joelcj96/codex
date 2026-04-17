/**
 * Messages Router — Direct Messaging (DM) Endpoints
 * ===================================================
 * Defines all direct-messaging HTTP endpoints under `/api/v1/messages/`:
 *
 *   POST   /messages
 *     — Send a DM to another user (authenticated). Persists the message and
 *       emits a `dm:new` Socket.IO event to the recipient if online.
 *
 *   GET    /messages/:userId
 *     — Fetch the paginated conversation thread with a specific user.
 *       Returns 50 messages per page, ordered by createdAt ASC (oldest first).
 *
 *   PATCH  /messages/:id/read
 *     — Mark a single message as read. Only the recipient may call this.
 *
 *   GET    /messages
 *     — Fetch the DM inbox: a list of recent conversations with the last
 *       message and unread count for each conversation partner.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *
 * Validation:
 *   Request bodies are validated with Zod. Invalid payloads return 422.
 *
 * Error mapping:
 *   CannotMessageSelfError  → 400 Bad Request
 *   RecipientNotFoundError  → 404 Not Found
 *   MessageNotFoundError    → 404 Not Found
 *   ZodError                → 422 Unprocessable Entity
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import {
  sendMessage,
  getConversation,
  markMessageRead,
  getInboxConversations,
  CannotMessageSelfError,
  RecipientNotFoundError,
  MessageNotFoundError,
} from '../services/dm.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for direct-messaging endpoints.
 * Mounted at `/api/v1/messages` in routes/index.ts.
 */
const messagesRouter = Router();

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Schema for POST /messages request body.
 * Validates the recipient ID and message content.
 */
const SendMessageSchema = z.object({
  /** The ID of the user who should receive the message */
  recipientId: z.string().min(1, 'recipientId is required'),
  /** The text content of the message — must be non-empty */
  content: z
    .string()
    .min(1, 'Message content cannot be empty')
    .max(5000, 'Message content must be at most 5000 characters'),
});

// ---------------------------------------------------------------------------
// Error handling helper
// ---------------------------------------------------------------------------

/**
 * Maps known DM service errors to appropriate HTTP responses.
 * Passes unrecognised errors to the global error handler via next().
 *
 * @param err  - The caught error
 * @param res  - Express Response object
 * @param next - Express NextFunction for unhandled errors
 */
function handleDmError(
  err: unknown,
  res: Response,
  next: NextFunction,
): void {
  // Zod validation failure → 422 Unprocessable Entity
  if (err instanceof ZodError) {
    res.status(422).json({
      error: 'Validation failed',
      fields: Object.fromEntries(
        err.errors.map((e) => [e.path.join('.'), e.message]),
      ),
    });
    return;
  }

  // Self-messaging attempt → 400 Bad Request
  if (err instanceof CannotMessageSelfError) {
    res.status(400).json({ error: err.message });
    return;
  }

  // Recipient not found → 404 Not Found
  if (err instanceof RecipientNotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }

  // Message not found or wrong recipient → 404 Not Found
  if (err instanceof MessageNotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }

  // Unhandled error — pass to global error handler
  next(err);
}

// ---------------------------------------------------------------------------
// GET / — DM inbox (list of recent conversations)
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/messages
 *
 * Returns the authenticated user's DM inbox: a list of recent conversations
 * with the last message and unread count for each conversation partner.
 * Conversations are ordered by most recent message (newest first).
 *
 * Response 200:
 *   {
 *     data: {
 *       conversations: Array<{
 *         partner: { id, displayName, avatarUrl },
 *         lastMessage: DirectMessage & { sender },
 *         unreadCount: number
 *       }>
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 */
messagesRouter.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;

      logger.info('Fetching DM inbox', { userId });

      const conversations = await getInboxConversations(userId);

      res.json({ data: { conversations } });
    } catch (err) {
      handleDmError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST / — Send a direct message
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/messages
 *
 * Sends a direct message from the authenticated user to another user.
 * The message is persisted to the database for offline delivery and, if the
 * recipient is currently connected via Socket.IO, a `dm:new` event is emitted
 * to their socket(s) for real-time delivery.
 *
 * Request body (JSON):
 *   { recipientId: string, content: string }
 *
 * Response 201:
 *   { data: { message } }
 *
 * Errors:
 *   400 — cannot message yourself
 *   401 — not authenticated
 *   404 — recipient not found
 *   422 — validation failed
 */
messagesRouter.post(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const senderId = req.user!.sub;

      // Validate the request body with Zod
      const { recipientId, content } = SendMessageSchema.parse(req.body);

      logger.info('Send DM request', { senderId, recipientId });

      const message = await sendMessage(senderId, recipientId, content);

      // 201 Created — the message was successfully persisted
      res.status(201).json({ data: { message } });
    } catch (err) {
      handleDmError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// PATCH /:id/read — Mark a single message as read
// ---------------------------------------------------------------------------
// NOTE: This route MUST be registered BEFORE /:userId to prevent Express
// from matching a message ID as a userId parameter.

/**
 * PATCH /api/v1/messages/:id/read
 *
 * Marks a single DirectMessage as read. Only the intended recipient may call
 * this endpoint — the sender cannot clear the unread status on behalf of the
 * recipient.
 *
 * Response 200:
 *   { data: { message } }
 *
 * Errors:
 *   401 — not authenticated
 *   404 — message not found or the authenticated user is not the recipient
 */
messagesRouter.patch(
  '/:id/read',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      const messageId = req.params['id'];

      if (!messageId) {
        res.status(400).json({ error: 'Message ID is required' });
        return;
      }

      logger.info('Mark message as read request', { userId, messageId });

      const message = await markMessageRead(messageId, userId);

      res.json({ data: { message } });
    } catch (err) {
      handleDmError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /:userId — Fetch conversation thread with a specific user
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/messages/:userId
 *
 * Returns the paginated conversation thread between the authenticated user
 * and the specified user. Messages are ordered by createdAt ASC (oldest first)
 * so the UI can render a natural chat timeline.
 *
 * Query parameters:
 *   page — 1-based page number (default: 1)
 *
 * Response 200:
 *   {
 *     data: {
 *       messages: DirectMessage[],
 *       total: number,
 *       page: number,
 *       pageSize: number,   // always 50
 *       totalPages: number
 *     }
 *   }
 *
 * Errors:
 *   401 — not authenticated
 */
messagesRouter.get(
  '/:userId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const currentUserId = req.user!.sub;
      const otherUserId = req.params['userId'];

      if (!otherUserId) {
        res.status(400).json({ error: 'User ID is required' });
        return;
      }

      // Parse the optional page query parameter (default: 1)
      const page = Math.max(1, parseInt(String(req.query['page'] ?? '1'), 10) || 1);

      logger.info('Fetch conversation thread request', {
        currentUserId,
        otherUserId,
        page,
      });

      const result = await getConversation(currentUserId, otherUserId, page);

      res.json({ data: result });
    } catch (err) {
      handleDmError(err, res, next);
    }
  },
);

export default messagesRouter;
