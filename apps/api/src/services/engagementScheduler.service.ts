import { prisma } from '../lib/prisma.js';
import { createNotification } from './notification.service.js';
import { logger } from '../lib/logger.js';

const DEFAULT_QUIET_HOURS_START = 22;
const DEFAULT_QUIET_HOURS_END = 7;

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

function dayKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function utcDayBounds(date = new Date()): { start: Date; end: Date; key: string } {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end, key: dayKey(start) };
}

async function getQuietHoursPreference(userId: string): Promise<{ quietHoursStart: number; quietHoursEnd: number }> {
  const pref = await prisma.notification.findFirst({
    where: { userId, type: 'AI_RECOMMENDATION' },
    orderBy: { createdAt: 'desc' },
    select: { payload: true },
  });

  if (!pref || payloadKind(pref.payload) !== 'NOTIFICATION_PREF') {
    return { quietHoursStart: DEFAULT_QUIET_HOURS_START, quietHoursEnd: DEFAULT_QUIET_HOURS_END };
  }

  const payload = pref.payload as Record<string, unknown>;
  const quietHoursStart = typeof payload['quietHoursStart'] === 'number' ? payload['quietHoursStart'] : DEFAULT_QUIET_HOURS_START;
  const quietHoursEnd = typeof payload['quietHoursEnd'] === 'number' ? payload['quietHoursEnd'] : DEFAULT_QUIET_HOURS_END;

  return {
    quietHoursStart: Number.isInteger(quietHoursStart) ? quietHoursStart : DEFAULT_QUIET_HOURS_START,
    quietHoursEnd: Number.isInteger(quietHoursEnd) ? quietHoursEnd : DEFAULT_QUIET_HOURS_END,
  };
}

/**
 * Scheduled dispatcher for comeback prompts.
 * Runs safely in-process and is idempotent per user/day.
 */
export async function dispatchComebackPromptsBatch(limit = 300): Promise<void> {
  const now = new Date();
  const nowUtcHour = now.getUTCHours();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const { start: todayStart, end: todayEnd, key: todayKey } = utcDayBounds(now);

  const candidates = await prisma.user.findMany({
    where: {
      OR: [
        { xpRecord: { lastActivityDate: { lte: twoDaysAgo } } },
        {
          AND: [
            { xpRecord: null },
            { createdAt: { lte: twoDaysAgo } },
          ],
        },
      ],
    },
    take: limit,
    select: {
      id: true,
      xpRecord: { select: { lastActivityDate: true } },
      createdAt: true,
    },
  });

  let dispatched = 0;

  for (const user of candidates) {
    const lastActivity = user.xpRecord?.lastActivityDate ?? user.createdAt;
    const daysAway = Math.floor((now.getTime() - lastActivity.getTime()) / (24 * 60 * 60 * 1000));
    if (daysAway < 2) continue;

    const alreadyPromptedToday = await prisma.notification.findFirst({
      where: {
        userId: user.id,
        type: 'AI_RECOMMENDATION',
        createdAt: { gte: todayStart, lt: todayEnd },
      },
      select: { payload: true },
    });

    if (alreadyPromptedToday && payloadKind(alreadyPromptedToday.payload) === 'COMEBACK_PROMPT') {
      continue;
    }

    const quietPref = await getQuietHoursPreference(user.id);
    if (isWithinQuietHours(nowUtcHour, quietPref.quietHoursStart, quietPref.quietHoursEnd)) {
      continue;
    }

    await createNotification(user.id, 'AI_RECOMMENDATION', {
      kind: 'COMEBACK_PROMPT',
      date: todayKey,
      daysAway,
      message: `You were away for ${daysAway} days. Start with a quick 10-minute win to rebuild momentum.`,
      source: 'scheduler',
    });

    dispatched += 1;
  }

  logger.info('Scheduled comeback prompt batch complete', {
    scanned: candidates.length,
    dispatched,
  });
}
