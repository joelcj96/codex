/**
 * Gamification Engine Tests
 * ==========================
 * Unit tests and property-based tests for the Gamification Service and routes.
 *
 * Covers:
 *   - awardXP()              — XP upsert, level-up detection, leaderboard update
 *   - awardBadge()           — idempotent badge award, BADGE_AWARD notification
 *   - updateStreak()         — streak increment / reset logic
 *   - resetStreakIfNeeded()  — midnight UTC streak reset
 *   - getLevelForXP()        — level threshold derivation
 *   - GET /api/v1/leaderboard/weekly — HTTP endpoint
 *
 * Property-based tests (fast-check, Properties 26–30):
 *   - Property 26: XP Award Amounts (Req 7.1)
 *   - Property 27: Level-Up on XP Threshold Crossing (Req 7.2)
 *   - Property 28: Leaderboard Ordering Invariant (Req 7.3)
 *   - Property 29: Badge Idempotence (Req 7.4)
 *   - Property 30: Streak Increment for Consecutive Days (Req 7.5)
 *
 * Mocking strategy:
 *   - Prisma is mocked with in-memory stores to avoid a real database
 *   - Redis is mocked with an in-memory sorted-set implementation
 *   - Notification service is mocked to capture emitted notifications
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';

// ---------------------------------------------------------------------------
// Hoist shared mock state so vi.mock factories can access it
// ---------------------------------------------------------------------------

const {
  mockStore,
  mockSortedSets,
  mockRedisClient,
  mockPrisma,
  mockXPRecords,
  mockBadges,
  mockUserBadges,
  mockNotifications,
  createNotificationMock,
} = vi.hoisted(() => {
  /** In-memory Redis key-value store */
  const mockStore = new Map<string, { value: string; expiresAt?: number }>();

  /**
   * In-memory Redis sorted set store.
   * Maps key → Map<member, score>.
   * Supports ZINCRBY, ZRANGE with REV+WITHSCORES, EXPIRE.
   */
  const mockSortedSets = new Map<string, Map<string, number>>();

  /** TTL store for sorted set keys (key → expiry timestamp ms) */
  const mockSortedSetTTLs = new Map<string, number>();

  const redisImpl = {
    set: async (key: string, value: string, opts?: { EX?: number }) => {
      const expiresAt = opts?.EX ? Date.now() + opts.EX * 1000 : undefined;
      mockStore.set(key, { value, expiresAt });
      return 'OK' as const;
    },
    get: async (key: string) => {
      const entry = mockStore.get(key);
      if (!entry) return null;
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        mockStore.delete(key);
        return null;
      }
      return entry.value;
    },
    del: async (key: string) => {
      const existed = mockStore.has(key);
      mockStore.delete(key);
      return existed ? 1 : 0;
    },
    incr: async (_key: string) => 1,
    expire: async (key: string, ttl: number) => {
      // Record the TTL for sorted sets
      mockSortedSetTTLs.set(key, Date.now() + ttl * 1000);
      return 1 as const;
    },
    ttl: async (_key: string) => 3600,
    quit: async () => undefined,
    // Sorted set operations
    zIncrBy: async (key: string, increment: number, member: string) => {
      if (!mockSortedSets.has(key)) {
        mockSortedSets.set(key, new Map());
      }
      const set = mockSortedSets.get(key)!;
      const current = set.get(member) ?? 0;
      const newScore = current + increment;
      set.set(member, newScore);
      return newScore;
    },
    zRangeWithScores: async (
      key: string,
      start: number,
      stop: number,
      opts?: { REV?: boolean },
    ) => {
      const set = mockSortedSets.get(key);
      if (!set) return [];
      // Convert to array and sort
      let entries = Array.from(set.entries()).map(([value, score]) => ({ value, score }));
      if (opts?.REV) {
        // Descending order (highest score first)
        entries.sort((a, b) => b.score - a.score);
      } else {
        entries.sort((a, b) => a.score - b.score);
      }
      // Apply range [start, stop] (inclusive)
      const end = stop === -1 ? entries.length : stop + 1;
      return entries.slice(start, end);
    },
  };

  const mockRedisClient = {
    isReady: true,
    set: vi.fn(redisImpl.set),
    get: vi.fn(redisImpl.get),
    del: vi.fn(redisImpl.del),
    incr: vi.fn(redisImpl.incr),
    expire: vi.fn(redisImpl.expire),
    ttl: vi.fn(redisImpl.ttl),
    quit: vi.fn(redisImpl.quit),
    zIncrBy: vi.fn(redisImpl.zIncrBy),
    zRangeWithScores: vi.fn(redisImpl.zRangeWithScores),
  };

  // ── In-memory data stores ──────────────────────────────────────────────────
  const mockXPRecords = new Map<string, Record<string, unknown>>();
  const mockBadges = new Map<string, Record<string, unknown>>();
  const mockUserBadges = new Map<string, Record<string, unknown>>();
  const mockNotifications: Array<Record<string, unknown>> = [];

  // Notification mock — captures all emitted notifications
  const createNotificationMock = vi.fn(async (
    userId: string,
    type: string,
    payload: Record<string, unknown>,
  ) => {
    const notification = { id: `notif-${mockNotifications.length}`, userId, type, payload, read: false };
    mockNotifications.push(notification);
    return notification;
  });

  let _idCounter = 0;
  const nextId = (prefix: string) => `${prefix}-${++_idCounter}`;

  // ── Mock Prisma client ─────────────────────────────────────────────────────
  const mockPrisma = {
    xPRecord: {
      findUnique: vi.fn(async ({ where }: { where: { userId: string } }) => {
        return mockXPRecords.get(where.userId) ?? null;
      }),
      upsert: vi.fn(async ({ where, create, update }: {
        where: { userId: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const existing = mockXPRecords.get(where.userId);
        if (existing) {
          // Apply update operations
          const updated = { ...existing };
          if (update['total'] && typeof update['total'] === 'object' && 'increment' in (update['total'] as object)) {
            updated['total'] = (existing['total'] as number) + ((update['total'] as { increment: number }).increment);
          }
          mockXPRecords.set(where.userId, updated);
          return updated;
        }
        const record = { id: nextId('xp'), ...create };
        mockXPRecords.set(where.userId, record);
        return record;
      }),
      update: vi.fn(async ({ where, data }: { where: { userId: string }; data: Record<string, unknown> }) => {
        const existing = mockXPRecords.get(where.userId);
        if (!existing) throw new Error(`XPRecord not found for userId: ${where.userId}`);
        const updated = { ...existing, ...data };
        mockXPRecords.set(where.userId, updated);
        return updated;
      }),
    },
    badge: {
      upsert: vi.fn(async ({ where, create }: { where: { name: string }; create: Record<string, unknown> }) => {
        const existing = Array.from(mockBadges.values()).find((b) => b['name'] === where.name);
        if (existing) return existing;
        const badge = { id: nextId('badge'), ...create };
        mockBadges.set(badge.id as string, badge);
        return badge;
      }),
    },
    userBadge: {
      findUnique: vi.fn(async ({ where }: {
        where: { userId_badgeId: { userId: string; badgeId: string } };
      }) => {
        const key = `${where.userId_badgeId.userId}-${where.userId_badgeId.badgeId}`;
        return mockUserBadges.get(key) ?? null;
      }),
      upsert: vi.fn(async ({ where, create }: {
        where: { userId_badgeId: { userId: string; badgeId: string } };
        create: Record<string, unknown>;
      }) => {
        const key = `${where.userId_badgeId.userId}-${where.userId_badgeId.badgeId}`;
        const existing = mockUserBadges.get(key);
        if (existing) return existing;
        const ub = { id: nextId('ub'), ...create };
        mockUserBadges.set(key, ub);
        return ub;
      }),
    },
  };

  return {
    mockStore,
    mockSortedSets,
    mockRedisClient,
    mockPrisma,
    mockXPRecords,
    mockBadges,
    mockUserBadges,
    mockNotifications,
    createNotificationMock,
  };
});

