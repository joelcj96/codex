/**
 * Project Service — Business Logic
 * ==================================
 * Implements project-based learning and portfolio operations (Task 35).
 *
 *   submitProject(learnerId, courseId, data)
 *     — Submits a project for a course and triggers AI feedback generation.
 *
 *   getPortfolio(userId)
 *     — Returns a user's public portfolio of submitted projects.
 *
 *   reviewProject(projectId, reviewerId, rating, feedback)
 *     — Submits a peer review for a project (enrolled learners only).
 *
 *   generateAIFeedback(projectId, submissionUrl, description)
 *     — Calls OpenAI to generate structured feedback for a project submission.
 *
 * AI feedback:
 *   On project submission, we call OpenAI's chat completions API to generate
 *   structured feedback including:
 *     - An overall score (0–100)
 *     - Strengths of the project
 *     - Areas for improvement
 *     - Specific actionable suggestions
 */

import OpenAI from 'openai';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Custom error types
// ---------------------------------------------------------------------------

/** Thrown when the requested project does not exist. */
export class ProjectNotFoundError extends Error {
  constructor(projectId: string) {
    super(`Project not found: ${projectId}`);
    this.name = 'ProjectNotFoundError';
  }
}

/** Thrown when a reviewer tries to review a project they are not enrolled in the course for. */
export class NotEnrolledInCourseError extends Error {
  constructor() {
    super('You must be enrolled in this course to review projects');
    this.name = 'NotEnrolledInCourseError';
  }
}

/** Thrown when a reviewer tries to review their own project. */
export class CannotReviewOwnProjectError extends Error {
  constructor() {
    super('You cannot review your own project');
    this.name = 'CannotReviewOwnProjectError';
  }
}

/** Thrown when a reviewer has already reviewed a project. */
export class AlreadyReviewedError extends Error {
  constructor() {
    super('You have already reviewed this project');
    this.name = 'AlreadyReviewedError';
  }
}

// ---------------------------------------------------------------------------
// OpenAI client singleton
// ---------------------------------------------------------------------------

/** Lazily initialised OpenAI client — avoids crashing on import in tests. */
let _openai: OpenAI | undefined;

function getOpenAI(): OpenAI {
  if (!_openai) {
    const key = process.env['OPENAI_API_KEY'];
    if (!key) throw new Error('OPENAI_API_KEY environment variable is not set');
    _openai = new OpenAI({ apiKey: key });
  }
  return _openai;
}

// ---------------------------------------------------------------------------
// submitProject
// ---------------------------------------------------------------------------

/**
 * Submits a project for a course and triggers AI feedback generation.
 *
 * The AI feedback is generated asynchronously — the project is created
 * immediately and the AI score/feedback is updated in the background.
 *
 * @param learnerId     - The ID of the learner submitting the project
 * @param courseId      - The ID of the course this project is for
 * @param data          - Project details (title, description, submissionUrl)
 * @returns The created Project record
 */
