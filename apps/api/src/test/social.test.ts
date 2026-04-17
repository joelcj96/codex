/**
 * Social Graph Tests
 * ===================
 * Unit tests and property-based tests for the Social Graph Service and routes.
 *
 * Covers:
 *   - followUser()       — create Follow record, emit NEW_FOLLOWER notification
 *   - unfollowUser()     — delete Follow record
 *   - getFeed()          — paginated feed from followed users, ordered by recency
 *   - createPost()       — create Post record
 *   - getPost()          — retrieve post with comments and reactions
 *   - createComment()    — add Comment to a Post
 *   - createReaction()   — upsert Reaction on a Post
 *   - createChannel()    — create course-specific Channel
 *   - isEnrolledInCourse() — enrollment check for channel access
 *
 * Property-based tests (fast-check, Properties 31–35):
 *   - Property 31: Follow/Unfollow Round Trip (Req 8.1)
 *   - Property 32: Feed Chronological Ordering (Req 8.3)
 *   - Property 33: Post Visibility to Followers (Req 8.4)
 *   - Property 34: Comment and Reaction Association (Req 8.6)
 *   - Property 35: Channel Access Control (Req 8.7)
 *
 * Mocking strategy:
 *   - Prisma is mocked with in-memory stores to avoid a real database
 *   - Notification service is mocked to capture emitted notifications
 *   - Storage service is mocked to avoid real S3/R2 uploads
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';

// ---------------------------------------------------------------------------
// Hoist shared mock state so vi.mock factories can access it
// ---------------------------------------------------------------------------

const {
  mockFollows,
  mockPosts,
  mockComments,
  mockReactions,
  mockChannels,
  mockEnrollments,
  mockCourses,
  mockUsers,
  mockNotifications,
  createNotificationMock,
  mockPrisma,
  mockStorageService,
  mockRedisClient,
  mockStore,
} = vi.hoisted(() => {
  // ── In-memory data stores ──────────────────────────────────────────────────

  /** Follow records keyed by "followerId:followingId" */
  const mockFollows = new Map<string, Record<string, unknown>>();

  /** Post records keyed by postId */
  const mockPosts = new Map<string, Record<string, unknown>>();

  /** Comment records keyed by commentId */
  const mockComments = new Map<string, Record<string, unknown>>();

  /** Reaction records keyed by "postId:userId" */
  const mockReactions = new Map<string, Record<string, unknown>>();

  /** Channel records keyed by channelId */
  const mockChannels = new Map<string, Record<string, unknown>>();

  /** Enrollment records keyed by "learnerId:courseId" */
  const mockEnrollments = new Map<string, Record<string, unknown>>();

  /** Course records keyed by courseId */
  const mockCourses = new Map<string, Record<string, unknown>>();

  /** User records keyed by userId */
  const mockUsers = new Map<string, Record<string, unknown>>();

  /** Captured notifications */
  const mockNotifications: Array<Record<string, unknown>> = [];

  // Notification mock — captures all emitted notifications
  const createNotificationMock = vi.fn(async (
    userId: string,
    type: string,
    payload: Record<string, unknown>,
  ) => {
    const notification = {
      id: `notif-${mockNotifications.length}`,
      userId,
      type,
      payload,
      read: false,
    };
    mockNotifications.push(notification);
    return notification;
  });

  // ── In-memory Redis store (needed for rate limiter middleware) ─────────────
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
    expire: async (_key: string, _ttl: number) => 1 as const,
    ttl: async (_key: string) => 55,
    quit: async () => undefined,
    zIncrBy: async (_key: string, _increment: number, _member: string) => 0,
    zRangeWithScores: async (_key: string, _start: number, _stop: number) => [],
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

  // Counter for generating unique IDs
  let _idCounter = 0;
  const nextId = (prefix: string) => `${prefix}-${++_idCounter}`;

  // ── Mock Prisma client ─────────────────────────────────────────────────────
  const mockPrisma = {
    follow: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const key = `${data['followerId']}:${data['followingId']}`;
        // Simulate unique constraint violation if already exists
        if (mockFollows.has(key)) {
          const err = new Error('Unique constraint failed') as Error & { code: string };
          err.code = 'P2002';
          throw err;
        }
        const follow = { ...data, createdAt: new Date() };
        mockFollows.set(key, follow);
        return follow;
      }),
      findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const compound = where['followerId_followingId'] as Record<string, string>;
        if (compound) {
          const key = `${compound['followerId']}:${compound['followingId']}`;
          return mockFollows.get(key) ?? null;
        }
        return null;
      }),
      delete: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const compound = where['followerId_followingId'] as Record<string, string>;
        const key = `${compound['followerId']}:${compound['followingId']}`;
        const existing = mockFollows.get(key);
        if (!existing) throw new Error('Record not found');
        mockFollows.delete(key);
        return existing;
      }),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const followerId = where['followerId'] as string;
        return Array.from(mockFollows.values()).filter(
          (f) => f['followerId'] === followerId,
        );
      }),
    },
    post: {
      create: vi.fn(async ({ data, include }: { data: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const post = {
          id: nextId('post'),
          ...data,
          createdAt: new Date(),
          comments: [],
          reactions: [],
        };
        mockPosts.set(post.id as string, post);
        // Attach author info if include.author is requested
        if (include?.['author']) {
          const author = mockUsers.get(data['authorId'] as string);
          return { ...post, author: author ?? { id: data['authorId'], displayName: 'Test User', avatarUrl: null } };
        }
        return post;
      }),
      findUnique: vi.fn(async ({ where, include }: { where: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const post = mockPosts.get(where['id'] as string);
        if (!post) return null;
        // Attach comments and reactions if requested
        const result = { ...post };
        if (include?.['comments']) {
          result['comments'] = Array.from(mockComments.values()).filter(
            (c) => c['postId'] === post['id'],
          );
        }
        if (include?.['reactions']) {
          result['reactions'] = Array.from(mockReactions.values()).filter(
            (r) => r['postId'] === post['id'],
          );
        }
        if (include?.['author']) {
          const author = mockUsers.get(post['authorId'] as string);
          result['author'] = author ?? { id: post['authorId'], displayName: 'Test User', avatarUrl: null };
        }
        return result;
      }),
      findMany: vi.fn(async ({ where, orderBy, skip, take, include }: {
        where: Record<string, unknown>;
        orderBy?: Record<string, unknown>;
        skip?: number;
        take?: number;
        include?: Record<string, unknown>;
      }) => {
        const authorIds = (where['authorId'] as { in: string[] })?.in ?? [];
        let posts = Array.from(mockPosts.values()).filter(
          (p) => authorIds.includes(p['authorId'] as string),
        );
        // Sort by createdAt DESC (most recent first)
        if (orderBy && (orderBy as Record<string, string>)['createdAt'] === 'desc') {
          posts.sort((a, b) =>
            new Date(b['createdAt'] as Date).getTime() -
            new Date(a['createdAt'] as Date).getTime(),
          );
        }
        // Apply pagination
        const start = skip ?? 0;
        const end = take ? start + take : posts.length;
        posts = posts.slice(start, end);
        // Attach includes
        return posts.map((p) => {
          const result = { ...p };
          if (include?.['author']) {
            const author = mockUsers.get(p['authorId'] as string);
            result['author'] = author ?? { id: p['authorId'], displayName: 'Test User', avatarUrl: null };
          }
          if (include?.['reactions']) {
            result['reactions'] = Array.from(mockReactions.values()).filter(
              (r) => r['postId'] === p['id'],
            );
          }
          if (include?.['_count']) {
            result['_count'] = {
              comments: Array.from(mockComments.values()).filter(
                (c) => c['postId'] === p['id'],
              ).length,
            };
          }
          return result;
        });
      }),
      count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const authorIds = (where['authorId'] as { in: string[] })?.in ?? [];
        return Array.from(mockPosts.values()).filter(
          (p) => authorIds.includes(p['authorId'] as string),
        ).length;
      }),
    },
    comment: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const comment = { id: nextId('comment'), ...data, createdAt: new Date() };
        mockComments.set(comment.id as string, comment);
        return comment;
      }),
    },
    reaction: {
      upsert: vi.fn(async ({ where, create, update }: {
        where: Record<string, unknown>;
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const compound = where['postId_userId'] as Record<string, string>;
        const key = `${compound['postId']}:${compound['userId']}`;
        const existing = mockReactions.get(key);
        if (existing) {
          const updated = { ...existing, ...update };
          mockReactions.set(key, updated);
          return updated;
        }
        const reaction = { ...create, createdAt: new Date() };
        mockReactions.set(key, reaction);
        return reaction;
      }),
    },
    channel: {
      create: vi.fn(async ({ data, include }: { data: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const channel = { id: nextId('channel'), ...data, createdAt: new Date() };
        mockChannels.set(channel.id as string, channel);
        if (include?.['course']) {
          const course = mockCourses.get(data['courseId'] as string);
          return { ...channel, course: course ?? null };
        }
        return channel;
      }),
    },
    enrollment: {
      findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const compound = where['learnerId_courseId'] as Record<string, string>;
        if (compound) {
          const key = `${compound['learnerId']}:${compound['courseId']}`;
          return mockEnrollments.get(key) ?? null;
        }
        return null;
      }),
    },
    course: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const course = mockCourses.get(where['id'] as string);
        if (!course) return null;
        if (where['instructorId'] && course['instructorId'] !== where['instructorId']) return null;
        // Attach channel if it exists
        const channel = Array.from(mockChannels.values()).find(
          (c) => c['courseId'] === course['id'],
        );
        return { ...course, channel: channel ?? null };
      }),
    },
    user: {
      findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return mockUsers.get(where['id'] as string) ?? null;
      }),
    },
  };

  // Storage service mock — returns a placeholder URL
  const mockStorageService = {
    uploadLessonFile: vi.fn(async (_courseId: string, file: { originalName: string }) => ({
      url: `https://storage.example.com/posts/${file.originalName}`,
      key: `posts/${file.originalName}`,
    })),
  };

  return {
    mockFollows,
    mockPosts,
    mockComments,
    mockReactions,
    mockChannels,
    mockEnrollments,
    mockCourses,
    mockUsers,
    mockNotifications,
    createNotificationMock,
    mockPrisma,
    mockStorageService,
    mockRedisClient,
    mockStore,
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

vi.mock('../services/notification.service.js', () => ({
  createNotification: createNotificationMock,
}));

vi.mock('../services/storage.service.js', () => ({
  uploadLessonFile: mockStorageService.uploadLessonFile,
}));

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are set up
// ---------------------------------------------------------------------------

import { createApp } from '../app.js';
import {
  followUser,
  unfollowUser,
  getFeed,
  createPost,
  getPost,
  createComment,
  createReaction,
  createChannel,
  isEnrolledInCourse,
  CannotFollowSelfError,
  AlreadyFollowingError,
  NotFollowingError,
  PostNotFoundError,
  ChannelAlreadyExistsError,
  CourseNotFoundError,
} from '../services/social.service.js';
import { signAccessToken } from '../services/auth.service.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Generates a valid JWT for a learner user */
function learnerToken(userId = 'learner-1') {
  return signAccessToken(userId, 'LEARNER', 'learner@test.com');
}

/** Generates a valid JWT for an instructor user */
function instructorToken(userId = 'instructor-1') {
  return signAccessToken(userId, 'INSTRUCTOR', 'instructor@test.com');
}

/** Seeds a user in the mock store */
function seedUser(id: string, displayName = 'Test User') {
  const user = { id, displayName, avatarUrl: null, role: 'LEARNER' };
  mockUsers.set(id, user);
  return user;
}

/** Seeds a course in the mock store */
function seedCourse(id: string, instructorId: string) {
  const course = { id, instructorId, title: `Course ${id}`, channel: null };
  mockCourses.set(id, course);
  return course;
}

/** Seeds an enrollment in the mock store */
function seedEnrollment(learnerId: string, courseId: string) {
  const key = `${learnerId}:${courseId}`;
  const enrollment = { id: `enroll-${key}`, learnerId, courseId, enrolledAt: new Date() };
  mockEnrollments.set(key, enrollment);
  return enrollment;
}

/** Seeds a post in the mock store with a specific createdAt timestamp */
function seedPost(
  id: string,
  authorId: string,
  content: string,
  createdAt: Date = new Date(),
) {
  const post = { id, authorId, content, imageUrl: null, createdAt, comments: [], reactions: [] };
  mockPosts.set(id, post);
  return post;
}

/** Seeds a follow relationship in the mock store */
function seedFollow(followerId: string, followingId: string) {
  const key = `${followerId}:${followingId}`;
  const follow = { followerId, followingId, createdAt: new Date() };
  mockFollows.set(key, follow);
  return follow;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Clear all in-memory state before each test
  mockFollows.clear();
  mockPosts.clear();
  mockComments.clear();
  mockReactions.clear();
  mockChannels.clear();
  mockEnrollments.clear();
  mockCourses.clear();
  mockUsers.clear();
  mockStore.clear();
  mockNotifications.length = 0;

  // Reset all mock call histories
  createNotificationMock.mockClear();
  mockStorageService.uploadLessonFile.mockClear();
  mockRedisClient.set.mockClear();
  mockRedisClient.get.mockClear();
  mockRedisClient.del.mockClear();
  mockRedisClient.incr.mockClear();
  Object.values(mockPrisma).forEach((model) => {
    Object.values(model as Record<string, ReturnType<typeof vi.fn>>).forEach((fn) => {
      if (typeof fn.mockClear === 'function') fn.mockClear();
    });
  });
});

