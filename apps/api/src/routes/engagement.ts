import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { prisma } from '../lib/prisma.js';
import { awardXP, LEVEL_THRESHOLDS } from '../services/gamification.service.js';
import { createNotification } from '../services/notification.service.js';
import { logger } from '../lib/logger.js';
import { createStudyRoom, joinStudyRoom, getStudyRoom, StudyRoomNotFoundError } from '../services/study-room.service.js';

const engagementRouter = Router();

const DAILY_MISSION_XP = 30;
const REFERRAL_INVITER_XP = 60;
const REFERRAL_INVITEE_XP = 40;
const SPRINT_COMPLETION_XP = 70;
const DEFAULT_QUIET_HOURS_START = 22;
const DEFAULT_QUIET_HOURS_END = 7;
const REFERRAL_APPLY_DAILY_LIMIT = 5;
const REFERRAL_APPLY_FINGERPRINT_DAILY_LIMIT = 20;
const SPRINT_CREATE_DAILY_LIMIT = 3;
const SPRINT_CHECKIN_MIN_INTERVAL_MS = 60 * 1000;
const WEEKLY_CHALLENGE_XP = 50;
const COSMETIC_COST_XP = 100;

const ApplyReferralSchema = z.object({
  code: z.string().trim().min(4).max(32),
});

const QuietHoursSchema = z.object({
  quietHoursStart: z.number().int().min(0).max(23),
  quietHoursEnd: z.number().int().min(0).max(23),
});

const CreateSprintSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  maxParticipants: z.number().int().min(2).max(50).optional(),
});

const CompleteWeeklyChallengeSchema = z.object({
  challengeId: z.string().trim().min(1),
});

const PushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});

const ApplyCosmeticSchema = z.object({
  cosmeticId: z.string().trim().min(1),
});

function getAuthUser(req: Request): { sub: string; role: string } {
  return req.user as unknown as { sub: string; role: string };
}

function getClientFingerprint(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const forwardedIp = Array.isArray(forwarded)
    ? forwarded[0]
    : (typeof forwarded === 'string' ? forwarded.split(',')[0] : '');

  const ip = (forwardedIp || req.ip || '').trim().toLowerCase();
  const userAgent = String(req.headers['user-agent'] ?? '').trim().toLowerCase();
  const compactUa = userAgent.slice(0, 120);
  return `${ip}|${compactUa}`;
}

function payloadKind(payload: unknown): string | null {
  const p = payload as Record<string, unknown>;
  return typeof p?.['kind'] === 'string' ? p['kind'] : null;
}

function isWithinQuietHours(hourUtc: number, quietStart: number, quietEnd: number): boolean {
  if (quietStart === quietEnd) return false;
  if (quietStart < quietEnd) {
    return hourUtc >= quietStart && hourUtc < quietEnd;
  }
  return hourUtc >= quietStart || hourUtc < quietEnd;
}

function sprintWindowFromDate(startDate: Date): { startsAt: Date; endsAt: Date } {
  const startsAt = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate()));
  const endsAt = new Date(startsAt);
  endsAt.setUTCDate(endsAt.getUTCDate() + 7);
  return { startsAt, endsAt };
}

function dayKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

async function getQuietHoursPreference(userId: string): Promise<{ quietHoursStart: number; quietHoursEnd: number }> {
  const recent = await prisma.notification.findMany({
    where: { userId, type: 'AI_RECOMMENDATION' },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { payload: true },
  });

  for (const n of recent) {
    if (payloadKind(n.payload) !== 'NOTIFICATION_PREF') continue;
    const payload = n.payload as Record<string, unknown>;
    const start = payload['quietHoursStart'];
    const end = payload['quietHoursEnd'];
    if (
      typeof start === 'number' && Number.isInteger(start) && start >= 0 && start <= 23 &&
      typeof end === 'number' && Number.isInteger(end) && end >= 0 && end <= 23
    ) {
      return { quietHoursStart: start, quietHoursEnd: end };
    }
  }

  return { quietHoursStart: DEFAULT_QUIET_HOURS_START, quietHoursEnd: DEFAULT_QUIET_HOURS_END };
}

