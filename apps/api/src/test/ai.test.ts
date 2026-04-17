/**
 * AI Engine Tests
 * ===============
 * Unit tests and property-based tests for the AI Service and routes.
 *
 * Covers:
 *   - GET  /api/v1/ai/recommendations     (Req 6.2)
 *   - POST /api/v1/ai/content-assist      (Req 6.5)
 *   - GET  /api/v1/lessons/:id/quiz       (Req 6.4)
 *   - POST /api/v1/lessons/:id/quiz/submit (Req 6.3)
 *   - moderateContent()                   (Req 6.6)
 *   - submitQuiz() struggle detection     (Req 6.3)
 *   - invalidateRecommendationCache()     (Req 6.1)
 *
 * Property-based tests (fast-check):
 *   - Property 24: Recommendation List Size Invariant (Req 6.2)
 *   - Property 25: AI Content Moderation Pipeline (Req 6.6)
 *
 * Mocking strategy:
 *   - OpenAI SDK is mocked to avoid real API calls
 *   - Prisma is mocked with in-memory stores
 *   - Redis is mocked with an in-memory store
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
  mockXPRecords,
  mockOpenAI,
  mockModerationFlagged,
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
    quit: async () => undefined,
  };

  const mockRedisClient = {
    isReady: true,
    set: vi.fn(redisImpl.set),
    get: vi.fn(redisImpl.get),
    del: vi.fn(redisImpl.del),
    quit: vi.fn(redisImpl.quit),
  };

  // ── In-memory data stores ──────────────────────────────────────────────────
  const mockUsers = new Map<string, Record<string, unknown>>();
  const mockCourses = new Map<string, Record<string, unknown>>();
  const mockLessons = new Map<string, Record<string, unknown>>();
  const mockEnrollments = new Map<string, Record<string, unknown>>();
  const mockXPRecords = new Map<string, Record<string, unknown>>();

  /**
   * Controls whether the mock moderation endpoint flags content.
   * Set to true in tests that verify moderation rejection.
   */
  const mockModerationFlagged = { value: false };

  /**
   * Mock OpenAI client.
   * - chat.completions.create returns a configurable response
   * - moderations.create returns flagged/safe based on mockModerationFlagged
   */
  const mockOpenAI = {
    chat: {
      completions: {
        create: vi.fn(async () => ({
          choices: [
            {
              message: {
                // Default: return a valid JSON array of course IDs for recommendations
                content: '["course-1", "course-2", "course-3"]',
              },
            },
          ],
        })),
      },
    },
    moderations: {
      create: vi.fn(async () => ({
        results: [
          {
            flagged: mockModerationFlagged.value,
            categories: {
              hate: mockModerationFlagged.value,
              'hate/threatening': false,
              harassment: false,
              'harassment/threatening': false,
              'self-harm': false,
              'self-harm/intent': false,
              'self-harm/instructions': false,
              sexual: false,
              'sexual/minors': false,
              violence: false,
              'violence/graphic': false,
            },
          },
        ],
      })),
    },
  };

  // ── Mock Prisma client ─────────────────────────────────────────────────────
  const mockPrisma = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string } }) => {
        if (where.id) {
          const user = mockUsers.get(where.id);
          if (!user) return null;
          // Attach enrollments and xpRecord
          const enrollments = Array.from(mockEnrollments.values())
            .filter((e) => e['learnerId'] === where.id)
            .map((e) => {
              const course = mockCourses.get(e['courseId'] as string);
              return {
                ...e,
                course: {
                  ...course,
                  lessons: Array.from(mockLessons.values())
                    .filter((l) => l['courseId'] === e['courseId'])
                    .map((l) => ({ id: l['id'] })),
                },
              };
            });
          const xpRecord = mockXPRecords.get(where.id) ?? null;
          return { ...user, enrollments, xpRecord };
        }
        return null;
      }),
    },
    course: {
      findMany: vi.fn(async ({ where }: { where?: { published?: boolean; id?: { notIn?: string[] } } }) => {
        return Array.from(mockCourses.values()).filter((c) => {
          if (where?.published !== undefined && c['published'] !== where.published) return false;
          if (where?.id?.notIn && where.id.notIn.includes(c['id'] as string)) return false;
          return true;
        });
      }),
    },
    lesson: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const lesson = mockLessons.get(where.id);
        if (!lesson) return null;
        const course = mockCourses.get(lesson['courseId'] as string);
        if (!course) return null;
        const courseLessons = Array.from(mockLessons.values())
          .filter((l) => l['courseId'] === lesson['courseId'])
          .map((l) => ({ id: l['id'], title: l['title'], contentType: l['contentType'], order: l['order'] }));
        return { ...lesson, course: { ...course, lessons: courseLessons } };
      }),
    },
    xPRecord: {
      findUnique: vi.fn(async ({ where }: { where: { userId: string } }) => {
        return mockXPRecords.get(where.userId) ?? null;
      }),
    },
    enrollment: {
      findUnique: vi.fn(async () => null),
    },
    lessonProgress: {
      upsert: vi.fn(async () => ({})),
      count: vi.fn(async () => 0),
    },
    certificate: {
      upsert: vi.fn(async () => ({})),
    },
    failedLogin: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async () => ({ userId: '', count: 0, lockedUntil: null, updatedAt: new Date() })),
      update: vi.fn(async () => ({ userId: '', count: 0, lockedUntil: null, updatedAt: new Date() })),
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
    mockXPRecords,
    mockOpenAI,
    mockModerationFlagged,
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