// ===========================================================================
// Unit tests — followUser
// ===========================================================================

describe('followUser', () => {
  it('creates a Follow record', async () => {
    seedUser('user-a');
    seedUser('user-b');

    const follow = await followUser('user-a', 'user-b');

    expect(follow).toBeDefined();
    expect(follow.followerId).toBe('user-a');
    expect(follow.followingId).toBe('user-b');
  });

  it('emits a NEW_FOLLOWER notification to the followed user', async () => {
    seedUser('user-a', 'Alice');
    seedUser('user-b');

    await followUser('user-a', 'user-b');

    const notifs = mockNotifications.filter((n) => n['type'] === 'NEW_FOLLOWER');
    expect(notifs).toHaveLength(1);
    expect(notifs[0]!['userId']).toBe('user-b');
    expect((notifs[0]!['payload'] as Record<string, unknown>)['followerId']).toBe('user-a');
  });

  it('throws CannotFollowSelfError when following self', async () => {
    await expect(followUser('user-a', 'user-a')).rejects.toThrow(CannotFollowSelfError);
  });

  it('throws AlreadyFollowingError when follow already exists', async () => {
    seedUser('user-a');
    seedUser('user-b');
    seedFollow('user-a', 'user-b');

    await expect(followUser('user-a', 'user-b')).rejects.toThrow(AlreadyFollowingError);
  });
});

