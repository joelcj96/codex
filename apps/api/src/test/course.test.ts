/**
 * Course Service Tests
 * ====================
 * Unit tests and property-based tests for the Course Service and routes.
 *
 * Covers:
 *   - POST /api/v1/courses          (create course)
 *   - GET  /api/v1/courses/:id      (get course)
 *   - PUT  /api/v1/courses/:id      (update course)
 *   - DELETE /api/v1/courses/:id    (soft-delete course)
 *   - POST /api/v1/courses/:id/lessons        (add lesson)
 *   - PUT  /api/v1/courses/:id/lessons/reorder (reorder lessons)
 *   - POST /api/v1/courses/:id/publish         (publish course)
 *
 * Property-based tests (fast-check):
 *   - Property 7: Course Price Validation — any price outside [0,50] → HTTP 422, no course created
 *   - Property 8: Enrollment Preservation on Course Modification
 *   - Property 9: Lesson Reorder Preserves Progress
 *
 * Mocking strategy:
 *   - Prisma is mocked to avoid a real database connection
 *   - Redis is mocked to avoid a real Redis connection
 *   - Storage service is mocked to avoid real S3/R2 calls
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
  mockCourses,
  mockLessons,
  mockEnrollments,
  mockLessonProgress,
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

  /** In-memory course store: id → course record */
  const mockCourses = new Map<string, Record<string, unknown>>();
  /** In-memory lesson store: id → lesson record */
  const mockLessons = new Map<string, Record<string, unknown>>();
  /** In-memory enrollment store: id → enrollment record */
  const mockEnrollments = new Map<string, Record<string, unknown>>();
  /** In-memory lesson progress store: id → progress record */
  const mockLessonProgress = new Map<string, Record<string, unknown>>();

  let _courseIdCounter = 0;
  let _lessonIdCounter = 0;

  /** Mock Prisma client with in-memory stores */
  const mockPrisma = {
    course: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `course-${++_courseIdCounter}`;
        const course = {
          id,
          instructorId: data['instructorId'],
          title: data['title'],
          description: data['description'],
          category: data['category'],
          difficulty: data['difficulty'],
          // All courses are free -- certificatePrice is the optional verified cert fee
          certificatePrice: data['certificatePrice'] ?? null,
          language: data['language'] ?? 'en',
          tags: data['tags'] ?? [],
          published: false,
          searchVector: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          instructor: { id: data['instructorId'], displayName: 'Test Instructor', email: 'instructor@test.com' },
          lessons: [],
        };
        mockCourses.set(id, course);
        return course;
      }),
      findUnique: vi.fn(async ({ where, include }: { where: { id: string }; include?: Record<string, unknown> }) => {
        const course = mockCourses.get(where.id);
        if (!course) return null;
        // Attach lessons if requested
        if (include?.['lessons']) {
          const courseLessons = Array.from(mockLessons.values())
            .filter((l) => l['courseId'] === where.id)
            .sort((a, b) => (a['order'] as number) - (b['order'] as number));
          return { ...course, lessons: courseLessons };
        }
        return course;
      }),
      update: vi.fn(async ({ where, data, include }: { where: { id: string }; data: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const course = mockCourses.get(where.id);
        if (!course) throw new Error('Course not found');
        const updated = { ...course, ...data, updatedAt: new Date() };
        mockCourses.set(where.id, updated);
        if (include?.['lessons']) {
          const courseLessons = Array.from(mockLessons.values())
            .filter((l) => l['courseId'] === where.id)
            .sort((a, b) => (a['order'] as number) - (b['order'] as number));
          return { ...updated, lessons: courseLessons };
        }
        return updated;
      }),
    },
    lesson: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `lesson-${++_lessonIdCounter}`;
        const lesson = {
          id,
          courseId: data['courseId'],
          title: data['title'],
          contentType: data['contentType'],
          contentUrl: data['contentUrl'] ?? null,
          textContent: data['textContent'] ?? null,
          order: data['order'],
          createdAt: new Date(),
        };
        mockLessons.set(id, lesson);
        return lesson;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const lesson = mockLessons.get(where.id);
        if (!lesson) throw new Error('Lesson not found');
        const updated = { ...lesson, ...data };
        mockLessons.set(where.id, updated);
        return updated;
      }),
    },
    enrollment: {
      findMany: vi.fn(async ({ where }: { where: { courseId: string } }) => {
        return Array.from(mockEnrollments.values()).filter(
          (e) => e['courseId'] === where.courseId,
        );
      }),
    },
    lessonProgress: {
      findMany: vi.fn(async ({ where }: { where: { lesson?: { courseId?: string }; lessonId?: string } }) => {
        if (where.lessonId) {
          return Array.from(mockLessonProgress.values()).filter(
            (p) => p['lessonId'] === where.lessonId,
          );
        }
        return Array.from(mockLessonProgress.values());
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
    user: {
      findUnique: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
        // Return a mock instructor user for auth tests
        if (where.email === 'instructor@test.com') {
          return {
            id: 'instructor-1',
            email: 'instructor@test.com',
            passwordHash: '$2b$04$testhashedpassword',
            role: 'INSTRUCTOR',
            displayName: 'Test Instructor',
            oauthProvider: null,
            oauthId: null,
          };
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'new-user-1',
        ...data,
      })),
    },
    $executeRaw: vi.fn(async () => 1),
    $transaction: vi.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
  };

  return {
    mockStore,
    mockRedisClient,
    mockPrisma,
    mockCourses,
    mockLessons,
    mockEnrollments,
    mockLessonProgress,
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

// Mock the storage service to avoid real S3/R2 calls in tests
vi.mock('../services/storage.service.js', () => ({
  uploadLessonFile: vi.fn(async (courseId: string, file: { originalName: string }) => ({
    url: `https://storage.example.com/lessons/${courseId}/test-${file.originalName}`,
    key: `lessons/${courseId}/test-${file.originalName}`,
  })),
  deleteLessonFile: vi.fn(async () => undefined),
}));

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are set up
// ---------------------------------------------------------------------------

import { createApp } from '../app.js';
import {
  createCourse,
  getCourse,
  updateCourse,
  deleteCourse,
  publishCourse,
  createLesson,
  reorderLessons,
  CertificatePriceOutOfRangeError,
  CoursePriceOutOfRangeError, // alias for CertificatePriceOutOfRangeError (backward compat)
  CourseNotFoundError,
  InvalidLessonReorderError,
} from '../services/course.service.js';
import { signAccessToken } from '../services/auth.service.js';
import { CERTIFICATE_PRICE_MIN, CERTIFICATE_PRICE_MAX } from '@elearning/shared';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Creates a fresh Express app for each test */
function getApp() {
  return createApp();
}

/** Generates a valid JWT for an instructor user */
function instructorToken(userId = 'instructor-1') {
  return signAccessToken(userId, 'INSTRUCTOR', 'instructor@test.com');
}

/** Generates a valid JWT for a learner user */
function learnerToken(userId = 'learner-1') {
  return signAccessToken(userId, 'LEARNER', 'learner@test.com');
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Clear all in-memory state before each test
  mockStore.clear();
  mockCourses.clear();
  mockLessons.clear();
  mockEnrollments.clear();
  mockLessonProgress.clear();

  // Clear call history
  mockPrisma.course.create.mockClear();
  mockPrisma.course.findUnique.mockClear();
  mockPrisma.course.update.mockClear();
  mockPrisma.lesson.create.mockClear();
  mockPrisma.lesson.update.mockClear();
  mockPrisma.$executeRaw.mockClear();
  mockPrisma.$transaction.mockClear();
});

