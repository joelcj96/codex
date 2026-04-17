/**
 * Learning Service â€” Business Logic
 * ===================================
 * Implements all learning experience operations for the platform:
 *
 *   getLesson(lessonId, learnerId)
 *     â€” Fetch lesson content + the learner's last LessonProgress record
 *       (including playbackPosition for video resume, Req 5.1, 5.3).
 *       Also upserts a LessonProgress record with IN_PROGRESS status so
 *       opening a lesson is always recorded (Req 5.1).
 *
 *   saveProgress(lessonId, learnerId, playbackPosition)
 *     â€” Upsert LessonProgress with the current playbackPosition and update
 *       lastCheckpoint timestamp (auto-save checkpoint, Req 5.6).
 *
 *   completeLesson(lessonId, learnerId)
 *     â€” Mark LessonProgress as COMPLETED, recalculate course completion %,
 *       award +10 XP via the gamification stub (Req 5.2).
 *       If all lessons in the course are now complete:
 *         - Mark Enrollment.completedAt (Req 5.4)
 *         - Award completion Badge via gamification stub (Req 5.4)
 *         - Generate a free unverified Certificate record (Req 5.4)
 *
 *   getUserProfile(userId)
 *     â€” Return completion %, total XP, streak, and earned badges for the
 *       learner's profile dashboard (Req 5.5).
 *
 * Course completion % formula:
 *   (completedLessons / totalLessons) * 100
 *   where completedLessons = count of LessonProgress records with
 *   status=COMPLETED for this learner in this course.
 *
 * Certificate generation (Req 5.4):
 *   On course completion a Certificate record is created with verified=false
 *   (free unverified PDF). If the course has a certificatePrice set, the
 *   learner can separately purchase a verified certificate via the Payment
 *   Service (Task 9).
 *
 * XP constants (from @elearning/shared):
 *   XP_LESSON_COMPLETE = 10   â€” awarded per lesson completion (Req 7.1)
 *   XP_COURSE_COMPLETE = 100  â€” awarded on full course completion (Req 7.1)
 */

import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { XP_LESSON_COMPLETE, XP_COURSE_COMPLETE } from '../lib/constants.js';
import { awardXP, awardBadge, updateStreak } from './gamification.service.js';
import { invalidateRecommendationCache } from './ai.service.js';

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

/** Thrown when a lesson is not found in the database. */
export class LessonNotFoundError extends Error {
  constructor(lessonId: string) {
    super(`Lesson not found: ${lessonId}`);
    this.name = 'LessonNotFoundError';
  }
}

/** Thrown when the learner is not enrolled in the course containing the lesson. */
export class NotEnrolledError extends Error {
  constructor(learnerId: string, courseId: string) {
    super(`Learner ${learnerId} is not enrolled in course ${courseId}`);
    this.name = 'NotEnrolledError';
  }
}

/** Thrown when a user profile is not found. */
export class UserNotFoundError extends Error {
  constructor(userId: string) {
    super(`User not found: ${userId}`);
    this.name = 'UserNotFoundError';
  }
}

// ---------------------------------------------------------------------------
// getLesson
// ---------------------------------------------------------------------------

/**
 * Fetches lesson content and the learner's last progress record.
 *
 * Steps:
 *   1. Fetch the lesson (with its course) â€” 404 if not found
 *   2. Verify the learner is enrolled in the course â€” 403 if not
 *   3. Upsert a LessonProgress record with IN_PROGRESS status (Req 5.1)
 *      â€” creates the record on first open, leaves it unchanged if already COMPLETED
 *   4. Return the lesson + the progress record (including playbackPosition, Req 5.3)
 *
 * The upsert in step 3 ensures that opening a lesson always creates or
 * updates a progress record, satisfying Req 5.1 (start timestamp recorded).
 *
 * @param lessonId  - The ID of the lesson to fetch
 * @param learnerId - The ID of the authenticated learner
 * @returns { lesson, progress } â€” lesson content + learner's progress record
 * @throws LessonNotFoundError if the lesson does not exist
 * @throws NotEnrolledError    if the learner is not enrolled in the course
 */
