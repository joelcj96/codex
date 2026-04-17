import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { getConversation, getInboxConversations, sendMessage } from '../services/dm.service.js';

const supportRouter = Router();

const SendSupportMessageSchema = z.object({
  content: z.string().min(1, 'Message content is required').max(5000, 'Message content must be at most 5000 characters'),
  userId: z.string().optional(),
});

function getAuthUser(req: Request): { sub: string; role: string } {
  return req.user as unknown as { sub: string; role: string };
}

function isAdmin(req: Request): boolean {
  return getAuthUser(req).role.toUpperCase() === 'ADMIN';
}

async function getDefaultAdminUserId(excludeUserId?: string): Promise<string | null> {
  const admin = await prisma.user.findFirst({
    where: {
      role: 'ADMIN',
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });

  return admin?.id ?? null;
}

function handleSupportError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(422).json({
      error: 'Validation failed',
      fields: Object.fromEntries(err.errors.map((e) => [e.path.join('.'), e.message])),
    });
    return;
  }

  next(err);
}

/**
 * GET /api/v1/support/thread
 *
 * Learner/Instructor: returns conversation with default admin.
 * Admin: requires userId query param and returns conversation with that user.
 */
supportRouter.get('/thread', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const currentUserId = getAuthUser(req).sub;
    const page = Math.max(1, parseInt(String(req.query['page'] ?? '1'), 10) || 1);

    let partnerId: string | null = null;

    if (isAdmin(req)) {
      const qUserId = req.query['userId'];
      partnerId = typeof qUserId === 'string' && qUserId.trim().length > 0 ? qUserId : null;
      if (!partnerId) {
        res.status(422).json({ error: 'userId query parameter is required for admin support thread view' });
        return;
      }
    } else {
      partnerId = await getDefaultAdminUserId(currentUserId);
      if (!partnerId) {
        res.status(503).json({ error: 'Support is temporarily unavailable. No admin account found.' });
        return;
      }
    }

    const result = await getConversation(currentUserId, partnerId, page);

    res.status(200).json({
      data: {
        ...result,
        partnerId,
      },
    });
  } catch (err) {
    handleSupportError(err, res, next);
  }
});

/**
 * GET /api/v1/support/conversations
 *
 * Admin only: returns inbox-like list of support conversations.
 */
supportRouter.get('/conversations', authenticate, requireRole('ADMIN'), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const adminUserId = getAuthUser(req).sub;
    const conversations = await getInboxConversations(adminUserId);
    res.status(200).json({ data: { conversations } });
  } catch (err) {
    handleSupportError(err, res, next);
  }
});

/**
 * POST /api/v1/support/messages
 *
 * Learner/Instructor: sends support message to default admin.
 * Admin: sends support reply to userId in request body.
 */
supportRouter.post('/messages', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const authUser = getAuthUser(req);
    const senderId = authUser.sub;
    const { content, userId } = SendSupportMessageSchema.parse(req.body);

    let recipientId: string | null = null;

    if (isAdmin(req)) {
      if (!userId) {
        res.status(422).json({ error: 'userId is required when admin sends a support reply' });
        return;
      }
      recipientId = userId;
    } else {
      recipientId = await getDefaultAdminUserId(senderId);
      if (!recipientId) {
        res.status(503).json({ error: 'Support is temporarily unavailable. No admin account found.' });
        return;
      }
    }

    logger.info('Support message send request', {
      senderId,
      recipientId,
      senderRole: authUser.role,
    });

    const message = await sendMessage(senderId, recipientId, content, { context: 'support' });

    res.status(201).json({ data: { message, recipientId } });
  } catch (err) {
    handleSupportError(err, res, next);
  }
});

export default supportRouter;
