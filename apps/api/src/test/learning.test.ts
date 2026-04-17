/**
 * Learning Experience Tests
 * ==========================
 * Unit tests and property-based tests for the Learning Service and routes.
 *
 * Covers:
 *   - GET  /api/v1/lessons/:id          (fetch lesson + progress, Req 5.1, 5.3)
 *   - POST /api/v1/lessons/:id/progress (save checkpoint, Req 5.6)
 *   - POST /api/v1/lessons/:id/complete (complete lesson, Req 5.2, 5.4)
 *   - GET  /api/v1/users/:id/profile    (profile dashboard, Req 5.5)
 *
 * Property-based tests (fast-check):
 *   - Property 18: Lesson Open Creates Progress Record (Req 5.1)
 *   - Property 19: Lesson Completion Triggers XP and Percentage Update (Req 5.2)
 *   - Property 20: Video Resume Round Trip (Req 5.3)
 *   - Property 21: Course Completion Awards Badge and Certificate (Req 5.4)
 *   - Property 22: Profile Dashboard Data Completeness (Req 5.5)
 *   - Property 23: Progress Checkpoint Preservation (Req 5.6)
 *
 * Mocking strategy:
 *   - Prisma is mocked with in-memory stores to avoid a real database
 *   - Redis is mocked to avoid a real Redis connection
 *   - Gamification service is mocked to isolate learning service logic
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';

// ---------------------------------------------------------------------------
// Hoist shared mock state so vi.mock factories can access it
// ---------------------------------------------------------------------------

const {
  mockStore,
  mockRedisClient,
  mockPrisma,
  mockUsers,
  mockCourses,
  mockLessons,
  mockEnrollments,
  mockLessonProgress,
  mockXPRecords,
  mockBadges,
  mockUserBadges,
  mockCertificates,
  awardXPMock,
  awardBadgeMock,
  updateStreakMock,
  invalidateRecommendationCacheMock,
} = vi.hoisted(() => {
  /** In-memory Redis store */
  const mockStore = new Map<string, { value: string; expiresAt?: number }>();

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
    expire: async (_key: string, _ttl: number) => 1,
    ttl: async (_key: string) => 55,
    quit: async () => undefined,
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
  };

  // ── In-memory data stores ──────────────────────────────────────────────────
  const mockUsers = new Map<string, Record<string, unknown>>();
  const mockCourses = new Map<string, Record<string, unknown>>();
  const mockLessons = new Map<string, Record<string, unknown>>();
  const mockEnrollments = new Map<string, Record<string, unknown>>();
  const mockLessonProgress = new Map<string, Record<string, unknown>>();
  const mockXPRecords = new Map<string, Record<string, unknown>>();
  const mockBadges = new Map<string, Record<string, unknown>>();
  const mockUserBadges = new Map<string, Record<string, unknown>>();
  const mockCertificates = new Map<string, Record<string, unknown>>();

  // Gamification stubs — tracked for assertion
  const awardXPMock = vi.fn(async (userId: string, amount: number) => {
    const existing = mockXPRecords.get(userId);
    if (existing) {
      const updated = { ...existing, total: (existing['total'] as number) + amount };
      mockXPRecords.set(userId, updated);
      return updated;
    }
    const record = { id: `xp-${userId}`, userId, total: amount, level: 1, streak: 0 };
    mockXPRecords.set(userId, record);
    return record;
  });

  const awardBadgeMock = vi.fn(async (userId: string, badgeName: string) => {
    const badgeId = `badge-${badgeName}`;
    if (!mockBadges.has(badgeId)) {
      mockBadges.set(badgeId, { id: badgeId, name: badgeName, description: badgeName, iconUrl: '' });
    }
    const key = `${userId}-${badgeId}`;
    if (!mockUserBadges.has(key)) {
      mockUserBadges.set(key, { id: `ub-${key}`, userId, badgeId, awardedAt: new Date() });
    }
    return { badge: mockBadges.get(badgeId), userBadge: mockUserBadges.get(key) };
  });

  // Stub for updateStreak — fire-and-forget in completeLesson, just needs to not throw
  const updateStreakMock = vi.fn(async (_userId: string) => ({
    id: 'xp-stub', userId: _userId, total: 0, level: 1, streak: 1,
  }));

  // Stub for invalidateRecommendationCache — fire-and-forget, just needs to not throw
  const invalidateRecommendationCacheMock = vi.fn(async (_userId: string) => undefined);

  let _idCounter = 0;
  const nextId = (prefix: string) => `${prefix}-${++_idCounter}`;

  // ── Mock Prisma client ─────────────────────────────────────────────────────
  const mockPrisma = {
    lesson: {
      findUnique: vi.fn(async ({ where, include }: { where: { id: string }; include?: Record<string, unknown> }) => {
        const lesson = mockLessons.get(where.id);
        if (!lesson) return null;
        if (include?.['course']) {
          const course = mockCourses.get(lesson['courseId'] as string);
          if (!course) return null;
          const courseLessons = Array.from(mockLessons.values())
            .filter((l) => l['courseId'] === lesson['courseId'])
            .map((l) => ({ id: l['id'] }));
          return { ...lesson, course: { ...course, lessons: courseLessons } };
        }
        return lesson;
      }),
    },
    enrollment: {
      findUnique: vi.fn(async ({ where }: { where: { learnerId_courseId?: { learnerId: string; courseId: string }; id?: string } }) => {
        if (where.learnerId_courseId) {
          const { learnerId, courseId } = where.learnerId_courseId;
          return Array.from(mockEnrollments.values()).find(
            (e) => e['learnerId'] === learnerId && e['courseId'] === courseId,
          ) ?? null;
        }
        if (where.id) {
          return mockEnrollments.get(where.id) ?? null;
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const enrollment = mockEnrollments.get(where.id);
        if (!enrollment) throw new Error('Enrollment not found');
        const updated = { ...enrollment, ...data };
        mockEnrollments.set(where.id, updated);
        return updated;
      }),
    },
    lessonProgress: {
      upsert: vi.fn(async ({ where, create, update }: {
        where: { learnerId_lessonId: { learnerId: string; lessonId: string } };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const key = `${where.learnerId_lessonId.learnerId}-${where.learnerId_lessonId.lessonId}`;
        const existing = mockLessonProgress.get(key);
        if (existing) {
          // Apply update — only update fields that are provided
          const updated = { ...existing };
          for (const [k, v] of Object.entries(update)) {
            if (v !== undefined) updated[k] = v;
          }
          mockLessonProgress.set(key, updated);
          return updated;
        }
        const record = { id: nextId('progress'), ...create };
        mockLessonProgress.set(key, record);
        return record;
      }),
      count: vi.fn(async ({ where }: { where: { learnerId: string; lessonId?: { in: string[] }; status?: string } }) => {
        return Array.from(mockLessonProgress.values()).filter((p) => {
          if (p['learnerId'] !== where.learnerId) return false;
          if (where.lessonId?.in && !where.lessonId.in.includes(p['lessonId'] as string)) return false;
          if (where.status && p['status'] !== where.status) return false;
          return true;
        }).length;
      }),
    },
    certificate: {
      upsert: vi.fn(async ({ where, create }: {
        where: { learnerId_courseId: { learnerId: string; courseId: string } };
        create: Record<string, unknown>;
      }) => {
        const key = `${where.learnerId_courseId.learnerId}-${where.learnerId_courseId.courseId}`;
        const existing = mockCertificates.get(key);
        if (existing) return existing;
        const cert = { id: nextId('cert'), ...create };
        mockCertificates.set(key, cert);
        return cert;
      }),
    },
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
        if (where.id) {
          const user = mockUsers.get(where.id);
          if (!user) return null;
          // Attach relations
          const userEnrollments = Array.from(mockEnrollments.values())
            .filter((e) => e['learnerId'] === where.id)
            .map((e) => {
              const course = mockCourses.get(e['courseId'] as string);
              const courseLessons = Array.from(mockLessons.values())
                .filter((l) => l['courseId'] === e['courseId'])
                .map((l) => ({ id: l['id'] }));
              return {
                ...e,
                course: { ...course, lessons: courseLessons },
              };
            });
          const xpRecord = mockXPRecords.get(where.id as string) ?? null;
          const userBadgesList = Array.from(mockUserBadges.values())
            .filter((ub) => ub['userId'] === where.id)
            .map((ub) => ({
              ...ub,
              badge: mockBadges.get(ub['badgeId'] as string) ?? { id: ub['badgeId'], name: 'Unknown', description: '', iconUrl: '' },
            }));
          return { ...user, enrollments: userEnrollments, xpRecord, badges: userBadgesList };
        }
        if (where.email) {
          return Array.from(mockUsers.values()).find((u) => u['email'] === where.email) ?? null;
        }
        return null;
      }),
    },
    failedLogin: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async ({ where, create }: { where: { userId: string }; create: Record<string, unknown> }) => ({
        userId: where.userId,
        count: create['count'],
        lockedUntil: null,
        updatedAt: new Date(),
      })),
      update: vi.fn(async () => ({ userId: '', count: 0, lockedUntil: null, updatedAt: new Date() })),
    },
    xPRecord: {
      upsert: vi.fn(async ({ where, create, update }: {
        where: { userId: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const existing = mockXPRecords.get(where.userId);
        if (existing) {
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
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };

  return {
    mockStore,
    mockRedisClient,
    mockPrisma,
    mockUsers,
    mockCourses,
    mockLessons,
    mockEnrollments,
    mockLessonProgress,
    mockXPRecords,
    mockBadges,
    mockUserBadges,
    mockCertificates,
    awardXPMock,
    awardBadgeMock,
    updateStreakMock,
    invalidateRecommendationCacheMock,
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

// Mock the gamification service to isolate learning service logic
vi.mock('../services/gamification.service.js', () => ({
  awardXP: awardXPMock,
  awardBadge: awardBadgeMock,
  updateStreak: updateStreakMock,
}));

// Mock the AI service to isolate learning service logic
vi.mock('../services/ai.service.js', () => ({
  invalidateRecommendationCache: invalidateRecommendationCacheMock,
  // Stub other exports used by the lessons router so they don't throw
  generateQuiz: vi.fn(async () => ({ lessonId: '', lessonTitle: '', questions: [] })),
  submitQuiz: vi.fn(async () => ({ scorePercent: 0, correctAnswers: 0, totalQuestions: 0, passed: false, isStruggling: false, supplementaryLessons: [] })),
  ContentModerationError: class ContentModerationError extends Error {
    flaggedCategories: string[];
    constructor(cats: string[]) { super('flagged'); this.name = 'ContentModerationError'; this.flaggedCategories = cats; }
  },
  AILessonNotFoundError: class AILessonNotFoundError extends Error {
    constructor(id: string) { super(`Lesson not found: ${id}`); this.name = 'AILessonNotFoundError'; }
  },
}));

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are set up
// ---------------------------------------------------------------------------

import { createApp } from '../app.js';
import {
  getLesson,
  saveProgress,
  completeLesson,
  getUserProfile,
  LessonNotFoundError,
  NotEnrolledError,
  UserNotFoundError,
} from '../services/learning.service.js';
import { signAccessToken } from '../services/auth.service.js';
import { XP_LESSON_COMPLETE, XP_COURSE_COMPLETE } from '@elearning/shared';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Creates a fresh Express app for each test */
function getApp() {
  return createApp();
}

/** Generates a valid JWT for a learner user */
function learnerToken(userId = 'learner-1') {
  return signAccessToken(userId, 'LEARNER', 'learner@test.com');
}

/** Generates a valid JWT for an instructor user */
function instructorToken(userId = 'instructor-1') {
  return signAccessToken(userId, 'INSTRUCTOR', 'instructor@test.com');
}

// ---------------------------------------------------------------------------
// Seed helpers — populate in-memory stores for tests
// ---------------------------------------------------------------------------

/** Creates a course in the mock store */
function seedCourse(id: string, instructorId = 'instructor-1') {
  const course = {
    id,
    instructorId,
    title: `Course ${id}`,
    description: 'Test course',
    category: 'Test',
    difficulty: 'BEGINNER',
    certificatePrice: null,
    language: 'en',
    tags: [],
    published: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  mockCourses.set(id, course);
  return course;
}

/** Creates a lesson in the mock store */
function seedLesson(id: string, courseId: string, order = 1) {
  const lesson = {
    id,
    courseId,
    title: `Lesson ${id}`,
    contentType: 'VIDEO',
    contentUrl: `https://storage.example.com/lessons/${id}.mp4`,
    textContent: null,
    order,
    createdAt: new Date(),
  };
  mockLessons.set(id, lesson);
  return lesson;
}

/** Creates an enrollment in the mock store */
function seedEnrollment(id: string, learnerId: string, courseId: string) {
  const enrollment = {
    id,
    learnerId,
    courseId,
    enrolledAt: new Date(),
    completedAt: null,
  };
  mockEnrollments.set(id, enrollment);
  return enrollment;
}

/** Creates a user in the mock store */
function seedUser(id: string, email = `${id}@test.com`) {
  const user = {
    id,
    email,
    passwordHash: '$2b$04$testhashedpassword',
    role: 'LEARNER',
    displayName: `User ${id}`,
    avatarUrl: null,
    bio: null,
    oauthProvider: null,
    oauthId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  mockUsers.set(id, user);
  return user;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Clear all in-memory state before each test
  mockStore.clear();
  mockUsers.clear();
  mockCourses.clear();
  mockLessons.clear();
  mockEnrollments.clear();
  mockLessonProgress.clear();
  mockXPRecords.clear();
  mockBadges.clear();
  mockUserBadges.clear();
  mockCertificates.clear();

  // Clear call history on all mocks
  awardXPMock.mockClear();
  awardBadgeMock.mockClear();
  updateStreakMock.mockClear();
  invalidateRecommendationCacheMock.mockClear();
  mockPrisma.lesson.findUnique.mockClear();
  mockPrisma.enrollment.findUnique.mockClear();
  mockPrisma.enrollment.update.mockClear();
  mockPrisma.lessonProgress.upsert.mockClear();
  mockPrisma.lessonProgress.count.mockClear();
  mockPrisma.certificate.upsert.mockClear();
  mockPrisma.user.findUnique.mockClear();
});

// ===========================================================================
// Unit tests — getLesson service
// ===========================================================================

describe('Learning Service — getLesson', () => {
  it('returns lesson content and creates IN_PROGRESS progress record on first open', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act
    const { lesson, progress } = await getLesson('lesson-1', 'learner-1');

    // Assert
    expect(lesson.id).toBe('lesson-1');
    expect(lesson.courseId).toBe('course-1');
    expect(progress.status).toBe('IN_PROGRESS');
    expect(progress.learnerId).toBe('learner-1');
    expect(progress.lessonId).toBe('lesson-1');
  });

  it('throws LessonNotFoundError for a non-existent lesson', async () => {
    await expect(getLesson('non-existent', 'learner-1')).rejects.toThrow(LessonNotFoundError);
  });

  it('throws NotEnrolledError when learner is not enrolled in the course', async () => {
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    // No enrollment created

    await expect(getLesson('lesson-1', 'learner-1')).rejects.toThrow(NotEnrolledError);
  });

  it('returns existing playbackPosition when lesson was previously watched', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Seed an existing progress record with a playback position
    const progressKey = 'learner-1-lesson-1';
    mockLessonProgress.set(progressKey, {
      id: 'progress-1',
      learnerId: 'learner-1',
      lessonId: 'lesson-1',
      status: 'IN_PROGRESS',
      playbackPosition: 120, // 2 minutes in
      startedAt: new Date(),
      completedAt: null,
      lastCheckpoint: new Date(),
    });

    // Act
    const { progress } = await getLesson('lesson-1', 'learner-1');

    // Assert — playbackPosition is preserved (Req 5.3)
    expect(progress.playbackPosition).toBe(120);
  });
});

// ===========================================================================
// Unit tests — saveProgress service
// ===========================================================================

describe('Learning Service — saveProgress', () => {
  it('saves playbackPosition and updates lastCheckpoint', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act
    const progress = await saveProgress('lesson-1', 'learner-1', 180);

    // Assert
    expect(progress.playbackPosition).toBe(180);
    expect(progress.lastCheckpoint).toBeDefined();
  });

  it('creates a new progress record if none exists', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act — no prior progress record
    const progress = await saveProgress('lesson-1', 'learner-1', 60);

    // Assert
    expect(progress.status).toBe('IN_PROGRESS');
    expect(progress.playbackPosition).toBe(60);
  });

  it('throws LessonNotFoundError for a non-existent lesson', async () => {
    await expect(saveProgress('non-existent', 'learner-1', 60)).rejects.toThrow(LessonNotFoundError);
  });

  it('throws NotEnrolledError when learner is not enrolled', async () => {
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    // No enrollment

    await expect(saveProgress('lesson-1', 'learner-1', 60)).rejects.toThrow(NotEnrolledError);
  });

  it('saves progress without playbackPosition for text lessons', async () => {
    // Arrange
    seedCourse('course-1');
    const lesson = seedLesson('lesson-text', 'course-1');
    // Override to TEXT type
    mockLessons.set('lesson-text', { ...lesson, contentType: 'TEXT', contentUrl: null });
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act — no playbackPosition for text lesson
    const progress = await saveProgress('lesson-text', 'learner-1', undefined);

    // Assert — playbackPosition is null/undefined when not provided (text lessons have no position)
    expect(progress.status).toBe('IN_PROGRESS');
    expect(progress.playbackPosition == null).toBe(true); // null or undefined — both are acceptable
  });
});

// ===========================================================================
// Unit tests — completeLesson service
// ===========================================================================

describe('Learning Service — completeLesson', () => {
  it('marks lesson as COMPLETED and awards 10 XP', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act
    const result = await completeLesson('lesson-1', 'learner-1');

    // Assert
    expect(result.progress.status).toBe('COMPLETED');
    expect(result.progress.completedAt).toBeDefined();
    // XP_LESSON_COMPLETE (10) should be awarded (Req 7.1)
    expect(awardXPMock).toHaveBeenCalledWith('learner-1', XP_LESSON_COMPLETE);
  });

  it('updates course completion percentage after completing a lesson', async () => {
    // Arrange — course with 2 lessons
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1', 1);
    seedLesson('lesson-2', 'course-1', 2);
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act — complete lesson 1 (1 of 2 = 50%)
    const result = await completeLesson('lesson-1', 'learner-1');

    // Assert
    expect(result.completionPercent).toBe(50);
    expect(result.courseCompleted).toBe(false);
  });

  it('triggers course completion when all lessons are done', async () => {
    // Arrange — course with 1 lesson
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1', 1);
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act — complete the only lesson
    const result = await completeLesson('lesson-1', 'learner-1');

    // Assert
    expect(result.completionPercent).toBe(100);
    expect(result.courseCompleted).toBe(true);
    // Badge should be awarded (Req 5.4)
    expect(awardBadgeMock).toHaveBeenCalledWith('learner-1', 'Course Complete');
    // Course completion XP should be awarded (Req 7.1)
    expect(awardXPMock).toHaveBeenCalledWith('learner-1', XP_COURSE_COMPLETE);
    // Free unverified certificate should be generated (Req 5.4)
    expect(result.certificate).not.toBeNull();
    expect(result.certificate!.verified).toBe(false);
  });

  it('generates a free unverified certificate on course completion', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1', 1);
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act
    const result = await completeLesson('lesson-1', 'learner-1');

    // Assert — certificate is free and unverified (Req 5.4)
    expect(result.certificate).not.toBeNull();
    expect(result.certificate!.verified).toBe(false);
    expect(result.certificate!.learnerId).toBe('learner-1');
    expect(result.certificate!.courseId).toBe('course-1');
  });

  it('does not re-trigger course completion if enrollment already has completedAt', async () => {
    // Arrange — enrollment already marked complete
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1', 1);
    const enrollment = seedEnrollment('enroll-1', 'learner-1', 'course-1');
    // Mark enrollment as already completed
    mockEnrollments.set('enroll-1', { ...enrollment, completedAt: new Date() });

    // Act
    const result = await completeLesson('lesson-1', 'learner-1');

    // Assert — badge and course XP should NOT be awarded again
    expect(awardBadgeMock).not.toHaveBeenCalled();
    expect(awardXPMock).toHaveBeenCalledTimes(1); // Only lesson XP
    expect(awardXPMock).toHaveBeenCalledWith('learner-1', XP_LESSON_COMPLETE);
  });

  it('throws LessonNotFoundError for a non-existent lesson', async () => {
    await expect(completeLesson('non-existent', 'learner-1')).rejects.toThrow(LessonNotFoundError);
  });

  it('throws NotEnrolledError when learner is not enrolled', async () => {
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');

    await expect(completeLesson('lesson-1', 'learner-1')).rejects.toThrow(NotEnrolledError);
  });
});

// ===========================================================================
// Unit tests — getUserProfile service
// ===========================================================================

describe('Learning Service — getUserProfile', () => {
  it('returns profile with zero XP and empty badges for a new user', async () => {
    // Arrange
    seedUser('learner-1');

    // Act
    const profile = await getUserProfile('learner-1');

    // Assert — all dashboard fields present (Req 5.5)
    expect(profile.id).toBe('learner-1');
    expect(profile.totalXP).toBe(0);
    expect(profile.streak).toBe(0);
    expect(profile.badges).toEqual([]);
    expect(profile.completionPercent).toBe(0);
  });

  it('returns correct XP and streak from XPRecord', async () => {
    // Arrange
    seedUser('learner-1');
    mockXPRecords.set('learner-1', {
      id: 'xp-1',
      userId: 'learner-1',
      total: 50,
      level: 2,
      streak: 5,
    });

    // Act
    const profile = await getUserProfile('learner-1');

    // Assert
    expect(profile.totalXP).toBe(50);
    expect(profile.streak).toBe(5);
    expect(profile.level).toBe(2);
  });

  it('returns earned badges in the profile', async () => {
    // Arrange
    seedUser('learner-1');
    const badgeId = 'badge-course-complete';
    mockBadges.set(badgeId, {
      id: badgeId,
      name: 'Course Complete',
      description: 'Completed a course',
      iconUrl: 'https://example.com/badge.png',
    });
    mockUserBadges.set(`learner-1-${badgeId}`, {
      id: 'ub-1',
      userId: 'learner-1',
      badgeId,
      awardedAt: new Date(),
    });

    // Act
    const profile = await getUserProfile('learner-1');

    // Assert
    expect(profile.badges).toHaveLength(1);
    expect(profile.badges[0]!.name).toBe('Course Complete');
  });

  it('throws UserNotFoundError for a non-existent user', async () => {
    await expect(getUserProfile('non-existent')).rejects.toThrow(UserNotFoundError);
  });

  it('returns completion percent based on enrolled courses', async () => {
    // Arrange — user enrolled in a course with 2 lessons, 1 completed
    seedUser('learner-1');
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1', 1);
    seedLesson('lesson-2', 'course-1', 2);
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Mark lesson-1 as completed
    mockLessonProgress.set('learner-1-lesson-1', {
      id: 'progress-1',
      learnerId: 'learner-1',
      lessonId: 'lesson-1',
      status: 'COMPLETED',
      playbackPosition: null,
      startedAt: new Date(),
      completedAt: new Date(),
      lastCheckpoint: new Date(),
    });

    // Act
    const profile = await getUserProfile('learner-1');

    // Assert — 1 of 2 lessons = 50%
    expect(profile.completionPercent).toBe(50);
  });
});

// ===========================================================================
// HTTP layer tests — GET /api/v1/lessons/:id
// ===========================================================================

describe('GET /api/v1/lessons/:id', () => {
  it('returns 200 with lesson content and progress for enrolled learner', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    const res = await request(app)
      .get('/api/v1/lessons/lesson-1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.lesson.id).toBe('lesson-1');
    expect(res.body.data.progress.status).toBe('IN_PROGRESS');
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/lessons/lesson-1');
    expect(res.status).toBe(401);
  });

  it('returns 404 for a non-existent lesson', async () => {
    const app = getApp();
    const token = learnerToken();

    const res = await request(app)
      .get('/api/v1/lessons/non-existent')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it('returns 403 when learner is not enrolled in the course', async () => {
    const app = getApp();
    const token = learnerToken('learner-2');

    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    // No enrollment for learner-2

    const res = await request(app)
      .get('/api/v1/lessons/lesson-1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
  });
});

// ===========================================================================
// HTTP layer tests — POST /api/v1/lessons/:id/progress
// ===========================================================================

describe('POST /api/v1/lessons/:id/progress', () => {
  it('returns 200 and saves playbackPosition', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ playbackPosition: 90 });

    expect(res.status).toBe(200);
    expect(res.body.data.progress.playbackPosition).toBe(90);
  });

  it('returns 200 without playbackPosition (text lesson)', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedCourse('course-1');
    seedLesson('lesson-text', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    const res = await request(app)
      .post('/api/v1/lessons/lesson-text/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(200);
  });

  it('returns 422 for negative playbackPosition', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ playbackPosition: -5 });

    expect(res.status).toBe(422);
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/progress')
      .send({ playbackPosition: 60 });
    expect(res.status).toBe(401);
  });
});