// ---------------------------------------------------------------------------
// Unit tests — createCourse service
// ---------------------------------------------------------------------------

describe('Course Service — createCourse', () => {
  it('creates an unpublished course with valid input', async () => {
    const course = await createCourse('instructor-1', {
      title: 'TypeScript Fundamentals',
      description: 'Learn TypeScript from scratch',
      category: 'Programming',
      difficulty: 'BEGINNER',
      certificatePrice: 29.99,
    });

    expect(course.id).toBeDefined();
    expect(course.title).toBe('TypeScript Fundamentals');
    expect(course.published).toBe(false); // Must start unpublished (Req 2.1)
    expect(course.instructorId).toBe('instructor-1');
  });

  it('throws CertificatePriceOutOfRangeError for certificatePrice above 50', async () => {
    await expect(
      createCourse('instructor-1', {
        title: 'Expensive Course',
        description: 'Too expensive',
        category: 'Programming',
        difficulty: 'BEGINNER',
        certificatePrice: 51,
      }),
    ).rejects.toThrow(CoursePriceOutOfRangeError);
  });

  it('throws CertificatePriceOutOfRangeError for certificatePrice below 10', async () => {
    await expect(
      createCourse('instructor-1', {
        title: 'Negative Price',
        description: 'Invalid price',
        category: 'Programming',
        difficulty: 'BEGINNER',
        certificatePrice: -1,
      }),
    ).rejects.toThrow(CoursePriceOutOfRangeError);
  });

  it('creates a course with no certificatePrice (null = no paid cert offered)', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Free Course',
      description: 'Free content',
      category: 'Programming',
      difficulty: 'BEGINNER',
    });
    // certificatePrice is null -- no paid certificate offered for this course
    expect(course.certificatePrice).toBeNull();
  });

  it('accepts certificatePrice of exactly 50 (maximum)', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Max Price Course',
      description: 'Maximum price',
      category: 'Programming',
      difficulty: 'ADVANCED',
      certificatePrice: 50,
    });
    expect(Number(course.certificatePrice)).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — getCourse service
