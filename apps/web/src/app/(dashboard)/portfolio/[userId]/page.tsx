'use client';

/**
 * Portfolio Page — Public Project Portfolio (Task 35)
 * =====================================================
 * Displays a user's public portfolio of submitted projects.
 * Shows project cards with AI scores, peer scores, and review counts.
 *
 * Route: /portfolio/[userId]
 * Fetches from: GET /api/v1/users/:id/portfolio
 */

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import api from '@/lib/api';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A project in the user's portfolio */
interface Project {
  id: string;
  title: string;
  description: string;
  submissionUrl: string;
  status: 'SUBMITTED' | 'REVIEWED';
  aiScore: number | null;
  aiFeedback: string | null;
  peerScore: number | null;
  reviewCount: number;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// PortfolioPage component
// ---------------------------------------------------------------------------

/**
 * Displays a user's public portfolio of submitted projects.
 */
export default function PortfolioPage() {
  const params = useParams();
  const userId = params['userId'] as string;

  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch portfolio on mount
  useEffect(() => {
    if (!userId) return;

    async function fetchPortfolio() {
      try {
        const response = await api.get<any>(`/users/${userId}/portfolio`);
        setProjects(response.data?.data?.projects ?? response.data?.projects ?? []);
      } catch (err) {
        setError('Failed to load portfolio. Please try again.');
        console.error('Failed to fetch portfolio:', err);
      } finally {
        setIsLoading(false);
      }
    }

    fetchPortfolio();
  }, [userId]);

  if (isLoading) {
    return (
      <div className="p-6">
        <h1 className="text-3xl font-bold text-white mb-8">Portfolio</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <LoadingSkeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <h1 className="text-3xl font-bold text-white mb-8">Portfolio</h1>
        <div className="text-red-400 bg-red-900/20 rounded-xl p-4">{error}</div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Page header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white">Portfolio</h1>
        <p className="text-gray-400 mt-2">
          {projects.length} project{projects.length !== 1 ? 's' : ''} submitted
        </p>
      </div>

      {/* Project cards */}
      {projects.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-xl">No projects submitted yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ProjectCard component
// ---------------------------------------------------------------------------

/**
 * A card displaying a single project in the portfolio.
 */
function ProjectCard({ project }: { project: Project }) {
  return (
    <GlassCard className="p-6">
      {/* Project header */}
      <div className="flex items-start justify-between mb-3">
        <h3 className="text-lg font-semibold text-white">{project.title}</h3>
        {/* Status badge */}
        <span className={`text-xs px-2 py-1 rounded-full ${
          project.status === 'REVIEWED'
            ? 'bg-green-900/40 text-green-400'
            : 'bg-yellow-900/40 text-yellow-400'
        }`}>
          {project.status}
        </span>
      </div>

      {/* Project description */}
      <p className="text-gray-400 text-sm line-clamp-2 mb-4">
        {project.description}
      </p>

      {/* Submission link */}
      <a
        href={project.submissionUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-purple-400 hover:text-purple-300 text-sm flex items-center gap-1 mb-4"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
        </svg>
        View Project
      </a>

      {/* Scores */}
      <div className="flex items-center gap-4 text-sm">
        {/* AI Score */}
        {project.aiScore !== null && (
          <div className="flex items-center gap-1">
            <span className="text-gray-500">AI Score:</span>
            <span className={`font-semibold ${
              project.aiScore >= 80 ? 'text-green-400' :
              project.aiScore >= 60 ? 'text-yellow-400' : 'text-red-400'
            }`}>
              {project.aiScore}/100
            </span>
          </div>
        )}

        {/* Peer Score */}
        {project.peerScore !== null && (
          <div className="flex items-center gap-1">
            <span className="text-gray-500">Peer Score:</span>
            <span className="font-semibold text-blue-400">
              {project.peerScore.toFixed(1)}/5
            </span>
          </div>
        )}

        {/* Review count */}
        <div className="flex items-center gap-1 text-gray-500">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
          {project.reviewCount} review{project.reviewCount !== 1 ? 's' : ''}
        </div>
      </div>
    </GlassCard>
  );
}