// ---------------------------------------------------------------------------
// Mock modules
// ---------------------------------------------------------------------------

vi.mock('../lib/redis.js', () => ({
  getRedis: vi.fn(async () => mockRedisClient),
  disconnectRedis: vi.fn(async () => undefined),
}));

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

// Mock the notification service to capture emitted notifications
vi.mock('../services/notification.service.js', () => ({
  createNotification: createNotificationMock,
}));

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are set up
// ---------------------------------------------------------------------------

import { createApp } from '../app.js';
import {
  awardXP,
  awardBadge,
  updateStreak,
  resetStreakIfNeeded,
  getLevelForXP,
  getWeeklyLeaderboard,
  LEVEL_THRESHOLDS,
} from '../services/gamification.service.js';
import { signAccessToken } from '../services/auth.service.js';
import {
  XP_LESSON_COMPLETE,
  XP_ASSESSMENT_FIRST_PASS,
  XP_DAILY_STREAK,
  XP_COURSE_COMPLETE,
} from '@elearning/shared';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Generates a valid JWT for a learner user */
function learnerToken(userId = 'learner-1') {
  return signAccessToken(userId, 'LEARNER', 'learner@test.com');
}

/** Seeds an XPRecord in the mock store */
function seedXPRecord(userId: string, total: number, level: number, streak = 0, lastActivityDate: Date | null = null) {
  const record = { id: `xp-${userId}`, userId, total, level, streak, lastActivityDate };
  mockXPRecords.set(userId, record);
  return record;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Clear all in-memory state before each test
  mockStore.clear();
  mockSortedSets.clear();
  mockXPRecords.clear();
  mockBadges.clear();
  mockUserBadges.clear();
  mockNotifications.length = 0;

  // Reset all mock call histories
  createNotificationMock.mockClear();
  mockPrisma.xPRecord.findUnique.mockClear();
  mockPrisma.xPRecord.upsert.mockClear();
  mockPrisma.xPRecord.update.mockClear();
  mockPrisma.badge.upsert.mockClear();
  mockPrisma.userBadge.findUnique.mockClear();
  mockPrisma.userBadge.upsert.mockClear();
  mockRedisClient.zIncrBy.mockClear();
  mockRedisClient.zRangeWithScores.mockClear();
  mockRedisClient.expire.mockClear();
});

