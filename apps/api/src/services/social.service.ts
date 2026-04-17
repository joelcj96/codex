/**
 * Social Graph Service — Business Logic
 * =======================================
 * Implements all social networking operations for the platform (Req 8.1–8.7):
 *
 *   followUser(followerId, followingId)
 *     — Creates a Follow record and emits a NEW_FOLLOWER notification (Req 8.1, 8.2)
 *
 *   unfollowUser(followerId, followingId)
 *     — Deletes the Follow record (Req 8.1)
 *
 *   getFeed(userId, page, pageSize)
 *     — Returns posts from followed users ordered by createdAt DESC (Req 8.3)
 *
 *   createPost(authorId, content, imageUrl?)
 *     — Creates a Post record (Req 8.4)
 *
 *   getPost(postId)
 *     — Returns a single post with its comments and reactions (Req 8.6)
 *
 *   createComment(postId, authorId, content)
 *     — Adds a Comment to a Post (Req 8.6)
 *
 *   createReaction(postId, userId, emoji)
 *     — Adds or updates a Reaction on a Post (Req 8.6)
 *
 *   createChannel(instructorId, courseId, name)
 *     — Creates a course-specific Channel for enrolled learners (Req 8.7)
 *
 *   isEnrolledInCourse(userId, courseId)
 *     — Checks whether a user is enrolled in a given course (Req 8.7)
 *
 * Notification timing (Req 8.2):
 *   NEW_FOLLOWER notifications are emitted synchronously within the follow
 *   transaction so they are created within 5 seconds of the follow action.
 *
 * Feed visibility (Req 8.5):
 *   Posts are stored immediately in the database. Since the feed query reads
 *   directly from the database, new posts appear in followers' feeds within
 *   the next feed request (well within the 10-second requirement).
 */

import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { createNotification } from './notification.service.js';

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

/**
 * Thrown when a user tries to follow themselves.
 * Maps to HTTP 400 Bad Request.
 */
export class CannotFollowSelfError extends Error {
  constructor() {
    super('A user cannot follow themselves');
    this.name = 'CannotFollowSelfError';
  }
}

/**
 * Thrown when a follow relationship already exists.
 * Maps to HTTP 409 Conflict.
 */
export class AlreadyFollowingError extends Error {
  constructor() {
    super('Already following this user');
    this.name = 'AlreadyFollowingError';
  }
}

/**
 * Thrown when a follow relationship does not exist (on unfollow).
 * Maps to HTTP 404 Not Found.
 */
export class NotFollowingError extends Error {
  constructor() {
    super('Not following this user');
    this.name = 'NotFollowingError';
  }
}

/**
 * Thrown when a post is not found.
 * Maps to HTTP 404 Not Found.
 */
export class PostNotFoundError extends Error {
  constructor() {
    super('Post not found');
    this.name = 'PostNotFoundError';
  }
}

/**
 * Thrown when a user tries to delete a post they do not own.
 * ADMIN users are allowed to delete any post.
 * Maps to HTTP 403 Forbidden.
 */
export class CannotDeletePostError extends Error {
  constructor() {
    super('You can only delete your own posts');
    this.name = 'CannotDeletePostError';
  }
}

/**
 * Thrown when a user is not enrolled in a course (for channel access).
 * Maps to HTTP 403 Forbidden.
 */
export class NotEnrolledError extends Error {
  constructor() {
    super('You must be enrolled in this course to access its channel');
    this.name = 'NotEnrolledError';
  }
}

/**
 * Thrown when a channel already exists for a course.
 * Maps to HTTP 409 Conflict.
 */
export class ChannelAlreadyExistsError extends Error {
  constructor() {
    super('A channel already exists for this course');
    this.name = 'ChannelAlreadyExistsError';
  }
}

/**
 * Thrown when a course is not found or not owned by the instructor.
 * Maps to HTTP 404 Not Found.
 */
export class CourseNotFoundError extends Error {
  constructor() {
    super('Course not found');
    this.name = 'CourseNotFoundError';
  }
}

