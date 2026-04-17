/**
 * Social Graph Router
 * ====================
 * Defines all social networking endpoints under `/api/v1/`:
 *
 *   POST   /users/:id/follow          â€” follow a user (Req 8.1, 8.2)
 *   DELETE /users/:id/follow          â€” unfollow a user (Req 8.1)
 *   GET    /feed                      â€” get the authenticated user's feed (Req 8.3)
 *   POST   /posts                     â€” create a post with optional image (Req 8.4)
 *   GET    /posts/:id                 â€” get a single post with comments + reactions (Req 8.6)
 *   POST   /posts/:id/comments        â€” add a comment to a post (Req 8.6)
 *   POST   /posts/:id/reactions       â€” add/update a reaction on a post (Req 8.6)
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *
 * Image uploads (Req 8.4):
 *   POST /posts accepts multipart/form-data with an optional `image` field.
 *   Images are limited to POST_IMAGE_MAX_BYTES (5 MB). The multer instance
 *   uses memory storage so the buffer is available for the storage service.
 *
 * Error mapping:
 *   CannotFollowSelfError    â†’ 400 Bad Request
 *   AlreadyFollowingError    â†’ 409 Conflict
 *   NotFollowingError        â†’ 404 Not Found
 *   PostNotFoundError        â†’ 404 Not Found
 *   ZodError                 â†’ 422 Unprocessable Entity
 *   Multer file size error   â†’ 413 Payload Too Large
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import multer from 'multer';
import { authenticate } from '../middleware/authenticate.js';
import {
  followUser,
  unfollowUser,
  getFeed,
  createPost,
  deletePost,
  getPost,
  createComment,
  createReaction,
  CannotFollowSelfError,
  AlreadyFollowingError,
  NotFollowingError,
  PostNotFoundError,
  CannotDeletePostError,
} from '../services/social.service.js';
import { uploadLessonFile } from '../services/storage.service.js';
import { logger } from '../lib/logger.js';
import { POST_IMAGE_MAX_BYTES } from '../lib/constants.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for social graph endpoints.
 * Mounted at `/api/v1` in routes/index.ts (shares the root prefix so that
 * /users/:id/follow and /feed are at the correct paths).
 */
const socialRouter = Router();

// ---------------------------------------------------------------------------
// Multer configuration â€” memory storage for post image uploads (Req 8.4)
// ---------------------------------------------------------------------------

/**
 * Multer instance for post image uploads.
 * Limits file size to POST_IMAGE_MAX_BYTES (5 MB, Req 8.4).
 * Uses memory storage so the buffer is available for the storage service.
 */
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    // Enforce the 5 MB image size limit (Req 8.4)
    fileSize: POST_IMAGE_MAX_BYTES,
  },
  // Only accept image MIME types
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  },
});

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Schema for POST /posts request body (multipart form fields).
 */
const CreatePostSchema = z.object({
  content: z
    .string()
    .min(1, 'Post content is required')
    .max(5000, 'Post content must be at most 5000 characters'),
});

/**
 * Schema for POST /posts/:id/comments request body.
 */
const CreateCommentSchema = z.object({
  content: z
    .string()
    .min(1, 'Comment content is required')
    .max(2000, 'Comment must be at most 2000 characters'),
});

/**
 * Schema for POST /posts/:id/reactions request body.
 */
const CreateReactionSchema = z.object({
  emoji: z
    .string()
    .min(1, 'Emoji is required')
    .max(10, 'Emoji must be at most 10 characters'),
});

/**
 * Schema for GET /feed query parameters.
 */
const FeedQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional().default(20),
});

// ---------------------------------------------------------------------------
// Error handling helper
// ---------------------------------------------------------------------------

/**
 * Maps known social service errors to appropriate HTTP responses.
 * Returns true if the error was handled, false if it should be passed to next().
 */