// ===========================================================================
// Unit tests — unfollowUser
// ===========================================================================

describe('unfollowUser', () => {
  it('deletes the Follow record', async () => {
    seedFollow('user-a', 'user-b');

    await unfollowUser('user-a', 'user-b');

    // The follow should no longer exist
    const key = 'user-a:user-b';
    expect(mockFollows.has(key)).toBe(false);
  });

  it('throws NotFollowingError when follow does not exist', async () => {
    await expect(unfollowUser('user-a', 'user-b')).rejects.toThrow(NotFollowingError);
  });
});

// ===========================================================================
// Unit tests — getFeed
// ===========================================================================

describe('getFeed', () => {
  it('returns an empty feed when user follows nobody', async () => {
    const result = await getFeed('user-a');

    expect(result.posts).toEqual([]);
    expect(result.total).toBe(0);
  });

  it('returns posts from followed users only', async () => {
    // user-a follows user-b but not user-c
    seedFollow('user-a', 'user-b');
    seedPost('post-1', 'user-b', 'Hello from B');
    seedPost('post-2', 'user-c', 'Hello from C');

    const result = await getFeed('user-a');

    expect(result.posts).toHaveLength(1);
    expect((result.posts[0] as Record<string, unknown>)['id']).toBe('post-1');
  });

  it('returns posts ordered by createdAt DESC', async () => {
    seedFollow('user-a', 'user-b');

    // Create posts with different timestamps
    const older = new Date('2024-01-01T10:00:00Z');
    const newer = new Date('2024-01-02T10:00:00Z');
    seedPost('post-old', 'user-b', 'Older post', older);
    seedPost('post-new', 'user-b', 'Newer post', newer);

    const result = await getFeed('user-a');

    // Most recent post should be first
    expect((result.posts[0] as Record<string, unknown>)['id']).toBe('post-new');
    expect((result.posts[1] as Record<string, unknown>)['id']).toBe('post-old');
  });

  it('respects pagination parameters', async () => {
    seedFollow('user-a', 'user-b');

    // Create 5 posts
    for (let i = 1; i <= 5; i++) {
      seedPost(`post-${i}`, 'user-b', `Post ${i}`, new Date(i * 1000));
    }

    const result = await getFeed('user-a', 1, 3);

    expect(result.posts).toHaveLength(3);
    expect(result.pageSize).toBe(3);
    expect(result.totalPages).toBe(2);
  });
});