// ===========================================================================
// Unit tests — getLevelForXP
// ===========================================================================

describe('getLevelForXP', () => {
  it('returns level 1 for 0 XP', () => {
    expect(getLevelForXP(0)).toBe(1);
  });

  it('returns level 1 for 99 XP (just below level 2 threshold)', () => {
    expect(getLevelForXP(99)).toBe(1);
  });

  it('returns level 2 for exactly 100 XP', () => {
    expect(getLevelForXP(100)).toBe(2);
  });

  it('returns level 3 for exactly 250 XP', () => {
    expect(getLevelForXP(250)).toBe(3);
  });

  it('returns level 5 for exactly 1000 XP', () => {
    expect(getLevelForXP(1000)).toBe(5);
  });

  it('returns level 10 for exactly 10000 XP', () => {
    expect(getLevelForXP(10000)).toBe(10);
  });

  it('returns level 10 for XP beyond the max threshold', () => {
    // Level 10 is the maximum — no level 11
    expect(getLevelForXP(99999)).toBe(10);
  });

  it('returns correct level for each threshold boundary', () => {
    // Verify every threshold boundary maps to the correct level
    LEVEL_THRESHOLDS.forEach((threshold, index) => {
      const expectedLevel = index + 1;
      expect(getLevelForXP(threshold)).toBe(expectedLevel);
    });
  });
});

// ===========================================================================
// Unit tests — awardXP
// ===========================================================================

describe('awardXP', () => {
  it('creates a new XPRecord on first award', async () => {
    const record = await awardXP('user-1', 10);

    expect(record.userId).toBe('user-1');
    expect(record.total).toBe(10);
    expect(record.level).toBe(1); // 10 XP is still level 1
  });

  it('increments total XP on subsequent awards', async () => {
    // First award
    await awardXP('user-1', 10);
    // Second award
    const record = await awardXP('user-1', 25);

    expect(record.total).toBe(35);
  });

  it('emits LEVEL_UP notification when XP crosses a threshold', async () => {
    // Start just below level 2 threshold (100 XP)
    seedXPRecord('user-1', 90, 1);

    // Award 15 XP — total becomes 105, crossing the level 2 threshold
    await awardXP('user-1', 15);

    // A LEVEL_UP notification should have been emitted
    const levelUpNotifs = mockNotifications.filter((n) => n['type'] === 'LEVEL_UP');
    expect(levelUpNotifs).toHaveLength(1);
    expect(levelUpNotifs[0]!['userId']).toBe('user-1');
    expect((levelUpNotifs[0]!['payload'] as Record<string, unknown>)['newLevel']).toBe(2);
  });

  it('does NOT emit LEVEL_UP notification when XP does not cross a threshold', async () => {
    // Start at 50 XP (level 1)
    seedXPRecord('user-1', 50, 1);

    // Award 10 XP — total becomes 60, still level 1
    await awardXP('user-1', 10);

    const levelUpNotifs = mockNotifications.filter((n) => n['type'] === 'LEVEL_UP');
    expect(levelUpNotifs).toHaveLength(0);
  });

  it('updates the Redis leaderboard sorted set', async () => {
    await awardXP('user-1', 10);

    // ZINCRBY should have been called with the leaderboard key
    expect(mockRedisClient.zIncrBy).toHaveBeenCalledWith(
      'leaderboard:weekly',
      10,
      'user-1',
    );
  });

  it('resets the leaderboard TTL after each XP award', async () => {
    await awardXP('user-1', 10);

    // EXPIRE should have been called to reset the 60-minute TTL
    expect(mockRedisClient.expire).toHaveBeenCalledWith('leaderboard:weekly', 3600);
  });
});

