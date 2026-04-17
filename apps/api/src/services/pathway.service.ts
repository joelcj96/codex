/**
 * Pathway Service — Business Logic
 * ==================================
 * Implements learning pathway (career track) operations (Task 34).
 *
 *   listPathways()
 *     — Returns all available learning pathways.
 *
 *   getPathway(pathwayId, learnerId?)
 *     — Returns a pathway with milestone courses and learner progress.
 *
 *   enrollInPathway(learnerId, pathwayId)
 *     — Enrolls a learner in a pathway.
 *
 *   checkPathwayMilestones(learnerId, courseId)
 *     — Called on course completion: checks if the course is a milestone in
 *       any enrolled pathway and advances the learner's progress.
 *
 * Pathway structure:
 *   Each pathway has a `milestones` JSON array: [{ courseId, order, title }]
 *   The `currentMilestone` field in PathwayEnrollment tracks which milestone
 *   the learner is currently on (0-based index).
 */

import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A single milestone in a pathway */
interface PathwayMilestone {
  courseId: string;
  order: number;
  title: string;
}

function normalizeMilestoneTitle(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');
}

// ---------------------------------------------------------------------------
// Custom error types
// ---------------------------------------------------------------------------

/** Thrown when the requested pathway does not exist. */
export class PathwayNotFoundError extends Error {
  constructor(pathwayId: string) {
    super(`Pathway not found: ${pathwayId}`);
    this.name = 'PathwayNotFoundError';
  }
}

/** Thrown when a learner tries to enroll in a pathway they are already enrolled in. */
export class AlreadyEnrolledInPathwayError extends Error {
  constructor() {
    super('Already enrolled in this pathway');
    this.name = 'AlreadyEnrolledInPathwayError';
  }
}

// ---------------------------------------------------------------------------
// listPathways
// ---------------------------------------------------------------------------

/**
 * Returns all available learning pathways.
 *
 * @returns Array of Pathway records with enrollment counts
 */
export async function listPathways() {
  const pathways = await prisma.pathway.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      // Include enrollment count for display
      _count: {
        select: { enrollments: true },
      },
    },
  });

  return pathways;
}

// ---------------------------------------------------------------------------
// getPathway
// ---------------------------------------------------------------------------

/**
 * Returns a pathway with its milestone courses and the learner's progress.
 *
 * @param pathwayId - The ID of the pathway to retrieve
 * @param learnerId - Optional learner ID to include their progress
 * @returns The pathway with milestone details and learner progress
 *
 * @throws PathwayNotFoundError if the pathway does not exist
 */
export async function getPathway(pathwayId: string, learnerId?: string) {
  const pathway = await prisma.pathway.findUnique({
    where: { id: pathwayId },
  });

  if (!pathway) {
    throw new PathwayNotFoundError(pathwayId);
  }

  // Parse the milestones JSON array
  const milestones = [...(pathway.milestones as PathwayMilestone[])].sort((left, right) => left.order - right.order);

  // Fetch the course details for each milestone
  const courseIds = milestones.map((m) => m.courseId);
  const courses = await prisma.course.findMany({
    where: {
      id: { in: courseIds },
      published: true,
    },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      difficulty: true,
      language: true,
      certificatePrice: true,
    },
  });

  // Build a map for fast lookup
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  const missingMilestones = milestones.filter((milestone) => !courseMap.has(milestone.courseId));
  let titleFallbackMap = new Map<string, (typeof courses)[number]>();

  if (missingMilestones.length > 0) {
    const fallbackTitles = Array.from(new Set(missingMilestones.map((milestone) => milestone.title.trim()).filter(Boolean)));

    if (fallbackTitles.length > 0) {
      const fallbackCourses = await prisma.course.findMany({
        where: {
          published: true,
          OR: fallbackTitles.map((title) => ({
            title: {
              equals: title,
              mode: 'insensitive',
            },
          })),
        },
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          difficulty: true,
          language: true,
          certificatePrice: true,
        },
      });

      titleFallbackMap = new Map(
        fallbackCourses.map((course) => [normalizeMilestoneTitle(course.title), course]),
      );
    }
  }

  // Enrich milestones with course details
  const enrichedMilestones = milestones.map((milestone) => ({
    ...milestone,
    course:
      courseMap.get(milestone.courseId) ??
      titleFallbackMap.get(normalizeMilestoneTitle(milestone.title)) ??
      null,
  }));

  // Fetch the learner's enrollment and progress if learnerId is provided
  let enrollment = null;
  if (learnerId) {
    enrollment = await prisma.pathwayEnrollment.findUnique({
      where: {
        learnerId_pathwayId: { learnerId, pathwayId },
      },
    });
  }

  return {
    ...pathway,
    milestones: enrichedMilestones,
    enrollment,
  };
}