// Mock the OpenAI SDK at the module level so getOpenAI() returns our mock client
vi.mock('openai', () => {
  return {
    default: vi.fn().mockImplementation(() => mockOpenAI),
  };
});

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are set up
// ---------------------------------------------------------------------------

import { createApp } from '../app.js';
import {
  getRecommendations,
  generateQuiz,
  submitQuiz,
  contentAssist,
  moderateContent,
  invalidateRecommendationCache,
  ContentModerationError,
  AILessonNotFoundError,
  AIUserNotFoundError,
  AIForbiddenError,
  _resetOpenAIClient,
} from '../services/ai.service.js';
import { signAccessToken } from '../services/auth.service.js';
import { AI_RECOMMENDATION_MAX, AI_RECOMMENDATION_CACHE_TTL } from '@elearning/shared';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Creates a fresh Express app for each test */
function getApp() {
  return createApp();
}

/** Generates a valid JWT for a learner */
function learnerToken(userId = 'learner-1') {
  return signAccessToken(userId, 'LEARNER', 'learner@test.com');
}

/** Generates a valid JWT for an instructor */
function instructorToken(userId = 'instructor-1') {
  return signAccessToken(userId, 'INSTRUCTOR', 'instructor@test.com');
}

// ---------------------------------------------------------------------------
// Seed helpers
// ---------------------------------------------------------------------------