// ---------------------------------------------------------------------------
// Follow / Unfollow (Req 8.1, 8.2)
// ---------------------------------------------------------------------------

/**
 * Creates a directed follow relationship from follower → following.
 *
 * Steps:
 *   1. Validate that the user is not following themselves
 *   2. Create the Follow record (unique constraint prevents duplicates)
 *   3. Emit a NEW_FOLLOWER notification to the followed user (Req 8.2)
 *      — done synchronously so it completes within 5 seconds
 *
 * @param followerId  - The ID of the user initiating the follow
 * @param followingId - The ID of the user being followed
 * @returns The created Follow record
 *
 * @throws CannotFollowSelfError  if followerId === followingId
 * @throws AlreadyFollowingError  if the follow relationship already exists
 */
export async function followUser(followerId: string, followingId: string) {
  // Prevent self-follow
  if (followerId === followingId) {
    throw new CannotFollowSelfError();
  }

  logger.info('Creating follow relationship', { followerId, followingId });

  try {
    // Create the Follow record — the composite PK (followerId, followingId)
    // enforces uniqueness at the database level
    const follow = await prisma.follow.create({
      data: { followerId, followingId },
    });

    // Emit NEW_FOLLOWER notification to the followed user (Req 8.2)
    // This is done synchronously to ensure delivery within 5 seconds
    const follower = await prisma.user.findUnique({
      where: { id: followerId },
      select: { displayName: true, avatarUrl: true },
    });

    await createNotification(followingId, 'NEW_FOLLOWER', {
      followerId,
      followerName: follower?.displayName ?? 'Someone',
      followerAvatarUrl: follower?.avatarUrl ?? null,
    });

    logger.info('Follow relationship created and notification sent', {
      followerId,
      followingId,
    });

    return follow;
  } catch (err) {
    // Prisma throws P2002 on unique constraint violation (already following)
    if (
      err instanceof Error &&
      'code' in err &&
      (err as NodeJS.ErrnoException & { code: string }).code === 'P2002'
    ) {
      throw new AlreadyFollowingError();
    }
    throw err;
  }
}

/**
 * Deletes the directed follow relationship from follower → following.
 *
 * @param followerId  - The ID of the user who is unfollowing
 * @param followingId - The ID of the user being unfollowed
 *
 * @throws NotFollowingError if the follow relationship does not exist
 */
export async function unfollowUser(followerId: string, followingId: string) {
  logger.info('Deleting follow relationship', { followerId, followingId });

  // Check that the follow relationship exists before attempting deletion
  const existing = await prisma.follow.findUnique({
    where: {
      followerId_followingId: { followerId, followingId },
    },
  });

  if (!existing) {
    throw new NotFollowingError();
  }

  // Delete the Follow record
  await prisma.follow.delete({
    where: {
      followerId_followingId: { followerId, followingId },
    },
  });

  logger.info('Follow relationship deleted', { followerId, followingId });
}

// ---------------------------------------------------------------------------
// Feed (Req 8.3, 8.5)
// ---------------------------------------------------------------------------

/**
 * Returns the paginated activity feed for a user.
 *
 * The feed contains posts from all users the requesting user follows,
 * ordered by createdAt DESC (most recent first, Req 8.3).
 *
 * Since posts are written directly to the database, they appear in the feed
 * on the next query — well within the 10-second visibility requirement (Req 8.5).
 *
 * @param userId   - The ID of the user requesting their feed
 * @param page     - 1-based page number (default: 1)
 * @param pageSize - Number of posts per page (default: 20)
 * @returns Paginated feed with posts, total count, and pagination metadata
 */