function handleSocialError(
  err: unknown,
  res: Response,
  next: NextFunction,
): boolean {
  if (err instanceof ZodError) {
    res.status(422).json({
      error: 'Validation failed',
      fields: Object.fromEntries(
        err.errors.map((e) => [e.path.join('.'), e.message]),
      ),
    });
    return true;
  }

  if (err instanceof CannotFollowSelfError) {
    res.status(400).json({ error: err.message });
    return true;
  }

  if (err instanceof AlreadyFollowingError) {
    res.status(409).json({ error: err.message });
    return true;
  }

  if (err instanceof NotFollowingError) {
    res.status(404).json({ error: err.message });
    return true;
  }

  if (err instanceof PostNotFoundError) {
    res.status(404).json({ error: 'Post not found' });
    return true;
  }

  if (err instanceof CannotDeletePostError) {
    res.status(403).json({ error: err.message });
    return true;
  }

  // Check for multer file size error (Req 8.4)
  if (
    err instanceof Error &&
    (err.message.includes('File too large') ||
      (err as NodeJS.ErrnoException & { code?: string }).code === 'LIMIT_FILE_SIZE')
  ) {
    res.status(413).json({ error: 'Image exceeds 5 MB limit' });
    return true;
  }

  // Check for multer file type error
  if (err instanceof Error && err.message === 'Only image files are allowed') {
    res.status(422).json({ error: 'Only image files are allowed' });
    return true;
  }

  // Unhandled error â€” pass to global error handler
  next(err);
  return false;
}

// ---------------------------------------------------------------------------
// POST /users/:id/follow â€” Follow a user (Req 8.1, 8.2)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/users/:id/follow
 *
 * Creates a directed follow relationship from the authenticated user to the
 * target user identified by :id (Req 8.1).
 *
 * A NEW_FOLLOWER notification is emitted to the followed user within 5 seconds
 * of the follow action (Req 8.2).
 *
 * Request:
 *   POST /api/v1/users/:id/follow
 *   Authorization: Bearer <access_token>
 *
 * Response 201:
 *   { data: { follow: { followerId, followingId, createdAt } } }
 *
 * Errors:
 *   400 â€” cannot follow yourself
 *   401 â€” not authenticated
 *   409 â€” already following this user
 */