/** Creates a user in the mock store */
function seedUser(id: string, role = 'LEARNER') {
  const user = {
    id,
    email: `${id}@test.com`,
    role,
    displayName: `User ${id}`,
    avatarUrl: null,
    bio: null,
    interests: [] as string[],
    learningGoals: [] as string[],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  mockUsers.set(id, user);
  return user;
}

/** Creates a published course in the mock store */
function seedCourse(id: string, instructorId = 'instructor-1') {
  const course = {
    id,
    instructorId,
    title: `Course ${id}`,
    description: `Description for ${id}`,
    category: 'Technology',
    difficulty: 'BEGINNER',
    tags: ['test', 'course'],
    language: 'en',
    published: true,
    certificatePrice: null,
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
    contentType: 'TEXT',
    contentUrl: null,
    textContent: 'This is lesson content about programming concepts.',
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

/** Creates an XP record in the mock store */
function seedXPRecord(userId: string, level = 1, total = 0) {
  const record = { id: `xp-${userId}`, userId, level, total, streak: 0 };
  mockXPRecords.set(userId, record);
  return record;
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
  mockXPRecords.clear();

  // Reset moderation flag to safe (default)
  mockModerationFlagged.value = false;

  // Reset the OpenAI singleton so each test gets a fresh mock instance
  // (the service caches the client in a module-level variable)
  _resetOpenAIClient();

  // Reset all mock call histories
  mockRedisClient.set.mockClear();
  mockRedisClient.get.mockClear();
  mockRedisClient.del.mockClear();
  mockPrisma.user.findUnique.mockClear();
  mockPrisma.course.findMany.mockClear();
  mockPrisma.lesson.findUnique.mockClear();
  mockPrisma.xPRecord.findUnique.mockClear();
  mockOpenAI.chat.completions.create.mockClear();
  mockOpenAI.moderations.create.mockClear();

  // Reset OpenAI mock to default recommendation response
  mockOpenAI.chat.completions.create.mockResolvedValue({
    choices: [{ message: { content: '["course-1", "course-2", "course-3"]' } }],
  });
});
// ===========================================================================
// Unit tests — moderateContent
// ===========================================================================

describe('AI Service — moderateContent', () => {
  it('does not throw for safe content', async () => {
    // Arrange — moderation returns safe (default)
    mockModerationFlagged.value = false;

    // Act + Assert — should not throw
    await expect(moderateContent('This is safe educational content.')).resolves.toBeUndefined();
    expect(mockOpenAI.moderations.create).toHaveBeenCalledOnce();
  });

  it('throws ContentModerationError for flagged content', async () => {
    // Arrange — moderation returns flagged
    mockModerationFlagged.value = true;

    // Act + Assert — must throw ContentModerationError (Req 6.6)
    await expect(moderateContent('Flagged content here.')).rejects.toThrow(ContentModerationError);
  });

  it('includes flagged categories in the error', async () => {
    // Arrange
    mockModerationFlagged.value = true;

    // Act
    let caughtError: ContentModerationError | undefined;
    try {
      await moderateContent('Flagged content.');
    } catch (err) {
      if (err instanceof ContentModerationError) {
        caughtError = err;
      }
    }

    // Assert — error should list the flagged categories
    expect(caughtError).toBeDefined();
    expect(caughtError!.flaggedCategories).toContain('hate');
  });
});

// ===========================================================================
// Unit tests — getRecommendations
// ===========================================================================

describe('AI Service — getRecommendations', () => {
  it('returns recommendations for a learner with no prior enrollments', async () => {
    // Arrange
    seedUser('learner-1');
    seedCourse('course-1');
    seedCourse('course-2');
    seedCourse('course-3');

    // Act
    const recommendations = await getRecommendations('learner-1');

    // Assert — should return courses from the GPT-4o response
    expect(recommendations).toHaveLength(3);
    expect(recommendations[0]!.id).toBe('course-1');
  });

  it('returns cached recommendations on second call', async () => {
    // Arrange
    seedUser('learner-1');
    seedCourse('course-1');
    seedCourse('course-2');

    // Act — first call populates cache
    await getRecommendations('learner-1');
    // Second call should use cache
    await getRecommendations('learner-1');

    // Assert — OpenAI should only be called once (cache hit on second call)
    expect(mockOpenAI.chat.completions.create).toHaveBeenCalledTimes(1);
  });

  it('caches recommendations with the correct TTL', async () => {
    // Arrange
    seedUser('learner-1');
    seedCourse('course-1');

    // Act
    await getRecommendations('learner-1');

    // Assert — Redis set should be called with AI_RECOMMENDATION_CACHE_TTL
    expect(mockRedisClient.set).toHaveBeenCalledWith(
      `ai:recommendations:learner-1`,
      expect.any(String),
      { EX: AI_RECOMMENDATION_CACHE_TTL },
    );
  });

  it('throws AIUserNotFoundError for a non-existent user', async () => {
    // Act + Assert
    await expect(getRecommendations('non-existent')).rejects.toThrow(AIUserNotFoundError);
  });

  it('returns empty array when no courses are available', async () => {
    // Arrange — user exists but no published courses
    seedUser('learner-1');
    // No courses seeded

    // Act
    const recommendations = await getRecommendations('learner-1');

    // Assert
    expect(recommendations).toEqual([]);
    // OpenAI should NOT be called when there are no courses to recommend
    expect(mockOpenAI.chat.completions.create).not.toHaveBeenCalled();
  });

  it('never returns more than AI_RECOMMENDATION_MAX courses', async () => {
    // Arrange — seed more courses than the max
    seedUser('learner-1');
    for (let i = 1; i <= 20; i++) {
      seedCourse(`course-${i}`);
    }

    // Mock GPT-4o to return 20 course IDs
    const allIds = Array.from({ length: 20 }, (_, i) => `course-${i + 1}`);
    mockOpenAI.chat.completions.create.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(allIds) } }],
    });

    // Act
    const recommendations = await getRecommendations('learner-1');

    // Assert — must be capped at AI_RECOMMENDATION_MAX (10)
    expect(recommendations.length).toBeLessThanOrEqual(AI_RECOMMENDATION_MAX);
  });

  it('excludes already-enrolled courses from recommendations', async () => {
    // Arrange — learner is enrolled in course-1
    seedUser('learner-1');
    seedCourse('course-1');
    seedCourse('course-2');
    seedEnrollment('enroll-1', 'learner-1', 'course-1');

    // Act
    await getRecommendations('learner-1');

    // Assert — course.findMany should exclude enrolled course IDs
    expect(mockPrisma.course.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: expect.objectContaining({ notIn: ['course-1'] }),
        }),
      }),
    );
  });

  it('throws ContentModerationError if GPT-4o response is flagged', async () => {
    // Arrange — moderation will flag the response
    seedUser('learner-1');
    seedCourse('course-1');
    mockModerationFlagged.value = true;

    // Act + Assert — must throw ContentModerationError (Req 6.6)
    await expect(getRecommendations('learner-1')).rejects.toThrow(ContentModerationError);
  });
});