// ===========================================================================
// Unit tests — createPost
// ===========================================================================

describe('createPost', () => {
  it('creates a Post record', async () => {
    const post = await createPost('user-a', 'Hello world');

    expect(post).toBeDefined();
    expect(post.authorId).toBe('user-a');
    expect(post.content).toBe('Hello world');
    expect(post.imageUrl).toBeNull();
  });

  it('stores the imageUrl when provided', async () => {
    const post = await createPost('user-a', 'With image', 'https://example.com/img.jpg');

    expect(post.imageUrl).toBe('https://example.com/img.jpg');
  });
});

// ===========================================================================
// Unit tests — getPost
// ===========================================================================

describe('getPost', () => {
  it('returns the post with comments and reactions', async () => {
    seedPost('post-1', 'user-a', 'Test post');

    const post = await getPost('post-1');

    expect(post).toBeDefined();
    expect(post.id).toBe('post-1');
    expect(Array.isArray(post.comments)).toBe(true);
    expect(Array.isArray(post.reactions)).toBe(true);
  });

  it('throws PostNotFoundError when post does not exist', async () => {
    await expect(getPost('non-existent')).rejects.toThrow(PostNotFoundError);
  });
});

// ===========================================================================
// Unit tests — createComment
// ===========================================================================

describe('createComment', () => {
  it('creates a Comment record associated with the post', async () => {
    seedPost('post-1', 'user-a', 'Test post');

    const comment = await createComment('post-1', 'user-b', 'Great post!');

    expect(comment).toBeDefined();
    expect(comment.postId).toBe('post-1');
    expect(comment.authorId).toBe('user-b');
    expect(comment.content).toBe('Great post!');
  });

  it('throws PostNotFoundError when post does not exist', async () => {
    await expect(createComment('non-existent', 'user-b', 'Comment')).rejects.toThrow(PostNotFoundError);
  });
});

// ===========================================================================
// Unit tests — createReaction
// ===========================================================================

describe('createReaction', () => {
  it('creates a Reaction record', async () => {
    seedPost('post-1', 'user-a', 'Test post');

    const reaction = await createReaction('post-1', 'user-b', '👍');

    expect(reaction).toBeDefined();
    expect(reaction.postId).toBe('post-1');
    expect(reaction.userId).toBe('user-b');
    expect(reaction.emoji).toBe('👍');
  });

  it('updates the emoji on duplicate reaction (upsert)', async () => {
    seedPost('post-1', 'user-a', 'Test post');

    // First reaction
    await createReaction('post-1', 'user-b', '👍');
    // Update to a different emoji
    const updated = await createReaction('post-1', 'user-b', '❤️');

    expect(updated.emoji).toBe('❤️');
    // Only one reaction should exist for this user/post pair
    const key = 'post-1:user-b';
    expect(mockReactions.has(key)).toBe(true);
  });

  it('throws PostNotFoundError when post does not exist', async () => {
    await expect(createReaction('non-existent', 'user-b', '👍')).rejects.toThrow(PostNotFoundError);
  });
});