async function processReferralConversionIfEligible(inviteeId: string): Promise<{ applied: boolean; converted: boolean; inviterId: string | null }> {
  const referralEvents = await prisma.notification.findMany({
    where: { userId: inviteeId, type: 'AI_RECOMMENDATION' },
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: { payload: true },
  });

  const appliedEvent = referralEvents.find((n) => payloadKind(n.payload) === 'REFERRAL_APPLIED');
  if (!appliedEvent) {
    return { applied: false, converted: false, inviterId: null };
  }

  const convertedEvent = referralEvents.find((n) => payloadKind(n.payload) === 'REFERRAL_CONVERTED');
  if (convertedEvent) {
    const payload = convertedEvent.payload as Record<string, unknown>;
    return {
      applied: true,
      converted: true,
      inviterId: typeof payload['inviterId'] === 'string' ? payload['inviterId'] : null,
    };
  }

  const appliedPayload = appliedEvent.payload as Record<string, unknown>;
  const inviterId = typeof appliedPayload['inviterId'] === 'string' ? appliedPayload['inviterId'] : null;
  if (!inviterId || inviterId === inviteeId) {
    return { applied: true, converted: false, inviterId: null };
  }

  const firstLesson = await prisma.lessonProgress.findFirst({
    where: { learnerId: inviteeId, status: 'COMPLETED', completedAt: { not: null } },
    orderBy: { completedAt: 'asc' },
    select: { completedAt: true },
  });

  if (!firstLesson) {
    return { applied: true, converted: false, inviterId };
  }

  await awardXP(inviteeId, REFERRAL_INVITEE_XP);
  await awardXP(inviterId, REFERRAL_INVITER_XP);

  await createNotification(inviteeId, 'AI_RECOMMENDATION', {
    kind: 'REFERRAL_CONVERTED',
    inviterId,
    xp: REFERRAL_INVITEE_XP,
    firstLessonAt: firstLesson.completedAt,
  });

  await createNotification(inviterId, 'AI_RECOMMENDATION', {
    kind: 'REFERRAL_REWARD_GRANTED',
    inviteeId,
    xp: REFERRAL_INVITER_XP,
    firstLessonAt: firstLesson.completedAt,
  });

  logger.info('Referral conversion rewarded', { inviterId, inviteeId });

  return { applied: true, converted: true, inviterId };
}