// ===========================================================================
// Unit tests — invalidateRecommendationCache
// ===========================================================================

describe('AI Service — invalidateRecommendationCache', () => {
  it('deletes the recommendation cache key for the user', async () => {
    // Arrange — seed a cached recommendation
    const cacheKey = 'ai:recommendations:learner-1';
    mockStore.set(cacheKey, { value: '[]' });

    // Act
    await invalidateRecommendationCache('learner-1');

    // Assert — cache key should be deleted
    expect(mockRedisClient.del).toHaveBeenCalledWith(cacheKey);
    expect(mockStore.has(cacheKey)).toBe(false);
  });

  it('does not throw if the cache key does not exist', async () => {
    // Act + Assert — should not throw even if key is absent
    await expect(invalidateRecommendationCache('learner-no-cache')).resolves.toBeUndefined();
  });
});

// ===========================================================================
// Unit tests — generateQuiz
// ===========================================================================

describe('AI Service — generateQuiz', () => {
  it('returns quiz questions for a valid lesson', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedXPRecord('learner-1', 2, 50);

    // Mock GPT-4o to return valid quiz questions
    mockOpenAI.chat.completions.create.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify([
              { question: 'What is a variable?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
              { question: 'What is a function?', options: ['A', 'B', 'C', 'D'], correctIndex: 1 },
            ]),
          },
        },
      ],
    });

    // Act
    const quiz = await generateQuiz('lesson-1', 'learner-1');

    // Assert
    expect(quiz.lessonId).toBe('lesson-1');
    expect(quiz.questions).toHaveLength(2);
    expect(quiz.questions[0]!.question).toBe('What is a variable?');
  });

  it('throws AILessonNotFoundError for a non-existent lesson', async () => {
    // Act + Assert
    await expect(generateQuiz('non-existent', 'learner-1')).rejects.toThrow(AILessonNotFoundError);
  });

  it('throws ContentModerationError if quiz content is flagged', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    mockModerationFlagged.value = true;

    // Act + Assert — moderation must block flagged quiz content (Req 6.6)
    await expect(generateQuiz('lesson-1', 'learner-1')).rejects.toThrow(ContentModerationError);
  });

  it('returns empty questions array on unparseable GPT-4o response', async () => {
    // Arrange
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');

    // Mock GPT-4o to return invalid JSON
    mockOpenAI.chat.completions.create.mockResolvedValueOnce({
      choices: [{ message: { content: 'not valid json at all' } }],
    });

    // Act
    const quiz = await generateQuiz('lesson-1', 'learner-1');

    // Assert — graceful fallback to empty questions
    expect(quiz.questions).toEqual([]);
  });

  it('calibrates difficulty based on learner level', async () => {
    // Arrange — high-level learner
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');
    seedXPRecord('learner-advanced', 10, 1000);

    mockOpenAI.chat.completions.create.mockResolvedValueOnce({
      choices: [{ message: { content: '[]' } }],
    });

    // Act
    await generateQuiz('lesson-1', 'learner-advanced');

    // Assert — the prompt should mention advanced difficulty
    const callArgs = (mockOpenAI.chat.completions.create.mock.calls[0] as unknown as [{ messages: Array<{ content: string }> }])[0];
    const prompt = callArgs.messages[0]!.content;
    expect(prompt).toContain('advanced');
  });
});