// ===========================================================================
// Unit tests — createChannel
// ===========================================================================

describe('createChannel', () => {
  it('creates a Channel for a course owned by the instructor', async () => {
    seedCourse('course-1', 'instructor-1');

    const channel = await createChannel('instructor-1', 'course-1', 'General');

    expect(channel).toBeDefined();
    expect(channel.courseId).toBe('course-1');
    expect(channel.name).toBe('General');
  });

  it('throws CourseNotFoundError when course does not exist', async () => {
    await expect(createChannel('instructor-1', 'non-existent', 'General')).rejects.toThrow(CourseNotFoundError);
  });

  it('throws CourseNotFoundError when instructor does not own the course', async () => {
    seedCourse('course-1', 'instructor-2');

    await expect(createChannel('instructor-1', 'course-1', 'General')).rejects.toThrow(CourseNotFoundError);
  });

  it('throws ChannelAlreadyExistsError when channel already exists', async () => {
    seedCourse('course-1', 'instructor-1');
    // Seed an existing channel for this course
    const existingChannel = { id: 'chan-1', courseId: 'course-1', name: 'Existing' };
    mockChannels.set('chan-1', existingChannel);
    // Update the course to reference the channel
    mockCourses.set('course-1', { id: 'course-1', instructorId: 'instructor-1', title: 'Course 1', channel: existingChannel });

    await expect(createChannel('instructor-1', 'course-1', 'New Channel')).rejects.toThrow(ChannelAlreadyExistsError);
  });
});

// ===========================================================================
// Unit tests — isEnrolledInCourse
// ===========================================================================

describe('isEnrolledInCourse', () => {
  it('returns true when user is enrolled', async () => {
    seedEnrollment('learner-1', 'course-1');

    const enrolled = await isEnrolledInCourse('learner-1', 'course-1');

    expect(enrolled).toBe(true);
  });

  it('returns false when user is not enrolled', async () => {
    const enrolled = await isEnrolledInCourse('learner-1', 'course-1');

    expect(enrolled).toBe(false);
  });
});

// ===========================================================================
// HTTP layer tests — Follow/Unfollow endpoints
// ===========================================================================

describe('POST /api/v1/users/:id/follow', () => {
  it('returns 201 when following a user', async () => {
    const app = createApp();
    const token = learnerToken('user-a');
    seedUser('user-a');
    seedUser('user-b');

    const res = await request(app)
      .post('/api/v1/users/user-b/follow')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(201);
    expect(res.body.data.follow).toBeDefined();
  });

  it('returns 401 when not authenticated', async () => {
    const app = createApp();

    const res = await request(app).post('/api/v1/users/user-b/follow');

    expect(res.status).toBe(401);
  });

  it('returns 400 when trying to follow self', async () => {
    const app = createApp();
    const token = learnerToken('user-a');

    const res = await request(app)
      .post('/api/v1/users/user-a/follow')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
  });

  it('returns 409 when already following', async () => {
    const app = createApp();
    const token = learnerToken('user-a');
    seedUser('user-a');
    seedUser('user-b');
    seedFollow('user-a', 'user-b');

    const res = await request(app)
      .post('/api/v1/users/user-b/follow')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(409);
  });
});