// ===========================================================================
// Unit tests — awardBadge
// ===========================================================================

describe('awardBadge', () => {
  it('creates a UserBadge record on first award', async () => {
    const { userBadge, wasNew } = await awardBadge('user-1', 'Course Complete');

    expect(userBadge).toBeDefined();
    expect(wasNew).toBe(true);
  });

  it('emits BADGE_AWARD notification on first award', async () => {
    await awardBadge('user-1', 'Course Complete');

    const badgeNotifs = mockNotifications.filter((n) => n['type'] === 'BADGE_AWARD');
    expect(badgeNotifs).toHaveLength(1);
    expect(badgeNotifs[0]!['userId']).toBe('user-1');
    expect((badgeNotifs[0]!['payload'] as Record<string, unknown>)['badgeName']).toBe('Course Complete');
  });

  it('does NOT emit BADGE_AWARD notification on duplicate award', async () => {
    // First award
    await awardBadge('user-1', 'Course Complete');
    createNotificationMock.mockClear();

    // Second award — should be idempotent
    const { wasNew } = await awardBadge('user-1', 'Course Complete');

    expect(wasNew).toBe(false);
    // No new notification should be emitted
    expect(createNotificationMock).not.toHaveBeenCalled();
  });

  it('returns the same UserBadge record on duplicate award', async () => {
    const { userBadge: first } = await awardBadge('user-1', 'Course Complete');
    const { userBadge: second } = await awardBadge('user-1', 'Course Complete');

    // Same record ID — badge was not duplicated
    expect(first.id).toBe(second.id);
  });

  it('creates separate badge records for different badge names', async () => {
    const { badge: badge1 } = await awardBadge('user-1', 'First Steps');
    const { badge: badge2 } = await awardBadge('user-1', 'Course Complete');

    expect(badge1.id).not.toBe(badge2.id);
    expect(badge1.name).toBe('First Steps');
    expect(badge2.name).toBe('Course Complete');
  });
});

// ===========================================================================
// Unit tests — updateStreak
// ===========================================================================

describe('updateStreak', () => {
  it('sets streak to 1 on first ever activity', async () => {
    // No XPRecord exists yet
    const record = await updateStreak('user-1');

    expect(record.streak).toBe(1);
  });

  it('increments streak when last activity was yesterday', async () => {
    // Seed a record with last activity yesterday
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    seedXPRecord('user-1', 50, 1, 3, yesterday);

    const record = await updateStreak('user-1');

    expect(record.streak).toBe(4); // 3 + 1
  });

  it('does not change streak when last activity was today', async () => {
    // Seed a record with last activity today
    const today = new Date();
    seedXPRecord('user-1', 50, 1, 5, today);

    const record = await updateStreak('user-1');

    // Streak should remain 5 — already counted today
    expect(record.streak).toBe(5);
  });

  it('resets streak to 1 when gap is more than 1 day', async () => {
    // Seed a record with last activity 3 days ago
    const threeDaysAgo = new Date();
    threeDaysAgo.setUTCDate(threeDaysAgo.getUTCDate() - 3);
    seedXPRecord('user-1', 50, 1, 10, threeDaysAgo);

    const record = await updateStreak('user-1');

    // Streak resets to 1 (today is day 1 of a new streak)
    expect(record.streak).toBe(1);
  });

  it('awards XP_DAILY_STREAK (5 XP) when streak is incremented', async () => {
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    seedXPRecord('user-1', 50, 1, 2, yesterday);

    await updateStreak('user-1');

    // awardXP should have been called with XP_DAILY_STREAK
    expect(mockRedisClient.zIncrBy).toHaveBeenCalledWith(
      'leaderboard:weekly',
      XP_DAILY_STREAK,
      'user-1',
    );
  });
});

