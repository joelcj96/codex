'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import api from '@/lib/api';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';

interface PathwayCourse {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  language: string;
  certificatePrice: number | null;
}

interface PathwayMilestone {
  courseId: string;
  order: number;
  title: string;
  course: PathwayCourse | null;
}

interface PathwayDetail {
  id: string;
  title: string;
  description: string;
  estimatedHours: number;
  milestones: PathwayMilestone[];
  enrollment?: {
    currentMilestone: number;
    completedAt: string | null;
  } | null;
}

export default function PathwayDetailPage() {
  const params = useParams();
  const pathwayId = params.id as string;

  const [pathway, setPathway] = useState<PathwayDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);

  useEffect(() => {
    if (!pathwayId) return;

    let cancelled = false;

    const loadPathway = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await api.get<{ data?: { pathway?: PathwayDetail } }>(`/pathways/${pathwayId}`);
        if (!cancelled) {
          setPathway(response.data?.pathway ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load pathway');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadPathway();

    return () => {
      cancelled = true;
    };
  }, [pathwayId]);

  const handleEnroll = async () => {
    if (!pathwayId) return;

    setEnrolling(true);
    setError(null);

    try {
      await api.post(`/pathways/${pathwayId}/enroll`);
      const response = await api.get<{ data?: { pathway?: PathwayDetail } }>(`/pathways/${pathwayId}`);
      setPathway(response.data?.pathway ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enroll in pathway');
    } finally {
      setEnrolling(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <LoadingSkeleton className="h-40 rounded-3xl" />
        <div className="grid gap-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <LoadingSkeleton key={index} className="h-28 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !pathway) {
    return (
      <div className="p-6">
        <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-5 text-red-200">
          {error ?? 'Pathway not found'}
        </div>
      </div>
    );
  }

  const completedMilestones = pathway.enrollment?.currentMilestone ?? 0;
  const totalMilestones = pathway.milestones.length;
  const progress = totalMilestones > 0 ? Math.min(100, Math.round((completedMilestones / totalMilestones) * 100)) : 0;

  return (
    <div className="p-6 space-y-6">
      <GlassCard className="p-6 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-3">
            <Link href="/pathways" className="inline-flex text-sm text-cyan-300 transition hover:text-cyan-200">
              Back to pathways
            </Link>
            <h1 className="text-3xl font-bold text-white md:text-4xl">{pathway.title}</h1>
            <p className="max-w-3xl text-sm leading-6 text-slate-300 md:text-base">{pathway.description}</p>
          </div>

          <div className="min-w-56 rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Pathway progress</p>
            <p className="mt-2 text-3xl font-bold text-white">{progress}%</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-3 text-sm text-slate-300">
              {completedMilestones} of {totalMilestones} milestones complete
            </p>
            <p className="mt-1 text-sm text-slate-400">Estimated effort: {pathway.estimatedHours} hours</p>
            {!pathway.enrollment && (
              <button
                onClick={handleEnroll}
                disabled={enrolling}
                className="mt-4 w-full rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {enrolling ? 'Enrolling...' : 'Enroll in pathway'}
              </button>
            )}
          </div>
        </div>
      </GlassCard>

      <div className="space-y-4">
        {pathway.milestones.map((milestone, index) => {
          const isCompleted = index < completedMilestones;
          const isCurrent = index === completedMilestones && !pathway.enrollment?.completedAt;

          return (
            <GlassCard key={`${milestone.courseId}-${index}`} className="p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="flex gap-4">
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${isCompleted ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-300' : isCurrent ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-300' : 'border-white/10 bg-white/5 text-slate-400'}`}>
                    {index + 1}
                  </div>

                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Milestone {index + 1}</p>
                    <h2 className="mt-1 text-xl font-semibold text-white">{milestone.course?.title ?? milestone.title}</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-300">
                      {milestone.course?.description ?? 'This milestone is waiting for a published course to be attached.'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-300">
                      {milestone.course?.category && <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{milestone.course.category}</span>}
                      {milestone.course?.difficulty && <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{milestone.course.difficulty}</span>}
                      {milestone.course?.language && <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{milestone.course.language.toUpperCase()}</span>}
                      {typeof milestone.course?.certificatePrice === 'number' && (
                        <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-emerald-300">
                          Verified certificate ${milestone.course.certificatePrice}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${isCompleted ? 'bg-emerald-400/15 text-emerald-300' : isCurrent ? 'bg-cyan-400/15 text-cyan-300' : 'bg-white/5 text-slate-400'}`}>
                    {isCompleted ? 'Completed' : isCurrent ? 'Current' : 'Upcoming'}
                  </span>
                  {milestone.course && (
                    <Link href={`/courses/${milestone.course.id}`} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
                      Open course
                    </Link>
                  )}
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>
    </div>
  );
}