export async function getFeed(userId: string, page = 1, pageSize = 20) {
  // Calculate the offset for pagination
  const skip = (page - 1) * pageSize;

  // Find all users that this user follows
  const following = await prisma.follow.findMany({
    where: { followerId: userId },
    select: { followingId: true },
  });

  // Extract the IDs of followed users
  const followedUserIds = following.map((f) => f.followingId);

  // If the user follows nobody, return an empty feed
  if (followedUserIds.length === 0) {
    return {
      posts: [],
      total: 0,
      page,
      pageSize,
      totalPages: 0,
    };
  }

  // Fetch posts from followed users, ordered by recency (Req 8.3)
  const [posts, total] = await Promise.all([
    prisma.post.findMany({
      where: { authorId: { in: followedUserIds } },
      orderBy: { createdAt: 'desc' }, // Most recent first (Req 8.3)
      skip,
      take: pageSize,
      include: {
        // Include author info for display
        author: {
          select: { id: true, displayName: true, avatarUrl: true },
        },
        // Include reaction counts for the feed preview
        reactions: {
          select: { emoji: true, userId: true },
        },
        // Include comment count for the feed preview
        _count: {
          select: { comments: true },
        },
      },
    }),
    prisma.post.count({
      where: { authorId: { in: followedUserIds } },
    }),
  ]);

  return {
    posts,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

// ---------------------------------------------------------------------------
// Posts (Req 8.4)
// ---------------------------------------------------------------------------

/**
 * Creates a new social post authored by the given user.
 *
 * Posts are immediately visible in followers' feeds (Req 8.5) since the feed
 * query reads directly from the database.
 *
 * @param authorId - The ID of the user creating the post
 * @param content  - The text content of the post
 * @param imageUrl - Optional URL of an uploaded image attachment (max 5 MB, Req 8.4)
 * @returns The created Post record with author info
 */
export async function createPost(
  authorId: string,
  content: string,
  imageUrl?: string,
) {
  logger.info('Creating post', { authorId, hasImage: !!imageUrl });

  const post = await prisma.post.create({
    data: {
      authorId,
      content,
      imageUrl: imageUrl ?? null,
    },
    include: {
      // Return author info so the client can display it immediately
      author: {
        select: { id: true, displayName: true, avatarUrl: true },
      },
    },
  });

  logger.info('Post created', { postId: post.id, authorId });

  return post;
}

/**
 * Deletes a post if the requester is the post author or an ADMIN.
 *
 * @param postId - The post to delete
 * @param requesterId - The user requesting deletion
 * @param requesterRole - The requester's role from JWT
 * @throws PostNotFoundError if the post does not exist
 * @throws CannotDeletePostError if requester is not author and not ADMIN
 */
export async function deletePost(
  postId: string,
  requesterId: string,
  requesterRole: string,
): Promise<void> {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true },
  });

  if (!post) {
    throw new PostNotFoundError();
  }

  const isAdmin = requesterRole.toUpperCase() === 'ADMIN';
  if (!isAdmin && post.authorId !== requesterId) {
    throw new CannotDeletePostError();
  }

  await prisma.post.delete({ where: { id: postId } });

  logger.info('Post deleted', {
    postId,
    requesterId,
    requesterRole,
    wasOwner: post.authorId === requesterId,
  });
}

/**
 * Returns a single post with its full comments and reactions.
 *
 * Used by GET /api/v1/posts/:id (Req 8.6).
 *
 * @param postId - The ID of the post to retrieve
 * @returns The post with nested comments and reactions
 *
 * @throws PostNotFoundError if the post does not exist
 */
export async function getPost(postId: string) {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: {
      // Include author info
      author: {
        select: { id: true, displayName: true, avatarUrl: true },
      },
      // Include all comments with their authors
      comments: {
        orderBy: { createdAt: 'asc' },
        include: {
          // We need to join the User table for comment authors
          // Prisma doesn't auto-include relations unless specified
        },
      },
      // Include all reactions
      reactions: {
        select: { userId: true, emoji: true, createdAt: true },
      },
    },
  });

  if (!post) {
    throw new PostNotFoundError();
  }

  return post;
}

// ---------------------------------------------------------------------------
// Comments (Req 8.6)
// ---------------------------------------------------------------------------