export async function submitProject(
  learnerId: string,
  courseId: string,
  data: {
    title: string;
    description: string;
    submissionUrl: string;
  },
) {
  logger.info('Submitting project', { learnerId, courseId, title: data.title });

  // Create the project record immediately
  const project = await prisma.project.create({
    data: {
      learnerId,
      courseId,
      title: data.title,
      description: data.description,
      submissionUrl: data.submissionUrl,
      status: 'SUBMITTED',
    },
  });

  logger.info('Project created', { projectId: project.id, learnerId, courseId });

  // Trigger AI feedback generation asynchronously (fire-and-forget)
  // We don't await this so the API response is fast
  generateAIFeedback(project.id, data.submissionUrl, data.description).catch((err) => {
    logger.error('AI feedback generation failed', {
      projectId: project.id,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return project;
}

// ---------------------------------------------------------------------------
// getPortfolio
// ---------------------------------------------------------------------------

/**
 * Returns a user's public portfolio of submitted projects.
 *
 * @param userId - The ID of the user whose portfolio to retrieve
 * @returns Array of Project records with peer review summaries
 */
export async function getPortfolio(userId: string) {
  const projects = await prisma.project.findMany({
    where: { learnerId: userId },
    orderBy: { createdAt: 'desc' },
    include: {
      // Include peer review count and average rating
      reviews: {
        select: {
          rating: true,
          feedback: true,
          reviewerId: true,
          createdAt: true,
        },
      },
    },
  });

  // Enrich each project with computed peer score
  return projects.map((project) => {
    const reviewCount = project.reviews.length;
    const avgRating =
      reviewCount > 0
        ? project.reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount
        : null;

    return {
      ...project,
      reviewCount,
      computedPeerScore: avgRating,
    };
  });
}

// ---------------------------------------------------------------------------
// reviewProject
// ---------------------------------------------------------------------------

/**
 * Submits a peer review for a project.
 *
 * Validation:
 *   - The reviewer must be enrolled in the course the project belongs to
 *   - The reviewer cannot review their own project
 *   - The reviewer can only review a project once
 *
 * After creating the review, the project's peerScore is recalculated as
 * the average of all peer review ratings.
 *
 * @param projectId  - The ID of the project to review
 * @param reviewerId - The ID of the user submitting the review
 * @param rating     - Rating from 1 to 5
 * @param feedback   - Written feedback text
 * @returns The created PeerReview record
 *
 * @throws ProjectNotFoundError       if the project does not exist
 * @throws NotEnrolledInCourseError   if the reviewer is not enrolled in the course
 * @throws CannotReviewOwnProjectError if the reviewer is the project author
 * @throws AlreadyReviewedError       if the reviewer has already reviewed this project
 */
export async function reviewProject(
  projectId: string,
  reviewerId: string,
  rating: number,
  feedback: string,
) {
  logger.info('Submitting peer review', { projectId, reviewerId, rating });

  // Fetch the project to validate enrollment
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, courseId: true, learnerId: true },
  });

  if (!project) {
    throw new ProjectNotFoundError(projectId);
  }

  // Prevent self-review
  if (project.learnerId === reviewerId) {
    throw new CannotReviewOwnProjectError();
  }

  // Verify the reviewer is enrolled in the course
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      learnerId_courseId: { learnerId: reviewerId, courseId: project.courseId },
    },
    select: { id: true },
  });

  if (!enrollment) {
    throw new NotEnrolledInCourseError();
  }

  // Check for duplicate review
  const existingReview = await prisma.peerReview.findUnique({
    where: { projectId_reviewerId: { projectId, reviewerId } },
  });

  if (existingReview) {
    throw new AlreadyReviewedError();
  }

  // Create the peer review
  const review = await prisma.peerReview.create({
    data: {
      projectId,
      reviewerId,
      rating,
      feedback,
    },
  });

  // Recalculate the project's average peer score
  const allReviews = await prisma.peerReview.findMany({
    where: { projectId },
    select: { rating: true },
  });

  const avgScore =
    allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;

  // Update the project's peerScore and mark it as REVIEWED
  await prisma.project.update({
    where: { id: projectId },
    data: {
      peerScore: avgScore,
      status: 'REVIEWED',
    },
  });

  logger.info('Peer review submitted', {
    reviewId: review.id,
    projectId,
    reviewerId,
    newAvgScore: avgScore,
  });

  return review;
}

// ---------------------------------------------------------------------------
// generateAIFeedback (internal)
// ---------------------------------------------------------------------------

/**
 * Calls OpenAI to generate structured feedback for a project submission.
 * Updates the project record with the AI score and feedback text.
 *
 * This function is called asynchronously after project creation — it does
 * not block the API response.
 *
 * @param projectId     - The ID of the project to update
 * @param submissionUrl - The URL of the submitted project
 * @param description   - The project description provided by the learner
 */
async function generateAIFeedback(
  projectId: string,
  submissionUrl: string,
  description: string,
): Promise<void> {
  logger.info('Generating AI feedback for project', { projectId });

  try {
    const openai = getOpenAI();

    // Build the prompt for structured feedback
    const prompt = `You are an expert code reviewer and educator. A learner has submitted a project with the following details:

Description: ${description}
Submission URL: ${submissionUrl}

Please provide structured feedback in the following JSON format:
{
  "score": <integer 0-100>,
  "summary": "<2-3 sentence overall assessment>",
  "strengths": ["<strength 1>", "<strength 2>", ...],
  "improvements": ["<improvement 1>", "<improvement 2>", ...],
  "suggestions": ["<actionable suggestion 1>", "<actionable suggestion 2>", ...]
}

Be constructive, specific, and encouraging. Focus on learning outcomes.`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: 'You are an expert educator providing structured project feedback. Always respond with valid JSON.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      // Request JSON output for reliable parsing
      response_format: { type: 'json_object' },
      max_tokens: 1000,
      temperature: 0.7,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('OpenAI returned empty response');
    }

    // Parse the JSON response
    const feedback = JSON.parse(content) as {
      score: number;
      summary: string;
      strengths: string[];
      improvements: string[];
      suggestions: string[];
    };

    // Format the feedback as a readable string for storage
    const feedbackText = [
      `**Summary:** ${feedback.summary}`,
      '',
      `**Strengths:**\n${feedback.strengths.map((s) => `- ${s}`).join('\n')}`,
      '',
      `**Areas for Improvement:**\n${feedback.improvements.map((i) => `- ${i}`).join('\n')}`,
      '',
      `**Suggestions:**\n${feedback.suggestions.map((s) => `- ${s}`).join('\n')}`,
    ].join('\n');

    // Update the project with AI feedback
    await prisma.project.update({
      where: { id: projectId },
      data: {
        aiScore: Math.min(100, Math.max(0, feedback.score)), // Clamp to 0–100
        aiFeedback: feedbackText,
      },
    });

    logger.info('AI feedback generated and saved', {
      projectId,
      score: feedback.score,
    });
  } catch (err) {
    logger.error('Failed to generate AI feedback', {
      projectId,
      error: err instanceof Error ? err.message : String(err),
    });
    // Don't rethrow — AI feedback failure should not affect the project submission
  }
}