// ===========================================================================
// HTTP layer tests — POST /api/v1/lessons/:id/complete
// ===========================================================================

describe('POST /api/v1/lessons/:id/complete', () => {
  it('returns 200 with COMPLETED status and XP awarded', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/complete')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.progress.status).toBe('COMPLETED');
    expect(res.body.data.completionPercent).toBeDefined();
  });

  it('returns courseCompleted=true and certificate when all lessons done', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1', 1);
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/complete')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.courseCompleted).toBe(true);
    expect(res.body.data.certificate).not.toBeNull();
    expect(res.body.data.certificate.verified).toBe(false);
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app).post('/api/v1/lessons/lesson-1/complete');
    expect(res.status).toBe(401);
  });

  it('returns 404 for a non-existent lesson', async () => {
    const app = getApp();
    const token = learnerToken();

    const res = await request(app)
      .post('/api/v1/lessons/non-existent/complete')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

// ===========================================================================
// HTTP layer tests — GET /api/v1/users/:id/profile
// ===========================================================================

describe('GET /api/v1/users/:id/profile', () => {
  it('returns 200 with profile dashboard data', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedUser('learner-1');

    const res = await request(app)
      .get('/api/v1/users/learner-1/profile')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    // All required dashboard fields must be present (Req 5.5)
    expect(res.body.data.profile.completionPercent).toBeDefined();
    expect(res.body.data.profile.totalXP).toBeDefined();
    expect(res.body.data.profile.streak).toBeDefined();
    expect(res.body.data.profile.badges).toBeDefined();
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/users/learner-1/profile');
    expect(res.status).toBe(401);
  });

  it('returns 404 for a non-existent user', async () => {
    const app = getApp();
    const token = learnerToken();

    const res = await request(app)
      .get('/api/v1/users/non-existent/profile')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it('allows any authenticated user to view another user profile', async () => {
    const app = getApp();
    // learner-2 viewing learner-1's profile
    const token = learnerToken('learner-2');

    seedUser('learner-1');

    const res = await request(app)
      .get('/api/v1/users/learner-1/profile')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.profile.id).toBe('learner-1');
  });
});

// ===========================================================================
// Property-based tests
// ===========================================================================

// ---------------------------------------------------------------------------
// Property 18: Lesson Open Creates Progress Record (Req 5.1)
// ---------------------------------------------------------------------------

/**
 * Property 18: Lesson Open Creates Progress Record
 *
 * For any learner opening any lesson, a LessonProgress record with status
 * IN_PROGRESS and a start timestamp should be created or updated.
 *
 * **Validates: Requirements 5.1**
 */
describe('Property 18: Lesson Open Creates Progress Record', () => {
  it('opening a lesson always creates/updates a LessonProgress with IN_PROGRESS status', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate unique learner and lesson IDs
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        async (learnerSuffix, lessonSuffix) => {
          // Reset state for each iteration
          mockLessonProgress.clear();
          mockLessons.clear();
          mockCourses.clear();
          mockEnrollments.clear();

          const learnerId = `learner-${learnerSuffix}`;
          const lessonId = `lesson-${lessonSuffix}`;
          const courseId = `course-${lessonSuffix}`;
          const enrollmentId = `enroll-${learnerSuffix}-${lessonSuffix}`;

          // Seed the required data
          seedCourse(courseId);
          seedLesson(lessonId, courseId);
          seedEnrollment(enrollmentId, learnerId, courseId);

          // Act — open the lesson
          const { progress } = await getLesson(lessonId, learnerId);

          // Property: progress record must exist with IN_PROGRESS status (Req 5.1)
          expect(progress).toBeDefined();
          expect(progress.status).toBe('IN_PROGRESS');
          expect(progress.learnerId).toBe(learnerId);
          expect(progress.lessonId).toBe(lessonId);
          expect(progress.startedAt).toBeDefined();
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 19: Lesson Completion Triggers XP and Percentage Update (Req 5.2)
// ---------------------------------------------------------------------------

/**
 * Property 19: Lesson Completion Triggers XP and Percentage Update
 *
 * For any learner completing a lesson, the lesson status should be COMPLETED,
 * the course completion percentage should increase, and the learner's XP total
 * should increase by 10.
 *
 * **Validates: Requirements 5.2**
 */
describe('Property 19: Lesson Completion Triggers XP and Percentage Update', () => {
  it('completing a lesson always sets COMPLETED, increases completion %, and awards 10 XP', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        async (learnerSuffix, lessonSuffix) => {
          // Reset state for each iteration
          mockLessonProgress.clear();
          mockLessons.clear();
          mockCourses.clear();
          mockEnrollments.clear();
          mockXPRecords.clear();
          awardXPMock.mockClear();
          updateStreakMock.mockClear();
          invalidateRecommendationCacheMock.mockClear();

          const learnerId = `learner-${learnerSuffix}`;
          const lessonId = `lesson-${lessonSuffix}`;
          const courseId = `course-${lessonSuffix}`;
          const enrollmentId = `enroll-${learnerSuffix}-${lessonSuffix}`;

          seedCourse(courseId);
          seedLesson(lessonId, courseId);
          seedEnrollment(enrollmentId, learnerId, courseId);

          // Act — complete the lesson
          const result = await completeLesson(lessonId, learnerId);

          // Property: status must be COMPLETED (Req 5.2)
          expect(result.progress.status).toBe('COMPLETED');
          expect(result.progress.completedAt).toBeDefined();

          // Property: completion % must be > 0 (Req 5.2)
          expect(result.completionPercent).toBeGreaterThan(0);

          // Property: XP_LESSON_COMPLETE (10) must be awarded (Req 5.2, 7.1)
          expect(awardXPMock).toHaveBeenCalledWith(learnerId, XP_LESSON_COMPLETE);
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 20: Video Resume Round Trip (Req 5.3)
// ---------------------------------------------------------------------------

/**
 * Property 20: Video Resume Round Trip
 *
 * For any lesson with a saved playback position, reopening the lesson should
 * return the last recorded playback position.
 *
 * **Validates: Requirements 5.3**
 */
describe('Property 20: Video Resume Round Trip', () => {
  it('saved playbackPosition is returned when lesson is reopened', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a valid playback position (0 to 7200 seconds = 2 hours)
        fc.integer({ min: 0, max: 7200 }),
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        async (playbackPosition, suffix) => {
          // Reset state for each iteration
          mockLessonProgress.clear();
          mockLessons.clear();
          mockCourses.clear();
          mockEnrollments.clear();

          const learnerId = `learner-${suffix}`;
          const lessonId = `lesson-${suffix}`;
          const courseId = `course-${suffix}`;
          const enrollmentId = `enroll-${suffix}`;

          seedCourse(courseId);
          seedLesson(lessonId, courseId);
          seedEnrollment(enrollmentId, learnerId, courseId);

          // Step 1: Save the playback position
          await saveProgress(lessonId, learnerId, playbackPosition);

          // Step 2: Reopen the lesson
          const { progress } = await getLesson(lessonId, learnerId);

          // Property: the returned playbackPosition must match what was saved (Req 5.3)
          expect(progress.playbackPosition).toBe(playbackPosition);
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 21: Course Completion Awards Badge and Certificate (Req 5.4)
// ---------------------------------------------------------------------------

/**
 * Property 21: Course Completion Awards Badge and Certificate
 *
 * For any learner who completes all lessons in a course, the course should be
 * marked complete, a completion badge should be awarded, and a certificate
 * record should be generated.
 *
 * **Validates: Requirements 5.4**
 */
describe('Property 21: Course Completion Awards Badge and Certificate', () => {
  it('completing all lessons marks enrollment complete and creates Certificate', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        async (suffix) => {
          // Reset state for each iteration
          mockLessonProgress.clear();
          mockLessons.clear();
          mockCourses.clear();
          mockEnrollments.clear();
          mockCertificates.clear();
          mockXPRecords.clear();
          awardXPMock.mockClear();
          awardBadgeMock.mockClear();
          updateStreakMock.mockClear();
          invalidateRecommendationCacheMock.mockClear();

          const learnerId = `learner-${suffix}`;
          const lessonId = `lesson-${suffix}`;
          const courseId = `course-${suffix}`;
          const enrollmentId = `enroll-${suffix}`;

          // Seed a course with exactly 1 lesson (so completing it = 100%)
          seedCourse(courseId);
          seedLesson(lessonId, courseId, 1);
          seedEnrollment(enrollmentId, learnerId, courseId);

          // Act — complete the only lesson
          const result = await completeLesson(lessonId, learnerId);

          // Property: course must be marked complete (Req 5.4)
          expect(result.courseCompleted).toBe(true);
          expect(result.completionPercent).toBe(100);

          // Property: completion badge must be awarded (Req 5.4)
          expect(awardBadgeMock).toHaveBeenCalledWith(learnerId, 'Course Complete');

          // Property: free unverified certificate must be generated (Req 5.4)
          expect(result.certificate).not.toBeNull();
          expect(result.certificate!.verified).toBe(false);
          expect(result.certificate!.learnerId).toBe(learnerId);
          expect(result.certificate!.courseId).toBe(courseId);

          // Property: course completion XP must be awarded (Req 7.1)
          expect(awardXPMock).toHaveBeenCalledWith(learnerId, XP_COURSE_COMPLETE);
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 22: Profile Dashboard Data Completeness (Req 5.5)
// ---------------------------------------------------------------------------

/**
 * Property 22: Profile Dashboard Data Completeness
 *
 * For any learner, the profile endpoint should return completion percentage,
 * total XP, active streak, and earned badges — none of these fields should
 * be absent.
 *
 * **Validates: Requirements 5.5**
 */
describe('Property 22: Profile Dashboard Data Completeness', () => {
  it('profile endpoint always returns all required dashboard fields', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        async (suffix) => {
          // Reset state for each iteration
          mockUsers.clear();
          mockEnrollments.clear();
          mockLessons.clear();
          mockCourses.clear();
          mockLessonProgress.clear();
          mockXPRecords.clear();
          mockBadges.clear();
          mockUserBadges.clear();

          const userId = `user-${suffix}`;
          seedUser(userId);

          // Act — fetch the profile
          const profile = await getUserProfile(userId);

          // Property: all required fields must be present and not undefined (Req 5.5)
          expect(profile.completionPercent).toBeDefined();
          expect(typeof profile.completionPercent).toBe('number');

          expect(profile.totalXP).toBeDefined();
          expect(typeof profile.totalXP).toBe('number');

          expect(profile.streak).toBeDefined();
          expect(typeof profile.streak).toBe('number');

          expect(profile.badges).toBeDefined();
          expect(Array.isArray(profile.badges)).toBe(true);

          // Completion % must be in valid range [0, 100]
          expect(profile.completionPercent).toBeGreaterThanOrEqual(0);
          expect(profile.completionPercent).toBeLessThanOrEqual(100);

          // XP and streak must be non-negative
          expect(profile.totalXP).toBeGreaterThanOrEqual(0);
          expect(profile.streak).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 23: Progress Checkpoint Preservation (Req 5.6)
// ---------------------------------------------------------------------------

/**
 * Property 23: Progress Checkpoint Preservation
 *
 * For any lesson progress record with a saved checkpoint, simulating a session
 * interruption and re-fetching the progress should return the same checkpoint data.
 *
 * **Validates: Requirements 5.6**
 */
describe('Property 23: Progress Checkpoint Preservation', () => {
  it('saved checkpoint is preserved after session interruption (re-fetch)', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a valid playback position
        fc.integer({ min: 0, max: 7200 }),
        fc.string({ minLength: 3, maxLength: 10, unit: 'grapheme-ascii' }),
        async (playbackPosition, suffix) => {
          // Reset state for each iteration
          mockLessonProgress.clear();
          mockLessons.clear();
          mockCourses.clear();
          mockEnrollments.clear();

          const learnerId = `learner-${suffix}`;
          const lessonId = `lesson-${suffix}`;
          const courseId = `course-${suffix}`;
          const enrollmentId = `enroll-${suffix}`;

          seedCourse(courseId);
          seedLesson(lessonId, courseId);
          seedEnrollment(enrollmentId, learnerId, courseId);

          // Step 1: Save a progress checkpoint (simulates auto-save every 30s)
          const savedProgress = await saveProgress(lessonId, learnerId, playbackPosition);

          // Step 2: Simulate session interruption by clearing nothing
          // (the in-memory store persists the checkpoint)

          // Step 3: Re-fetch the lesson (simulates learner reopening after interruption)
          const { progress: refetchedProgress } = await getLesson(lessonId, learnerId);

          // Property: playbackPosition must be preserved (Req 5.6)
          expect(refetchedProgress.playbackPosition).toBe(savedProgress.playbackPosition);

          // Property: lastCheckpoint must be set (Req 5.6)
          expect(refetchedProgress.lastCheckpoint).toBeDefined();
        },
      ),
    );
  });
});