// ---------------------------------------------------------------------------

describe('Course Service — getCourse', () => {
  it('returns null for a non-existent course', async () => {
    const result = await getCourse('non-existent-id');
    expect(result).toBeNull();
  });

  it('returns the course with lessons when it exists', async () => {
    const created = await createCourse('instructor-1', {
      title: 'Test Course',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    const fetched = await getCourse(created.id);
    expect(fetched).not.toBeNull();
    expect(fetched!.id).toBe(created.id);
    expect(fetched!.title).toBe('Test Course');
  });
});

// ---------------------------------------------------------------------------
// Unit tests — updateCourse service
// ---------------------------------------------------------------------------

describe('Course Service — updateCourse', () => {
  it('updates course fields for the owning instructor', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Original Title',
      description: 'Original description',
      category: 'Programming',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    const updated = await updateCourse(course.id, 'instructor-1', {
      title: 'Updated Title',
      certificatePrice: 25,
    });

    expect(updated.title).toBe('Updated Title');
    expect(Number(updated.certificatePrice)).toBe(25);
  });

  it('throws CourseNotFoundError when instructor does not own the course', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    await expect(
      updateCourse(course.id, 'other-instructor', { title: 'Hacked' }),
    ).rejects.toThrow(CourseNotFoundError);
  });

  it('throws CertificatePriceOutOfRangeError when updating certificatePrice to invalid value', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    await expect(
      updateCourse(course.id, 'instructor-1', { certificatePrice: 100 }),
    ).rejects.toThrow(CoursePriceOutOfRangeError);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — deleteCourse service (soft-delete, Req 2.8)
// ---------------------------------------------------------------------------

describe('Course Service — deleteCourse', () => {
  it('soft-deletes a course by setting published=false', async () => {
    // First publish the course so we can verify it gets unpublished
    const course = await createCourse('instructor-1', {
      title: 'To Delete',
      description: 'Will be deleted',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    // Manually mark as published in the mock store
    const stored = mockCourses.get(course.id)!;
    mockCourses.set(course.id, { ...stored, published: true });

    // Delete (soft-delete) the course
    await deleteCourse(course.id, 'instructor-1');

    // Verify the course is now unpublished (soft-deleted)
    const afterDelete = mockCourses.get(course.id);
    expect(afterDelete!['published']).toBe(false);
  });

  it('throws CourseNotFoundError when instructor does not own the course', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    await expect(deleteCourse(course.id, 'other-instructor')).rejects.toThrow(
      CourseNotFoundError,
    );
  });
});

// ---------------------------------------------------------------------------
// Unit tests — publishCourse service
// ---------------------------------------------------------------------------

describe('Course Service — publishCourse', () => {
  it('sets published=true and updates the search vector', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Ready to Publish',
      description: 'Great content',
      category: 'Programming',
      difficulty: 'INTERMEDIATE',
      certificatePrice: 30,
    });

    expect(course.published).toBe(false);

    const published = await publishCourse(course.id, 'instructor-1');

    expect(published.published).toBe(true);
    // Verify the search vector update was attempted
    expect(mockPrisma.$executeRaw).toHaveBeenCalled();
  });

  it('throws CourseNotFoundError when instructor does not own the course', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    await expect(publishCourse(course.id, 'other-instructor')).rejects.toThrow(
      CourseNotFoundError,
    );
  });
});

