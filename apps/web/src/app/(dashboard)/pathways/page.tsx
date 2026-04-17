'use client';

/**
 * Pathways Page — Career Track Cards (Task 34)
 * =============================================
 * Displays all available learning pathways (career tracks) as cards.
 * Each card shows the pathway title, description, estimated hours,
 * milestone count, and enrollment count.
 *
 * Clicking a card navigates to the pathway detail page at /pathways/[id].
 *
 * The page fetches pathways from GET /api/v1/pathways and displays them
 * in a responsive grid layout.
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A learning pathway returned by the API */
interface Pathway {
  id: string;
  title: string;
  description: string;
  slug: string;
  estimatedHours: number;
  milestones: Array<{ courseId: string; order: number; title: string }>;
  _count: { enrollments: number };
}

// ---------------------------------------------------------------------------
// PathwaysPage component
// ---------------------------------------------------------------------------

/**
 * Displays all available learning pathways as career track cards.
 * Each card links to the pathway detail page.
 */
export default function PathwaysPage() {
  const [pathways, setPathways] = useState<Pathway[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch pathways on mount
  useEffect(() => {
    async function fetchPathways() {
      try {
        const response = await api.get<{ data?: { pathways?: Pathway[] } }>('/pathways');
        setPathways(response.data?.pathways ?? []);
      } catch (err) {
        setError('Failed to load pathways. Please try again.');
        console.error('Failed to fetch pathways:', err);
      } finally {
        setIsLoading(false);
      }
    }

    fetchPathways();
  }, []);

  if (isLoading) {
    return (
      <div className="p-6">
        <h1 className="text-3xl font-bold text-white mb-8">Learning Pathways</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Show 6 skeleton cards while loading */}
          {Array.from({ length: 6 }).map((_, i) => (
            <LoadingSkeleton key={i} className="h-64 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <h1 className="text-3xl font-bold text-white mb-8">Learning Pathways</h1>
        <div className="text-red-400 bg-red-900/20 rounded-xl p-4">{error}</div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Page header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white">Learning Pathways</h1>
        <p className="text-gray-400 mt-2">
          Structured career tracks that show the main course areas available in the app and the search terms linked to them
        </p>
      </div>

      {/* Pathway cards grid */}
      {pathways.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-xl">No pathways available yet.</p>
          <p className="mt-2">Check back soon for new career tracks!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {pathways.map((pathway) => (
            <PathwayCard key={pathway.id} pathway={pathway} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PathwayCard component
// ---------------------------------------------------------------------------

/**
 * A card displaying a single learning pathway.
 * Links to the pathway detail page on click.
 */
function PathwayCard({ pathway }: { pathway: Pathway }) {
  return (
    <Link href={`/pathways/${pathway.id}`}>
      <GlassCard className="h-full p-6 cursor-pointer group">
        {/* Pathway icon — a simple gradient circle */}
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center mb-4">
          <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
        </div>

        {/* Pathway title */}
        <h3 className="text-lg font-semibold text-white group-hover:text-purple-300 transition-colors mb-2">
          {pathway.title}
        </h3>

        {/* Pathway description */}
        <p className="text-gray-400 text-sm line-clamp-3 mb-4">
          {pathway.description}
        </p>

        {/* Pathway stats */}
        <div className="flex items-center gap-4 text-xs text-gray-500 mt-auto">
          {/* Milestone count */}
          <span className="flex items-center gap-1">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            {pathway.milestones.length} milestones
          </span>

          {/* Estimated hours */}
          <span className="flex items-center gap-1">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {pathway.estimatedHours}h
          </span>

          {/* Enrollment count */}
          <span className="flex items-center gap-1">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            {pathway._count.enrollments} enrolled
          </span>
        </div>
      </GlassCard>
    </Link>
  );
}
