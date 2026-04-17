/**
 * Enrollments Router
 * ==================
 * Handles free course enrollment for authenticated learners.
 *
 *   POST /api/v1/courses/:id/enroll
 *     — Creates an Enrollment record immediately, no payment required (Req 4.1).
 *       All courses are free to enroll in and access.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *   Only LEARNER and ADMIN roles can enroll (instructors enroll via admin).
 *
 * Error mapping:
 *   AlreadyEnrolledError  → 409 Conflict
 *   CourseNotFoundError   → 404 Not Found
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import {
  enrollInCourse,
  AlreadyEnrolledError,
  CourseNotFoundError,
} from '../services/payment.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for enrollment endpoints.
 * Mounted at `/api/v1/courses` in routes/index.ts so that the full path is
 * `POST /api/v1/courses/:id/enroll`.
 */
const enrollmentsRouter = Router();

// ---------------------------------------------------------------------------
// POST /api/v1/courses/:id/enroll
// ---------------------------------------------------------------------------

/**
 * Enroll the authenticated learner in a course for free.
 *
 * All courses are free — this endpoint creates an Enrollment record
 * immediately without any payment flow (Req 4.1).
 *
 * Request:
 *   POST /api/v1/courses/:id/enroll
 *   Authorization: Bearer <access_token>
 *
 * Response 201:
 *   { data: { enrollment: { id, learnerId, courseId, enrolledAt, course } } }
 *
 * Response 409:
 *   { error: "Already enrolled in this course" }
 *
 * Response 404:
 *   { error: "Course not found" }
 */
enrollmentsRouter.post(
  '/:id/enroll',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = req.user!.sub;
      const courseId = req.params['id']!;

      logger.info('Enrollment request received', { learnerId, courseId });

      const enrollment = await enrollInCourse(learnerId, courseId);

      res.status(201).json({
        data: { enrollment },
      });
    } catch (err) {
      if (err instanceof AlreadyEnrolledError) {
        res.status(409).json({ error: 'Already enrolled in this course' });
        return;
      }
      if (err instanceof CourseNotFoundError) {
        res.status(404).json({ error: 'Course not found' });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/courses/:id/enrollment-status
// ---------------------------------------------------------------------------
enrollmentsRouter.get(
  '/:id/enrollment-status',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const learnerId = req.user!.sub;
      const courseId = req.params['id'] as string;
      const { prisma } = await import('../lib/prisma.js');
      const enrollment = await prisma.enrollment.findUnique({
        where: { learnerId_courseId: { learnerId, courseId } },
        select: { id: true, enrolledAt: true, completedAt: true },
      });

      let nextLessonId: string | null = null;
      let completedLessons = 0;
      let totalLessons = 0;
      let completionPct = 0;
      if (enrollment) {
        const completedRows = await prisma.lessonProgress.findMany({
          where: { learnerId, lesson: { courseId }, completedAt: { not: null } },
          select: { lessonId: true },
        });
        const completedIds = completedRows.map((r: { lessonId: string }) => r.lessonId);
        completedLessons = completedIds.length;
        totalLessons = await prisma.lesson.count({ where: { courseId } });
        completionPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
        const nextLesson = await prisma.lesson.findFirst({
          where: { courseId, ...(completedIds.length > 0 ? { id: { notIn: completedIds } } : {}) },
          orderBy: { order: 'asc' },
          select: { id: true },
        });
        nextLessonId = nextLesson?.id ?? null;
      }

      res.status(200).json({
        data: {
          enrolled: !!enrollment,
          enrolledAt: enrollment?.enrolledAt ?? null,
          completedAt: enrollment?.completedAt ?? null,
          completionPct,
          completedLessons,
          totalLessons,
          nextLessonId,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

export default enrollmentsRouter;
