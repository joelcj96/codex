/**
 * Admin Router
 * ============
 * Handles admin-only endpoints (Tasks 32 & 37).
 * All routes require the ADMIN role via `requireRole('ADMIN')`.
 *
 * User management:
 *   GET  /api/v1/admin/users          — List all users with filters
 *   PATCH /api/v1/admin/users/:id     — Update user role or ban/unban
 *
 * Course management:
 *   GET    /api/v1/admin/courses      — List all courses with publish status
 *   DELETE /api/v1/admin/courses/:id  — Hard-delete a course
 *
 * Analytics:
 *   GET /api/v1/admin/analytics       — Revenue totals, active users, top courses
 *
 * Payments:
 *   GET /api/v1/admin/payments        — Paginated transaction history
 *
 * Discount codes (Task 32):
 *   POST /api/v1/admin/discount-codes — Create a discount code
 *
 * Bundles (Task 32):
 *   POST /api/v1/admin/bundles        — Create a course bundle
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import {
  createDiscountCode,
  createBundle,
} from '../services/bundle.service.js';
import {
  clearModerationState,
  getModerationState,
  setModerationState,
  type ModerationAction,
} from '../services/moderation.service.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for admin endpoints.
 * Mounted at `/api/v1/admin` in routes/index.ts.
 * All routes require ADMIN role.
 */
const adminRouter = Router();

// Apply authentication and ADMIN role check to ALL routes in this router
// This is more efficient than applying it to each route individually
adminRouter.use(authenticate, requireRole('ADMIN'));

type EngagementAnalyticsPayload = {
  windowDays: number;
  referrals: {
    applied: number;
    converted: number;
    conversionRate: number;
  };
  sprints: {
    activeRooms: number;
    checkIns: number;
    completed: number;
  };
  comeback: {
    promptsSent: number;
  };
  abuse: {
    referralFingerprintBlocks: number;
    referralUserLimitBlocks: number;
  };
  alerts: Array<{ id: string; severity: 'high' | 'medium'; message: string }>;
};

async function buildEngagementAnalytics(windowDays = 7): Promise<EngagementAnalyticsPayload> {
  const since = new Date();
  since.setDate(since.getDate() - windowDays);

  const [aiEvents, activeSprintRooms] = await Promise.all([
    prisma.notification.findMany({
      where: {
        type: 'AI_RECOMMENDATION',
        createdAt: { gte: since },
      },
      select: { payload: true },
      take: 10000,
    }),
    prisma.studyRoom.count({
      where: {
        isActive: true,
        name: { contains: 'Sprint', mode: 'insensitive' },
      },
    }),
  ]);

  const eventsByKind = new Map<string, number>();
  for (const event of aiEvents) {
    const payload = event.payload as Record<string, unknown>;
    const kind = typeof payload?.['kind'] === 'string' ? payload['kind'] : 'UNKNOWN';
    eventsByKind.set(kind, (eventsByKind.get(kind) ?? 0) + 1);
  }

  const referralApplied = eventsByKind.get('REFERRAL_APPLIED') ?? 0;
  const referralConverted = eventsByKind.get('REFERRAL_CONVERTED') ?? 0;
  const referralConversionRate = referralApplied > 0
    ? Number(((referralConverted / referralApplied) * 100).toFixed(2))
    : 0;

  const sprintCheckIns = eventsByKind.get('SPRINT_CHECKIN') ?? 0;
  const sprintCompleted = eventsByKind.get('SPRINT_COMPLETED') ?? 0;
  const comebackPrompts = eventsByKind.get('COMEBACK_PROMPT') ?? 0;
  const referralFingerprintBlocks = eventsByKind.get('REFERRAL_APPLY_BLOCKED_FINGERPRINT') ?? 0;
  const referralUserLimitBlocks = eventsByKind.get('REFERRAL_APPLY_BLOCKED_USER_LIMIT') ?? 0;

  const alerts: EngagementAnalyticsPayload['alerts'] = [];
  if (referralApplied >= 10 && referralConversionRate < 20) {
    alerts.push({
      id: 'low_referral_conversion',
      severity: 'high',
      message: 'Referral conversion is below 20% with meaningful traffic.',
    });
  }
  if (comebackPrompts > 0 && sprintCheckIns > 0 && sprintCompleted === 0) {
    alerts.push({
      id: 'sprint_completion_drop',
      severity: 'medium',
      message: 'Sprint check-ins exist, but no sprint completions were recorded.',
    });
  }
  if (referralFingerprintBlocks >= 5) {
    alerts.push({
      id: 'high_abuse_pressure',
      severity: 'high',
      message: 'High referral abuse pressure detected from repeated fingerprint blocks.',
    });
  }

  return {
    windowDays,
    referrals: {
      applied: referralApplied,
      converted: referralConverted,
      conversionRate: referralConversionRate,
    },
    sprints: {
      activeRooms: activeSprintRooms,
      checkIns: sprintCheckIns,
      completed: sprintCompleted,
    },
    comeback: {
      promptsSent: comebackPrompts,
    },
    abuse: {
      referralFingerprintBlocks,
      referralUserLimitBlocks,
    },
    alerts,
  };
}