// ===========================================================================
// Unit tests — submitQuiz
// ===========================================================================

describe('AI Service — submitQuiz', () => {
  /** Sample quiz questions for testing */
  const sampleQuestions = [
    { question: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
    { question: 'Q2?', options: ['A', 'B', 'C', 'D'], correctIndex: 1 },
    { question: 'Q3?', options: ['A', 'B', 'C', 'D'], correctIndex: 2 },
    { question: 'Q4?', options: ['A', 'B', 'C', 'D'], correctIndex: 3 },
    { question: 'Q5?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
  ];

  it('scores a perfect submission correctly', async () => {
    // Arrange — all correct answers
    const answers = [0, 1, 2, 3, 0];

    // Act
    const result = await submitQuiz('lesson-1', 'learner-1', answers, sampleQuestions);

    // Assert
    expect(result.scorePercent).toBe(100);
    expect(result.correctAnswers).toBe(5);
    expect(result.totalQuestions).toBe(5);
    expect(result.passed).toBe(true);
    expect(result.isStruggling).toBe(false);
  });

  it('scores a zero submission correctly', async () => {
    // Arrange — all wrong answers
    const answers = [1, 0, 0, 0, 1];

    // Act
    const result = await submitQuiz('lesson-1', 'learner-1', answers, sampleQuestions);

    // Assert
    expect(result.scorePercent).toBe(0);
    expect(result.passed).toBe(false);
  });

  it('detects struggling after two consecutive sub-60% scores', async () => {
    // Arrange — seed the lesson and course for supplementary lesson lookup
    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1', 1);
    seedLesson('lesson-2', 'course-1', 2);
    seedLesson('lesson-3', 'course-1', 3);

    // Simulate first sub-60% score stored in Redis
    const scoresKey = 'quiz:scores:learner-1:lesson-1';
    mockStore.set(scoresKey, { value: JSON.stringify([40]) }); // First failure

    // Act — second sub-60% score
    const answers = [1, 0, 0, 0, 1]; // 0% score
    const result = await submitQuiz('lesson-1', 'learner-1', answers, sampleQuestions);

    // Assert — struggling should be detected (Req 6.3)
    expect(result.isStruggling).toBe(true);
    expect(result.supplementaryLessons.length).toBeGreaterThan(0);
    // Supplementary lessons should not include the current lesson
    expect(result.supplementaryLessons.every((l) => l.id !== 'lesson-1')).toBe(true);
  });

  it('does not flag struggling after only one sub-60% score', async () => {
    // Arrange — no prior scores
    const answers = [1, 0, 0, 0, 1]; // 0% score

    // Act
    const result = await submitQuiz('lesson-1', 'learner-1', answers, sampleQuestions);

    // Assert — only one failure, not yet struggling
    expect(result.isStruggling).toBe(false);
    expect(result.supplementaryLessons).toEqual([]);
  });

  it('resets struggling detection after a passing score', async () => {
    // Arrange — one prior failure
    const scoresKey = 'quiz:scores:learner-1:lesson-1';
    mockStore.set(scoresKey, { value: JSON.stringify([40]) });

    // Act — passing score (80%)
    const answers = [0, 1, 2, 3, 1]; // 4/5 = 80%
    const result = await submitQuiz('lesson-1', 'learner-1', answers, sampleQuestions);

    // Assert — not struggling (one pass breaks the consecutive failure streak)
    expect(result.passed).toBe(true);
    expect(result.isStruggling).toBe(false);
  });

  it('returns empty supplementaryLessons when not struggling', async () => {
    // Arrange — all correct answers
    const answers = [0, 1, 2, 3, 0];

    // Act
    const result = await submitQuiz('lesson-1', 'learner-1', answers, sampleQuestions);

    // Assert
    expect(result.supplementaryLessons).toEqual([]);
  });

  it('handles empty questions array gracefully', async () => {
    // Act
    const result = await submitQuiz('lesson-1', 'learner-1', [], []);

    // Assert — zero score, not passed, no supplementary lessons
    expect(result.score).toBe(0);
    expect(result.passed).toBe(false);
    expect(result.supplementaryLessons).toEqual([]);
  });
});

// ===========================================================================
// Unit tests — contentAssist
// ===========================================================================

describe('AI Service — contentAssist', () => {
  it('returns summary and suggested questions for a valid lesson', async () => {
    // Arrange
    seedCourse('course-1', 'instructor-1');
    seedLesson('lesson-1', 'course-1');

    // Mock GPT-4o to return valid content assist response
    mockOpenAI.chat.completions.create.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'This lesson covers the basics of programming.',
              suggestedQuestions: [
                { question: 'What is a variable?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
              ],
            }),
          },
        },
      ],
    });

    // Act
    const result = await contentAssist('lesson-1', 'instructor-1');

    // Assert
    expect(result.lessonId).toBe('lesson-1');
    expect(result.summary).toBe('This lesson covers the basics of programming.');
    expect(result.suggestedQuestions).toHaveLength(1);
  });

  it('throws AILessonNotFoundError for a non-existent lesson', async () => {
    // Act + Assert
    await expect(contentAssist('non-existent', 'instructor-1')).rejects.toThrow(AILessonNotFoundError);
  });

  it('throws AIForbiddenError when instructor does not own the course', async () => {
    // Arrange — lesson belongs to instructor-1, but instructor-2 is calling
    seedCourse('course-1', 'instructor-1');
    seedLesson('lesson-1', 'course-1');

    // Act + Assert
    await expect(contentAssist('lesson-1', 'instructor-2')).rejects.toThrow(AIForbiddenError);
  });

  it('throws ContentModerationError if content assist response is flagged', async () => {
    // Arrange
    seedCourse('course-1', 'instructor-1');
    seedLesson('lesson-1', 'course-1');
    mockModerationFlagged.value = true;

    // Act + Assert — moderation must block flagged content (Req 6.6)
    await expect(contentAssist('lesson-1', 'instructor-1')).rejects.toThrow(ContentModerationError);
  });
});

