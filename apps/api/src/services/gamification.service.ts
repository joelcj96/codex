/**
 * Gamification Service  Full Implementation (Task 13)
 * =====================================================
 * Implements the complete Gamification Engine for the AI e-learning platform.
 *
 * Responsibilities (Req 7.17.6):
 *   awardXP(userId, amount)          upsert XPRecord, increment total XP,
 *                                     detect level-up threshold crossing,
 *                                     emit LEVEL_UP notification, update
 *                                     Redis weekly leaderboard sorted set
 *   awardBadge(userId, badgeName)    idempotent upsert of UserBadge,
 *                                     emit BADGE_AWARD notification on first award
 *   updateStreak(userId)             increment streak if last activity was
 *                                     yesterday; reset to 0 if gap > 1 day;
 *                                     award XP_DAILY_STREAK (5 XP) per day
 *   resetStreakIfNeeded(userId)       called at midnight UTC; resets streak
 *                                     to 0 if no lesson completed today
 *   getWeeklyLeaderboard(limit)      fetch top entries from Redis sorted set
 *
 * Level thresholds (Req 7.2):
 *   Level 1=0, Level 2=100, Level 3=250, Level 4=500, Level 5=1000,
 *   Level 6=2000, Level 7=3500, Level 8=5000, Level 9=7500, Level 10=10000
 */
import { prisma } from '../lib/prisma.js';
import { getRedis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';
import { createNotification } from './notification.service.js';
import { XP_DAILY_STREAK, LEADERBOARD_CACHE_TTL } from '../lib/constants.js';

// ---------------------------------------------------------------------------
// Level threshold table (Req 7.2)
// ---------------------------------------------------------------------------

/**
 * Maps each level number to the minimum cumulative XP required to reach it.
 * Level 1 is the starting level (0 XP required). Array is 0-indexed: index 0 = level 1.
 */
export const LEVEL_THRESHOLDS: readonly number[] = [
  0,      // Level 1   starting level
  100,    // Level 2
  250,    // Level 3
  500,    // Level 4
  1000,   // Level 5
  2000,   // Level 6
  3500,   // Level 7
  5000,   // Level 8
  7500,   // Level 9
  10000,  // Level 10
];

/**
 * Derives the level (1-based) for a given total XP value.
 * Iterates the threshold table from the highest level downward.
 *
 * @param totalXP - The learner's cumulative XP total
 * @returns The level number (110)
 */
export function getLevelForXP(totalXP: number): number {
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (totalXP >= LEVEL_THRESHOLDS[i]!) {
      return i + 1; // Levels are 1-based, array is 0-based
    }
  }
  return 1;
}

/** Redis sorted set key for the weekly leaderboard (Req 7.3) */
const LEADERBOARD_KEY = 'leaderboard:weekly';

// ---------------------------------------------------------------------------
// awardXP
// ---------------------------------------------------------------------------

/**
 * Awards XP to a user and handles all downstream effects:
 *   1. Upserts the XPRecord (creates on first award, increments on subsequent)
 *   2. Detects level-up threshold crossing and emits LEVEL_UP notification (Req 7.2)
 *   3. Increments the user's score in the Redis weekly leaderboard sorted set (Req 7.3)
 *
 * @param userId - The ID of the user receiving XP
 * @param amount - The number of XP points to award (must be positive)
 * @returns The updated XPRecord after the award
 */
