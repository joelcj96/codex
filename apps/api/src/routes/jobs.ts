/**
 * Jobs Router
 * ===========
 * Handles talent marketplace and job board endpoints (Task 36).
 *
 *   POST /api/v1/jobs
 *     — Create a job posting (EMPLOYER, INSTRUCTOR, or ADMIN role).
 *
 *   GET /api/v1/jobs
 *     — List job postings with filters (skills, location, type).
 *
 *   PUT /api/v1/jobs/:id
 *     — Edit a job posting (owner or ADMIN).
 *
 *   DELETE /api/v1/jobs/:id
 *     — Delete a job posting (owner or ADMIN; soft delete).
 *
 *   POST /api/v1/jobs/:id/apply
 *     — Apply to a job posting.
 *
 *   GET /api/v1/talent
 *     — Browse learner profiles by skills/interests.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import {
  createJobPosting,
  updateJobPosting,
  deleteJobPosting,
  listJobPostings,
  applyToJob,
  listTalent,
  JobNotFoundError,
  AlreadyAppliedError,
  JobPermissionDeniedError,
} from '../services/job.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for job board endpoints.
 * Mounted at `/api/v1` in routes/index.ts (shares root prefix for /jobs and /talent).
 */
const jobsRouter = Router();

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Validates the request body for creating a job posting.
 */
const CreateJobSchema = z.object({
  /** Job title */
  title: z.string().min(1, 'Title is required').max(200),
  /** Job description */
  description: z.string().min(1, 'Description is required').max(5000),
  /** Required skills */
  skills: z.array(z.string().min(1)).min(1, 'At least one skill is required'),
  /** Salary range (e.g. "$80k–$120k") */
  salaryRange: z.string().optional(),
  /** Location (city, country, or "Remote") */
  location: z.string().optional(),
  /** Employment type */
  type: z.enum(['REMOTE', 'ONSITE', 'HYBRID', 'FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE']).default('REMOTE'),
});

/**
 * Validates the request body for job applications.
 */
const ApplyJobSchema = z.object({
  /** Optional cover letter */
  coverLetter: z.string().max(5000).optional(),
});

/**
 * Validates the request body for updating a job posting.
 */
const UpdateJobSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().min(1).max(5000).optional(),
  skills: z.array(z.string().min(1)).min(1).optional(),
  salaryRange: z.string().optional(),
  location: z.string().optional(),
  type: z.enum(['REMOTE', 'ONSITE', 'HYBRID', 'FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE']).optional(),
});

// ---------------------------------------------------------------------------
// POST /api/v1/jobs — Create a job posting
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/jobs
 *
 * Creates a new job posting. Requires EMPLOYER, INSTRUCTOR, or ADMIN role.
 *
 * Request body:
 *   { title, description, skills, salaryRange?, location?, type? }
 *
 * Response 201:
 *   { data: { job: { id, title, description, skills, type, ... } } }
 *
 * Response 403:
 *   { error: "Forbidden" }
 */