function getUtcDayWindow(date = new Date()): { start: Date; end: Date; key: string } {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  const key = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}-${String(start.getUTCDate()).padStart(2, '0')}`;
  return { start, end, key };
}

function getNextLevelThreshold(totalXP: number): number | null {
  for (const threshold of LEVEL_THRESHOLDS) {
    if (threshold > totalXP) return threshold;
  }
  return null;
}

engagementRouter.get('/overview', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const { start, end, key } = getUtcDayWindow();

    const referralState = await processReferralConversionIfEligible(userId);
    const quietPref = await getQuietHoursPreference(userId);

    const [
      lessonTodayCount,
      postTodayCount,
      messageTodayCount,
      xpRecord,
      badgesCount,
      recentMissionNotifications,
      latestLesson,
      latestPost,
      latestSentMessage,
      sprintRooms,
      todayAiNotifications,
    ] = await Promise.all([
      prisma.lessonProgress.count({
        where: {
          learnerId: userId,
          status: 'COMPLETED',
          completedAt: { gte: start, lt: end },
        },
      }),
      prisma.post.count({
        where: {
          authorId: userId,
          createdAt: { gte: start, lt: end },
        },
      }),
      prisma.directMessage.count({
        where: {
          senderId: userId,
          createdAt: { gte: start, lt: end },
        },
      }),
      prisma.xPRecord.findUnique({
        where: { userId },
        select: { total: true, level: true, streak: true, lastActivityDate: true },
      }),
      prisma.userBadge.count({ where: { userId } }),
      prisma.notification.findMany({
        where: {
          userId,
          type: 'AI_RECOMMENDATION',
          createdAt: { gte: start, lt: end },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, payload: true },
      }),
      prisma.lessonProgress.findFirst({
        where: { learnerId: userId, completedAt: { not: null } },
        orderBy: { completedAt: 'desc' },
        select: { completedAt: true },
      }),
      prisma.post.findFirst({
        where: { authorId: userId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      prisma.directMessage.findFirst({
        where: { senderId: userId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      prisma.studyRoom.findMany({
        where: { isActive: true, name: { contains: 'Sprint', mode: 'insensitive' } },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          name: true,
          createdAt: true,
          maxParticipants: true,
          participants: {
            where: { leftAt: null },
            select: { userId: true },
          },
        },
      }),
      prisma.notification.findMany({
        where: {
          userId,
          type: 'AI_RECOMMENDATION',
          createdAt: { gte: start, lt: end },
        },
        select: { payload: true },
      }),
    ]);

    const missions = [
      {
        id: 'complete_lesson',
        title: 'Complete one lesson',
        done: lessonTodayCount > 0,
        href: '/courses',
      },
      {
        id: 'create_post',
        title: 'Share one post',
        done: postTodayCount > 0,
        href: '/community',
      },
      {
        id: 'send_message',
        title: 'Send one message',
        done: messageTodayCount > 0,
        href: '/messages',
      },
    ];

    const allDone = missions.every((m) => m.done);
    const claimed = recentMissionNotifications.some((n) => {
      const payload = n.payload as Record<string, unknown>;
      return payload?.['kind'] === 'DAILY_MISSION_REWARD' && payload?.['date'] === key;
    });

    const quickAction = missions.find((m) => !m.done) ?? { id: 'review', title: 'Review your progress', href: '/home' };

    const candidates = [
      latestLesson?.completedAt ? new Date(latestLesson.completedAt) : null,
      latestPost?.createdAt ? new Date(latestPost.createdAt) : null,
      latestSentMessage?.createdAt ? new Date(latestSentMessage.createdAt) : null,
      xpRecord?.lastActivityDate ? new Date(xpRecord.lastActivityDate) : null,
    ].filter((v): v is Date => v instanceof Date);

    let comeback: { show: boolean; daysAway: number; message: string } = {
      show: false,
      daysAway: 0,
      message: '',
    };

    if (candidates.length > 0) {
      const lastActivity = new Date(Math.max(...candidates.map((d) => d.getTime())));
      const daysAway = Math.floor((Date.now() - lastActivity.getTime()) / (24 * 60 * 60 * 1000));
      if (daysAway >= 2) {
        comeback = {
          show: true,
          daysAway,
          message: `You were away for ${daysAway} days. Start with a quick 10-minute win to rebuild momentum.`,
        };
      }
    }

    const alreadyPromptedToday = todayAiNotifications.some((n) => payloadKind(n.payload) === 'COMEBACK_PROMPT');
    const nowUtcHour = new Date().getUTCHours();
    const withinQuietHours = isWithinQuietHours(nowUtcHour, quietPref.quietHoursStart, quietPref.quietHoursEnd);
    const eligibleForPromptNow = comeback.show && !withinQuietHours && !alreadyPromptedToday;

    if (eligibleForPromptNow) {
      await createNotification(userId, 'AI_RECOMMENDATION', {
        kind: 'COMEBACK_PROMPT',
        date: key,
        daysAway: comeback.daysAway,
        message: comeback.message,
      });
    }

    const totalXP = xpRecord?.total ?? 0;
    const nextLevel = getNextLevelThreshold(totalXP);
    const previousLevelThreshold = LEVEL_THRESHOLDS[Math.max(0, (xpRecord?.level ?? 1) - 1)] ?? 0;
    const progressToNext = nextLevel
      ? Math.max(0, Math.min(100, Math.round(((totalXP - previousLevelThreshold) / (nextLevel - previousLevelThreshold)) * 100)))
      : 100;

    const sprintData = sprintRooms.map((room) => {
      const { startsAt, endsAt } = sprintWindowFromDate(room.createdAt);
      const daysRemaining = Math.max(0, Math.ceil((endsAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)));
      return {
        id: room.id,
        name: room.name,
        activeMembers: room.participants.length,
        maxParticipants: room.maxParticipants,
        isFull: room.participants.length >= room.maxParticipants,
        isMember: room.participants.some((p) => p.userId === userId),
        daysRemaining,
      };
    });

    const referralCode = userId.slice(0, 8).toUpperCase();

    res.status(200).json({
      data: {
        dailyMissions: {
          date: key,
          items: missions,
          allDone,
          claimed,
          rewardXP: DAILY_MISSION_XP,
        },
        sessionStarter: {
          title: quickAction.title,
          href: quickAction.href,
        },
        streak: {
          current: xpRecord?.streak ?? 0,
          freezeTokens: Math.floor((xpRecord?.streak ?? 0) / 7),
        },
        rewards: {
          totalXP,
          level: xpRecord?.level ?? 1,
          badges: badgesCount,
          nextLevelXP: nextLevel,
          progressToNext,
        },
        comeback,
        smartReminder: {
          quietHoursStart: quietPref.quietHoursStart,
          quietHoursEnd: quietPref.quietHoursEnd,
          withinQuietHours,
          promptedToday: alreadyPromptedToday,
          eligibleNow: eligibleForPromptNow,
        },
        sprints: sprintData,
        referral: {
          code: referralCode,
          shareText: `Join me on NeuralLearn and learn with me. Use code ${referralCode}`,
          applied: referralState.applied,
          converted: referralState.converted,
          inviterId: referralState.inviterId,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/daily/claim', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const { start, end, key } = getUtcDayWindow();

    const [lessonTodayCount, postTodayCount, messageTodayCount, recentMissionNotifications] = await Promise.all([
      prisma.lessonProgress.count({
        where: {
          learnerId: userId,
          status: 'COMPLETED',
          completedAt: { gte: start, lt: end },
        },
      }),
      prisma.post.count({
        where: {
          authorId: userId,
          createdAt: { gte: start, lt: end },
        },
      }),
      prisma.directMessage.count({
        where: {
          senderId: userId,
          createdAt: { gte: start, lt: end },
        },
      }),
      prisma.notification.findMany({
        where: {
          userId,
          type: 'AI_RECOMMENDATION',
          createdAt: { gte: start, lt: end },
        },
        select: { payload: true },
      }),
    ]);

    const allDone = lessonTodayCount > 0 && postTodayCount > 0 && messageTodayCount > 0;

    if (!allDone) {
      res.status(409).json({ error: 'Daily missions are not complete yet.' });
      return;
    }

    const alreadyClaimed = recentMissionNotifications.some((n) => {
      const payload = n.payload as Record<string, unknown>;
      return payload?.['kind'] === 'DAILY_MISSION_REWARD' && payload?.['date'] === key;
    });

    if (alreadyClaimed) {
      res.status(409).json({ error: 'Daily reward already claimed.' });
      return;
    }

    const xpRecord = await awardXP(userId, DAILY_MISSION_XP);
    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'DAILY_MISSION_REWARD',
      date: key,
      xp: DAILY_MISSION_XP,
      message: 'Daily mission reward claimed.',
    });

    logger.info('Daily mission reward claimed', {
      userId,
      date: key,
      rewardXP: DAILY_MISSION_XP,
    });

    res.status(200).json({
      data: {
        claimed: true,
        rewardXP: DAILY_MISSION_XP,
        xp: { total: xpRecord.total, level: xpRecord.level },
      },
    });
  } catch (err) {
    next(err);
  }
});

engagementRouter.get('/referrals/status', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const referralState = await processReferralConversionIfEligible(userId);

    res.status(200).json({
      data: {
        code: userId.slice(0, 8).toUpperCase(),
        applied: referralState.applied,
        converted: referralState.converted,
        inviterId: referralState.inviterId,
      },
    });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/referrals/apply', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const { code } = ApplyReferralSchema.parse(req.body);
    const normalizedCode = code.trim().toUpperCase();
    const { start, end, key } = getUtcDayWindow();
    const fingerprint = getClientFingerprint(req);

    const todayAttempts = await prisma.notification.count({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
        createdAt: { gte: start, lt: end },
      },
    });

    const attemptEvents = await prisma.notification.findMany({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
        createdAt: { gte: start, lt: end },
      },
      select: { payload: true },
      take: 200,
    });
    const referralAttempts = attemptEvents.filter((n) => payloadKind(n.payload) === 'REFERRAL_APPLY_ATTEMPT').length;

    const globalAttempts = await prisma.notification.findMany({
      where: {
        type: 'AI_RECOMMENDATION',
        createdAt: { gte: start, lt: end },
      },
      select: { payload: true },
      take: 5000,
    });

    const fingerprintAttempts = globalAttempts
      .filter((n) => payloadKind(n.payload) === 'REFERRAL_APPLY_ATTEMPT')
      .map((n) => n.payload as Record<string, unknown>)
      .filter((p) => p['fingerprint'] === fingerprint)
      .length;

    if (fingerprintAttempts >= REFERRAL_APPLY_FINGERPRINT_DAILY_LIMIT) {
      await createNotification(userId, 'AI_RECOMMENDATION', {
        kind: 'REFERRAL_APPLY_BLOCKED_FINGERPRINT',
        date: key,
        fingerprint,
        limit: REFERRAL_APPLY_FINGERPRINT_DAILY_LIMIT,
      });
      res.status(429).json({ error: 'Too many referral attempts from this device/network today.' });
      return;
    }

    if (referralAttempts >= REFERRAL_APPLY_DAILY_LIMIT) {
      await createNotification(userId, 'AI_RECOMMENDATION', {
        kind: 'REFERRAL_APPLY_BLOCKED_USER_LIMIT',
        date: key,
        limit: REFERRAL_APPLY_DAILY_LIMIT,
      });
      res.status(429).json({ error: 'Too many referral attempts today. Try again tomorrow.' });
      return;
    }

    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'REFERRAL_APPLY_ATTEMPT',
      code: normalizedCode,
      date: key,
      totalEventsToday: todayAttempts,
      fingerprint,
    });

    if (normalizedCode === userId.slice(0, 8).toUpperCase()) {
      res.status(409).json({ error: 'You cannot apply your own referral code.' });
      return;
    }

    const existing = await prisma.notification.findMany({
      where: { userId, type: 'AI_RECOMMENDATION' },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { payload: true },
    });

    const alreadyApplied = existing.some((n) => payloadKind(n.payload) === 'REFERRAL_APPLIED');
    if (alreadyApplied) {
      res.status(409).json({ error: 'Referral code already applied.' });
      return;
    }

    const inviter = await prisma.user.findFirst({
      where: {
        id: { startsWith: normalizedCode.toLowerCase() },
        NOT: { id: userId },
      },
      select: { id: true },
    });

    if (!inviter) {
      res.status(404).json({ error: 'Referral code not found.' });
      return;
    }

    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'REFERRAL_APPLIED',
      inviterId: inviter.id,
      code: normalizedCode,
      appliedAt: new Date().toISOString(),
    });

    await createNotification(inviter.id, 'AI_RECOMMENDATION', {
      kind: 'REFERRAL_INVITE_PENDING',
      inviteeId: userId,
      code: normalizedCode,
    });

    res.status(200).json({ data: { applied: true, inviterId: inviter.id } });
  } catch (err) {
    next(err);
  }
});

engagementRouter.get('/notification-preferences', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const pref = await getQuietHoursPreference(userId);
    res.status(200).json({ data: pref });
  } catch (err) {
    next(err);
  }
});

engagementRouter.put('/notification-preferences', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const pref = QuietHoursSchema.parse(req.body);

    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'NOTIFICATION_PREF',
      quietHoursStart: pref.quietHoursStart,
      quietHoursEnd: pref.quietHoursEnd,
      updatedAt: new Date().toISOString(),
    });

    res.status(200).json({ data: pref });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/sprints/create', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const data = CreateSprintSchema.parse(req.body ?? {});
    const { start, end } = getUtcDayWindow();

    const createdToday = await prisma.studyRoom.count({
      where: {
        hostId: userId,
        createdAt: { gte: start, lt: end },
      },
    });

    if (createdToday >= SPRINT_CREATE_DAILY_LIMIT) {
      res.status(429).json({ error: 'Daily sprint creation limit reached.' });
      return;
    }

    const now = new Date();
    const defaultName = `Sprint ${dayKey(now)}`;
    const room = await createStudyRoom(userId, {
      name: data.name ?? defaultName,
      description: data.description ?? '7-day accountability sprint',
      maxParticipants: data.maxParticipants ?? 12,
    });

    const { startsAt, endsAt } = sprintWindowFromDate(now);
    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'SPRINT_CREATED',
      roomId: room?.id,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    });

    res.status(201).json({
      data: {
        room,
        sprint: {
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/sprints/:roomId/join', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const roomIdParam = req.params['roomId'];
    const roomId = typeof roomIdParam === 'string' ? roomIdParam : '';

    if (!roomId) {
      res.status(400).json({ error: 'roomId is required' });
      return;
    }

    const participant = await joinStudyRoom(roomId, userId);

    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'SPRINT_JOINED',
      roomId,
      joinedAt: new Date().toISOString(),
    });

    res.status(200).json({ data: { participant } });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/sprints/:roomId/check-in', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = getAuthUser(req).sub;
    const roomIdParam = req.params['roomId'];
    const roomId = typeof roomIdParam === 'string' ? roomIdParam : '';

    if (!roomId) {
      res.status(400).json({ error: 'roomId is required' });
      return;
    }

    const room = await getStudyRoom(roomId);
    if (!room) {
      res.status(404).json({ error: 'Sprint room not found.' });
      return;
    }

    const activeParticipant = room.participants.find((p) => p.userId === userId && p.leftAt === null);
        const recentCheckInAttempt = await prisma.notification.findFirst({
          where: {
            userId,
            type: 'AI_RECOMMENDATION',
          },
          orderBy: { createdAt: 'desc' },
          select: { payload: true, createdAt: true },
        });

        if (
          recentCheckInAttempt &&
          payloadKind(recentCheckInAttempt.payload) === 'SPRINT_CHECKIN_ATTEMPT' &&
          Date.now() - recentCheckInAttempt.createdAt.getTime() < SPRINT_CHECKIN_MIN_INTERVAL_MS
        ) {
          res.status(429).json({ error: 'Check-in requests are too frequent. Please wait a moment.' });
          return;
        }

        await createNotification(userId, 'AI_RECOMMENDATION', {
          kind: 'SPRINT_CHECKIN_ATTEMPT',
          roomId,
          at: new Date().toISOString(),
        });

    if (!activeParticipant) {
      res.status(403).json({ error: 'Join the sprint before checking in.' });
      return;
    }

    const { startsAt, endsAt } = sprintWindowFromDate(room.createdAt);
    if (Date.now() >= endsAt.getTime()) {
      res.status(409).json({ error: 'This sprint has ended.' });
      return;
    }

    const today = new Date();
    const todayKey = dayKey(today);
    const eventLog = await prisma.notification.findMany({
      where: { userId, type: 'AI_RECOMMENDATION' },
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: { payload: true },
    });

    const alreadyCheckedInToday = eventLog.some((n) => {
      if (payloadKind(n.payload) !== 'SPRINT_CHECKIN') return false;
      const payload = n.payload as Record<string, unknown>;
      return payload['roomId'] === roomId && payload['dayKey'] === todayKey;
    });

    if (!alreadyCheckedInToday) {
      await createNotification(userId, 'AI_RECOMMENDATION', {
        kind: 'SPRINT_CHECKIN',
        roomId,
        dayKey: todayKey,
      });
    }

    const uniqueDays = new Set(
      eventLog
        .filter((n) => payloadKind(n.payload) === 'SPRINT_CHECKIN')
        .map((n) => n.payload as Record<string, unknown>)
        .filter((p) => p['roomId'] === roomId && typeof p['dayKey'] === 'string')
        .map((p) => p['dayKey'] as string),
    );

    if (!alreadyCheckedInToday) {
      uniqueDays.add(todayKey);
    }

    const completedAlready = eventLog.some((n) => {
      if (payloadKind(n.payload) !== 'SPRINT_COMPLETED') return false;
      const payload = n.payload as Record<string, unknown>;
      return payload['roomId'] === roomId;
    });

    let rewarded = false;
    if (uniqueDays.size >= 7 && !completedAlready) {
      await awardXP(userId, SPRINT_COMPLETION_XP);
      await createNotification(userId, 'AI_RECOMMENDATION', {
        kind: 'SPRINT_COMPLETED',
        roomId,
        rewardXP: SPRINT_COMPLETION_XP,
      });
      rewarded = true;
    }

    res.status(200).json({
      data: {
        checkedIn: true,
        alreadyCheckedInToday,
        checkInDays: uniqueDays.size,
        rewarded,
        sprint: {
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        },
      },
    });
  } catch (err) {
    if (err instanceof StudyRoomNotFoundError) {
      res.status(404).json({ error: 'Sprint room not found.' });
      return;
    }
    next(err);
  }
});

engagementRouter.get('/sprints/:roomId/leaderboard', authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const roomIdParam = req.params['roomId'];
    const roomId = typeof roomIdParam === 'string' ? roomIdParam : '';
    if (!roomId) {
      res.status(400).json({ error: 'roomId is required' });
      return;
    }

    const room = await getStudyRoom(roomId);
    if (!room) {
      res.status(404).json({ error: 'Sprint room not found.' });
      return;
    }

    const participantIds = Array.from(new Set(room.participants.map((p) => p.userId)));
    const users = await prisma.user.findMany({
      where: { id: { in: participantIds } },
      select: { id: true, displayName: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u.displayName]));

    const logs = await prisma.notification.findMany({
      where: {
        userId: { in: participantIds },
        type: 'AI_RECOMMENDATION',
      },
      select: { userId: true, payload: true },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    });

    const scores = new Map<string, Set<string>>();
    for (const id of participantIds) {
      scores.set(id, new Set<string>());
    }

    for (const log of logs) {
      if (payloadKind(log.payload) !== 'SPRINT_CHECKIN') continue;
      const payload = log.payload as Record<string, unknown>;
      if (payload['roomId'] !== roomId) continue;
      const key = typeof payload['dayKey'] === 'string' ? payload['dayKey'] : null;
      if (!key) continue;
      scores.get(log.userId)?.add(key);
    }

    const leaderboard = participantIds
      .map((userId) => ({
        userId,
        displayName: userMap.get(userId) ?? 'User',
        checkIns: scores.get(userId)?.size ?? 0,
      }))
      .sort((a, b) => b.checkIns - a.checkIns);

    const { startsAt, endsAt } = sprintWindowFromDate(room.createdAt);

    res.status(200).json({
      data: {
        room: {
          id: room.id,
          name: room.name,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        },
        leaderboard,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ========== GLOBAL XP LEADERBOARD ==========
engagementRouter.get('/leaderboard/xp', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, parseInt(req.query.limit as string) || 20);
    const skip = (page - 1) * limit;

    const [xpRecords, totalCount] = await Promise.all([
      prisma.xPRecord.findMany({
        orderBy: { total: 'desc' },
        skip,
        take: limit,
        select: { userId: true, total: true, level: true },
      }),
      prisma.xPRecord.count(),
    ]);

    const userIds = xpRecords.map((r) => r.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, displayName: true, avatarUrl: true },
    });
    const userMap = new Map(users.map((u) => [u.id, { displayName: u.displayName || 'User', avatarUrl: u.avatarUrl }]));

    const leaderboard = xpRecords.map((record, index) => ({
      rank: skip + index + 1,
      userId: record.userId,
      displayName: userMap.get(record.userId)?.displayName ?? 'User',
      avatarUrl: userMap.get(record.userId)?.avatarUrl ?? null,
      xp: record.total,
      level: record.level,
    }));

    res.status(200).json({
      data: {
        leaderboard,
        pagination: {
          page,
          limit,
          total: totalCount,
          pages: Math.ceil(totalCount / limit),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// ========== COSMETICS SYSTEM ==========
engagementRouter.get('/cosmetics', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = getAuthUser(req).sub;

    // Predefined cosmetics shop
    const COSMETICS_SHOP = [
      { id: 'badge_gold', name: 'Gold Badge', icon: '⭐', cost: 100, type: 'badge' },
      { id: 'badge_diamond', name: 'Diamond Badge', icon: '💎', cost: 200, type: 'badge' },
      { id: 'banner_fire', name: 'Fire Banner', icon: '🔥', cost: 150, type: 'banner' },
      { id: 'banner_ice', name: 'Frost Banner', icon: '❄️', cost: 150, type: 'banner' },
      { id: 'streak_trophy', name: 'Streak Trophy', icon: '🏆', cost: 120, type: 'streak'},
    ];

    // Check user's cosmetics (stored in notification payload)
    const cosmetics = await prisma.notification.findMany({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
      },
      select: { payload: true },
    });

    const userCosmeticIds = new Set<string>();
    cosmetics.forEach((n) => {
      const p = n.payload as Record<string, unknown>;
      if (p['kind'] === 'COSMETIC_OWNED' && typeof p['cosmeticId'] === 'string') {
        userCosmeticIds.add(p['cosmeticId']);
      }
    });

    const shop = COSMETICS_SHOP.map((c) => ({
      ...c,
      owned: userCosmeticIds.has(c.id),
    }));

    res.status(200).json({
      data: { shop },
    });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/cosmetics/apply', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = getAuthUser(req).sub;
    const { cosmeticId } = ApplyCosmeticSchema.parse(req.body);

    const COSMETICS_SHOP = [
      { id: 'badge_gold', cost: 100 },
      { id: 'badge_diamond', cost: 200 },
      { id: 'banner_fire', cost: 150 },
      { id: 'banner_ice', cost: 150 },
      { id: 'streak_trophy', cost: 120 },
    ];

    const cosmetic = COSMETICS_SHOP.find((c) => c.id === cosmeticId);
    if (!cosmetic) {
      res.status(404).json({ error: 'Cosmetic not found.' });
      return;
    }

    const xpRecord = await prisma.xPRecord.findUnique({ where: { userId } });
    if (!xpRecord || xpRecord.total < cosmetic.cost) {
      res.status(402).json({ error: 'Insufficient XP.' });
      return;
    }

    // Check if already owned
    const owned = await prisma.notification.findFirst({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
      },
      select: { payload: true },
    });

    if (owned) {
      const payloads = await prisma.notification.findMany({
        where: { userId, type: 'AI_RECOMMENDATION' },
        select: { payload: true },
      });
      const alreadyOwned = payloads.some((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'COSMETIC_OWNED' && p['cosmeticId'] === cosmeticId;
      });
      if (alreadyOwned) {
        res.status(400).json({ error: 'Cosmetic already owned.' });
        return;
      }
    }

    // Deduct XP and record cosmetic purchase
    await prisma.xPRecord.update({
      where: { userId },
      data: { total: { decrement: cosmetic.cost } },
    });

    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'COSMETIC_OWNED',
      cosmeticId,
      purchasedAt: new Date().toISOString(),
    });

    res.status(200).json({
      data: {
        purchased: true,
        cosmeticId,
        xpDeducted: cosmetic.cost,
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    next(err);
  }
});

// ========== PUSH NOTIFICATIONS ==========
engagementRouter.post('/notifications/subscribe', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = getAuthUser(req).sub;
    const subscription = PushSubscriptionSchema.parse(req.body);

    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'PUSH_SUBSCRIPTION',
      endpoint: subscription.endpoint,
      keys: subscription.keys,
      subscribedAt: new Date().toISOString(),
    });

    res.status(201).json({
      data: {
        subscribed: true,
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid subscription format.' });
      return;
    }
    next(err);
  }
});

engagementRouter.get('/notifications/subscriptions', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = getAuthUser(req).sub;

    const subscriptions = await prisma.notification.findMany({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
      },
      select: { payload: true, createdAt: true },
    });

    const activeSubs = subscriptions
      .filter((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'PUSH_SUBSCRIPTION';
      })
      .map((n) => {
        const p = n.payload as Record<string, unknown>;
        return {
          endpoint: p['endpoint'] as string,
          subscribedAt: n.createdAt.toISOString(),
        };
      });

    res.status(200).json({
      data: { subscriptions: activeSubs },
    });
  } catch (err) {
    next(err);
  }
});

// ========== COHORT LEADERBOARDS ==========
engagementRouter.get('/cohorts/:cohortId/leaderboard', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawCohortId = req.params.cohortId;
    const cohortIdValue = Array.isArray(rawCohortId) ? rawCohortId[0] : rawCohortId;
    
    if (!cohortIdValue || typeof cohortIdValue !== 'string') {
      res.status(400).json({ error: 'Cohort ID is required.' });
      return;
    }

    const cohortId: string = cohortIdValue;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(50, parseInt(req.query.limit as string) || 10);
    const skip = (page - 1) * limit;

    // Use study room as cohort (study rooms are cohorts / learning groups)
    const room = await prisma.studyRoom.findUnique({
      where: { id: cohortId },
    });

    if (!room) {
      res.status(404).json({ error: 'Cohort not found.' });
      return;
    }

    // Get all participants in this cohort via raw query
    const participantRecords = await prisma.$queryRaw<Array<{ userId: string }>>`
      SELECT DISTINCT "userId" FROM "StudyRoomParticipant" WHERE "roomId" = ${cohortId}
    `;

    const participantIds = participantRecords.map((p: { userId: string }) => p.userId);
    if (participantIds.length === 0) {
      res.status(200).json({
        data: {
          cohort: { id: room.id, name: room.name },
          leaderboard: [],
          pagination: { page, limit, total: 0, pages: 0 },
        },
      });
      return;
    }

    const xpRecords = await prisma.xPRecord.findMany({
      where: { userId: { in: participantIds } },
      select: { userId: true, total: true, level: true },
      orderBy: { total: 'desc' },
      skip,
      take: limit,
    });

    const users = await prisma.user.findMany({
      where: { id: { in: xpRecords.map((r) => r.userId) } },
      select: { id: true, displayName: true, avatarUrl: true },
    });

    const userMap = new Map(users.map((u) => [u.id, { displayName: u.displayName || 'User', avatarUrl: u.avatarUrl }]));

    const leaderboard = xpRecords.map((record, index) => ({
      rank: skip + index + 1,
      userId: record.userId,
      displayName: userMap.get(record.userId)?.displayName ?? 'User',
      avatarUrl: userMap.get(record.userId)?.avatarUrl ?? null,
      xp: record.total,
      level: record.level,
    }));

    res.status(200).json({
      data: {
        cohort: { id: room.id, name: room.name },
        leaderboard,
        pagination: {
          page,
          limit,
          total: participantIds.length,
          pages: Math.ceil(participantIds.length / limit),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// ========== FRIEND REFERRAL TRACKING ==========
engagementRouter.get('/referrals/conversions', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = getAuthUser(req).sub;

    // Get all referral codes created by this user
    const referralCodesOwned = await prisma.notification.findMany({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
      },
      select: { payload: true, createdAt: true },
    });

    const ownedCodes = referralCodesOwned
      .filter((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'REFERRAL_CODE_CREATED';
      })
      .map((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['code'] as string;
      });

    if (ownedCodes.length === 0) {
      res.status(200).json({
        data: {
          referrals: [],
          conversions: 0,
          totalEarned: 0,
        },
      });
      return;
    }

    // Find all conversions from these codes
    const conversions = await prisma.notification.findMany({
      where: {
        type: 'AI_RECOMMENDATION',
      },
      select: { payload: true, userId: true, createdAt: true },
    });

    const conversionList = conversions
      .filter((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'REFERRAL_CONVERTED' && ownedCodes.includes(p['code'] as string);
      })
      .map((n) => {
        const p = n.payload as Record<string, unknown>;
        return {
          friendId: n.userId,
          code: p['code'] as string,
          earnedXP: REFERRAL_INVITER_XP,
          convertedAt: n.createdAt.toISOString(),
        };
      });

    const totalConversions = conversionList.length;
    const totalEarned = totalConversions * REFERRAL_INVITER_XP;

    res.status(200).json({
      data: {
        referrals: conversionList,
        conversions: totalConversions,
        totalEarned,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ========== WEEKLY CHALLENGES ==========
engagementRouter.get('/challenges/weekly', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = getAuthUser(req).sub;

    // Weekly challenges (reset every Monday UTC)
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
    weekStart.setUTCHours(0, 0, 0, 0);

    const WEEKLY_CHALLENGES = [
      { id: 'wc_1', title: '10 Lessons', description: 'Complete 10 lessons this week', goal: 10 },
      { id: 'wc_2', title: '5 Sprints', description: 'Join 5 study sprints', goal: 5 },
      { id: 'wc_3', title: '3 Referrals', description: 'Refer 3 users', goal: 3 },
      { id: 'wc_4', title: '7-Day Streak', description: 'Maintain a 7-day learning streak', goal: 7 },
    ];

    // Check progress for each challenge
    const notifications = await prisma.notification.findMany({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
        createdAt: { gte: weekStart },
      },
      select: { payload: true },
    });

    const challengeProgress = {
      wc_1: notifications.filter((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'LESSON_COMPLETED';
      }).length,
      wc_2: notifications.filter((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'SPRINT_JOINED';
      }).length,
      wc_3: notifications.filter((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'REFERRAL_CONVERTED';
      }).length,
      wc_4: 0, // Streak is already tracked in XPRecord
    };

    // Get streak
    const xpRecord = await prisma.xPRecord.findUnique({ where: { userId } });
    if (xpRecord) {
      challengeProgress.wc_4 = Math.min(xpRecord.streak, 7);
    }

    // Check completed
    const completedChallenges = await prisma.notification.findMany({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
      },
      select: { payload: true },
    });

    const completedIds = new Set<string>();
    completedChallenges.forEach((n) => {
      const p = n.payload as Record<string, unknown>;
      if (p['kind'] === 'WEEKLY_CHALLENGE_COMPLETED' && typeof p['challengeId'] === 'string') {
        completedIds.add(p['challengeId']);
      }
    });

    const challenges = WEEKLY_CHALLENGES.map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      goal: c.goal,
      progress: challengeProgress[c.id as keyof typeof challengeProgress] || 0,
      completed: completedIds.has(c.id),
      rewardXP: WEEKLY_CHALLENGE_XP,
    }));

    res.status(200).json({
      data: {
        challenges,
        weekStart: weekStart.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/challenges/weekly/complete', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = getAuthUser(req).sub;
    const { challengeId } = CompleteWeeklyChallengeSchema.parse(req.body);

    // Validate challenge exists
    const validChallenges = ['wc_1', 'wc_2', 'wc_3', 'wc_4'];
    if (!validChallenges.includes(challengeId)) {
      res.status(404).json({ error: 'Challenge not found.' });
      return;
    }

    // Check if already completed
    const completed = await prisma.notification.findFirst({
      where: {
        userId,
        type: 'AI_RECOMMENDATION',
      },
      select: { payload: true },
    });

    if (completed) {
      const allCompleted = await prisma.notification.findMany({
        where: { userId, type: 'AI_RECOMMENDATION' },
        select: { payload: true },
      });
      const alreadyDone = allCompleted.some((n) => {
        const p = n.payload as Record<string, unknown>;
        return p['kind'] === 'WEEKLY_CHALLENGE_COMPLETED' && p['challengeId'] === challengeId;
      });
      if (alreadyDone) {
        res.status(400).json({ error: 'Challenge already completed.' });
        return;
      }
    }

    // Award XP
    await awardXP(userId, WEEKLY_CHALLENGE_XP);

    // Record completion
    await createNotification(userId, 'AI_RECOMMENDATION', {
      kind: 'WEEKLY_CHALLENGE_COMPLETED',
      challengeId,
      rewardXP: WEEKLY_CHALLENGE_XP,
      completedAt: new Date().toISOString(),
    });

    res.status(200).json({
      data: {
        completed: true,
        challengeId,
        xpAwarded: WEEKLY_CHALLENGE_XP,
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    next(err);
  }
});

export default engagementRouter;