export async function awardXP(userId: string, amount: number) {
  logger.info('Awarding XP', { userId, amount });

  // Fetch the current XPRecord to determine pre-award level for level-up detection
  const existing = await prisma.xPRecord.findUnique({ where: { userId } });
  const previousTotal = existing?.total ?? 0;
  const previousLevel = getLevelForXP(previousTotal);

  // Upsert the XPRecord  create on first award, increment on subsequent
  const xpRecord = await prisma.xPRecord.upsert({
    where: { userId },
    create: {
      userId,
      total: amount,
      level: getLevelForXP(amount),
      streak: 0,
    },
    update: {
      total: { increment: amount },
    },
  });

  // Recalculate level and detect level-up (Req 7.2)
  const newLevel = getLevelForXP(xpRecord.total);

  if (newLevel !== previousLevel) {
    // Learner crossed a level threshold  update the level field
    await prisma.xPRecord.update({
      where: { userId },
      data: { level: newLevel },
    });

    logger.info('Level up!', { userId, previousLevel, newLevel, totalXP: xpRecord.total });

    // Emit LEVEL_UP notification so the learner is informed (Req 7.2)
    await createNotification(userId, 'LEVEL_UP', {
      previousLevel,
      newLevel,
      totalXP: xpRecord.total,
    });

    xpRecord.level = newLevel;
  }

  // Update the Redis weekly leaderboard sorted set (Req 7.3)
  try {
    const redis = await getRedis();
    // ZINCRBY atomically increments the user's score in the sorted set
    await redis.zIncrBy(LEADERBOARD_KEY, amount, userId);
    // Reset the TTL so the leaderboard expires 60 minutes after the last update
    await redis.expire(LEADERBOARD_KEY, LEADERBOARD_CACHE_TTL);
    logger.debug('Leaderboard updated', { userId, amount });
  } catch (err) {
    // Redis errors should not fail the XP award  log and continue
    logger.error('Failed to update leaderboard in Redis', {
      userId,
      amount,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  logger.info('XP awarded successfully', { userId, amount, newTotal: xpRecord.total, level: xpRecord.level });
  return xpRecord;
}

// ---------------------------------------------------------------------------
// awardBadge
// ---------------------------------------------------------------------------

/**
 * Awards a badge to a user by name (idempotent).
 *
 * Behaviour:
 *   1. Looks up the Badge definition by name (or creates a placeholder if missing)
 *   2. Checks if the UserBadge already exists
 *   3. On first award: creates UserBadge and emits BADGE_AWARD notification (Req 7.4)
 *   4. On duplicate: returns existing record WITHOUT emitting a notification
 *
 * @param userId    - The ID of the user receiving the badge
 * @param badgeName - The unique name of the badge (e.g. "Course Complete")
 * @returns Object with badge, userBadge, and wasNew flag
 */
export async function awardBadge(userId: string, badgeName: string) {
  logger.info('Awarding badge', { userId, badgeName });

  // Find or create the Badge definition
  const badge = await prisma.badge.upsert({
    where: { name: badgeName },
    create: {
      name: badgeName,
      description: `Awarded for: ${badgeName}`,
      iconUrl: `https://assets.elearning.example.com/badges/${badgeName.toLowerCase().replace(/\s+/g, '-')}.png`,
      criteria: { type: 'stub', description: badgeName },
    },
    update: {},
  });

  // Check if the badge has already been awarded to this user
  const existingUserBadge = await prisma.userBadge.findUnique({
    where: { userId_badgeId: { userId, badgeId: badge.id } },
  });

  // Upsert the UserBadge join record (idempotent, Req 7.4)
  const userBadge = await prisma.userBadge.upsert({
    where: { userId_badgeId: { userId, badgeId: badge.id } },
    create: { userId, badgeId: badge.id },
    update: {},
  });

  // wasNew is true only when the badge is being awarded for the first time
  const wasNew = existingUserBadge === null;

  if (wasNew) {
    // Emit BADGE_AWARD notification on first award (Req 7.4)
    logger.info('Badge awarded for the first time', { userId, badgeName, badgeId: badge.id });
    await createNotification(userId, 'BADGE_AWARD', {
      badgeName,
      badgeId: badge.id,
      badgeIconUrl: badge.iconUrl,
    });
  } else {
    logger.debug('Badge already awarded  skipping notification', { userId, badgeName });
  }

  return { badge, userBadge, wasNew };
}

// ---------------------------------------------------------------------------
// updateStreak
// ---------------------------------------------------------------------------

/**
 * Updates the learner's daily learning streak after a lesson completion.
 *
 * Streak rules (Req 7.5, 7.6):
 *   - null lastActivityDate (first ever activity): set streak to 1
 *   - lastActivityDate was yesterday (gap = 1): increment streak by 1, award XP_DAILY_STREAK
 *   - lastActivityDate was today (gap = 0): no change
 *   - lastActivityDate was more than 1 day ago (gap > 1): reset streak to 1
 *
 * All date comparisons are done in UTC to match the midnight UTC reset (Req 7.6).
 *
 * @param userId - The ID of the learner who completed a lesson
 * @returns The updated XPRecord with the new streak value
 */
export async function updateStreak(userId: string) {
  logger.info('Updating streak', { userId });

  // Fetch or create the XPRecord
  const xpRecord = await prisma.xPRecord.upsert({
    where: { userId },
    create: { userId, total: 0, level: 1, streak: 0, lastActivityDate: null },
    update: {},
  });

  // Get today's date in UTC (strip time component for calendar-day comparison)
  const today = getUTCDateOnly(new Date());
  const lastActivity = xpRecord.lastActivityDate
    ? getUTCDateOnly(xpRecord.lastActivityDate as Date)
    : null;

  // Calculate the gap in calendar days between last activity and today
  const dayGap = lastActivity !== null ? getDayGap(lastActivity, today) : null;

  let newStreak = xpRecord.streak as number;
  let shouldAwardStreakXP = false;

  if (dayGap === null) {
    // First ever activity  start streak at 1
    newStreak = 1;
    shouldAwardStreakXP = true;
    logger.debug('First activity  starting streak', { userId, newStreak });
  } else if (dayGap === 0) {
    // Already recorded activity today  no change needed
    logger.debug('Activity already recorded today  streak unchanged', { userId, streak: newStreak });
  } else if (dayGap === 1) {
    // Last activity was yesterday  increment streak
    newStreak = (xpRecord.streak as number) + 1;
    shouldAwardStreakXP = true;
    logger.debug('Consecutive day  incrementing streak', { userId, newStreak });
  } else {
    // Gap > 1 day  streak broken, reset to 1 (today is day 1 of new streak)
    newStreak = 1;
    shouldAwardStreakXP = true;
    logger.debug('Streak broken  resetting to 1', { userId, dayGap, previousStreak: xpRecord.streak });
  }

  // Persist the updated streak and lastActivityDate
  const updated = await prisma.xPRecord.update({
    where: { userId },
    data: { streak: newStreak, lastActivityDate: new Date() },
  });

  // Award daily streak XP if the streak was incremented (Req 7.1)
  if (shouldAwardStreakXP && dayGap !== 0) {
    await awardXP(userId, XP_DAILY_STREAK);
  }

  logger.info('Streak updated', { userId, newStreak, previousStreak: xpRecord.streak });
  return updated;
}

// ---------------------------------------------------------------------------
// resetStreakIfNeeded
// ---------------------------------------------------------------------------

/**
 * Resets the learner's streak to 0 if they did not complete any lesson today.
 *
 * Intended to be called at midnight UTC via a cron job (Req 7.6).
 * Checks whether the learner's lastActivityDate is before today (UTC).
 *
 * @param userId - The ID of the learner to check
 * @returns The updated XPRecord if a reset occurred, or null if no reset was needed
 */
export async function resetStreakIfNeeded(userId: string) {
  logger.debug('Checking streak reset', { userId });

  const xpRecord = await prisma.xPRecord.findUnique({ where: { userId } });

  if (!xpRecord || !xpRecord.lastActivityDate) {
    return null; // No record or no activity  nothing to reset
  }

  const today = getUTCDateOnly(new Date());
  const lastActivity = getUTCDateOnly(xpRecord.lastActivityDate);
  const dayGap = getDayGap(lastActivity, today);

  if (dayGap > 0) {
    // Last activity was before today  reset streak to 0 (Req 7.6)
    logger.info('Resetting streak  no activity today', {
      userId,
      lastActivityDate: xpRecord.lastActivityDate,
      previousStreak: xpRecord.streak,
    });
    return await prisma.xPRecord.update({
      where: { userId },
      data: { streak: 0 },
    });
  }

  logger.debug('Streak still valid  no reset needed', { userId });
  return null;
}

// ---------------------------------------------------------------------------
// getWeeklyLeaderboard
// ---------------------------------------------------------------------------

/**
 * Fetches the weekly leaderboard from Redis.
 *
 * Returns the top entries from the `leaderboard:weekly` sorted set, sorted
 * in descending order by weekly XP (highest score first, Req 7.3).
 *
 * @param limit - Maximum number of entries to return (default: 50)
 * @returns Array of { rank, userId, weeklyXP } sorted descending by weeklyXP
 */
export async function getWeeklyLeaderboard(limit = 50) {
  logger.debug('Fetching weekly leaderboard', { limit });

  try {
    const redis = await getRedis();

    // ZRANGE with REV and WITHSCORES returns members in descending score order.
    const entries = await redis.zRangeWithScores(LEADERBOARD_KEY, 0, limit - 1, {
      REV: true, // Descending order (highest XP first)
    });

    // Map Redis entries to a clean response shape
    const leaderboard = entries.map((entry, index) => ({
      rank: index + 1,       // 1-based rank
      userId: entry.value,   // The user's ID
      weeklyXP: entry.score, // Their weekly XP score
    }));

    logger.debug('Leaderboard fetched', { entryCount: leaderboard.length });
    return leaderboard;
  } catch (err) {
    // Redis errors should not crash the endpoint  return empty leaderboard
    logger.error('Failed to fetch leaderboard from Redis', {
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

// ---------------------------------------------------------------------------
// Date utility helpers
// ---------------------------------------------------------------------------

/**
 * Returns a Date object representing midnight UTC for the given date.
 * Used to compare calendar days without time-of-day interference.
 */
function getUTCDateOnly(date: Date): Date {
  return new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  ));
}

/**
 * Returns the number of calendar days between two UTC-midnight dates.
 *
 * @param from - The earlier date
 * @param to   - The later date
 * @returns Number of days between `from` and `to` (always >= 0)
 */
function getDayGap(from: Date, to: Date): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