describe('DELETE /api/v1/users/:id/follow', () => {
  it('returns 204 when unfollowing a user', async () => {
    const app = createApp();
    const token = learnerToken('user-a');
    seedFollow('user-a', 'user-b');

    const res = await request(app)
      .delete('/api/v1/users/user-b/follow')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(204);
  });

  it('returns 404 when not following the user', async () => {
    const app = createApp();
    const token = learnerToken('user-a');

    const res = await request(app)
      .delete('/api/v1/users/user-b/follow')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

// ===========================================================================
// HTTP layer tests — Feed endpoint
// ===========================================================================

describe('GET /api/v1/feed', () => {
  it('returns 200 with feed data for authenticated user', async () => {
    const app = createApp();
    const token = learnerToken('user-a');

    const res = await request(app)
      .get('/api/v1/feed')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.posts).toBeDefined();
    expect(Array.isArray(res.body.data.posts)).toBe(true);
  });

  it('returns 401 when not authenticated', async () => {
    const app = createApp();

    const res = await request(app).get('/api/v1/feed');

    expect(res.status).toBe(401);
  });

  it('returns posts from followed users in descending order', async () => {
    const app = createApp();
    const token = learnerToken('user-a');
    seedFollow('user-a', 'user-b');

    const older = new Date('2024-01-01T10:00:00Z');
    const newer = new Date('2024-01-02T10:00:00Z');
    seedPost('post-old', 'user-b', 'Older', older);
    seedPost('post-new', 'user-b', 'Newer', newer);

    const res = await request(app)
      .get('/api/v1/feed')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const posts = res.body.data.posts;
    expect(posts[0].id).toBe('post-new');
    expect(posts[1].id).toBe('post-old');
  });
});

// ===========================================================================
// HTTP layer tests — Posts endpoints
// ===========================================================================

describe('POST /api/v1/posts', () => {
  it('returns 201 when creating a post', async () => {
    const app = createApp();
    const token = learnerToken('user-a');

    const res = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${token}`)
      .field('content', 'Hello world!');

    expect(res.status).toBe(201);
    expect(res.body.data.post).toBeDefined();
    expect(res.body.data.post.content).toBe('Hello world!');
  });

  it('returns 401 when not authenticated', async () => {
    const app = createApp();

    const res = await request(app)
      .post('/api/v1/posts')
      .field('content', 'Hello world!');

    expect(res.status).toBe(401);
  });

  it('returns 422 when content is missing', async () => {
    const app = createApp();
    const token = learnerToken('user-a');

    const res = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${token}`)
      .field('content', '');

    expect(res.status).toBe(422);
  });
});

describe('GET /api/v1/posts/:id', () => {
  it('returns 200 with post data including comments and reactions', async () => {
    const app = createApp();
    const token = learnerToken('user-a');
    seedPost('post-1', 'user-b', 'Test post');

    const res = await request(app)
      .get('/api/v1/posts/post-1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.post.id).toBe('post-1');
    expect(Array.isArray(res.body.data.post.comments)).toBe(true);
    expect(Array.isArray(res.body.data.post.reactions)).toBe(true);
  });

  it('returns 404 when post does not exist', async () => {
    const app = createApp();
    const token = learnerToken('user-a');

    const res = await request(app)
      .get('/api/v1/posts/non-existent')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

describe('POST /api/v1/posts/:id/comments', () => {
  it('returns 201 when adding a comment', async () => {
    const app = createApp();
    const token = learnerToken('user-b');
    seedPost('post-1', 'user-a', 'Test post');

    const res = await request(app)
      .post('/api/v1/posts/post-1/comments')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'Great post!' });

    expect(res.status).toBe(201);
    expect(res.body.data.comment.content).toBe('Great post!');
    expect(res.body.data.comment.postId).toBe('post-1');
  });

  it('returns 404 when post does not exist', async () => {
    const app = createApp();
    const token = learnerToken('user-b');

    const res = await request(app)
      .post('/api/v1/posts/non-existent/comments')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'Comment' });

    expect(res.status).toBe(404);
  });
});

describe('POST /api/v1/posts/:id/reactions', () => {
  it('returns 201 when adding a reaction', async () => {
    const app = createApp();
    const token = learnerToken('user-b');
    seedPost('post-1', 'user-a', 'Test post');

    const res = await request(app)
      .post('/api/v1/posts/post-1/reactions')
      .set('Authorization', `Bearer ${token}`)
      .send({ emoji: '👍' });

    expect(res.status).toBe(201);
    expect(res.body.data.reaction.emoji).toBe('👍');
  });

  it('returns 404 when post does not exist', async () => {
    const app = createApp();
    const token = learnerToken('user-b');

    const res = await request(app)
      .post('/api/v1/posts/non-existent/reactions')
      .set('Authorization', `Bearer ${token}`)
      .send({ emoji: '👍' });

    expect(res.status).toBe(404);
  });
});

// ===========================================================================
// HTTP layer tests — Channels endpoint
// ===========================================================================

describe('POST /api/v1/channels', () => {
  it('returns 201 when instructor creates a channel', async () => {
    const app = createApp();
    const token = instructorToken('instructor-1');
    seedCourse('course-1', 'instructor-1');

    const res = await request(app)
      .post('/api/v1/channels')
      .set('Authorization', `Bearer ${token}`)
      .send({ courseId: 'course-1', name: 'General Discussion' });

    expect(res.status).toBe(201);
    expect(res.body.data.channel.name).toBe('General Discussion');
    expect(res.body.data.channel.courseId).toBe('course-1');
  });

  it('returns 403 when a learner tries to create a channel', async () => {
    const app = createApp();
    const token = learnerToken('learner-1');

    const res = await request(app)
      .post('/api/v1/channels')
      .set('Authorization', `Bearer ${token}`)
      .send({ courseId: 'course-1', name: 'General' });

    expect(res.status).toBe(403);
  });

  it('returns 404 when course does not exist', async () => {
    const app = createApp();
    const token = instructorToken('instructor-1');

    const res = await request(app)
      .post('/api/v1/channels')
      .set('Authorization', `Bearer ${token}`)
      .send({ courseId: 'non-existent', name: 'General' });

    expect(res.status).toBe(404);
  });

  it('returns 409 when channel already exists for the course', async () => {
    const app = createApp();
    const token = instructorToken('instructor-1');
    const existingChannel = { id: 'chan-1', courseId: 'course-1', name: 'Existing' };
    mockChannels.set('chan-1', existingChannel);
    mockCourses.set('course-1', {
      id: 'course-1',
      instructorId: 'instructor-1',
      title: 'Course 1',
      channel: existingChannel,
    });

    const res = await request(app)
      .post('/api/v1/channels')
      .set('Authorization', `Bearer ${token}`)
      .send({ courseId: 'course-1', name: 'New Channel' });

    expect(res.status).toBe(409);
  });
});

// ===========================================================================
// Property-based tests
// ===========================================================================

// ---------------------------------------------------------------------------
// Property 31: Follow/Unfollow Round Trip
// Validates: Requirements 8.1
// ---------------------------------------------------------------------------

/**
 * Property 31: Follow/Unfollow Round Trip
 *
 * For any pair of users, following then unfollowing should result in no
 * follow relationship existing between them.
 *
 * **Validates: Requirements 8.1**
 */
describe('Property 31: Follow/Unfollow Round Trip', () => {
  it('property: following then unfollowing leaves no follow relationship', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate two distinct user IDs
        fc.string({ minLength: 3, maxLength: 10 }).filter((s) => /^[a-z]+$/.test(s)),
        fc.string({ minLength: 3, maxLength: 10 }).filter((s) => /^[a-z]+$/.test(s)),
        async (userA, userB) => {
          // Skip if the two IDs happen to be the same (self-follow is invalid)
          if (userA === userB) return true;

          // Reset state for each iteration
          mockFollows.clear();
          mockUsers.clear();
          mockNotifications.length = 0;
          createNotificationMock.mockClear();

          // Seed both users
          seedUser(userA);
          seedUser(userB);

          // Step 1: Follow
          await followUser(userA, userB);

          // Verify the follow exists
          const followKey = `${userA}:${userB}`;
          const followExists = mockFollows.has(followKey);
          if (!followExists) return false;

          // Step 2: Unfollow
          await unfollowUser(userA, userB);

          // Verify the follow no longer exists
          const followGone = !mockFollows.has(followKey);
          return followGone;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 32: Feed Chronological Ordering
// Validates: Requirements 8.3
// ---------------------------------------------------------------------------

/**
 * Property 32: Feed Chronological Ordering
 *
 * For any learner's feed, all feed items should be from users the learner
 * follows and should be ordered in descending chronological order (most
 * recent first).
 *
 * **Validates: Requirements 8.3**
 */
describe('Property 32: Feed Chronological Ordering', () => {
  it('property: feed items are ordered by createdAt DESC', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate 2–6 posts with distinct timestamps (offsets in seconds)
        fc.array(fc.integer({ min: 1, max: 10000 }), { minLength: 2, maxLength: 6 }),
        async (offsets) => {
          // Reset state
          mockFollows.clear();
          mockPosts.clear();
          mockUsers.clear();

          const viewerId = 'viewer';
          const authorId = 'author';
          seedUser(viewerId);
          seedUser(authorId);
          seedFollow(viewerId, authorId);

          // Create posts with timestamps derived from offsets
          const baseTime = new Date('2024-01-01T00:00:00Z').getTime();
          offsets.forEach((offset, i) => {
            seedPost(
              `post-${i}`,
              authorId,
              `Post ${i}`,
              new Date(baseTime + offset * 1000),
            );
          });

          const result = await getFeed(viewerId);

          // Verify all posts are from the followed author
          const allFromAuthor = result.posts.every(
            (p) => (p as Record<string, unknown>)['authorId'] === authorId,
          );
          if (!allFromAuthor) return false;

          // Verify descending chronological order
          for (let i = 0; i < result.posts.length - 1; i++) {
            const current = new Date((result.posts[i] as Record<string, unknown>)['createdAt'] as Date);
            const next = new Date((result.posts[i + 1] as Record<string, unknown>)['createdAt'] as Date);
            if (current < next) return false; // Not in descending order
          }

          return true;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 33: Post Visibility to Followers
// Validates: Requirements 8.4
// ---------------------------------------------------------------------------

/**
 * Property 33: Post Visibility to Followers
 *
 * For any post created by a user, the post should appear in the feeds of
 * all users who follow the author and should not appear in the feeds of
 * users who do not follow the author.
 *
 * **Validates: Requirements 8.4**
 */
describe('Property 33: Post Visibility to Followers', () => {
  it('property: post appears in follower feed but not in non-follower feed', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a post content string
        fc.string({ minLength: 1, maxLength: 50 }),
        async (content) => {
          // Reset state
          mockFollows.clear();
          mockPosts.clear();
          mockUsers.clear();

          const authorId = 'author';
          const followerId = 'follower';
          const nonFollowerId = 'non-follower';

          seedUser(authorId);
          seedUser(followerId);
          seedUser(nonFollowerId);

          // follower follows author; non-follower does not
          seedFollow(followerId, authorId);

          // Create a post
          const post = await createPost(authorId, content);

          // Follower's feed should contain the post
          const followerFeed = await getFeed(followerId);
          const postInFollowerFeed = followerFeed.posts.some(
            (p) => (p as Record<string, unknown>)['id'] === post.id,
          );

          // Non-follower's feed should NOT contain the post
          const nonFollowerFeed = await getFeed(nonFollowerId);
          const postInNonFollowerFeed = nonFollowerFeed.posts.some(
            (p) => (p as Record<string, unknown>)['id'] === post.id,
          );

          return postInFollowerFeed && !postInNonFollowerFeed;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 34: Comment and Reaction Association
// Validates: Requirements 8.6
// ---------------------------------------------------------------------------

/**
 * Property 34: Comment and Reaction Association
 *
 * For any comment or reaction created on a post, the comment/reaction should
 * be retrievable via the post's endpoint and associated with the correct post ID.
 *
 * **Validates: Requirements 8.6**
 */
describe('Property 34: Comment and Reaction Association', () => {
  it('property: comment is retrievable via post endpoint with correct postId', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate comment content
        fc.string({ minLength: 1, maxLength: 100 }),
        async (commentContent) => {
          // Reset state
          mockPosts.clear();
          mockComments.clear();
          mockReactions.clear();

          const postId = 'test-post';
          const authorId = 'author';
          const commenterId = 'commenter';

          seedPost(postId, authorId, 'Test post');

          // Create a comment
          const comment = await createComment(postId, commenterId, commentContent);

          // Retrieve the post with comments
          const post = await getPost(postId);

          // The comment should be in the post's comments array
          const commentFound = post.comments.some(
            (c) => (c as Record<string, unknown>)['id'] === comment.id,
          );
          const commentHasCorrectPostId = (comment as Record<string, unknown>)['postId'] === postId;

          return commentFound && commentHasCorrectPostId;
        },
      ),
    );
  });

  it('property: reaction is retrievable via post endpoint with correct postId', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate emoji strings (simple ASCII for test stability)
        fc.constantFrom('👍', '❤️', '😂', '🎉', '👏'),
        async (emoji) => {
          // Reset state
          mockPosts.clear();
          mockComments.clear();
          mockReactions.clear();

          const postId = 'test-post';
          const authorId = 'author';
          const reactorId = 'reactor';

          seedPost(postId, authorId, 'Test post');

          // Create a reaction
          const reaction = await createReaction(postId, reactorId, emoji);

          // Retrieve the post with reactions
          const post = await getPost(postId);

          // The reaction should be in the post's reactions array
          const reactionFound = post.reactions.some(
            (r) => (r as Record<string, unknown>)['userId'] === reactorId,
          );
          const reactionHasCorrectEmoji = (reaction as Record<string, unknown>)['emoji'] === emoji;

          return reactionFound && reactionHasCorrectEmoji;
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Property 35: Channel Access Control
// Validates: Requirements 8.7
// ---------------------------------------------------------------------------

/**
 * Property 35: Channel Access Control
 *
 * For any course-specific channel, only learners enrolled in the associated
 * course should be able to read or send messages in that channel.
 *
 * This property tests the isEnrolledInCourse gate that enforces access control.
 *
 * **Validates: Requirements 8.7**
 */
describe('Property 35: Channel Access Control', () => {
  it('property: enrolled learner has access, non-enrolled learner does not', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate learner and course IDs
        fc.string({ minLength: 3, maxLength: 10 }).filter((s) => /^[a-z]+$/.test(s)),
        fc.string({ minLength: 3, maxLength: 10 }).filter((s) => /^[a-z]+$/.test(s)),
        async (learnerId, courseId) => {
          // Reset state
          mockEnrollments.clear();

          // Non-enrolled learner should NOT have access
          const notEnrolled = await isEnrolledInCourse(learnerId, courseId);
          if (notEnrolled) return false; // Should be false before enrollment

          // Enroll the learner
          seedEnrollment(learnerId, courseId);

          // Enrolled learner SHOULD have access
          const enrolled = await isEnrolledInCourse(learnerId, courseId);
          return enrolled === true;
        },
      ),
    );
  });

  it('property: instructor can create channel only for their own course', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate instructor IDs
        fc.string({ minLength: 3, maxLength: 10 }).filter((s) => /^[a-z]+$/.test(s)),
        fc.string({ minLength: 3, maxLength: 10 }).filter((s) => /^[a-z]+$/.test(s)),
        async (instructorA, instructorB) => {
          if (instructorA === instructorB) return true; // Skip identical IDs

          // Reset state
          mockCourses.clear();
          mockChannels.clear();

          const courseId = `course-${instructorA}`;
          // Course is owned by instructorA
          seedCourse(courseId, instructorA);

          // instructorB should NOT be able to create a channel for instructorA's course
          let accessDenied = false;
          try {
            await createChannel(instructorB, courseId, 'Test Channel');
          } catch (err) {
            if (err instanceof CourseNotFoundError) {
              accessDenied = true;
            }
          }

          return accessDenied;
        },
      ),
    );
  });
});