// ---------------------------------------------------------------------------
// Unit tests — createLesson service
// ---------------------------------------------------------------------------

describe('Course Service — createLesson', () => {
  it('creates a TEXT lesson with inline content', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Test Course',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    const lesson = await createLesson(course.id, 'instructor-1', {
      title: 'Introduction',
      contentType: 'TEXT',
      textContent: '# Welcome\nThis is the introduction.',
    });

    expect(lesson.id).toBeDefined();
    expect(lesson.title).toBe('Introduction');
    expect(lesson.contentType).toBe('TEXT');
    expect(lesson.order).toBe(1); // First lesson gets order 1
  });

  it('creates a VIDEO lesson and uploads the file', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Video Course',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    const lesson = await createLesson(course.id, 'instructor-1', {
      title: 'Video Lesson',
      contentType: 'VIDEO',
      file: {
        originalName: 'intro.mp4',
        mimeType: 'video/mp4',
        buffer: Buffer.from('fake video content'),
        size: 1024,
      },
    });

    expect(lesson.id).toBeDefined();
    expect(lesson.contentType).toBe('VIDEO');
    // The storage mock returns a URL with the filename
    expect(lesson.contentUrl).toContain('intro.mp4');
  });

  it('assigns sequential order to lessons', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Multi-lesson Course',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    const lesson1 = await createLesson(course.id, 'instructor-1', {
      title: 'Lesson 1',
      contentType: 'TEXT',
      textContent: 'Content 1',
    });

    const lesson2 = await createLesson(course.id, 'instructor-1', {
      title: 'Lesson 2',
      contentType: 'TEXT',
      textContent: 'Content 2',
    });

    expect(lesson1.order).toBe(1);
    expect(lesson2.order).toBe(2);
  });

  it('throws CourseNotFoundError when instructor does not own the course', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    await expect(
      createLesson(course.id, 'other-instructor', {
        title: 'Unauthorized Lesson',
        contentType: 'TEXT',
        textContent: 'Content',
      }),
    ).rejects.toThrow(CourseNotFoundError);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — reorderLessons service
// ---------------------------------------------------------------------------

describe('Course Service — reorderLessons', () => {
  it('updates lesson order fields without touching LessonProgress', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Reorder Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    const lesson1 = await createLesson(course.id, 'instructor-1', {
      title: 'Lesson A',
      contentType: 'TEXT',
      textContent: 'A',
    });
    const lesson2 = await createLesson(course.id, 'instructor-1', {
      title: 'Lesson B',
      contentType: 'TEXT',
      textContent: 'B',
    });

    // Add some fake progress records to verify they are NOT touched
    mockLessonProgress.set('progress-1', {
      id: 'progress-1',
      learnerId: 'learner-1',
      lessonId: lesson1.id,
      status: 'IN_PROGRESS',
      playbackPosition: null,
      startedAt: new Date(),
      completedAt: null,
      lastCheckpoint: new Date(),
    });

    // Reorder: swap lesson1 and lesson2
    await reorderLessons(course.id, 'instructor-1', [
      { lessonId: lesson1.id, order: 2 },
      { lessonId: lesson2.id, order: 1 },
    ]);

    // Verify the transaction was called (order updates)
    expect(mockPrisma.$transaction).toHaveBeenCalled();

    // Verify LessonProgress was NOT modified
    const progress = mockLessonProgress.get('progress-1');
    expect(progress!['status']).toBe('IN_PROGRESS'); // Unchanged
    expect(progress!['lessonId']).toBe(lesson1.id);  // Unchanged
  });

  it('throws InvalidLessonReorderError for lesson IDs not in the course', async () => {
    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    await expect(
      reorderLessons(course.id, 'instructor-1', [
        { lessonId: 'non-existent-lesson', order: 1 },
      ]),
    ).rejects.toThrow(InvalidLessonReorderError);
  });
});