// ===========================================================================
// HTTP layer tests — GET /api/v1/ai/recommendations
// ===========================================================================

describe('GET /api/v1/ai/recommendations', () => {
  it('returns 200 with recommendations for an authenticated learner', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedUser('learner-1');
    seedCourse('course-1');
    seedCourse('course-2');
    seedCourse('course-3');

    const res = await request(app)
      .get('/api/v1/ai/recommendations')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.recommendations).toBeDefined();
    expect(Array.isArray(res.body.data.recommendations)).toBe(true);
    expect(res.body.data.count).toBeDefined();
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/ai/recommendations');
    expect(res.status).toBe(401);
  });

  it('returns 422 when content moderation fails', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedUser('learner-1');
    seedCourse('course-1');
    mockModerationFlagged.value = true;

    const res = await request(app)
      .get('/api/v1/ai/recommendations')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(422);
    expect(res.body.error).toContain('moderation');
  });
});

// ===========================================================================
// HTTP layer tests — POST /api/v1/ai/content-assist
// ===========================================================================

describe('POST /api/v1/ai/content-assist', () => {
  it('returns 200 with content assistance for an instructor', async () => {
    const app = getApp();
    const token = instructorToken('instructor-1');

    seedCourse('course-1', 'instructor-1');
    seedLesson('lesson-1', 'course-1');

    mockOpenAI.chat.completions.create.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'A great lesson summary.',
              suggestedQuestions: [],
            }),
          },
        },
      ],
    });

    const res = await request(app)
      .post('/api/v1/ai/content-assist')
      .set('Authorization', `Bearer ${token}`)
      .send({ lessonId: 'lesson-1' });

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toBe('A great lesson summary.');
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/ai/content-assist')
      .send({ lessonId: 'lesson-1' });
    expect(res.status).toBe(401);
  });

  it('returns 403 when a learner tries to use content assist', async () => {
    const app = getApp();
    // Learner role — not allowed to use content assist
    const token = learnerToken('learner-1');

    const res = await request(app)
      .post('/api/v1/ai/content-assist')
      .set('Authorization', `Bearer ${token}`)
      .send({ lessonId: 'lesson-1' });

    expect(res.status).toBe(403);
  });

  it('returns 422 for missing lessonId', async () => {
    const app = getApp();
    const token = instructorToken('instructor-1');

    const res = await request(app)
      .post('/api/v1/ai/content-assist')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(422);
  });
});