// ===========================================================================
// Unit tests — resetStreakIfNeeded
// ===========================================================================

describe('resetStreakIfNeeded', () => {
  it('returns null when user has no XPRecord', async () => {
    const result = await resetStreakIfNeeded('non-existent');
    expect(result).toBeNull();
  });

  it('returns null when user has no lastActivityDate', async () => {
    seedXPRecord('user-1', 0, 1, 0, null);
    const result = await resetStreakIfNeeded('user-1');
    expect(result).toBeNull();
  });

  it('resets streak to 0 when last activity was before today', async () => {
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    seedXPRecord('user-1', 50, 1, 5, yesterday);

    const result = await resetStreakIfNeeded('user-1');

    expect(result).not.toBeNull();
    expect(result!.streak).toBe(0);
  });

  it('does NOT reset streak when last activity was today', async () => {
    const today = new Date();
    seedXPRecord('user-1', 50, 1, 5, today);

    const result = await resetStreakIfNeeded('user-1');

    // No reset — last activity was today
    expect(result).toBeNull();
  });
});

// ===========================================================================
// Unit tests — getWeeklyLeaderboard
// ===========================================================================

describe('getWeeklyLeaderboard', () => {
  it('returns an empty array when no entries exist', async () => {
    const leaderboard = await getWeeklyLeaderboard();
    expect(leaderboard).toEqual([]);
  });

  it('returns entries sorted in descending order by weeklyXP', async () => {
    // Seed the sorted set directly
    mockSortedSets.set('leaderboard:weekly', new Map([
      ['user-1', 50],
      ['user-2', 200],
      ['user-3', 100],
    ]));

    const leaderboard = await getWeeklyLeaderboard();

    // Should be sorted descending: user-2 (200), user-3 (100), user-1 (50)
    expect(leaderboard[0]!.userId).toBe('user-2');
    expect(leaderboard[0]!.weeklyXP).toBe(200);
    expect(leaderboard[1]!.userId).toBe('user-3');
    expect(leaderboard[1]!.weeklyXP).toBe(100);
    expect(leaderboard[2]!.userId).toBe('user-1');
    expect(leaderboard[2]!.weeklyXP).toBe(50);
  });

  it('assigns correct 1-based ranks', async () => {
    mockSortedSets.set('leaderboard:weekly', new Map([
      ['user-a', 300],
      ['user-b', 150],
    ]));

    const leaderboard = await getWeeklyLeaderboard();

    expect(leaderboard[0]!.rank).toBe(1);
    expect(leaderboard[1]!.rank).toBe(2);
  });

  it('respects the limit parameter', async () => {
    // Seed 5 entries
    const set = new Map<string, number>();
    for (let i = 1; i <= 5; i++) {
      set.set(`user-${i}`, i * 10);
    }
    mockSortedSets.set('leaderboard:weekly', set);

    const leaderboard = await getWeeklyLeaderboard(3);

    expect(leaderboard).toHaveLength(3);
  });
});

// ===========================================================================
// HTTP layer tests — GET /api/v1/leaderboard/weekly
// ===========================================================================

