/**
 * Job Service — Business Logic
 * ==============================
 * Implements talent marketplace and job board operations (Task 36).
 *
 *   createJobPosting(employerId, data)
 *     — Creates a new job posting (EMPLOYER, INSTRUCTOR, or ADMIN role).
 *
 *   listJobPostings(filters)
 *     — Returns job postings with optional filters (skills, location, type).
 *
 *   applyToJob(jobId, applicantId, coverLetter?)
 *     — Submits a job application.
 *
 *   listTalent(filters)
 *     — Returns learner profiles filtered by skills/interests.
 */

import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Custom error types
// ---------------------------------------------------------------------------

/** Thrown when the requested job posting does not exist or is inactive. */
export class JobNotFoundError extends Error {
  constructor(jobId: string) {
    super(`Job posting not found: ${jobId}`);
    this.name = 'JobNotFoundError';
  }
}

/** Thrown when a user tries to apply to a job they have already applied to. */
export class AlreadyAppliedError extends Error {
  constructor() {
    super('You have already applied to this job');
    this.name = 'AlreadyAppliedError';
  }
}

/** Thrown when a user attempts to modify a job they do not own. */
export class JobPermissionDeniedError extends Error {
  constructor() {
    super('You do not have permission to modify this job posting');
    this.name = 'JobPermissionDeniedError';
  }
}

// ---------------------------------------------------------------------------
// createJobPosting
// ---------------------------------------------------------------------------

/**
 * Creates a new job posting.
 *
 * @param employerId - The ID of the user creating the posting (EMPLOYER, INSTRUCTOR, or ADMIN)
 * @param data       - Job posting details
 * @returns The created JobPosting record
 */
export async function createJobPosting(
  employerId: string,
  data: {
    title: string;
    description: string;
    skills: string[];
    salaryRange?: string;
    location?: string;
    type: 'REMOTE' | 'ONSITE' | 'HYBRID' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'FREELANCE';
  },
) {
  logger.info('Creating job posting', { employerId, title: data.title });

  const job = await prisma.jobPosting.create({
    data: {
      employerId,
      title: data.title,
      description: data.description,
      skills: data.skills,
      salaryRange: data.salaryRange ?? null,
      location: data.location ?? null,
      type: data.type,
    },
  });

  logger.info('Job posting created', { jobId: job.id, employerId });

  return job;
}

// ---------------------------------------------------------------------------
// updateJobPosting
// ---------------------------------------------------------------------------

/**
 * Updates an existing job posting.
 *
 * The owner of the posting can update it, and ADMIN can update any posting.
 */
export async function updateJobPosting(
  jobId: string,
  requesterId: string,
  requesterRole: string,
  data: {
    title?: string;
    description?: string;
    skills?: string[];
    salaryRange?: string;
    location?: string;
    type?: 'REMOTE' | 'ONSITE' | 'HYBRID' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'FREELANCE';
  },
) {
  const existing = await prisma.jobPosting.findUnique({
    where: { id: jobId },
    select: { id: true, employerId: true },
  });

  if (!existing) {
    throw new JobNotFoundError(jobId);
  }

  const isAdmin = requesterRole === 'ADMIN';
  const isOwner = existing.employerId === requesterId;

  if (!isAdmin && !isOwner) {
    throw new JobPermissionDeniedError();
  }

  const updated = await prisma.jobPosting.update({
    where: { id: jobId },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.skills !== undefined ? { skills: data.skills } : {}),
      ...(data.salaryRange !== undefined ? { salaryRange: data.salaryRange } : {}),
      ...(data.location !== undefined ? { location: data.location } : {}),
      ...(data.type !== undefined ? { type: data.type } : {}),
    },
  });

  return updated;
}

// ---------------------------------------------------------------------------
// deleteJobPosting (soft delete)
// ---------------------------------------------------------------------------

/**
 * Deactivates a job posting (soft delete).
 *
 * The owner of the posting can delete it, and ADMIN can delete any posting.
 */
export async function deleteJobPosting(
  jobId: string,
  requesterId: string,
  requesterRole: string,
) {
  const existing = await prisma.jobPosting.findUnique({
    where: { id: jobId },
    select: { id: true, employerId: true },
  });

  if (!existing) {
    throw new JobNotFoundError(jobId);
  }

  const isAdmin = requesterRole === 'ADMIN';
  const isOwner = existing.employerId === requesterId;

  if (!isAdmin && !isOwner) {
    throw new JobPermissionDeniedError();
  }

  await prisma.jobPosting.update({
    where: { id: jobId },
    data: { isActive: false },
  });
}

// ---------------------------------------------------------------------------
// listJobPostings
// ---------------------------------------------------------------------------

/**
 * Returns active job postings with optional filters.
 *
 * @param filters - Optional filters: skills (comma-separated), location, type
 * @returns Array of active JobPosting records with application counts
 */