// ===========================================================================
// HTTP layer tests — GET /api/v1/lessons/:id/quiz
// ===========================================================================

describe('GET /api/v1/lessons/:id/quiz', () => {
  it('returns 200 with quiz questions for an authenticated learner', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    seedCourse('course-1');
    seedLesson('lesson-1', 'course-1');

    mockOpenAI.chat.completions.create.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify([
              { question: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
            ]),
          },
        },
      ],
    });

    const res = await request(app)
      .get('/api/v1/lessons/lesson-1/quiz')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.questions).toBeDefined();
    expect(Array.isArray(res.body.data.questions)).toBe(true);
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/lessons/lesson-1/quiz');
    expect(res.status).toBe(401);
  });

  it('returns 404 for a non-existent lesson', async () => {
    const app = getApp();
    const token = learnerToken();

    const res = await request(app)
      .get('/api/v1/lessons/non-existent/quiz')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

// ===========================================================================
// HTTP layer tests — POST /api/v1/lessons/:id/quiz/submit
// ===========================================================================

describe('POST /api/v1/lessons/:id/quiz/submit', () => {
  const sampleQuestions = [
    { question: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
    { question: 'Q2?', options: ['A', 'B', 'C', 'D'], correctIndex: 1 },
  ];

  it('returns 200 with scoring result for a valid submission', async () => {
    const app = getApp();
    const token = learnerToken('learner-1');

    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/quiz/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [0, 1], questions: sampleQuestions });

    expect(res.status).toBe(200);
    expect(res.body.data.scorePercent).toBe(100);
    expect(res.body.data.passed).toBe(true);
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/quiz/submit')
      .send({ answers: [0], questions: sampleQuestions });
    expect(res.status).toBe(401);
  });

  it('returns 422 for missing answers', async () => {
    const app = getApp();
    const token = learnerToken();

    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/quiz/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ questions: sampleQuestions });

    expect(res.status).toBe(422);
  });

  it('returns 422 for missing questions', async () => {
    const app = getApp();
    const token = learnerToken();

    const res = await request(app)
      .post('/api/v1/lessons/lesson-1/quiz/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [0, 1] });

    expect(res.status).toBe(422);
  });
});

// ===========================================================================
// Property-based tests
// ===========================================================================

// ---------------------------------------------------------------------------
// Property 24: Recommendation List Size Invariant
// ---------------------------------------------------------------------------