describe('GET /api/v1/leaderboard/weekly', () => {
  it('returns 200 with leaderboard data for authenticated user', async () => {
    const app = createApp();
    const token = learnerToken('learner-1');

    // Seed some leaderboard data
    mockSortedSets.set('leaderboard:weekly', new Map([
      ['user-1', 100],
      ['user-2', 50],
    ]));

    const res = await request(app)
      .get('/api/v1/leaderboard/weekly')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.leaderboard).toBeDefined();
    expect(Array.isArray(res.body.data.leaderboard)).toBe(true);
    expect(res.body.data.cachedAt).toBeDefined();
  });

  it('returns 401 when not authenticated', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/leaderboard/weekly');
    expect(res.status).toBe(401);
  });

  it('returns leaderboard in descending order', async () => {
    const app = createApp();
    const token = learnerToken();

    mockSortedSets.set('leaderboard:weekly', new Map([
      ['user-low', 10],
      ['user-high', 500],
      ['user-mid', 250],
    ]));

    const res = await request(app)
      .get('/api/v1/leaderboard/weekly')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const entries = res.body.data.leaderboard;
    // First entry should have the highest XP
    expect(entries[0].weeklyXP).toBe(500);
    expect(entries[0].rank).toBe(1);
  });

  it('respects the limit query parameter', async () => {
    const app = createApp();
    const token = learnerToken();

    // Seed 10 entries
    const set = new Map<string, number>();
    for (let i = 1; i <= 10; i++) {
      set.set(`user-${i}`, i * 10);
    }
    mockSortedSets.set('leaderboard:weekly', set);

    const res = await request(app)
      .get('/api/v1/leaderboard/weekly?limit=3')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.leaderboard).toHaveLength(3);
  });
});

// ===========================================================================
// Property-based tests
// ===========================================================================

// ---------------------------------------------------------------------------
// Property 26: XP Award Amounts
// Validates: Requirements 7.1
// ---------------------------------------------------------------------------

/**
 * Property 26: XP Award Amounts
 *
 * For any XP-awarding action, the correct amount should be awarded:
 *   - Lesson completion → 10 XP
 *   - First-attempt assessment pass → 25 XP
 *   - Daily streak → 5 XP
 *   - Course completion → 100 XP
 *
 * **Validates: Requirements 7.1**
 */