jobsRouter.post(
  '/jobs',
  authenticate,
  requireRole('EMPLOYER', 'INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const employerId = req.user!.sub;

      // Validate the request body
      const data = CreateJobSchema.parse(req.body);

      logger.info('Job posting creation request', { employerId, title: data.title });

      const job = await createJobPosting(employerId, data);

      res.status(201).json({ data: { job } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/jobs — List job postings
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/jobs?skills=React,TypeScript&location=London&type=REMOTE
 *
 * Returns active job postings with optional filters.
 *
 * Query params:
 *   skills   — comma-separated list of required skills
 *   location — partial location match (case-insensitive)
 *   type     — REMOTE | ONSITE | HYBRID | FULL_TIME | PART_TIME | CONTRACT | INTERNSHIP | FREELANCE
 *
 * Response 200:
 *   { data: { jobs: [...] } }
 */
jobsRouter.get(
  '/jobs',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Parse query filters
      const skillsParam = req.query['skills'] as string | undefined;
      const location = req.query['location'] as string | undefined;
      const typeParam = req.query['type'] as string | undefined;

      const skills = skillsParam
        ? skillsParam.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;

      const type = ['REMOTE', 'ONSITE', 'HYBRID', 'FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE'].includes(typeParam ?? '')
        ? (typeParam as 'REMOTE' | 'ONSITE' | 'HYBRID' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'FREELANCE')
        : undefined;

      const jobs = await listJobPostings({ skills, location, type });

      res.status(200).json({ data: { jobs } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/jobs/:id/apply — Apply to a job
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/jobs/:id/apply
 *
 * Submits a job application for the authenticated user.
 *
 * Request body:
 *   { coverLetter? }
 *
 * Response 201:
 *   { data: { application: { id, jobId, applicantId, status, ... } } }
 *
 * Response 404:
 *   { error: "Job not found" }
 *
 * Response 409:
 *   { error: "You have already applied to this job" }
 */
jobsRouter.post(
  '/jobs/:id/apply',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const jobId = req.params['id']!;
      const applicantId = req.user!.sub;

      // Validate the request body
      const { coverLetter } = ApplyJobSchema.parse(req.body);

      logger.info('Job application request', { jobId, applicantId });

      const application = await applyToJob(jobId, applicantId, coverLetter);

      res.status(201).json({ data: { application } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      if (err instanceof JobNotFoundError) {
        res.status(404).json({ error: 'Job not found' });
        return;
      }
      if (err instanceof AlreadyAppliedError) {
        res.status(409).json({ error: 'You have already applied to this job' });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// PUT /api/v1/jobs/:id — Update a job posting
// ---------------------------------------------------------------------------

jobsRouter.put(
  '/jobs/:id',
  authenticate,
  requireRole('EMPLOYER', 'INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const jobId = req.params['id']!;
      const requesterId = req.user!.sub;
      const requesterRole = req.user!.role;

      const data = UpdateJobSchema.parse(req.body);

      if (Object.keys(data).length === 0) {
        res.status(422).json({ error: 'At least one field is required to update' });
        return;
      }

      const job = await updateJobPosting(jobId, requesterId, requesterRole, data);

      res.status(200).json({ data: { job } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      if (err instanceof JobNotFoundError) {
        res.status(404).json({ error: 'Job not found' });
        return;
      }
      if (err instanceof JobPermissionDeniedError) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// DELETE /api/v1/jobs/:id — Delete a job posting (soft delete)
// ---------------------------------------------------------------------------

jobsRouter.delete(
  '/jobs/:id',
  authenticate,
  requireRole('EMPLOYER', 'INSTRUCTOR', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const jobId = req.params['id']!;
      const requesterId = req.user!.sub;
      const requesterRole = req.user!.role;

      await deleteJobPosting(jobId, requesterId, requesterRole);

      res.status(204).send();
    } catch (err) {
      if (err instanceof JobNotFoundError) {
        res.status(404).json({ error: 'Job not found' });
        return;
      }
      if (err instanceof JobPermissionDeniedError) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/talent — Browse learner profiles
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/talent?skills=React&interests=TypeScript
 *
 * Returns learner profiles filtered by skills/interests.
 * Only LEARNER role users are included in the talent directory.
 *
 * Query params:
 *   skills    — comma-separated list of skills to filter by
 *   interests — comma-separated list of interests to filter by
 *
 * Response 200:
 *   { data: { talent: [{ id, displayName, avatarUrl, bio, interests, xpRecord }] } }
 */
jobsRouter.get(
  '/talent',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = (req.query['q'] as string | undefined)?.trim();
      const skillsParam = req.query['skills'] as string | undefined;
      const interestsParam = req.query['interests'] as string | undefined;

      const skills = skillsParam
        ? skillsParam.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;

      const interests = interestsParam
        ? interestsParam.split(',').map((i) => i.trim()).filter(Boolean)
        : undefined;

      const talent = await listTalent({ skills, interests, query });

      res.status(200).json({ data: { talent } });
    } catch (err) {
      next(err);
    }
  },
);

export default jobsRouter;