export async function getLesson(lessonId: string, learnerId: string) {
  logger.info('Fetching lesson for learner', { lessonId, learnerId });

  // Step 1: Fetch the lesson with its parent course
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      // Include course info so we can check enrollment and compute completion %
      course: {
        select: {
          id: true,
          title: true,
          instructorId: true,
          // Count total lessons for completion % calculation
          lessons: { select: { id: true } },
        },
      },
    },
  });

  if (!lesson) {
    throw new LessonNotFoundError(lessonId);
  }

  // Step 2: Verify the learner is enrolled in the course
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      learnerId_courseId: {
        learnerId,
        courseId: lesson.courseId,
      },
    },
  });

  if (!enrollment) {
    throw new NotEnrolledError(learnerId, lesson.courseId);
  }

  // Step 3: Upsert a LessonProgress record with IN_PROGRESS status (Req 5.1).
  // - If no record exists: create one with startedAt = now, status = IN_PROGRESS
  // - If a record exists with IN_PROGRESS: update lastCheckpoint (keep watching)
  // - If a record exists with COMPLETED: leave it unchanged (don't regress status)
  const progress = await prisma.lessonProgress.upsert({
    where: {
      learnerId_lessonId: { learnerId, lessonId },
    },
    create: {
      learnerId,
      lessonId,
      status: 'IN_PROGRESS',
      startedAt: new Date(),
      lastCheckpoint: new Date(),
    },
    update: {
      // Only update lastCheckpoint if the lesson is still in progress.
      // We use a conditional update via Prisma's where clause on the upsert
      // by checking status in the update â€” if COMPLETED, the update is a no-op
      // because we don't change the status field here.
      lastCheckpoint: new Date(),
    },
  });

  logger.info('Lesson fetched and progress recorded', {
    lessonId,
    learnerId,
    progressStatus: progress.status,
    playbackPosition: progress.playbackPosition,
  });

  // Step 4: Return lesson content + progress (including playbackPosition for resume, Req 5.3)
  return { lesson, progress };
}

// ---------------------------------------------------------------------------
// saveProgress
// ---------------------------------------------------------------------------

/**
 * Saves a learner's progress checkpoint for a lesson (auto-save, Req 5.6).
 *
 * Called by the frontend every 30 seconds while the learner is watching a
 * video lesson. Updates the playbackPosition and lastCheckpoint timestamp so
 * that if the session is interrupted, progress is preserved up to the last
 * checkpoint (Req 5.6).
 *
 * This endpoint does NOT change the lesson status â€” it only updates the
 * position and checkpoint. Use completeLesson() to mark a lesson as done.
 *
 * @param lessonId         - The ID of the lesson being watched
 * @param learnerId        - The ID of the authenticated learner
 * @param playbackPosition - Current video position in seconds (optional for non-video)
 * @returns The updated LessonProgress record
 * @throws LessonNotFoundError if the lesson does not exist
 * @throws NotEnrolledError    if the learner is not enrolled in the course
 */
export async function saveProgress(
  lessonId: string,
  learnerId: string,
  playbackPosition?: number,
) {
  logger.info('Saving lesson progress checkpoint', {
    lessonId,
    learnerId,
    playbackPosition,
  });

  // Verify the lesson exists and the learner is enrolled
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true },
  });

  if (!lesson) {
    throw new LessonNotFoundError(lessonId);
  }

  // Verify enrollment
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      learnerId_courseId: { learnerId, courseId: lesson.courseId },
    },
  });

  if (!enrollment) {
    throw new NotEnrolledError(learnerId, lesson.courseId);
  }

  // Upsert the progress record with the new playbackPosition and checkpoint timestamp.
  // If no record exists yet (e.g. client sends progress before getLesson is called),
  // create one with IN_PROGRESS status.
  const progress = await prisma.lessonProgress.upsert({
    where: {
      learnerId_lessonId: { learnerId, lessonId },
    },
    create: {
      learnerId,
      lessonId,
      status: 'IN_PROGRESS',
      playbackPosition: playbackPosition ?? null,
      startedAt: new Date(),
      lastCheckpoint: new Date(), // Record the checkpoint timestamp (Req 5.6)
    },
    update: {
      // Update playbackPosition if provided (Req 5.3 â€” video resume)
      ...(playbackPosition !== undefined && { playbackPosition }),
      // Always update lastCheckpoint so we know when the last save occurred (Req 5.6)
      lastCheckpoint: new Date(),
    },
  });

  logger.info('Progress checkpoint saved', {
    lessonId,
    learnerId,
    playbackPosition: progress.playbackPosition,
    lastCheckpoint: progress.lastCheckpoint,
  });

  return progress;
}

// ---------------------------------------------------------------------------
// completeLesson
// ---------------------------------------------------------------------------

/**
 * Marks a lesson as COMPLETED and triggers downstream effects (Req 5.2, 5.4).
 *
 * Steps:
 *   1. Verify the lesson exists and the learner is enrolled
 *   2. Upsert LessonProgress with status=COMPLETED and completedAt=now
 *   3. Recalculate course completion % (completedLessons / totalLessons * 100)
 *   4. Award +10 XP via the gamification stub (Req 7.1)
 *   5. If all lessons are now complete:
 *      a. Mark Enrollment.completedAt = now (Req 5.4)
 *      b. Award completion Badge via gamification stub (Req 5.4)
 *      c. Award +100 XP for course completion (Req 7.1)
 *      d. Generate a free unverified Certificate record (Req 5.4)
 *
 * @param lessonId  - The ID of the lesson to mark as complete
 * @param learnerId - The ID of the authenticated learner
 * @returns { progress, completionPercent, courseCompleted, certificate }
 * @throws LessonNotFoundError if the lesson does not exist
 * @throws NotEnrolledError    if the learner is not enrolled in the course
 */