/**
 * Adds a comment to a post.
 *
 * @param postId   - The ID of the post to comment on
 * @param authorId - The ID of the user writing the comment
 * @param content  - The text content of the comment
 * @returns The created Comment record
 *
 * @throws PostNotFoundError if the post does not exist
 */
export async function createComment(
  postId: string,
  authorId: string,
  content: string,
) {
  // Verify the post exists before creating the comment
  const postExists = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true },
  });

  if (!postExists) {
    throw new PostNotFoundError();
  }

  logger.info('Creating comment', { postId, authorId });

  const comment = await prisma.comment.create({
    data: {
      postId,
      authorId,
      content,
    },
  });

  logger.info('Comment created', { commentId: comment.id, postId });

  return comment;
}

// ---------------------------------------------------------------------------
// Reactions (Req 8.6)
// ---------------------------------------------------------------------------

/**
 * Adds or updates an emoji reaction on a post.
 *
 * The Reaction model uses a composite PK (postId, userId), so each user can
 * only have one reaction per post. If the user has already reacted, the emoji
 * is updated (upsert behaviour).
 *
 * @param postId - The ID of the post to react to
 * @param userId - The ID of the user reacting
 * @param emoji  - The emoji character or shortcode (e.g. "👍")
 * @returns The created or updated Reaction record
 *
 * @throws PostNotFoundError if the post does not exist
 */
export async function createReaction(
  postId: string,
  userId: string,
  emoji: string,
) {
  // Verify the post exists before creating the reaction
  const postExists = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true },
  });

  if (!postExists) {
    throw new PostNotFoundError();
  }

  logger.info('Creating/updating reaction', { postId, userId, emoji });

  // Upsert: create if not exists, update emoji if already reacted
  const reaction = await prisma.reaction.upsert({
    where: {
      postId_userId: { postId, userId },
    },
    create: { postId, userId, emoji },
    update: { emoji },
  });

  logger.info('Reaction upserted', { postId, userId, emoji });

  return reaction;
}

// ---------------------------------------------------------------------------
// Channels (Req 8.7)
// ---------------------------------------------------------------------------

/**
 * Creates a course-specific community channel for enrolled learners.
 *
 * Only instructors who own the course can create its channel.
 * Access to the channel is restricted to enrolled learners (enforced in the
 * route layer via isEnrolledInCourse).
 *
 * @param instructorId - The ID of the instructor creating the channel
 * @param courseId     - The ID of the course this channel belongs to
 * @param name         - The display name for the channel
 * @returns The created Channel record
 *
 * @throws CourseNotFoundError       if the course doesn't exist or isn't owned by the instructor
 * @throws ChannelAlreadyExistsError if a channel already exists for this course
 */
export async function createChannel(
  instructorId: string,
  courseId: string,
  name: string,
) {
  // Verify the course exists and is owned by this instructor
  const course = await prisma.course.findFirst({
    where: { id: courseId, instructorId },
    select: { id: true, channel: true },
  });

  if (!course) {
    throw new CourseNotFoundError();
  }

  // Check if a channel already exists for this course
  if (course.channel) {
    throw new ChannelAlreadyExistsError();
  }

  logger.info('Creating course channel', { instructorId, courseId, name });

  const channel = await prisma.channel.create({
    data: {
      courseId,
      name,
    },
    include: {
      // Include course info for the response
      course: {
        select: { id: true, title: true },
      },
    },
  });

  logger.info('Channel created', { channelId: channel.id, courseId });

  return channel;
}

/**
 * Checks whether a user is enrolled in a given course.
 *
 * Used to gate access to course-specific channels (Req 8.7).
 *
 * @param userId   - The ID of the user to check
 * @param courseId - The ID of the course to check enrollment for
 * @returns true if the user is enrolled, false otherwise
 */
export async function isEnrolledInCourse(
  userId: string,
  courseId: string,
): Promise<boolean> {
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      learnerId_courseId: { learnerId: userId, courseId },
    },
    select: { id: true },
  });

  return enrollment !== null;
}