socialRouter.post(
  '/users/:id/follow',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // The authenticated user is the follower
      const followerId = req.user!.sub;
      // The target user is identified by the route parameter
      const followingId = req.params['id']!;

      logger.info('Follow request', { followerId, followingId });

      const follow = await followUser(followerId, followingId);

      res.status(201).json({ data: { follow } });
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// DELETE /users/:id/follow â€” Unfollow a user (Req 8.1)
// ---------------------------------------------------------------------------

/**
 * DELETE /api/v1/users/:id/follow
 *
 * Deletes the directed follow relationship from the authenticated user to the
 * target user identified by :id (Req 8.1).
 *
 * Request:
 *   DELETE /api/v1/users/:id/follow
 *   Authorization: Bearer <access_token>
 *
 * Response 204: No Content
 *
 * Errors:
 *   401 â€” not authenticated
 *   404 â€” not following this user
 */
socialRouter.delete(
  '/users/:id/follow',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const followerId = req.user!.sub;
      const followingId = req.params['id']!;

      logger.info('Unfollow request', { followerId, followingId });

      await unfollowUser(followerId, followingId);

      // 204 No Content â€” deletion successful
      res.status(204).send();
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /feed â€” Get the authenticated user's feed (Req 8.3)
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/feed
 *
 * Returns the paginated activity feed for the authenticated user.
 * The feed contains posts from all users the authenticated user follows,
 * ordered by createdAt DESC (most recent first, Req 8.3).
 *
 * New posts appear in followers' feeds within 10 seconds (Req 8.5) since
 * the feed query reads directly from the database.
 *
 * Request:
 *   GET /api/v1/feed?page=1&pageSize=20
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   { data: { posts, total, page, pageSize, totalPages } }
 *
 * Errors:
 *   401 â€” not authenticated
 *   422 â€” invalid query parameters
 */
socialRouter.get(
  '/feed',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;

      // Validate and parse pagination query parameters
      const { page, pageSize } = FeedQuerySchema.parse(req.query);

      const result = await getFeed(userId, page, pageSize);

      res.status(200).json({ data: result });
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /posts â€” Create a post with optional image (Req 8.4)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/posts
 *
 * Creates a new social post for the authenticated user (Req 8.4).
 * Accepts multipart/form-data with an optional `image` field (max 5 MB).
 *
 * The post is immediately visible in followers' feeds (Req 8.5).
 *
 * Request (multipart/form-data):
 *   content â€” text content of the post (required)
 *   image   â€” optional image file (max 5 MB)
 *
 * Response 201:
 *   { data: { post } }
 *
 * Errors:
 *   401 â€” not authenticated
 *   413 â€” image exceeds 5 MB limit
 *   422 â€” validation failed
 */
socialRouter.post(
  '/posts',
  authenticate,
  // Apply multer middleware to parse multipart/form-data
  imageUpload.single('image'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authorId = req.user!.sub;

      // Validate the text fields from the form
      const { content } = CreatePostSchema.parse(req.body);

      // Upload the image to storage if one was provided
      let imageUrl: string | undefined;
      if (req.file) {
        // Use the storage service to upload the image to S3/R2
        const uploadResult = await uploadLessonFile(`posts/${authorId}`, {
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          buffer: req.file.buffer,
          size: req.file.size,
        });
        imageUrl = uploadResult.url;
      }

      const post = await createPost(authorId, content, imageUrl);

      res.status(201).json({ data: { post } });
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /posts/:id â€” Get a single post with comments and reactions (Req 8.6)
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/posts/:id
 *
 * Returns a single post with its full comments and reactions (Req 8.6).
 *
 * Request:
 *   GET /api/v1/posts/:id
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   { data: { post } }
 *
 * Errors:
 *   401 â€” not authenticated
 *   404 â€” post not found
 */
socialRouter.get(
  '/posts/:id',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const postId = req.params['id']!;

      const post = await getPost(postId);

      res.status(200).json({ data: { post } });
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// DELETE /posts/:id — Delete a post (owner or admin)
// ---------------------------------------------------------------------------

/**
 * DELETE /api/v1/posts/:id
 *
 * Deletes a post. The authenticated user can delete their own post.
 * ADMIN users can delete any post.
 *
 * Response 204: No Content
 *
 * Errors:
 *   401 — not authenticated
 *   403 — not the owner/admin
 *   404 — post not found
 */
socialRouter.delete(
  '/posts/:id',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const requesterId = req.user!.sub;
      const requesterRole = req.user!.role;
      const postId = req.params['id']!;

      await deletePost(postId, requesterId, requesterRole);

      res.status(204).send();
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /posts/:id/comments â€” Add a comment to a post (Req 8.6)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/posts/:id/comments
 *
 * Adds a comment to the specified post (Req 8.6).
 *
 * Request body (JSON):
 *   { content: string }
 *
 * Response 201:
 *   { data: { comment } }
 *
 * Errors:
 *   401 â€” not authenticated
 *   404 â€” post not found
 *   422 â€” validation failed
 */
socialRouter.post(
  '/posts/:id/comments',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authorId = req.user!.sub;
      const postId = req.params['id']!;

      // Validate the comment content
      const { content } = CreateCommentSchema.parse(req.body);

      const comment = await createComment(postId, authorId, content);

      res.status(201).json({ data: { comment } });
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /posts/:id/reactions â€” Add/update a reaction on a post (Req 8.6)
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/posts/:id/reactions
 *
 * Adds or updates an emoji reaction on the specified post (Req 8.6).
 * Each user can only have one reaction per post â€” subsequent calls update
 * the emoji rather than creating a duplicate.
 *
 * Request body (JSON):
 *   { emoji: string }
 *
 * Response 201:
 *   { data: { reaction } }
 *
 * Errors:
 *   401 â€” not authenticated
 *   404 â€” post not found
 *   422 â€” validation failed
 */
socialRouter.post(
  '/posts/:id/reactions',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.sub;
      const postId = req.params['id']!;

      // Validate the emoji
      const { emoji } = CreateReactionSchema.parse(req.body);

      const reaction = await createReaction(postId, userId, emoji);

      res.status(201).json({ data: { reaction } });
    } catch (err) {
      handleSocialError(err, res, next);
    }
  },
);

export default socialRouter;