// ---------------------------------------------------------------------------
// GET /api/v1/admin/users — List all users
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/admin/users?role=LEARNER&search=john&page=1&pageSize=20
 *
 * Returns a paginated list of all users with optional filters.
 *
 * Query params:
 *   role     — filter by role (LEARNER | INSTRUCTOR | EMPLOYER | ADMIN)
 *   search   — search by displayName or email (case-insensitive)
 *   page     — page number (default: 1)
 *   pageSize — results per page (default: 20, max: 100)
 *
 * Response 200:
 *   { data: { users: [...], total, page, pageSize, totalPages } }
 */
adminRouter.get(
  '/users',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = req.query['role'] as string | undefined;
      const search = req.query['search'] as string | undefined;
      const page = Math.max(1, parseInt(req.query['page'] as string ?? '1', 10));
      const pageSize = Math.min(100, Math.max(1, parseInt(req.query['pageSize'] as string ?? '20', 10)));
      const skip = (page - 1) * pageSize;

      // Build the where clause for filtering
      const where: Record<string, unknown> = {};

      // Filter by role if provided and valid
      if (role && ['LEARNER', 'INSTRUCTOR', 'EMPLOYER', 'ADMIN'].includes(role)) {
        where['role'] = role;
      }

      // Search by displayName or email
      if (search) {
        where['OR'] = [
          { displayName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ];
      }

      const [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: { createdAt: 'desc' },
          // Never return passwordHash in admin responses
          select: {
            id: true,
            email: true,
            displayName: true,
            role: true,
            avatarUrl: true,
            createdAt: true,
            updatedAt: true,
            // Include XP for admin overview
            xpRecord: { select: { total: true, level: true } },
            // Include enrollment count
            _count: { select: { enrollments: true } },
          },
        }),
        prisma.user.count({ where }),
      ]);

      const usersWithModeration = await Promise.all(
        users.map(async (u) => {
          const moderation = await getModerationState(u.id).catch(() => null);
          return {
            ...u,
            moderation,
          };
        }),
      );

      res.status(200).json({
        data: {
          users: usersWithModeration,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// PATCH /api/v1/admin/users/:id — Update user role or ban/unban
// ---------------------------------------------------------------------------

/**
 * Validates the request body for user updates.
 */
const UpdateUserSchema = z.object({
  /** New role for the user */
  role: z.enum(['LEARNER', 'INSTRUCTOR', 'EMPLOYER', 'ADMIN']).optional(),
  // Note: ban/unban would require a `banned` field on the User model.
  // For now, we support role changes only.
});

/**
 * PATCH /api/v1/admin/users/:id
 *
 * Updates a user's role. Admins can promote/demote users.
 *
 * Request body:
 *   { role?: "LEARNER" | "INSTRUCTOR" | "ADMIN" }
 *
 * Response 200:
 *   { data: { user: { id, email, displayName, role, updatedAt } } }
 *
 * Response 404:
 *   { error: "User not found" }
 */
adminRouter.patch(
  '/users/:id',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.params['id']!;

      // Validate the request body
      const updates = UpdateUserSchema.parse(req.body);

      logger.info('Admin user update', {
        adminId: req.user!.sub,
        targetUserId: userId,
        updates,
      });

      // Verify the user exists
      const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      if (!existing) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      // Apply the updates
      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: updates,
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          updatedAt: true,
        },
      });

      res.status(200).json({ data: { user: updatedUser } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      next(err);
    }
  },
);

