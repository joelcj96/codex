'use client';

/**
 * Admin Dashboard Page (Task 37)
 * ================================
 * Displays platform-wide analytics for administrators.
 *
 * Metrics shown:
 *   - Total revenue and monthly revenue
 *   - Total users and active users (last 30 days)
 *   - Certificate sales (total, verified, free)
 *   - Top courses by enrollment count
 *
 * Fetches from: GET /api/v1/admin/analytics
 */

import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import GlassCard from '../../../components/GlassCard';
import LoadingSkeleton from '../../../components/LoadingSkeleton';
import { usePopup } from '../../../contexts/PopupContext';

interface Analytics {
  revenue: { total: number; thisMonth: number };
  users: { total: number; activeLastThirtyDays: number };
  topCourses: Array<{ id: string; title: string; _count: { enrollments: number } }>;
  certificates: { total: number; verified: number; free: number };
}

interface PendingCourse {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  instructor: { displayName: string; email: string };
  _count: { lessons: number };
  createdAt: string;
}

// ---------------------------------------------------------------------------
// AdminDashboardPage component
// ---------------------------------------------------------------------------

export default function AdminDashboardPage() {
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingCourses, setPendingCourses] = useState<PendingCourse[]>([]);
  const [moderating, setModerating] = useState<string | null>(null);

  const { notify, prompt: popupPrompt } = usePopup();

  useEffect(() => {
    async function fetchAnalytics() {
      try {
        const response = await api.get<{ data: { analytics: Analytics } }>('/admin/analytics');
        setAnalytics(response.data.analytics);
      } catch (err) {
        setError('Failed to load analytics. Please try again.');
        console.error('Failed to fetch analytics:', err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchAnalytics();
  }, []);

  useEffect(() => {
    api.get<any>('/admin/courses/pending')
      .then(res => setPendingCourses(res?.data?.courses ?? res?.data?.data?.courses ?? []))
      .catch(() => {});
  }, []);

  const handleApprove = async (courseId: string, courseTitle: string) => {
    const ok = await popupPrompt({
      title: 'Approve Course',
      message: `Approve "${courseTitle}"? It will become publicly visible to all learners.`,
      confirmText: 'Approve',
      cancelText: 'Cancel',
    });
    if (ok === null) return;
    setModerating(courseId);
    try {
      await api.post(`/admin/courses/${courseId}/approve`);
      setPendingCourses(prev => prev.filter(c => c.id !== courseId));
      notify('Course approved', 'success', `"${courseTitle}" is now live.`);
    } catch {
      notify('Failed to approve', 'error', 'Please try again.');
    }
    setModerating(null);
  };

  const handleReject = async (courseId: string, courseTitle: string) => {
    const reason = await popupPrompt({
      title: 'Reject Course',
      message: `Reject "${courseTitle}"? The instructor will be notified.`,
      inputLabel: 'Rejection reason (optional)',
      inputPlaceholder: 'e.g. Content needs more detail, missing lessons…',
      confirmText: 'Reject',
      cancelText: 'Cancel',
      danger: true,
    });
    if (reason === null) return; // cancelled
    setModerating(courseId);
    try {
      await api.post(`/admin/courses/${courseId}/reject`, { reason: reason || undefined });
      setPendingCourses(prev => prev.filter(c => c.id !== courseId));
      notify('Course rejected', 'warning', `"${courseTitle}" has been rejected.`);
    } catch {
      notify('Failed to reject', 'error', 'Please try again.');
    }
    setModerating(null);
  };

  if (isLoading) {
    return (
      <div className="p-8">
        <h1 className="text-3xl font-bold text-white mb-8">Dashboard</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {Array.from({ length: 4 }).map((_, i) => (
            <LoadingSkeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <LoadingSkeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="p-8">
        <h1 className="text-3xl font-bold text-white mb-8">Dashboard</h1>
        <div className="text-red-400 bg-red-900/20 rounded-xl p-4">
          {error ?? 'Failed to load analytics.'}
        </div>
      </div>
    );
  }

  return (
    <div className="p-8" style={{ color: '#fff' }}>
      {/* Page header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white">Dashboard</h1>
        <p style={{ color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>Platform analytics overview</p>
      </div>

      {/* Key metrics grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {/* Total Revenue */}
        <MetricCard
          title="Total Revenue"
          value={`$${analytics.revenue.total.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
          subtitle={`$${analytics.revenue.thisMonth.toLocaleString('en-US', { minimumFractionDigits: 2 })} this month`}
          color="text-green-400"
          icon="💰"
        />

        {/* Total Users */}
        <MetricCard
          title="Total Users"
          value={analytics.users.total.toLocaleString()}
          subtitle={`${analytics.users.activeLastThirtyDays} active (30d)`}
          color="text-blue-400"
          icon="👥"
        />

        {/* Certificates */}
        <MetricCard
          title="Certificates"
          value={analytics.certificates.total.toLocaleString()}
          subtitle={`${analytics.certificates.verified} verified`}
          color="text-purple-400"
          icon="🎓"
        />

        {/* Free Certificates */}
        <MetricCard
          title="Free Certificates"
          value={analytics.certificates.free.toLocaleString()}
          subtitle="Unverified completions"
          color="text-yellow-400"
          icon="📜"
        />
      </div>

      {/* Top Courses */}
      <GlassCard className="p-6">
        <h2 className="text-xl font-semibold text-white mb-4">Top Courses by Enrollment</h2>
        <div className="space-y-3">
          {analytics.topCourses.map((course, index) => (
            <div key={course.id} className="flex items-center gap-4">
              <span className="text-2xl font-bold text-gray-600 w-8 text-center">{index + 1}</span>
              <div className="flex-1">
                <p className="text-white font-medium">{course.title}</p>
              </div>
              <span className="text-gray-400 text-sm">{course._count.enrollments.toLocaleString()} enrolled</span>
              <div className="w-24 h-2 bg-gray-700 rounded-full overflow-hidden">
                <div className="h-full bg-purple-500 rounded-full"
                  style={{ width: `${Math.min(100, (course._count.enrollments / (analytics.topCourses[0]?._count.enrollments ?? 1)) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Pending Courses Moderation Queue */}
      {pendingCourses.length > 0 && (
        <GlassCard className="p-6 mt-6">
          <h2 className="text-xl font-semibold text-white mb-4">
            📋 Pending Course Review
            <span className="ml-2 text-sm font-normal" style={{ color: '#f59e0b' }}>{pendingCourses.length} awaiting</span>
          </h2>
          <div className="space-y-3">
            {pendingCourses.map((course) => (
              <div key={course.id} className="flex items-center gap-4 rounded-xl p-4"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
                <div className="flex-1 min-w-0">
                  <p className="text-white font-medium truncate">{course.title}</p>
                  <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    {course.category} · {course.difficulty} · {course._count.lessons} lessons · by {course.instructor.displayName}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => handleApprove(course.id, course.title)} disabled={moderating === course.id}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981' }}>
                    ✓ Approve
                  </button>
                  <button onClick={() => handleReject(course.id, course.title)} disabled={moderating === course.id}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#ef4444' }}>
                    ✕ Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// MetricCard component
// ---------------------------------------------------------------------------

/**
 * A card displaying a single metric with a title, value, and subtitle.
 */
function MetricCard({
  title,
  value,
  subtitle,
  color,
  icon,
}: {
  title: string;
  value: string;
  subtitle: string;
  color: string;
  icon: string;
}) {
  return (
    <GlassCard className="p-6">
      <div className="flex items-start justify-between mb-3">
        <p className="text-gray-400 text-sm font-medium">{title}</p>
        <span className="text-2xl" role="img" aria-hidden="true">{icon}</span>
      </div>
      <p className={`text-3xl font-bold ${color} mb-1`}>{value}</p>
      <p className="text-gray-500 text-xs">{subtitle}</p>
    </GlassCard>
  );
}