// ---------------------------------------------------------------------------
// enrollInPathway
// ---------------------------------------------------------------------------

/**
 * Enrolls a learner in a learning pathway.
 *
 * @param learnerId - The ID of the learner to enroll
 * @param pathwayId - The ID of the pathway to enroll in
 * @returns The created PathwayEnrollment record
 *
 * @throws PathwayNotFoundError          if the pathway does not exist
 * @throws AlreadyEnrolledInPathwayError if the learner is already enrolled
 */
export async function enrollInPathway(learnerId: string, pathwayId: string) {
  logger.info('Enrolling learner in pathway', { learnerId, pathwayId });

  // Verify the pathway exists
  const pathway = await prisma.pathway.findUnique({
    where: { id: pathwayId },
    select: { id: true },
  });

  if (!pathway) {
    throw new PathwayNotFoundError(pathwayId);
  }

  // Check for duplicate enrollment
  const existing = await prisma.pathwayEnrollment.findUnique({
    where: { learnerId_pathwayId: { learnerId, pathwayId } },
  });

  if (existing) {
    throw new AlreadyEnrolledInPathwayError();
  }

  // Create the enrollment record
  const enrollment = await prisma.pathwayEnrollment.create({
    data: {
      learnerId,
      pathwayId,
      currentMilestone: 0,
    },
  });

  logger.info('Pathway enrollment created', {
    enrollmentId: enrollment.id,
    learnerId,
    pathwayId,
  });

  return enrollment;
}

// ---------------------------------------------------------------------------
// checkPathwayMilestones
// ---------------------------------------------------------------------------

/**
 * Called when a learner completes a course.
 * Checks if the completed course is a milestone in any of the learner's
 * enrolled pathways and advances their progress accordingly.
 *
 * If the learner completes all milestones in a pathway, the pathway is
 * marked as completed (completedAt is set).
 *
 * @param learnerId - The ID of the learner who completed the course
 * @param courseId  - The ID of the completed course
 */
export async function checkPathwayMilestones(
  learnerId: string,
  courseId: string,
): Promise<void> {
  logger.info('Checking pathway milestones after course completion', {
    learnerId,
    courseId,
  });

  // Fetch all active pathway enrollments for this learner
  const enrollments = await prisma.pathwayEnrollment.findMany({
    where: {
      learnerId,
      completedAt: null, // Only check incomplete pathways
    },
    include: {
      pathway: true,
    },
  });

  for (const enrollment of enrollments) {
    const milestones = enrollment.pathway.milestones as PathwayMilestone[];

    // Check if the completed course is the next milestone in this pathway
    const nextMilestone = milestones[enrollment.currentMilestone];

    if (nextMilestone && nextMilestone.courseId === courseId) {
      const newMilestoneIndex = enrollment.currentMilestone + 1;
      const isPathwayComplete = newMilestoneIndex >= milestones.length;

      // Advance the learner's milestone progress
      await prisma.pathwayEnrollment.update({
        where: { id: enrollment.id },
        data: {
          currentMilestone: newMilestoneIndex,
          // Mark the pathway as completed if all milestones are done
          completedAt: isPathwayComplete ? new Date() : null,
        },
      });

      logger.info('Pathway milestone advanced', {
        learnerId,
        pathwayId: enrollment.pathwayId,
        newMilestone: newMilestoneIndex,
        isComplete: isPathwayComplete,
      });
    }
  }
}