describe('Property 24: Recommendation List Size Invariant', () => {
  /**
   * Feature: ai-elearning-platform, Property 24: Recommendation List Size Invariant
   *
   * For any learner, the AI recommendation endpoint should return at most
   * AI_RECOMMENDATION_MAX (10) courses.
   *
   * Validates: Requirements 6.2
   */
  it('never returns more than AI_RECOMMENDATION_MAX courses for any learner', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a random number of available courses (0 to 30)
        fc.integer({ min: 0, max: 30 }),
        // Generate a random number of course IDs to return from GPT-4o (0 to 25)
        fc.integer({ min: 0, max: 25 }),
        async (availableCourseCount, gptReturnCount) => {
          // Reset state for each iteration
          mockStore.clear();
          mockUsers.clear();
          mockCourses.clear();
          mockEnrollments.clear();
          mockXPRecords.clear();
          mockModerationFlagged.value = false;
          mockOpenAI.chat.completions.create.mockClear();
          mockPrisma.user.findUnique.mockClear();
          mockPrisma.course.findMany.mockClear();

          // Seed a learner
          seedUser('learner-prop');

          // Seed the specified number of courses
          const courseIds: string[] = [];
          for (let i = 0; i < availableCourseCount; i++) {
            const id = `prop-course-${i}`;
            seedCourse(id);
            courseIds.push(id);
          }

          // Mock GPT-4o to return gptReturnCount course IDs
          // (may be more than AI_RECOMMENDATION_MAX — the service must cap it)
          const returnedIds = courseIds.slice(0, gptReturnCount);
          mockOpenAI.chat.completions.create.mockResolvedValueOnce({
            choices: [{ message: { content: JSON.stringify(returnedIds) } }],
          });

          // Act
          const recommendations = await getRecommendations('learner-prop');

          // Property: result must never exceed AI_RECOMMENDATION_MAX
          return recommendations.length <= AI_RECOMMENDATION_MAX;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 25: AI Content Moderation Pipeline
// ---------------------------------------------------------------------------

describe('Property 25: AI Content Moderation Pipeline', () => {
  /**
   * Feature: ai-elearning-platform, Property 25: AI Content Moderation Pipeline
   *
   * For any AI-generated content destined for a learner, the content should
   * pass through the moderation check before being included in the response.
   * Raw OpenAI API responses should never be directly returned.
   *
   * Validates: Requirements 6.6
   */
  it('always calls moderation before returning AI-generated content', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a random lesson ID
        fc.string({ minLength: 1, maxLength: 20 }),
        // Generate a random learner ID
        fc.string({ minLength: 1, maxLength: 20 }),
        async (lessonSuffix, learnerSuffix) => {
          // Reset state for each iteration
          mockStore.clear();
          mockUsers.clear();
          mockCourses.clear();
          mockLessons.clear();
          mockXPRecords.clear();
          mockModerationFlagged.value = false;
          mockOpenAI.moderations.create.mockClear();
          mockOpenAI.chat.completions.create.mockClear();

          const lessonId = `lesson-${lessonSuffix}`;
          const learnerId = `learner-${learnerSuffix}`;

          // Seed the lesson
          seedCourse('course-mod');
          seedLesson(lessonId, 'course-mod');

          // Mock GPT-4o to return valid quiz content
          mockOpenAI.chat.completions.create.mockResolvedValueOnce({
            choices: [
              {
                message: {
                  content: JSON.stringify([
                    { question: 'Q?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
                  ]),
                },
              },
            ],
          });

          // Act — generate a quiz (which must go through moderation)
          let lessonFound = true;
          try {
            await generateQuiz(lessonId, learnerId);
          } catch (err) {
            // If lesson not found, moderation won't be called — that's acceptable
            if (err instanceof AILessonNotFoundError) {
              lessonFound = false;
            }
            // Other errors are acceptable — we only care that moderation was called when lesson exists
          }

          // Property: moderation must always be called when lesson exists and AI is invoked
          if (!lessonFound) return true; // lesson not found = moderation not needed
          return mockOpenAI.moderations.create.mock.calls.length >= 1;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('always calls moderation before returning recommendations', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a random user ID suffix
        fc.string({ minLength: 1, maxLength: 20 }),
        async (userSuffix) => {
          // Reset state for each iteration
          mockStore.clear();
          mockUsers.clear();
          mockCourses.clear();
          mockEnrollments.clear();
          mockModerationFlagged.value = false;
          mockOpenAI.moderations.create.mockClear();
          mockOpenAI.chat.completions.create.mockClear();

          const userId = `user-${userSuffix}`;
          seedUser(userId);
          seedCourse('course-mod-rec');

          // Mock GPT-4o to return a recommendation
          mockOpenAI.chat.completions.create.mockResolvedValueOnce({
            choices: [{ message: { content: '["course-mod-rec"]' } }],
          });

          // Act
          let userFound = true;
          try {
            await getRecommendations(userId);
          } catch (err) {
            if (err instanceof AIUserNotFoundError) {
              userFound = false;
            }
          }

          // Property: moderation must always be called when user exists and AI is invoked
          if (!userFound) return true;
          return mockOpenAI.moderations.create.mock.calls.length >= 1;
        },
      ),
      { numRuns: 100 },
    );
  });
});