export async function listJobPostings(filters?: {
  skills?: string[];
  location?: string;
  type?: 'REMOTE' | 'ONSITE' | 'HYBRID' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'FREELANCE';
}) {
  const jobs = await prisma.jobPosting.findMany({
    where: {
      isActive: true,
      // Filter by job type if provided
      ...(filters?.type ? { type: filters.type } : {}),
      // Filter by location (case-insensitive partial match)
      ...(filters?.location
        ? { location: { contains: filters.location, mode: 'insensitive' } }
        : {}),
    },
    include: {
      // Include application count for display
      _count: {
        select: { applications: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Filter by skills in application code (PostgreSQL array overlap is complex in Prisma)
  let filteredJobs = jobs;
  if (filters?.skills && filters.skills.length > 0) {
    const requiredSkills = filters.skills.map((s) => s.toLowerCase());
    filteredJobs = jobs.filter((job) =>
      requiredSkills.some((skill) =>
        job.skills.some((jobSkill) => jobSkill.toLowerCase().includes(skill)),
      ),
    );
  }

  // Enrich with employer info
  const employerIds = [...new Set(filteredJobs.map(j => j.employerId))];
  const employers = await prisma.user.findMany({
    where: { id: { in: employerIds } },
    select: { id: true, displayName: true, avatarUrl: true, email: true },
  });
  const employerMap = new Map(employers.map(e => [e.id, e]));

  return filteredJobs.map(job => ({
    ...job,
    employer: employerMap.get(job.employerId) ?? null,
  }));
}

// ---------------------------------------------------------------------------
// applyToJob
// ---------------------------------------------------------------------------

/**
 * Submits a job application.
 *
 * @param jobId       - The ID of the job to apply to
 * @param applicantId - The ID of the user applying
 * @param coverLetter - Optional cover letter text
 * @returns The created JobApplication record
 *
 * @throws JobNotFoundError    if the job does not exist or is inactive
 * @throws AlreadyAppliedError if the user has already applied to this job
 */
export async function applyToJob(
  jobId: string,
  applicantId: string,
  coverLetter?: string,
) {
  logger.info('Job application submitted', { jobId, applicantId });

  // Verify the job exists and is active
  const job = await prisma.jobPosting.findUnique({
    where: { id: jobId },
    select: { id: true, isActive: true },
  });

  if (!job || !job.isActive) {
    throw new JobNotFoundError(jobId);
  }

  // Check for duplicate application
  const existing = await prisma.jobApplication.findUnique({
    where: { jobId_applicantId: { jobId, applicantId } },
  });

  if (existing) {
    throw new AlreadyAppliedError();
  }

  // Create the application
  const application = await prisma.jobApplication.create({
    data: {
      jobId,
      applicantId,
      coverLetter: coverLetter ?? null,
      status: 'PENDING',
    },
  });

  logger.info('Job application created', {
    applicationId: application.id,
    jobId,
    applicantId,
  });

  return application;
}

// ---------------------------------------------------------------------------
// listTalent
// ---------------------------------------------------------------------------

/**
 * Returns learner profiles filtered by skills/interests.
 * Only returns users with the LEARNER role (public talent directory).
 *
 * @param filters - Optional filters: skills, interests
 * @returns Array of learner profiles with XP and portfolio summary
 */
export async function listTalent(filters?: {
  skills?: string[];
  interests?: string[];
  query?: string;
}) {
  // Fetch learners with their XP records and project counts
  const learners = await prisma.user.findMany({
    where: {
      role: 'LEARNER',
    },
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      bio: true,
      city: true,
      country: true,
      interests: true,
      xpRecord: {
        select: { total: true, level: true },
      },
      _count: {
        select: { certificates: true },
      },
      // Count completed enrollments as a proxy for skills
      enrollments: {
        where: { completedAt: { not: null } },
        select: {
          courseId: true,
          course: {
            select: {
              title: true,
            },
          },
        },
      },
    },
    take: 500,
  });

  // Filter by skills/interests if provided
  if (filters?.skills && filters.skills.length > 0) {
    const requiredSkills = filters.skills.map((s) => s.toLowerCase());
    return learners.filter((learner) =>
      requiredSkills.some((skill) =>
        learner.interests.some((interest) =>
          interest.toLowerCase().includes(skill),
        ),
      ),
    );
  }

  if (filters?.interests && filters.interests.length > 0) {
    const requiredInterests = filters.interests.map((i) => i.toLowerCase());
    return learners.filter((learner) =>
      requiredInterests.some((interest) =>
        learner.interests.some((learnerInterest) =>
          learnerInterest.toLowerCase().includes(interest),
        ),
      ),
    );
  }

  if (filters?.query && filters.query.trim().length > 0) {
    const q = filters.query.trim().toLowerCase();
    const scoreText = (text: string | null | undefined, exactWeight: number, prefixWeight: number, partialWeight: number): number => {
      const value = (text ?? '').trim().toLowerCase();
      if (!value) return 0;
      if (value === q) return exactWeight;
      if (value.startsWith(q)) return prefixWeight;
      if (value.includes(q)) return partialWeight;
      return 0;
    };

    return learners
      .map((learner) => {
        let score = 0;

        // Highest weight: exact name matches should appear first.
        score += scoreText(learner.displayName, 100, 70, 40);

        // Location ranking: city slightly stronger than country.
        score += scoreText(learner.city, 50, 35, 20);
        score += scoreText(learner.country, 40, 28, 16);

        // Skill/interests relevance.
        for (const interest of learner.interests) {
          score += scoreText(interest, 35, 24, 14);
        }

        // Course-title relevance from completed courses.
        for (const enrollment of learner.enrollments) {
          score += scoreText(enrollment.course?.title, 45, 30, 18);
        }

        // Lower-priority bio relevance.
        score += scoreText(learner.bio, 14, 10, 6);

        return { learner, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const aXp = a.learner.xpRecord?.total ?? 0;
        const bXp = b.learner.xpRecord?.total ?? 0;
        if (bXp !== aXp) return bXp - aXp;
        return a.learner.displayName.localeCompare(b.learner.displayName);
      })
      .map((item) => item.learner);
  }

  return learners;
}