describe('Property 26: XP Award Amounts', () => {
  it('awards the correct XP constant for each action type', async () => {
    // Define the expected XP amounts for each action type
    const actionXPMap = [
      { action: 'lesson_complete', amount: XP_LESSON_COMPLETE, expected: 10 },
      { action: 'assessment_first_pass', amount: XP_ASSESSMENT_FIRST_PASS, expected: 25 },
      { action: 'daily_streak', amount: XP_DAILY_STREAK, expected: 5 },
      { action: 'course_complete', amount: XP_COURSE_COMPLETE, expected: 100 },
    ];

    // Verify each constant has the correct value
    for (const { action, amount, expected } of actionXPMap) {
      expect(amount).toBe(expected);
    }
  });

  it('property: awardXP increments total by exactly the given amount', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a user ID and a positive XP amount (1–200)
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.integer({ min: 1, max: 200 }),
        async (userId, amount) => {
          // Reset state for each iteration
          mockXPRecords.clear();
          mockSortedSets.clear();
          createNotificationMock.mockClear();
          mockPrisma.xPRecord.findUnique.mockClear();
          mockPrisma.xPRecord.upsert.mockClear();
          mockPrisma.xPRecord.update.mockClear();

          // Seed a starting XP record
          const startingXP = 50;
          seedXPRecord(userId, startingXP, 1);

          // Award XP
          const record = await awardXP(userId, amount);

          // The total should be exactly startingXP + amount
          return record.total === startingXP + amount;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 27: Level-Up on XP Threshold Crossing
// Validates: Requirements 7.2
// ---------------------------------------------------------------------------

/**
 * Property 27: Level-Up on XP Threshold Crossing
 *
 * For any XP addition that causes the learner's total to cross a level
 * threshold, the learner's level should increment by exactly 1 and a
 * LEVEL_UP notification should be created.
 *
 * **Validates: Requirements 7.2**
 */
describe('Property 27: Level-Up on XP Threshold Crossing', () => {
  it('property: level increments by exactly 1 when XP crosses a threshold', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Pick a threshold index (0–8, so there's a next level)
        fc.integer({ min: 0, max: 8 }),
        async (thresholdIndex) => {
          // Reset state for each iteration
          mockXPRecords.clear();
          mockSortedSets.clear();
          mockNotifications.length = 0;
          createNotificationMock.mockClear();
          mockPrisma.xPRecord.findUnique.mockClear();
          mockPrisma.xPRecord.upsert.mockClear();
          mockPrisma.xPRecord.update.mockClear();

          const userId = `user-prop27-${thresholdIndex}`;
          const currentLevel = thresholdIndex + 1; // 1-based
          const nextThreshold = LEVEL_THRESHOLDS[thresholdIndex + 1]!;
          const currentThreshold = LEVEL_THRESHOLDS[thresholdIndex]!;

          // Place the user just 1 XP below the next threshold
          const startingXP = nextThreshold - 1;
          seedXPRecord(userId, startingXP, currentLevel);

          // Award 1 XP — this should cross the threshold
          await awardXP(userId, 1);

          // Verify the level in the XPRecord was updated
          const updatedRecord = mockXPRecords.get(userId);
          const newLevel = updatedRecord?.['level'] as number;

          // Level should have incremented by exactly 1
          const levelIncrementedByOne = newLevel === currentLevel + 1;

          // A LEVEL_UP notification should have been emitted
          const levelUpNotifs = mockNotifications.filter((n) => n['type'] === 'LEVEL_UP');
          const notificationEmitted = levelUpNotifs.length === 1;

          return levelIncrementedByOne && notificationEmitted;
        },
      ),
    );
  });

  it('property: no LEVEL_UP notification when XP does not cross a threshold', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Use a small XP amount that won't cross any threshold from 0
        fc.integer({ min: 1, max: 50 }),
        async (amount) => {
          // Reset state
          mockXPRecords.clear();
          mockSortedSets.clear();
          mockNotifications.length = 0;
          createNotificationMock.mockClear();
          mockPrisma.xPRecord.findUnique.mockClear();
          mockPrisma.xPRecord.upsert.mockClear();
          mockPrisma.xPRecord.update.mockClear();

          const userId = `user-no-levelup-${amount}`;
          // Start at 0 XP — awarding 1–50 XP won't reach level 2 (100 XP)
          seedXPRecord(userId, 0, 1);

          await awardXP(userId, amount);

          // No LEVEL_UP notification should be emitted (still level 1)
          const levelUpNotifs = mockNotifications.filter((n) => n['type'] === 'LEVEL_UP');
          return levelUpNotifs.length === 0;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 28: Leaderboard Ordering Invariant
// Validates: Requirements 7.3
// ---------------------------------------------------------------------------

/**
 * Property 28: Leaderboard Ordering Invariant
 *
 * For any leaderboard snapshot, entries should be sorted in strictly
 * descending order of weekly XP earned.
 *
 * **Validates: Requirements 7.3**
 */
describe('Property 28: Leaderboard Ordering Invariant', () => {
  it('property: leaderboard entries are always in strictly descending order', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate 2–20 users each with a distinct XP score (1–1000)
        fc.uniqueArray(
          fc.record({
            userId: fc.string({ minLength: 3, maxLength: 10 }),
            xp: fc.integer({ min: 1, max: 1000 }),
          }),
          { minLength: 2, maxLength: 20, selector: (e) => e.userId },
        ),
        async (users) => {
          // Reset state
          mockSortedSets.clear();

          // Seed the sorted set with the generated users
          const set = new Map<string, number>();
          for (const { userId, xp } of users) {
            set.set(userId, xp);
          }
          mockSortedSets.set('leaderboard:weekly', set);

          // Fetch the leaderboard
          const leaderboard = await getWeeklyLeaderboard(users.length);

          // Verify strictly descending order
          for (let i = 1; i < leaderboard.length; i++) {
            if (leaderboard[i]!.weeklyXP > leaderboard[i - 1]!.weeklyXP) {
              return false; // Not in descending order
            }
          }

          // Verify ranks are sequential starting from 1
          for (let i = 0; i < leaderboard.length; i++) {
            if (leaderboard[i]!.rank !== i + 1) {
              return false; // Rank is not sequential
            }
          }

          return true;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 29: Badge Idempotence
// Validates: Requirements 7.4
// ---------------------------------------------------------------------------

/**
 * Property 29: Badge Idempotence
 *
 * For any learner who meets badge criteria multiple times, the badge should
 * be awarded exactly once — duplicate badge records for the same user and
 * badge should not exist.
 *
 * **Validates: Requirements 7.4**
 */
describe('Property 29: Badge Idempotence', () => {
  it('property: badge is awarded exactly once regardless of how many times criteria are met', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a user ID, badge name, and number of award attempts (2–10)
        fc.string({ minLength: 3, maxLength: 15 }),
        fc.constantFrom('Course Complete', 'First Steps', 'Streak Master', 'Top Learner'),
        fc.integer({ min: 2, max: 10 }),
        async (userId, badgeName, attempts) => {
          // Reset state for each iteration
          mockBadges.clear();
          mockUserBadges.clear();
          mockNotifications.length = 0;
          createNotificationMock.mockClear();
          mockPrisma.badge.upsert.mockClear();
          mockPrisma.userBadge.findUnique.mockClear();
          mockPrisma.userBadge.upsert.mockClear();

          // Award the badge `attempts` times
          for (let i = 0; i < attempts; i++) {
            await awardBadge(userId, badgeName);
          }

          // Count UserBadge records for this user+badge combination
          const userBadgeCount = Array.from(mockUserBadges.values()).filter(
            (ub) => ub['userId'] === userId,
          ).length;

          // Badge should exist exactly once
          const badgeAwardedOnce = userBadgeCount === 1;

          // BADGE_AWARD notification should have been emitted exactly once
          const badgeNotifs = mockNotifications.filter(
            (n) => n['type'] === 'BADGE_AWARD' && n['userId'] === userId,
          );
          const notificationEmittedOnce = badgeNotifs.length === 1;

          return badgeAwardedOnce && notificationEmittedOnce;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 30: Streak Increment for Consecutive Days
// Validates: Requirements 7.5
// ---------------------------------------------------------------------------

/**
 * Property 30: Streak Increment for Consecutive Days
 *
 * For any learner who completes at least one lesson on each of N consecutive
 * calendar days, the streak value should equal N.
 *
 * We simulate N consecutive days by calling updateStreak() N times, each time
 * with the lastActivityDate set to the previous day.
 *
 * **Validates: Requirements 7.5**
 */
describe('Property 30: Streak Increment for Consecutive Days', () => {
  it('property: streak equals N after N consecutive days of activity', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate N consecutive days (2–10 days to keep tests fast)
        fc.integer({ min: 2, max: 10 }),
        async (n) => {
          // Reset state for each iteration
          mockXPRecords.clear();
          mockSortedSets.clear();
          mockNotifications.length = 0;
          createNotificationMock.mockClear();
          mockPrisma.xPRecord.findUnique.mockClear();
          mockPrisma.xPRecord.upsert.mockClear();
          mockPrisma.xPRecord.update.mockClear();

          const userId = `user-streak-${n}`;

          // Simulate N consecutive days by manually setting lastActivityDate
          // to the previous day before each updateStreak() call.
          //
          // Day 1: no prior record → streak becomes 1
          // Day 2: lastActivityDate = yesterday → streak becomes 2
          // ...
          // Day N: lastActivityDate = yesterday → streak becomes N

          for (let day = 1; day <= n; day++) {
            if (day === 1) {
              // First day — no prior record
              mockXPRecords.delete(userId);
            } else {
              // Subsequent days — set lastActivityDate to yesterday
              const yesterday = new Date();
              yesterday.setUTCDate(yesterday.getUTCDate() - 1);
              const existing = mockXPRecords.get(userId);
              if (existing) {
                mockXPRecords.set(userId, { ...existing, lastActivityDate: yesterday });
              }
            }

            await updateStreak(userId);
          }

          // After N consecutive days, streak should equal N
          const finalRecord = mockXPRecords.get(userId);
          const finalStreak = finalRecord?.['streak'] as number;

          return finalStreak === n;
        },
      ),
    );
  });

  it('property: streak resets to 1 after a gap of more than 1 day', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Gap of 2–7 days
        fc.integer({ min: 2, max: 7 }),
        // Previous streak of 1–20
        fc.integer({ min: 1, max: 20 }),
        async (gapDays, previousStreak) => {
          // Reset state
          mockXPRecords.clear();
          mockSortedSets.clear();
          mockNotifications.length = 0;
          createNotificationMock.mockClear();
          mockPrisma.xPRecord.findUnique.mockClear();
          mockPrisma.xPRecord.upsert.mockClear();
          mockPrisma.xPRecord.update.mockClear();

          const userId = `user-gap-${gapDays}-${previousStreak}`;

          // Seed a record with a gap of `gapDays` days
          const lastActivity = new Date();
          lastActivity.setUTCDate(lastActivity.getUTCDate() - gapDays);
          seedXPRecord(userId, 50, 1, previousStreak, lastActivity);

          // Call updateStreak — should reset streak to 1
          const record = await updateStreak(userId);

          // Streak should be 1 (today is day 1 of a new streak)
          return record.streak === 1;
        },
      ),
    );
  });
});