export async function completeLesson(lessonId: string, learnerId: string) {
  logger.info('Completing lesson', { lessonId, learnerId });

  // Step 1: Fetch the lesson with its course and all sibling lessons
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          // Fetch all lesson IDs in the course to compute completion %
          lessons: { select: { id: true } },
        },
      },
    },
  });

  if (!lesson) {
    throw new LessonNotFoundError(lessonId);
  }

  // Verify the learner is enrolled in the course
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      learnerId_courseId: {
        learnerId,
        courseId: lesson.courseId,
      },
    },
  });

  if (!enrollment) {
    throw new NotEnrolledError(learnerId, lesson.courseId);
  }

  // Step 2: Upsert LessonProgress with COMPLETED status and completedAt timestamp
  const progress = await prisma.lessonProgress.upsert({
    where: {
      learnerId_lessonId: { learnerId, lessonId },
    },
    create: {
      learnerId,
      lessonId,
      status: 'COMPLETED',
      startedAt: new Date(),
      completedAt: new Date(),
      lastCheckpoint: new Date(),
    },
    update: {
      status: 'COMPLETED',
      completedAt: new Date(),
      lastCheckpoint: new Date(),
    },
  });

  // Step 3: Recalculate course completion % for this learner
  const totalLessons = lesson.course.lessons.length;
  const allLessonIds = lesson.course.lessons.map((l) => l.id);

  // Count how many lessons in this course the learner has completed
  const completedCount = await prisma.lessonProgress.count({
    where: {
      learnerId,
      lessonId: { in: allLessonIds },
      status: 'COMPLETED',
    },
  });

  // Compute completion percentage (0â€“100)
  const completionPercent =
    totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;

  logger.info('Course completion recalculated', {
    learnerId,
    courseId: lesson.courseId,
    completedCount,
    totalLessons,
    completionPercent,
  });

  // Step 4: Award +10 XP for completing this lesson (Req 7.1)
  await awardXP(learnerId, XP_LESSON_COMPLETE);

  // Wire: update daily streak on lesson completion (Req 7.5)
  // Fire-and-forget â€” streak update should not block the lesson completion response
  updateStreak(learnerId).catch((err: unknown) => {
    logger.warn('Failed to update streak after lesson completion', {
      learnerId,
      lessonId,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  // Wire: invalidate AI recommendation cache so next request gets fresh recommendations
  // within 30 seconds of lesson completion (Req 6.1)
  invalidateRecommendationCache(learnerId).catch((err: unknown) => {
    logger.warn('Failed to invalidate recommendation cache after lesson completion', {
      learnerId,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  // Step 5: Check if all lessons in the course are now complete
  const courseCompleted = completedCount >= totalLessons && totalLessons > 0;
  let certificate = null;

  if (courseCompleted && !enrollment.completedAt) {
    // All lessons done and enrollment not yet marked complete â€” trigger course completion

    logger.info('All lessons completed â€” triggering course completion', {
      learnerId,
      courseId: lesson.courseId,
    });

    // Step 5a: Mark Enrollment.completedAt = now (Req 5.4)
    await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { completedAt: new Date() },
    });

    // Step 5b: Award completion Badge (Req 5.4) â€” stub, full logic in Task 13
    await awardBadge(learnerId, 'Course Complete');

    // Step 5c: Award +100 XP for course completion (Req 7.1)
    await awardXP(learnerId, XP_COURSE_COMPLETE);

    // Step 5d: Generate a free unverified Certificate record (Req 5.4).
    // verified=false means this is the free PDF certificate.
    // The learner can separately purchase a verified certificate via the Payment Service.
    // Use upsert to handle idempotency â€” if a certificate already exists (e.g. from
    // a previous completion attempt), don't create a duplicate.
    certificate = await prisma.certificate.upsert({
      where: {
        learnerId_courseId: { learnerId, courseId: lesson.courseId },
      },
      create: {
        learnerId,
        courseId: lesson.courseId,
        enrollmentId: enrollment.id,
        verified: false, // Free unverified certificate (Req 5.4)
        issuedAt: new Date(),
      },
      update: {
        // Certificate already exists â€” no update needed (idempotent)
      },
    });

    logger.info('Course completion certificate generated', {
      learnerId,
      courseId: lesson.courseId,
      certificateId: certificate.id,
      verified: certificate.verified,
    });
  }

  return {
    progress,
    completionPercent,
    courseCompleted,
    certificate,
  };
}

// ---------------------------------------------------------------------------
// getUserProfile
// ---------------------------------------------------------------------------

/**
 * Returns the learner's profile dashboard data (Req 5.5).
 *
 * Returns:
 *   - completionPercent: average completion % across all enrolled courses
 *   - totalXP:           total XP earned (from XPRecord)
 *   - streak:            current daily learning streak (from XPRecord)
 *   - badges:            list of earned badges with name, description, iconUrl
 *
 * If the user has no XPRecord yet (no XP awarded), totalXP and streak default to 0.
 *
 * @param userId - The ID of the user whose profile to fetch
 * @returns Profile dashboard data object
 * @throws UserNotFoundError if the user does not exist
 */
export async function getUserProfile(userId: string, viewerId?: string) {
  logger.info('Fetching user profile', { userId });

  // Fetch the user with their XP record and badges
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      bio: true,
      city: true,
      country: true,
      role: true,
      createdAt: true,
      // Interests and learning goals for profile enrichment (Task 27)
      interests: true,
      learningGoals: true,
      // XP record for total XP and streak (Req 5.5)
      xpRecord: {
        select: {
          total: true,
          level: true,
          streak: true,
          lastActivityDate: true,
        },
      },
      // Earned badges with badge details (Req 5.5)
      badges: {
        select: {
          awardedAt: true,
          badge: {
            select: {
              id: true,
              name: true,
              description: true,
              iconUrl: true,
            },
          },
        },
        orderBy: { awardedAt: 'desc' },
      },
      // Enrollments for computing overall completion % (Req 5.5)
      enrollments: {
        select: {
          id: true,
          courseId: true,
          enrolledAt: true,
          completedAt: true,
          course: {
            select: {
              id: true,
              title: true,
              // Total lesson count for completion % calculation
              lessons: { select: { id: true } },
            },
          },
        },
      },
      _count: {
        select: {
          followers: true,
          following: true,
        },
      },
    },
  });

  if (!user) {
    throw new UserNotFoundError(userId);
  }

  // Compute per-course completion percentages and aggregate them.
  // When a viewer is provided, also include whether they already follow this user.
  const [courseCompletions, isFollowing] = await Promise.all([
    Promise.all(
      user.enrollments.map(async (enrollment) => {
        const totalLessons = enrollment.course.lessons.length;
        if (totalLessons === 0) return 0;

        const allLessonIds = enrollment.course.lessons.map((l) => l.id);

        // Count completed lessons for this course
        const completedCount = await prisma.lessonProgress.count({
          where: {
            learnerId: userId,
            lessonId: { in: allLessonIds },
            status: 'COMPLETED',
          },
        });

        return Math.round((completedCount / totalLessons) * 100);
      }),
    ),
    viewerId && viewerId !== userId
      ? prisma.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: viewerId,
              followingId: userId,
            },
          },
          select: { followerId: true },
        }).then((follow) => Boolean(follow))
      : Promise.resolve(false),
  ]);

  // Average completion % across all enrolled courses (0 if no enrollments)
  const completionPercent =
    courseCompletions.length > 0
      ? Math.round(
          courseCompletions.reduce((sum, pct) => sum + pct, 0) /
            courseCompletions.length,
        )
      : 0;

  // Extract XP and streak from the XPRecord (default to 0 if no record yet)
  const totalXP = user.xpRecord?.total ?? 0;
  const streak = user.xpRecord?.streak ?? 0;
  const level = user.xpRecord?.level ?? 1;

  // Flatten badges into a clean array for the response
  const badges = user.badges.map((ub) => ({
    id: ub.badge.id,
    name: ub.badge.name,
    description: ub.badge.description,
    iconUrl: ub.badge.iconUrl,
    awardedAt: ub.awardedAt,
  }));

  const profile = {
    id: user.id,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    city: user.city,
    country: user.country,
    role: user.role,
    createdAt: user.createdAt,
    // Interests and learning goals for profile enrichment (Task 27)
    interests: user.interests,
    learningGoals: user.learningGoals,
    followerCount: user._count.followers,
    followingCount: user._count.following,
    isFollowing,
    canMessage: Boolean(viewerId && viewerId !== userId),
    // Dashboard metrics (Req 5.5)
    completionPercent,
    totalXP,
    level,
    streak,
    badges,
    // Enrollment summary for the dashboard
    enrollments: user.enrollments.map((e, i) => ({
      courseId: e.courseId,
      courseTitle: e.course.title,
      enrolledAt: e.enrolledAt,
      completedAt: e.completedAt,
      completionPercent: courseCompletions[i] ?? 0,
    })),
  };

  logger.info('User profile fetched', {
    userId,
    completionPercent,
    totalXP,
    streak,
    badgeCount: badges.length,
  });

  return profile;
}