const ModerateUserSchema = z.object({
  action: z.enum(['WARN', 'TEMP_BAN', 'BLOCK', 'UNBLOCK']),
  message: z.string().trim().min(5).max(500),
  durationHours: z.number().int().min(1).max(720).optional(),
});

adminRouter.post(
  '/users/:id/moderation',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.params['id']!;
      const { action, message, durationHours } = ModerateUserSchema.parse(req.body);

      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, role: true },
      });

      if (!targetUser) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      if (targetUser.id === req.user!.sub) {
        res.status(400).json({ error: 'You cannot moderate your own account' });
        return;
      }

      let moderation: { action: ModerationAction | 'UNBLOCK'; message: string; expiresAt?: string };

      if (action === 'UNBLOCK') {
        await clearModerationState(userId);
        moderation = { action: 'UNBLOCK', message };
      } else if (action === 'TEMP_BAN') {
        const hours = durationHours ?? 24;
        const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
        await setModerationState(
          userId,
          {
            action: 'TEMP_BAN',
            message,
            createdAt: new Date().toISOString(),
            expiresAt: expiresAt.toISOString(),
          },
          hours * 60 * 60,
        );
        moderation = { action: 'TEMP_BAN', message, expiresAt: expiresAt.toISOString() };
      } else {
        const mappedAction: ModerationAction = action === 'WARN' ? 'WARN' : 'BLOCK';
        await setModerationState(userId, {
          action: mappedAction,
          message,
          createdAt: new Date().toISOString(),
        });
        moderation = { action: mappedAction, message };
      }

      const systemMessage =
        action === 'UNBLOCK'
          ? `Admin update: your account has been unblocked. Reason: ${message}`
          : action === 'TEMP_BAN'
            ? `Admin action: your account has been temporarily banned. Reason: ${message}`
            : action === 'BLOCK'
              ? `Admin action: your account has been blocked. Reason: ${message}`
              : `Admin warning: ${message}`;

      await prisma.$transaction(async (tx) => {
        await tx.directMessage.create({
          data: {
            senderId: req.user!.sub,
            recipientId: userId,
            content: systemMessage,
          },
        });

        await tx.notification.create({
          data: {
            userId,
            type: 'NEW_MESSAGE',
            payload: {
              context: 'support',
              message: systemMessage,
              moderationAction: action,
            },
          },
        });
      });

      logger.info('Admin user moderation applied', {
        adminId: req.user!.sub,
        targetUserId: userId,
        action,
        durationHours: action === 'TEMP_BAN' ? durationHours ?? 24 : undefined,
      });

      res.status(200).json({
        data: {
          userId,
          moderation,
        },
      });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/admin/courses — List all courses
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/admin/courses?published=true&page=1&pageSize=20
 *
 * Returns a paginated list of all courses with publish status and enrollment counts.
 *
 * Query params:
 *   published — filter by publish status (true | false)
 *   page      — page number (default: 1)
 *   pageSize  — results per page (default: 20)
 *
 * Response 200:
 *   { data: { courses: [...], total, page, pageSize, totalPages } }
 */
