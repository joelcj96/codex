'use client';

/**
 * My Courses — /my-courses
 * Shows all courses the learner is enrolled in with progress indicators.
 */

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';

interface EnrolledCourse {
  id: string;
  courseId: string;
  enrolledAt: string;
  completedAt: string | null;
  course: {
    id: string;
    title: string;
    category: string;
    difficulty: string;
    thumbnailUrl: string | null;
    instructorName?: string;
    instructor?: { displayName: string };
    _count?: { lessons: number };
  };
  completionPct?: number;
  nextLessonId?: string | null;
}

const DIFFICULTY_COLOR: Record<string, string> = {
  BEGINNER: '#10b981',
  INTERMEDIATE: '#f59e0b',
  ADVANCED: '#8b5cf6',
};

const CATEGORY_KEYWORDS: Record<string, string> = {
  'Web Development': 'programming,coding',
  'Mobile Development': 'smartphone,mobile',
  'Data Science': 'data,analytics',
  'Machine Learning': 'artificial-intelligence,technology',
  'DevOps': 'server,cloud',
  'Cybersecurity': 'cybersecurity,hacker',
  'Business': 'business,office',
  'Finance': 'finance,money',
  'Medicine': 'medicine,doctor',
  'Healthcare': 'healthcare,hospital',
  'Fitness': 'fitness,gym',
  'Construction': 'construction,building',
  'Music': 'music,instrument',
  'Cooking': 'cooking,food',
  'Photography': 'photography,camera',
};

function getCourseImage(course: EnrolledCourse['course']): string {
  if (course.thumbnailUrl) return course.thumbnailUrl;
  const keyword = CATEGORY_KEYWORDS[course.category] ?? 'education,learning';
  const lock = course.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 9000 + 1000;
  return `https://loremflickr.com/400/220/${encodeURIComponent(keyword)}?lock=${lock}`;
}

export default function MyCoursesPage() {
  const { isAuthenticated, user } = useAuth();
  const router = useRouter();
  const [enrollments, setEnrollments] = useState<EnrolledCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'ongoing' | 'completed'>('ongoing');

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    api.get<any>(`/users/${user.sub}/enrollments`)
      .then(res => {
        const d = res?.data ?? res;
        setEnrollments(d?.enrollments ?? d ?? []);
      })
      .catch(() => setEnrollments([]))
      .finally(() => setLoading(false));
  }, [isAuthenticated, user]);

  const ongoing = enrollments.filter(e => !e.completedAt && (e.completionPct ?? 0) < 100);
  const completed = enrollments.filter(e => !!e.completedAt || (e.completionPct ?? 0) >= 100);
  const displayed = tab === 'ongoing' ? ongoing : completed;

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-6 text-2xl font-bold text-white" style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
          My Courses
        </h1>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <LoadingSkeleton variant="course" count={6} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white" style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
          My Learning
        </h1>
        <Link href="/courses"
          className="rounded-xl px-4 py-2 text-sm font-medium text-white/60 transition hover:text-white"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
          Browse More →
        </Link>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        <button onClick={() => setTab('ongoing')}
          style={{ padding: '8px 20px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', border: 'none',
            background: tab === 'ongoing' ? 'rgba(0,245,255,0.15)' : 'rgba(255,255,255,0.05)',
            color: tab === 'ongoing' ? '#00f5ff' : 'rgba(255,255,255,0.5)',
            outline: tab === 'ongoing' ? '1px solid rgba(0,245,255,0.35)' : '1px solid rgba(255,255,255,0.08)',
          }}>
          ▶ In Progress ({ongoing.length})
        </button>
        <button onClick={() => setTab('completed')}
          style={{ padding: '8px 20px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', border: 'none',
            background: tab === 'completed' ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.05)',
            color: tab === 'completed' ? '#10b981' : 'rgba(255,255,255,0.5)',
            outline: tab === 'completed' ? '1px solid rgba(16,185,129,0.35)' : '1px solid rgba(255,255,255,0.08)',
          }}>
          ✅ Completed ({completed.length})
        </button>
      </div>

      {displayed.length === 0 ? (
        <GlassCard className="py-16 text-center">
          <div className="mb-4 text-5xl">{tab === 'ongoing' ? '📚' : '🎓'}</div>
          <h2 className="mb-2 text-lg font-semibold text-white">
            {tab === 'ongoing' ? 'No courses in progress' : 'No completed courses yet'}
          </h2>
          <p className="mb-6 text-sm text-white/40">
            {tab === 'ongoing' ? 'Enroll in a course to start learning' : 'Complete a course to see it here'}
          </p>
          <Link href="/courses"
            className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white"
            style={{ background: 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)' }}>
            Explore Courses
          </Link>
        </GlassCard>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {displayed.map((enrollment) => {
            const c = enrollment.course;
            const pct = enrollment.completionPct ?? 0;
            const diffColor = DIFFICULTY_COLOR[c.difficulty] ?? '#00f5ff';
            const instructor = c.instructorName ?? c.instructor?.displayName ?? 'Instructor';
            const isCompleted = !!enrollment.completedAt || pct >= 100;

            return (
              <div key={enrollment.id} className="cursor-pointer"
                onClick={() => router.push(`/courses/${c.id}`)}>
                {/* Thumbnail */}
                <div style={{ borderRadius: 14, overflow: 'hidden', position: 'relative', aspectRatio: '16/9', border: '1px solid rgba(0,245,255,0.1)', marginBottom: 10 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={getCourseImage(c)} alt={c.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  {isCompleted && (
                    <div style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(16,185,129,0.9)', borderRadius: 6, padding: '3px 8px', fontSize: 10, fontWeight: 700, color: '#fff' }}>
                      ✓ Completed
                    </div>
                  )}
                  <div style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)', borderRadius: 6, padding: '3px 8px', fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.8)' }}>
                    {c.category}
                  </div>
                </div>

                {/* Progress bar */}
                <div style={{ height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.08)', marginBottom: 8 }}>
                  <div style={{ height: '100%', borderRadius: 2, background: isCompleted ? '#10b981' : '#00f5ff', width: `${pct}%`, transition: 'width 0.4s' }} />
                </div>

                {/* Text */}
                <h3 style={{ color: '#fff', fontSize: 13, fontWeight: 600, margin: '0 0 3px', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.title}
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, margin: 0 }}>{instructor}</p>
                  <span style={{ fontSize: 10, fontWeight: 600, color: diffColor }}>{pct}%</span>
                </div>

                {/* Continue button */}
                <div style={{ marginTop: 8 }}>
                  {enrollment.nextLessonId ? (
                    <Link href={`/learn/${enrollment.nextLessonId}`}
                      onClick={e => e.stopPropagation()}
                      style={{ display: 'block', textAlign: 'center', padding: '7px', borderRadius: 8, fontSize: 12, fontWeight: 700, color: '#00f5ff', background: 'rgba(0,245,255,0.1)', border: '1px solid rgba(0,245,255,0.25)', textDecoration: 'none' }}>
                      ▶ Continue
                    </Link>
                  ) : (
                    <Link href={`/courses/${c.id}`}
                      onClick={e => e.stopPropagation()}
                      style={{ display: 'block', textAlign: 'center', padding: '7px', borderRadius: 8, fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.5)', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', textDecoration: 'none' }}>
                      View Course
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
