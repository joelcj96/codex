'use client';

/**
 * Jobs Page — Talent Marketplace & Job Board (Task 36)
 * =====================================================
 * Displays job postings with filters for skills, location, and type.
 * Learners can apply to jobs directly from this page.
 *
 * Route: /jobs
 * Fetches from: GET /api/v1/jobs
 */

import React, { useEffect, useState } from 'react';
import api from '@/lib/api';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A job posting returned by the API */
interface JobPosting {
  id: string;
  title: string;
  description: string;
  skills: string[];
  salaryRange: string | null;
  location: string | null;
  type: 'REMOTE' | 'ONSITE' | 'HYBRID' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'FREELANCE';
  isActive: boolean;
  createdAt: string;
  _count: { applications: number };
  employer?: { id: string; displayName: string; avatarUrl: string | null; email: string };
}

// ---------------------------------------------------------------------------
// JobsPage component
// ---------------------------------------------------------------------------

/**
 * Displays the job board with filtering and application functionality.
 */
export default function JobsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appliedJobs, setAppliedJobs] = useState<Set<string>>(new Set());

  // Filter state
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [locationFilter, setLocationFilter] = useState('');

  useEffect(() => {
    if (authLoading) return;
    const role = (user?.role ?? '').toUpperCase();
    if (role === 'ADMIN' || role === 'EMPLOYER' || role === 'INSTRUCTOR') {
      router.replace('/employer/jobs');
    }
  }, [authLoading, user?.role, router]);

  // Fetch jobs on mount and when filters change
  useEffect(() => {
    if (authLoading) return;
    const role = (user?.role ?? '').toUpperCase();
    if (role === 'ADMIN' || role === 'EMPLOYER' || role === 'INSTRUCTOR') return;

    async function fetchJobs() {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (typeFilter) params.set('type', typeFilter);
        if (locationFilter) params.set('location', locationFilter);

        const response = await api.get<any>(`/jobs?${params.toString()}`);
        setJobs(response.data?.jobs ?? response.data?.data?.jobs ?? []);
      } catch (err) {
        setError('Failed to load jobs. Please try again.');
        console.error('Failed to fetch jobs:', err);
      } finally {
        setIsLoading(false);
      }
    }

    fetchJobs();
  }, [typeFilter, locationFilter, authLoading, user?.role]);

  if (authLoading) {
    return (
      <div className="p-6">
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <LoadingSkeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  /**
   * Handles applying to a job posting.
   */
  const handleApply = async (jobId: string) => {
    try {
      await api.post<any>(`/jobs/${jobId}/apply`, {});
      setAppliedJobs((prev) => new Set([...prev, jobId]));
    } catch (err) {
      console.error('Failed to apply to job:', err);
      alert('Failed to apply. You may have already applied to this job.');
    }
  };

  /**
   * Opens a DM conversation with the employer.
   */
  const handleContactEmployer = async (employerId: string) => {
    try {
      // Send an initial message to start the conversation
      await api.post<any>('/messages', {
        recipientId: employerId,
        content: 'Hi, I saw your job posting and I\'m interested. Could we connect?',
      });
      router.push('/messages');
    } catch {
      router.push('/messages');
    }
  };

  return (
    <div className="p-6">
      {/* Page header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white">Job Board</h1>
        <p className="text-gray-400 mt-2">
          Find opportunities that match your skills
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-4 mb-6">
        {/* Job type filter */}
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="bg-white/10 text-white border border-white/20 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
          aria-label="Filter by job type"
        >
          <option value="">All Types</option>
          <option value="REMOTE">Remote</option>
          <option value="ONSITE">On-site</option>
          <option value="HYBRID">Hybrid</option>
          <option value="FULL_TIME">Full-time</option>
          <option value="PART_TIME">Part-time</option>
          <option value="CONTRACT">Contract</option>
          <option value="INTERNSHIP">Internship</option>
          <option value="FREELANCE">Freelance</option>
        </select>

        {/* Location filter */}
        <input
          type="text"
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          placeholder="Filter by location..."
          className="bg-white/10 text-white border border-white/20 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-500"
          aria-label="Filter by location"
        />
      </div>

      {/* Job listings */}
      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <LoadingSkeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <div className="text-red-400 bg-red-900/20 rounded-xl p-4">{error}</div>
      ) : jobs.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-xl">No job postings found.</p>
          <p className="mt-2">Try adjusting your filters.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              hasApplied={appliedJobs.has(job.id)}
              onApply={() => handleApply(job.id)}
              onContact={() => job.employer && handleContactEmployer(job.employer.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// JobCard component
// ---------------------------------------------------------------------------

/** Props for the JobCard component */
interface JobCardProps {
  job: JobPosting;
  hasApplied: boolean;
  onApply: () => void;
  onContact: () => void;
}

/**
 * A card displaying a single job posting with apply and contact buttons.
 */
function JobCard({ job, hasApplied, onApply, onContact }: JobCardProps) {
  /** Maps job type to a display label and color */
  const typeConfig = {
    REMOTE: { label: 'Remote', color: 'text-green-400 bg-green-900/30' },
    ONSITE: { label: 'On-site', color: 'text-blue-400 bg-blue-900/30' },
    HYBRID: { label: 'Hybrid', color: 'text-purple-400 bg-purple-900/30' },
    FULL_TIME: { label: 'Full-time', color: 'text-cyan-400 bg-cyan-900/30' },
    PART_TIME: { label: 'Part-time', color: 'text-teal-400 bg-teal-900/30' },
    CONTRACT: { label: 'Contract', color: 'text-amber-400 bg-amber-900/30' },
    INTERNSHIP: { label: 'Internship', color: 'text-pink-400 bg-pink-900/30' },
    FREELANCE: { label: 'Freelance', color: 'text-orange-400 bg-orange-900/30' },
  };

  const typeStyle = typeConfig[job.type];

  return (
    <GlassCard className="p-6">
      <div className="flex items-start justify-between gap-4">
        {/* Job info */}
        <div className="flex-1">
          {/* Title and type badge */}
          <div className="flex items-center gap-3 mb-2">
            <h3 className="text-lg font-semibold text-white">{job.title}</h3>
            <span className={`text-xs px-2 py-1 rounded-full font-medium ${typeStyle.color}`}>
              {typeStyle.label}
            </span>
          </div>

          {/* Employer */}
          {job.employer && (
            <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13, marginBottom: 8 }}>
              🏢 {job.employer.displayName}
            </p>
          )}

          {/* Location and salary */}
          <div className="flex items-center gap-4 text-sm text-gray-400 mb-3">
            {job.location && (
              <span className="flex items-center gap-1">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                {job.location}
              </span>
            )}
            {job.salaryRange && (
              <span className="flex items-center gap-1">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {job.salaryRange}
              </span>
            )}
            <span className="text-gray-500">{job._count.applications} applicants</span>
          </div>

          {/* Description */}
          <p className="text-gray-400 text-sm line-clamp-2 mb-3">
            {job.description}
          </p>

          {/* Skills */}
          <div className="flex flex-wrap gap-2">
            {job.skills.map((skill) => (
              <span
                key={skill}
                className="text-xs px-2 py-1 rounded-full bg-white/10 text-gray-300"
              >
                {skill}
              </span>
            ))}
          </div>
        </div>

        {/* Apply button */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
          <button
            onClick={onApply}
            disabled={hasApplied}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              hasApplied
                ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                : 'bg-purple-600 hover:bg-purple-700 text-white'
            }`}
            aria-label={hasApplied ? 'Already applied' : `Apply to ${job.title}`}
          >
            {hasApplied ? '✓ Applied' : 'Apply Now'}
          </button>
          {job.employer && (
            <button
              onClick={onContact}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors border border-white/10"
              aria-label={`Contact ${job.employer.displayName}`}
            >
              💬 Contact
            </button>
          )}
        </div>
      </div>
    </GlassCard>
  );
}