// ---------------------------------------------------------------------------
// HTTP layer tests — POST /api/v1/courses
// ---------------------------------------------------------------------------

describe('POST /api/v1/courses', () => {
  it('returns 201 with course data for a valid instructor request', async () => {
    const app = getApp();
    const token = instructorToken();

    const res = await request(app)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'React Masterclass',
        description: 'Learn React from scratch',
        category: 'Web Development',
        difficulty: 'INTERMEDIATE',
        certificatePrice: 39.99,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.course.title).toBe('React Masterclass');
    expect(res.body.data.course.published).toBe(false);
  });

  it('returns 401 when not authenticated', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/courses')
      .send({ title: 'Test', description: 'Test', category: 'Test', difficulty: 'BEGINNER' });

    expect(res.status).toBe(401);
  });

  it('returns 403 when authenticated as a learner', async () => {
    const app = getApp();
    const token = learnerToken();

    const res = await request(app)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Test', description: 'Test', category: 'Test', difficulty: 'BEGINNER' });

    expect(res.status).toBe(403);
  });

  it('returns 422 for certificatePrice above 50 (Req 2.4)', async () => {
    const app = getApp();
    const token = instructorToken();

    const res = await request(app)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Expensive',
        description: 'Too expensive',
        category: 'Test',
        difficulty: 'BEGINNER',
        certificatePrice: 99,
      });

    expect(res.status).toBe(422);
  });

  it('returns 422 for missing required fields', async () => {
    const app = getApp();
    const token = instructorToken();

    const res = await request(app)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'No description' });

    expect(res.status).toBe(422);
  });
});

// ---------------------------------------------------------------------------
// HTTP layer tests — GET /api/v1/courses/:id
// ---------------------------------------------------------------------------