adminRouter.get(
  '/courses',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const publishedParam = req.query['published'] as string | undefined;
      const page = Math.max(1, parseInt(req.query['page'] as string ?? '1', 10));
      const pageSize = Math.min(100, Math.max(1, parseInt(req.query['pageSize'] as string ?? '20', 10)));
      const skip = (page - 1) * pageSize;

      // Build the where clause
      const where: Record<string, unknown> = {};
      if (publishedParam === 'true') where['published'] = true;
      if (publishedParam === 'false') where['published'] = false;

      const [courses, total] = await Promise.all([
        prisma.course.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: { createdAt: 'desc' },
          include: {
            instructor: {
              select: { id: true, displayName: true, email: true },
            },
            _count: {
              select: { enrollments: true, lessons: true },
            },
          },
        }),
        prisma.course.count({ where }),
      ]);

      res.status(200).json({
        data: {
          courses,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// DELETE /api/v1/admin/courses/:id — Hard-delete a course
// ---------------------------------------------------------------------------

/**
 * DELETE /api/v1/admin/courses/:id
 *
 * Hard-deletes a course and all its associated data (lessons, enrollments, etc.).
 * This is an admin override — use with caution.
 *
 * Response 200:
 *   { data: { message: "Course deleted successfully" } }
 *
 * Response 404:
 *   { error: "Course not found" }
 */
adminRouter.delete(
  '/courses/:id',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = req.params['id']!;

      logger.warn('Admin hard-deleting course', {
        adminId: req.user!.sub,
        courseId,
      });

      // Verify the course exists
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { id: true, title: true },
      });

      if (!course) {
        res.status(404).json({ error: 'Course not found' });
        return;
      }

      // Hard-delete the course (cascades to lessons, enrollments, etc. via DB constraints)
      await prisma.course.delete({ where: { id: courseId } });

      logger.warn('Course hard-deleted by admin', {
        adminId: req.user!.sub,
        courseId,
        courseTitle: course.title,
      });

      res.status(200).json({ data: { message: 'Course deleted successfully' } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/admin/analytics — Platform analytics
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/admin/analytics
 *
 * Returns platform-wide analytics:
 *   - Revenue totals (total, this month)
 *   - Active users (total users, users with activity in last 30 days)
 *   - Top courses by enrollment count
 *   - Certificate sales count
 *
 * Response 200:
 *   { data: { analytics: { revenue, users, topCourses, certificates } } }
 */
adminRouter.get(
  '/analytics',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const firstOfMonth = new Date();
      firstOfMonth.setDate(1);
      firstOfMonth.setHours(0, 0, 0, 0);

      // Run all analytics queries in parallel for performance
      const [
        totalRevenue,
        monthlyRevenue,
        totalUsers,
        recentlyActiveUsers,
        topCourses,
        totalCertificates,
        verifiedCertificates,
      ] = await Promise.all([
        // Total revenue from completed transactions
        prisma.transaction.aggregate({
          where: { status: 'COMPLETED' },
          _sum: { amount: true },
        }),

        // Revenue this month
        prisma.transaction.aggregate({
          where: {
            status: 'COMPLETED',
            createdAt: { gte: firstOfMonth },
          },
          _sum: { amount: true },
        }),

        // Total registered users
        prisma.user.count(),

        // Users with lesson progress in the last 30 days (active users)
        prisma.user.count({
          where: {
            lessonProgress: {
              some: { startedAt: { gte: thirtyDaysAgo } },
            },
          },
        }),

        // Top 10 courses by enrollment count
        prisma.course.findMany({
          orderBy: {
            enrollments: { _count: 'desc' },
          },
          take: 10,
          select: {
            id: true,
            title: true,
            _count: { select: { enrollments: true } },
          },
        }),

        // Total certificates issued
        prisma.certificate.count(),

        // Verified (paid) certificates
        prisma.certificate.count({ where: { verified: true } }),
      ]);

      res.status(200).json({
        data: {
          analytics: {
            revenue: {
              total: Number(totalRevenue._sum.amount ?? 0),
              thisMonth: Number(monthlyRevenue._sum.amount ?? 0),
            },
            users: {
              total: totalUsers,
              activeLastThirtyDays: recentlyActiveUsers,
            },
            topCourses,
            certificates: {
              total: totalCertificates,
              verified: verifiedCertificates,
              free: totalCertificates - verifiedCertificates,
            },
          },
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/admin/engagement-analytics — Engagement growth analytics
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/admin/engagement-analytics
 *
 * Returns engagement-funnel metrics for retention loops:
 *   - Referral apply/conversion rates
 *   - Sprint rooms, check-ins, completions
 *   - Comeback prompts sent in the last 7 days
 */
adminRouter.get(
  '/engagement-analytics',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const engagement = await buildEngagementAnalytics(7);

      res.status(200).json({
        data: {
          engagement,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/v1/admin/engagement-analytics.csv
 * Exports engagement analytics summary as CSV for reporting.
 */
adminRouter.get(
  '/engagement-analytics.csv',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const engagement = await buildEngagementAnalytics(7);
      const lines = [
        'metric,value',
        `window_days,${engagement.windowDays}`,
        `referrals_applied,${engagement.referrals.applied}`,
        `referrals_converted,${engagement.referrals.converted}`,
        `referral_conversion_rate_percent,${engagement.referrals.conversionRate}`,
        `active_sprint_rooms,${engagement.sprints.activeRooms}`,
        `sprint_checkins,${engagement.sprints.checkIns}`,
        `sprint_completed,${engagement.sprints.completed}`,
        `comeback_prompts_sent,${engagement.comeback.promptsSent}`,
        `referral_fingerprint_blocks,${engagement.abuse.referralFingerprintBlocks}`,
        `referral_user_limit_blocks,${engagement.abuse.referralUserLimitBlocks}`,
        `alerts_count,${engagement.alerts.length}`,
      ];

      engagement.alerts.forEach((alert, idx) => {
        lines.push(`alert_${idx + 1}_severity,${alert.severity}`);
        lines.push(`alert_${idx + 1}_message,"${alert.message.replace(/"/g, '""')}"`);
      });

      const csv = lines.join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="engagement-analytics.csv"');
      res.status(200).send(csv);
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/admin/payments — Paginated transaction history
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/admin/payments?status=COMPLETED&page=1&pageSize=20
 *
 * Returns a paginated list of all payment transactions.
 *
 * Query params:
 *   status   — filter by status (PENDING | COMPLETED | REFUNDED | FAILED)
 *   page     — page number (default: 1)
 *   pageSize — results per page (default: 20)
 *
 * Response 200:
 *   { data: { transactions: [...], total, page, pageSize, totalPages } }
 */
adminRouter.get(
  '/payments',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const status = req.query['status'] as string | undefined;
      const page = Math.max(1, parseInt(req.query['page'] as string ?? '1', 10));
      const pageSize = Math.min(100, Math.max(1, parseInt(req.query['pageSize'] as string ?? '20', 10)));
      const skip = (page - 1) * pageSize;

      // Build the where clause
      const where: Record<string, unknown> = {};
      if (status && ['PENDING', 'COMPLETED', 'REFUNDED', 'FAILED'].includes(status)) {
        where['status'] = status;
      }

      const [transactions, total] = await Promise.all([
        prisma.transaction.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: { createdAt: 'desc' },
          include: {
            // Include certificate and learner info for context
            certificate: {
              include: {
                learner: {
                  select: { id: true, displayName: true, email: true },
                },
                course: {
                  select: { id: true, title: true },
                },
              },
            },
          },
        }),
        prisma.transaction.count({ where }),
      ]);

      res.status(200).json({
        data: {
          transactions,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/admin/discount-codes — Create a discount code (Task 32)
// ---------------------------------------------------------------------------

/**
 * Validates the request body for creating a discount code.
 */
const CreateDiscountCodeSchema = z.object({
  /** The code string (will be uppercased) */
  code: z.string().min(3, 'Code must be at least 3 characters').max(50),
  /** Percentage discount (0–100) — mutually exclusive with fixedAmount */
  percentage: z.number().int().min(1).max(100).optional(),
  /** Fixed discount amount in USD — mutually exclusive with percentage */
  fixedAmount: z.number().positive().optional(),
  /** Maximum number of uses (null = unlimited) */
  maxUses: z.number().int().positive().optional(),
  /** Expiry date */
  expiresAt: z.string().datetime().optional().transform((v) => v ? new Date(v) : undefined),
}).refine(
  (data) => data.percentage !== undefined || data.fixedAmount !== undefined,
  { message: 'Either percentage or fixedAmount must be provided' },
);

/**
 * POST /api/v1/admin/discount-codes
 *
 * Creates a new discount code for certificate or bundle purchases.
 *
 * Request body:
 *   { code, percentage? | fixedAmount?, maxUses?, expiresAt? }
 *
 * Response 201:
 *   { data: { discountCode: { id, code, percentage, fixedAmount, maxUses, expiresAt } } }
 */
adminRouter.post(
  '/discount-codes',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = CreateDiscountCodeSchema.parse(req.body);

      logger.info('Admin creating discount code', {
        adminId: req.user!.sub,
        code: data.code,
      });

      const discountCode = await createDiscountCode(data);

      res.status(201).json({ data: { discountCode } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/admin/bundles — Create a course bundle (Task 32)
// ---------------------------------------------------------------------------

/**
 * Validates the request body for creating a bundle.
 */
const CreateBundleSchema = z.object({
  /** Bundle display name */
  name: z.string().min(1, 'Name is required').max(200),
  /** Bundle description */
  description: z.string().min(1, 'Description is required').max(2000),
  /** Bundle price in USD */
  price: z.number().positive('Price must be positive'),
  /** Array of course IDs to include in the bundle */
  courseIds: z.array(z.string()).min(2, 'A bundle must contain at least 2 courses'),
});

/**
 * POST /api/v1/admin/bundles
 *
 * Creates a new course bundle available for purchase.
 *
 * Request body:
 *   { name, description, price, courseIds }
 *
 * Response 201:
 *   { data: { bundle: { id, name, description, price, courseIds } } }
 */
adminRouter.post(
  '/bundles',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = CreateBundleSchema.parse(req.body);

      logger.info('Admin creating bundle', {
        adminId: req.user!.sub,
        name: data.name,
        courseCount: data.courseIds.length,
      });

      const bundle = await createBundle(data);

      res.status(201).json({ data: { bundle } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/admin/courses/pending — Courses awaiting moderation
// ---------------------------------------------------------------------------
adminRouter.get(
  '/courses/pending',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courses = await prisma.course.findMany({
        where: { published: false },
        orderBy: { createdAt: 'desc' },
        include: {
          instructor: { select: { id: true, displayName: true, email: true } },
          _count: { select: { lessons: true } },
        },
        take: 50,
      });
      res.status(200).json({ data: { courses } });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/v1/admin/courses/:id/approve — Publish a course
adminRouter.post(
  '/courses/:id/approve',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = req.params['id']!;
      const course = await prisma.course.update({
        where: { id: courseId },
        data: { published: true },
        select: { id: true, title: true, published: true },
      });
      logger.info('Admin approved course', { adminId: req.user!.sub, courseId });
      res.status(200).json({ data: { course } });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/v1/admin/courses/:id/reject — Unpublish/reject a course
adminRouter.post(
  '/courses/:id/reject',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = req.params['id']!;
      const { reason } = req.body as { reason?: string };
      const course = await prisma.course.update({
        where: { id: courseId },
        data: { published: false },
        select: { id: true, title: true, published: true, instructorId: true },
      });
      // Notify instructor
      if (reason) {
        await prisma.notification.create({
          data: {
            userId: course.instructorId,
            type: 'NEW_MESSAGE',
            payload: { context: 'support', message: `Your course "${course.title}" was rejected. Reason: ${reason}` },
          },
        });
      }
      logger.info('Admin rejected course', { adminId: req.user!.sub, courseId, reason });
      res.status(200).json({ data: { course } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/admin/certificates/:learnerId/:courseId/grant-free
// ---------------------------------------------------------------------------
adminRouter.post(
  '/certificates/:learnerId/:courseId/grant-free',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { learnerId, courseId } = req.params as { learnerId: string; courseId: string };

      // Verify enrollment exists
      const enrollment = await prisma.enrollment.findUnique({
        where: { learnerId_courseId: { learnerId, courseId } },
        select: { id: true },
      });

      if (!enrollment) {
        res.status(404).json({ error: 'Learner is not enrolled in this course' });
        return;
      }

      // Fetch course title for the notification message
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { title: true },
      });

      // Upsert certificate as verified=true (free grant)
      const certificate = await prisma.certificate.upsert({
        where: { learnerId_courseId: { learnerId, courseId } },
        create: {
          learnerId,
          courseId,
          enrollmentId: enrollment.id,
          verified: true,
          issuedAt: new Date(),
        },
        update: {
          verified: true,
          issuedAt: new Date(),
        },
        include: {
          course: { select: { title: true } },
          learner: { select: { displayName: true, email: true } },
        },
      });

      // Send real-time notification to the learner
      const { createNotification } = await import('../services/notification.service.js');
      await createNotification(learnerId, 'BADGE_AWARD', {
        type: 'FREE_CERTIFICATE',
        courseId,
        courseTitle: course?.title ?? 'your course',
        message: `🎓 Congratulations! You've been granted a free verified certificate for "${course?.title ?? 'your course'}" by an admin.`,
        grantedBy: req.user!.sub,
      });

      logger.info('Admin granted free verified certificate', {
        adminId: req.user!.sub,
        learnerId,
        courseId,
      });

      res.status(200).json({ data: { certificate } });
    } catch (err) {
      next(err);
    }
  },
);

export default adminRouter;