describe('GET /api/v1/courses/:id', () => {
  it('returns 200 with course data for a published course', async () => {
    const app = getApp();

    // Create and publish a course
    const course = await createCourse('instructor-1', {
      title: 'Public Course',
      description: 'Visible to all',
      category: 'Test',
      difficulty: 'BEGINNER',
    });
    // Manually mark as published
    mockCourses.set(course.id, { ...mockCourses.get(course.id)!, published: true });

    const res = await request(app).get(`/api/v1/courses/${course.id}`);

    expect(res.status).toBe(200);
    expect(res.body.data.course.id).toBe(course.id);
  });

  it('returns 404 for a non-existent course', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/courses/non-existent');

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// HTTP layer tests — DELETE /api/v1/courses/:id
// ---------------------------------------------------------------------------

describe('DELETE /api/v1/courses/:id', () => {
  it('returns 204 and soft-deletes the course', async () => {
    const app = getApp();
    const token = instructorToken();

    const course = await createCourse('instructor-1', {
      title: 'To Delete',
      description: 'Will be deleted',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    const res = await request(app)
      .delete(`/api/v1/courses/${course.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(204);

    // Verify the course is soft-deleted (unpublished), not removed
    const stored = mockCourses.get(course.id);
    expect(stored).toBeDefined(); // Row still exists
    expect(stored!['published']).toBe(false); // But unpublished
  });

  it('returns 404 when course does not belong to the instructor', async () => {
    const app = getApp();
    const token = instructorToken('other-instructor');

    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
      certificatePrice: 10,
    });

    const res = await request(app)
      .delete(`/api/v1/courses/${course.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// HTTP layer tests — POST /api/v1/courses/:id/publish
// ---------------------------------------------------------------------------

describe('POST /api/v1/courses/:id/publish', () => {
  it('returns 200 and sets published=true', async () => {
    const app = getApp();
    const token = instructorToken();

    const course = await createCourse('instructor-1', {
      title: 'Ready to Publish',
      description: 'Great content',
      category: 'Programming',
      difficulty: 'INTERMEDIATE',
      certificatePrice: 30,
    });

    const res = await request(app)
      .post(`/api/v1/courses/${course.id}/publish`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.course.published).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// HTTP layer tests — PUT /api/v1/courses/:id/lessons/reorder
// ---------------------------------------------------------------------------

describe('PUT /api/v1/courses/:id/lessons/reorder', () => {
  it('returns 200 when reorder is valid', async () => {
    const app = getApp();
    const token = instructorToken();

    const course = await createCourse('instructor-1', {
      title: 'Reorder Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    const lesson1 = await createLesson(course.id, 'instructor-1', {
      title: 'L1',
      contentType: 'TEXT',
      textContent: 'A',
    });
    const lesson2 = await createLesson(course.id, 'instructor-1', {
      title: 'L2',
      contentType: 'TEXT',
      textContent: 'B',
    });

    const res = await request(app)
      .put(`/api/v1/courses/${course.id}/lessons/reorder`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        lessons: [
          { lessonId: lesson1.id, order: 2 },
          { lessonId: lesson2.id, order: 1 },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.data.message).toBe('Lessons reordered successfully');
  });

  it('returns 422 for invalid lesson IDs', async () => {
    const app = getApp();
    const token = instructorToken();

    const course = await createCourse('instructor-1', {
      title: 'Test',
      description: 'Test',
      category: 'Test',
      difficulty: 'BEGINNER',
    });

    const res = await request(app)
      .put(`/api/v1/courses/${course.id}/lessons/reorder`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        lessons: [{ lessonId: 'fake-lesson-id', order: 1 }],
      });

    expect(res.status).toBe(422);
  });
});

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Property 7: Certificate Price Validation
// Feature: ai-elearning-platform, Property 7: Certificate Price Validation
// Validates: Requirements 2.4
// ---------------------------------------------------------------------------

describe('Property 7: Certificate Price Validation', () => {
  /**
   * For any certificatePrice value outside the range [$10.00, $50.00] (non-null),
   * the API should return HTTP 422 with a validation error and no course should be created.
   * All courses are FREE to enroll in -- certificatePrice only affects the verified cert fee.
   *
   * **Validates: Requirements 2.4**
   */
  it('any certificatePrice outside [10, 50] returns HTTP 422 and no course is created', async () => {
    const app = getApp();
    const token = instructorToken();

    await fc.assert(
      fc.asyncProperty(
        // Generate certificatePrices strictly outside [$10, $50].
        fc.oneof(
          // Prices below $10 (but not null -- null is valid)
          fc.integer({ min: -1000, max: 9 }),
          // Prices above $50
          fc.integer({ min: 51, max: 10000 }),
        ),
        async (invalidCertPrice) => {
          // Track course count before the request
          const courseCountBefore = mockCourses.size;

          const res = await request(app)
            .post('/api/v1/courses')
            .set('Authorization', `Bearer ${token}`)
            .send({
              title: 'Certificate Price Test Course',
              description: 'Testing certificate price validation',
              category: 'Test',
              difficulty: 'BEGINNER',
              certificatePrice: invalidCertPrice,
            });

          // Must return 422 (Req 2.4)
          if (res.status !== 422) return false;

          // No course should have been created
          const courseCountAfter = mockCourses.size;
          if (courseCountAfter !== courseCountBefore) return false;

          return true;
        },
      ),
      { numRuns: 100 },
    );
  });

  /**
   * Complementary: any certificatePrice within [$10, $50] should be accepted (no 422).
   * Also, omitting certificatePrice entirely (null) should be accepted.
   * This verifies the boundary conditions are correct.
   */
  it('any certificatePrice within [10, 50] is accepted (no 422)', async () => {
    const app = getApp();
    const token = instructorToken();

    await fc.assert(
      fc.asyncProperty(
        // Generate certificatePrices within [$10, $50] -- use integer steps for simplicity
        fc.integer({ min: CERTIFICATE_PRICE_MIN, max: CERTIFICATE_PRICE_MAX }),
        async (validCertPrice) => {
          mockCourses.clear(); // Reset between runs

          const res = await request(app)
            .post('/api/v1/courses')
            .set('Authorization', `Bearer ${token}`)
            .send({
              title: 'Valid Certificate Price Course',
              description: 'Testing valid certificate price',
              category: 'Test',
              difficulty: 'BEGINNER',
              certificatePrice: validCertPrice,
            });

          // Must NOT return 422 for valid certificate prices
          return res.status !== 422;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('null certificatePrice is accepted (no paid certificate offered)', async () => {
    const app = getApp();
    const token = instructorToken();

    // A course with no certificatePrice (null) should be created successfully.
    // All courses are free to enroll in -- null just means no paid cert is offered.
    const res = await request(app)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Free Certificate Course',
        description: 'No paid certificate offered',
        category: 'Test',
        difficulty: 'BEGINNER',
        // certificatePrice omitted -- defaults to null
      });

    expect(res.status).toBe(201);
    expect(res.body.data.course.certificatePrice).toBeNull();
  });
});

// Property 8: Enrollment Preservation on Course Modification
// Feature: ai-elearning-platform, Property 8: Enrollment Preservation on Course Modification
// Validates: Requirements 2.3, 2.8
// ---------------------------------------------------------------------------

describe('Property 8: Enrollment Preservation on Course Modification', () => {
  /**
   * For any course with existing enrollments, updating or deleting the course
   * should leave all enrollment records and learner progress data intact.
   *
   * **Validates: Requirements 2.3, 2.8**
   */
  it('updating a course leaves all enrollment records intact', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a number of enrollments to seed (1–5)
        fc.integer({ min: 1, max: 5 }),
        // Generate a new title for the update
        fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0),
        async (enrollmentCount, newTitle) => {
          mockCourses.clear();
          mockEnrollments.clear();
          mockLessonProgress.clear();

          // Create a course
          const course = await createCourse('instructor-1', {
            title: 'Original Title',
            description: 'Original description',
            category: 'Test',
            difficulty: 'BEGINNER',
            certificatePrice: 10,
          });

          // Seed enrollment records for this course
          for (let i = 0; i < enrollmentCount; i++) {
            const enrollmentId = `enrollment-${i}`;
            mockEnrollments.set(enrollmentId, {
              id: enrollmentId,
              learnerId: `learner-${i}`,
              courseId: course.id,
              enrolledAt: new Date(),
              completedAt: null,
            });
          }

          // Seed lesson progress records
          for (let i = 0; i < enrollmentCount; i++) {
            const progressId = `progress-${i}`;
            mockLessonProgress.set(progressId, {
              id: progressId,
              learnerId: `learner-${i}`,
              lessonId: `lesson-${i}`,
              status: 'IN_PROGRESS',
              playbackPosition: i * 30,
              startedAt: new Date(),
              completedAt: null,
              lastCheckpoint: new Date(),
            });
          }

          // Update the course
          await updateCourse(course.id, 'instructor-1', { title: newTitle });

          // Verify all enrollment records are still present and unchanged
          const enrollmentsAfter = Array.from(mockEnrollments.values()).filter(
            (e) => e['courseId'] === course.id,
          );
          if (enrollmentsAfter.length !== enrollmentCount) return false;

          // Verify all lesson progress records are still present and unchanged
          const progressAfter = mockLessonProgress.size;
          if (progressAfter !== enrollmentCount) return false;

          return true;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('deleting (soft-deleting) a course leaves all enrollment records intact', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a number of enrollments to seed (1–5)
        fc.integer({ min: 1, max: 5 }),
        async (enrollmentCount) => {
          mockCourses.clear();
          mockEnrollments.clear();
          mockLessonProgress.clear();

          // Create a course
          const course = await createCourse('instructor-1', {
            title: 'Course to Delete',
            description: 'Will be soft-deleted',
            category: 'Test',
            difficulty: 'BEGINNER',
            certificatePrice: 10,
          });

          // Seed enrollment records
          for (let i = 0; i < enrollmentCount; i++) {
            const enrollmentId = `enrollment-${i}`;
            mockEnrollments.set(enrollmentId, {
              id: enrollmentId,
              learnerId: `learner-${i}`,
              courseId: course.id,
              enrolledAt: new Date(),
              completedAt: null,
            });
          }

          // Seed lesson progress records
          for (let i = 0; i < enrollmentCount; i++) {
            const progressId = `progress-${i}`;
            mockLessonProgress.set(progressId, {
              id: progressId,
              learnerId: `learner-${i}`,
              lessonId: `lesson-${i}`,
              status: 'COMPLETED',
              playbackPosition: null,
              startedAt: new Date(),
              completedAt: new Date(),
              lastCheckpoint: new Date(),
            });
          }

          // Soft-delete the course
          await deleteCourse(course.id, 'instructor-1');

          // Verify the course row still exists (soft-delete, not hard-delete)
          const courseRow = mockCourses.get(course.id);
          if (!courseRow) return false;
          if (courseRow['published'] !== false) return false;

          // Verify all enrollment records are still present (Req 2.8)
          const enrollmentsAfter = Array.from(mockEnrollments.values()).filter(
            (e) => e['courseId'] === course.id,
          );
          if (enrollmentsAfter.length !== enrollmentCount) return false;

          // Verify all lesson progress records are still present (Req 2.8)
          if (mockLessonProgress.size !== enrollmentCount) return false;

          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 9: Lesson Reorder Preserves Progress
// Feature: ai-elearning-platform, Property 9: Lesson Reorder Preserves Progress
// Validates: Requirements 2.7
// ---------------------------------------------------------------------------

describe('Property 9: Lesson Reorder Preserves Progress', () => {
  /**
   * For any course with learner progress records, reordering lessons should
   * not modify any learner's progress data.
   *
   * **Validates: Requirements 2.7**
   */
  it('reordering lessons does not modify any learner progress data', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a number of lessons to create (2–5)
        fc.integer({ min: 2, max: 5 }),
        // Generate a number of progress records per lesson (1–3)
        fc.integer({ min: 1, max: 3 }),
        async (lessonCount, progressPerLesson) => {
          mockCourses.clear();
          mockLessons.clear();
          mockLessonProgress.clear();

          // Create a course
          const course = await createCourse('instructor-1', {
            title: 'Reorder Test',
            description: 'Test',
            category: 'Test',
            difficulty: 'BEGINNER',
                });

          // Create lessons
          const lessons = [];
          for (let i = 0; i < lessonCount; i++) {
            const lesson = await createLesson(course.id, 'instructor-1', {
              title: `Lesson ${i + 1}`,
              contentType: 'TEXT',
              textContent: `Content ${i + 1}`,
            });
            lessons.push(lesson);
          }

          // Seed progress records for each lesson
          const progressSnapshot: Record<string, Record<string, unknown>> = {};
          for (const lesson of lessons) {
            for (let j = 0; j < progressPerLesson; j++) {
              const progressId = `progress-${lesson.id}-${j}`;
              const progressRecord = {
                id: progressId,
                learnerId: `learner-${j}`,
                lessonId: lesson.id,
                status: j % 2 === 0 ? 'COMPLETED' : 'IN_PROGRESS',
                playbackPosition: j * 60,
                startedAt: new Date(),
                completedAt: j % 2 === 0 ? new Date() : null,
                lastCheckpoint: new Date(),
              };
              mockLessonProgress.set(progressId, progressRecord);
              progressSnapshot[progressId] = { ...progressRecord };
            }
          }

          // Build a reversed reorder (swap all lessons)
          const reorderEntries = lessons.map((lesson, idx) => ({
            lessonId: lesson.id,
            order: lessonCount - idx, // Reverse the order
          }));

          // Perform the reorder
          await reorderLessons(course.id, 'instructor-1', reorderEntries);

          // Verify that NO progress record was modified
          for (const [progressId, originalRecord] of Object.entries(progressSnapshot)) {
            const currentRecord = mockLessonProgress.get(progressId);
            if (!currentRecord) return false; // Record was deleted — property fails

            // Check that key progress fields are unchanged
            if (currentRecord['status'] !== originalRecord['status']) return false;
            if (currentRecord['lessonId'] !== originalRecord['lessonId']) return false;
            if (currentRecord['learnerId'] !== originalRecord['learnerId']) return false;
            if (currentRecord['playbackPosition'] !== originalRecord['playbackPosition']) return false;
          }

          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});
