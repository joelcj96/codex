'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';

import api, { ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';

type Lesson = { id: string; title: string; order: number; contentType: string; durationMinutes: number | null };
type CourseDetail = { id: string; title: string; description: string; category: string; difficulty: string; certificatePrice: number | null; instructorId: string; tags: string[]; language: string; thumbnailUrl: string | null; instructor?: { id: string; displayName: string }; instructorName?: string; lessons?: Lesson[]; modules?: Array<{ id: string; title: string; order: number; lessons: Lesson[] }> };
type Review = { id: string; learnerId: string; rating: number; body?: string | null; createdAt: string; reviewer?: { displayName: string; avatarUrl?: string | null } | null };
type ExamAccessStatus = {
  hasExam: boolean;
  enrolled: boolean;
  eligible: boolean;
  canStart: boolean;
  completedLessons: number;
  totalLessons: number;
  remainingLessons: number;
  lockedReason: string | null;
};

const DIFFICULTY_COLOR: Record<string, string> = {
  BEGINNER: '#10b981',
  INTERMEDIATE: '#f59e0b',
  ADVANCED: '#8b5cf6',
};

function StarRating({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {[1, 2, 3, 4, 5].map((s) => (
        <button key={s} onClick={() => onChange?.(s)}
          style={{ background: 'none', border: 'none', cursor: onChange ? 'pointer' : 'default', fontSize: 20, color: s <= value ? '#f59e0b' : 'rgba(255,255,255,0.2)', padding: 0, lineHeight: 1 }}
          aria-label={`${s} star${s !== 1 ? 's' : ''}`}>
          ★
        </button>
      ))}
    </div>
  );
}

export default function CourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const courseId = params.id as string;

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isEnrolling, setIsEnrolling] = useState(false);
  // Check if already enrolled + get resume lesson
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [resumeLessonId, setResumeLessonId] = useState<string | null>(null);
  const [courseCompleted, setCourseCompleted] = useState(false);
  const [enrollMessage, setEnrollMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [examStatus, setExamStatus] = useState<ExamAccessStatus | null>(null);

  const [reviews, setReviews] = useState<Review[]>([]);
  const [avgRating, setAvgRating] = useState<number | null>(null);
  const [myRating, setMyRating] = useState(0);
  const [myReviewBody, setMyReviewBody] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await api.get<any>(`/courses/${courseId}`);
        const courseData: CourseDetail = res?.data?.course ?? res?.data ?? res;
        if (courseData && !Array.isArray(courseData.tags)) {
          courseData.tags = typeof courseData.tags === 'string'
            ? (courseData.tags as string).split(' ').filter(Boolean)
            : [];
        }
        if (!cancelled) setCourse(courseData);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load course');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [courseId]);

  // Check if already enrolled + get resume lesson
  useEffect(() => {
    if (!courseId || !isAuthenticated) return;
    api.get<any>(`/courses/${courseId}/enrollment-status`)
      .then(res => {
        const d = res?.data ?? res;
        if (d?.enrolled) {
          setIsEnrolled(true);
          if (d?.nextLessonId) setResumeLessonId(d.nextLessonId);
          setCourseCompleted(Boolean(d?.completionPct === 100 || d?.completedAt));
        }
      })
      .catch(() => {});
  }, [courseId, isAuthenticated]);

  useEffect(() => {
    if (!courseId || !isAuthenticated) return;
    let cancelled = false;
    api.get<any>(`/quiz/course/${courseId}/exam/status`)
      .then((res) => {
        const d = res?.data ?? res;
        if (!cancelled) setExamStatus(d);
      })
      .catch(() => {
        if (!cancelled) setExamStatus(null);
      });
    return () => { cancelled = true; };
  }, [courseId, isAuthenticated]);

  useEffect(() => {
    if (!courseId) return;
    api.get<any>(`/courses/${courseId}/reviews`)
      .then(res => {
        const d = res?.data ?? res;
        setReviews(d?.reviews ?? []);
        setAvgRating(d?.averageRating ?? null);
      })
      .catch(() => {});
  }, [courseId]);

  const handleEnroll = useCallback(async () => {
    if (!isAuthenticated) {
      router.push(`/login?redirect=/courses/${courseId}`);
      return;
    }
    setIsEnrolling(true);
    setEnrollMessage(null);
    try {
      await api.post(`/courses/${courseId}/enroll`);
      setIsEnrolled(true);
      setEnrollMessage({ type: 'success', text: 'Enrolled! Start your first lesson below.' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setIsEnrolled(true);
        setEnrollMessage({ type: 'success', text: 'You are already enrolled.' });
      } else {
        setEnrollMessage({ type: 'error', text: err instanceof Error ? err.message : 'Enrollment failed. Please try again.' });
      }
    } finally {
      setIsEnrolling(false);
    }
  }, [isAuthenticated, courseId, router]);

  const handleSubmitReview = async () => {
    if (!myRating) { setReviewMsg('Please select a star rating.'); return; }
    setSubmittingReview(true);
    setReviewMsg('');
    try {
      await api.post(`/courses/${courseId}/reviews`, { rating: myRating, body: myReviewBody || undefined });
      setReviewMsg('Review submitted!');
      const res = await api.get<any>(`/courses/${courseId}/reviews`);
      const d = res?.data ?? res;
      setReviews(d?.reviews ?? []);
      setAvgRating(d?.averageRating ?? null);
    } catch {
      setReviewMsg('Failed to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl">
        <LoadingSkeleton variant="card" count={1} className="mb-6" />
        <LoadingSkeleton variant="text" count={5} />
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl p-8 text-center text-sm text-red-400"
        style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }} role="alert">
        {error ?? 'Course not found.'}
      </div>
    );
  }

  const difficultyColor = DIFFICULTY_COLOR[course.difficulty] ?? '#00f5ff';
  const allLessons = course.lessons ?? course.modules?.flatMap(m => m.lessons) ?? [];
  const firstLesson = allLessons[0];
  // Use resume lesson (last incomplete) if available, otherwise start from first
  const startLessonId = resumeLessonId ?? firstLesson?.id;
  const examReady = Boolean(isEnrolled && examStatus?.hasExam && examStatus.eligible);
  const examSubtitle = !isAuthenticated
    ? 'Sign in, enroll, and complete every lesson to unlock the final exam.'
    : !isEnrolled
      ? 'Enroll to unlock the final exam.'
      : examStatus === null
        ? 'Checking final exam requirements...'
        : !examStatus.hasExam
          ? 'This course does not have a final exam yet.'
          : examStatus.lockedReason ?? 'Complete the course to unlock the final exam.';
  const examProgressText = examStatus && examStatus.totalLessons > 0
    ? `${examStatus.completedLessons}/${examStatus.totalLessons} lessons completed`
    : '20 questions · 30 min · 80% pass mark';

  return (
    <div className="mx-auto max-w-3xl">
      <button onClick={() => router.back()}
        className="mb-6 flex items-center gap-2 text-sm text-white/40 transition-colors hover:text-white/70"
        aria-label="Go back">← Back</button>

      <GlassCard glowColor="cyan" className="mb-6">
        <div className="mb-3 flex flex-wrap gap-2">
          <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
            style={{ background: `${difficultyColor}18`, color: difficultyColor, border: `1px solid ${difficultyColor}40` }}>
            {course.difficulty}
          </span>
          <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs text-white/50">{(course.language ?? 'en').toUpperCase()}</span>
          <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs text-white/50">{course.category}</span>
          {avgRating !== null && (
            <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={{ background: 'rgba(245,158,11,0.15)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.3)' }}>
              ★ {avgRating.toFixed(1)} ({reviews.length})
            </span>
          )}
          {courseCompleted && (
            <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)' }}>
              ✓ Completed
            </span>
          )}
        </div>

        <h1 className="mb-2 text-2xl font-bold text-white" style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
          {course.title}
        </h1>
        <p className="mb-4 text-sm text-white/50">
          by <span className="font-medium text-white/70">{course.instructorName ?? course.instructor?.displayName ?? 'Instructor'}</span>
        </p>
        <p className="mb-5 text-sm leading-relaxed text-white/60">{course.description}</p>

        {(course.tags ?? []).length > 0 && (
          <div className="mb-5 flex flex-wrap gap-1.5">
            {(course.tags ?? []).map((tag) => (
              <span key={tag} className="rounded-md bg-white/5 px-2 py-0.5 text-xs text-white/40">#{tag}</span>
            ))}
          </div>
        )}

        {course.certificatePrice !== null ? (
          <p className="mb-5 text-xs text-white/30">Verified certificate available after completion.</p>
        ) : (
          <p className="mb-5 text-xs text-white/30">Free certificate on completion.</p>
        )}

        {/* Certificate banner for completed courses */}
        {courseCompleted && (
          <div className="mb-5 rounded-xl p-4" style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)' }}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p style={{ color: '#10b981', fontSize: 14, fontWeight: 700, marginBottom: 2 }}>🎓 Course Completed!</p>
                <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>Your completion certificate is ready to view and download.</p>
              </div>
              <Link href="/certificates"
                style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(16,185,129,0.2)', border: '1px solid rgba(16,185,129,0.4)', color: '#10b981', textDecoration: 'none', fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
                View Certificate →
              </Link>
            </div>
          </div>
        )}

        {/* Enroll / Continue Learning button */}
        {isEnrolled && startLessonId ? (
          <Link href={`/learn/${startLessonId}`}
            className="block w-full rounded-xl py-3 text-center text-sm font-semibold text-white transition-all duration-200"
            style={{ background: 'linear-gradient(135deg, rgba(16,185,129,0.3), rgba(0,245,255,0.2))', border: '1px solid rgba(16,185,129,0.5)' }}>
            ▶ {resumeLessonId ? 'Continue Learning' : 'Start Learning'}
          </Link>
        ) : (
          <button onClick={handleEnroll} disabled={isEnrolling}
            className="w-full rounded-xl py-3 text-sm font-semibold text-white transition-all duration-200 disabled:opacity-60"
            style={{ background: 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)' }}>
            {isEnrolling ? 'Enrolling…' : 'Enroll for Free'}
          </button>
        )}

        {enrollMessage && (
          <div className="mt-3 text-center" role="status">
            <p className={`text-xs ${enrollMessage.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
              {enrollMessage.text}
            </p>
            {enrollMessage.type === 'success' && startLessonId && (
              <div className="mt-3 flex justify-center">
                <Link href={`/learn/${startLessonId}`}
                  className="inline-flex items-center gap-1.5 rounded-lg px-5 py-2.5 text-sm font-semibold"
                  style={{ background: 'linear-gradient(135deg,rgba(16,185,129,0.25),rgba(0,245,255,0.2))', border: '1px solid rgba(16,185,129,0.4)', color: '#10b981' }}>
                  ▶ Start Learning
                </Link>
              </div>
            )}
          </div>
        )}
      </GlassCard>

      {/* Final Exam */}
      <div className="mb-6">
        {examReady ? (
          <Link href={`/courses/${courseId}/exam`}
            className="flex w-full items-center justify-between rounded-xl px-5 py-4 text-sm font-semibold text-white transition-all hover:opacity-90"
            style={{ background: 'linear-gradient(135deg, rgba(139,92,246,0.2), rgba(0,245,255,0.15))', border: '1px solid rgba(139,92,246,0.4)' }}>
            <span className="flex items-center gap-3">
              <span style={{ fontSize: 22 }}>🎓</span>
              <span>
                <span className="block text-white/90">Final Exam</span>
                <span className="block text-xs font-normal text-white/40">20 questions · 30 min · 80% pass mark</span>
              </span>
            </span>
            <span className="text-white/40">→</span>
          </Link>
        ) : (
          <div className="flex w-full items-center justify-between rounded-xl px-5 py-4 text-sm"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <span className="flex items-center gap-3">
              <span style={{ fontSize: 22 }}>🔒</span>
              <span>
                <span className="block font-semibold text-white/80">Final Exam</span>
                <span className="block text-xs font-normal text-white/45">{examStatus?.eligible === false ? examProgressText : examSubtitle}</span>
                {examStatus?.eligible === false && (
                  <span className="block text-xs font-normal text-white/35">{examSubtitle}</span>
                )}
              </span>
            </span>
            <span className="text-white/25">Locked</span>
          </div>
        )}
      </div>

      {/* Lesson list — flat, no modules */}
      <GlassCard glowColor="violet" className="mb-6">
        <h2 className="mb-4 text-base font-semibold text-white/80">
          Course Content
          <span className="ml-2 text-xs font-normal text-white/30">{allLessons.length} lesson{allLessons.length !== 1 ? 's' : ''}</span>
        </h2>
        {allLessons.length === 0 ? (
          <p className="text-sm text-white/30">No lessons published yet.</p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'rgba(255,255,255,0.05)' }}>
            {allLessons.map((lesson) => {
              const icon = lesson.contentType === 'VIDEO' ? '▶️' : lesson.contentType === 'QUIZ' ? '📝' : '▶️';
              const shortTitle = lesson.title
                .replace(/^Module \d+:\s*/, '')
                .replace(/^\d+\.\d+\s+/, '');
              return (
                <div key={lesson.id}>
                  {isEnrolled ? (
                    <Link href={`/learn/${lesson.id}`}
                      className="flex items-center gap-3 px-4 py-3 text-sm text-white/70 transition-all hover:bg-white/5 hover:text-white">
                      <span className="text-base" aria-hidden="true">{icon}</span>
                      <span className="flex-1">{shortTitle}</span>
                      <span className="shrink-0 text-xs text-white/25">→</span>
                    </Link>
                  ) : (
                    <div className="flex cursor-not-allowed items-center gap-3 px-4 py-3 text-sm text-white/35">
                      <span className="text-base opacity-40" aria-hidden="true">{icon}</span>
                      <span className="flex-1">{shortTitle}</span>
                      <span className="shrink-0 text-xs text-white/20">🔒</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!isEnrolled && allLessons.length > 0 && (
          <p className="mt-3 text-center text-xs text-white/30">Enroll to unlock all lessons</p>
        )}
      </GlassCard>

      {/* Reviews */}
      <GlassCard glowColor="cyan">
        <h2 className="mb-4 text-base font-semibold text-white/80">
          Reviews
          {avgRating !== null && (
            <span className="ml-2 text-xs font-normal text-white/30">
              ★ {avgRating.toFixed(1)} avg · {reviews.length} review{reviews.length !== 1 ? 's' : ''}
            </span>
          )}
        </h2>

        {isAuthenticated && (
          <div className="mb-6 rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <p className="mb-2 text-xs font-medium text-white/50">Leave a review</p>
            <div className="mb-3"><StarRating value={myRating} onChange={setMyRating} /></div>
            <textarea value={myReviewBody} onChange={(e) => setMyReviewBody(e.target.value)}
              placeholder="Share your experience (optional)..." rows={3}
              className="w-full resize-none rounded-lg bg-white/5 px-3 py-2 text-sm text-white placeholder-white/25 outline-none ring-1 ring-white/10 transition focus:ring-cyan-400/40" />
            <div className="mt-2 flex items-center gap-3">
              <button onClick={handleSubmitReview} disabled={submittingReview}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                style={{ background: 'rgba(0,245,255,0.15)', border: '1px solid rgba(0,245,255,0.3)' }}>
                {submittingReview ? 'Submitting…' : 'Submit Review'}
              </button>
              {reviewMsg && <span className="text-xs text-emerald-400">{reviewMsg}</span>}
            </div>
          </div>
        )}

        {reviews.length === 0 ? (
          <p className="text-sm text-white/30">No reviews yet. Be the first!</p>
        ) : (
          <div className="space-y-4">
            {reviews.map((review) => (
              <div key={review.id} className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <div className="mb-2 flex items-center gap-3">
                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#000', flexShrink: 0 }}>
                    {(review.reviewer?.displayName ?? 'U').charAt(0).toUpperCase()}
                  </div>
                  <span className="text-sm font-medium text-white/70">{review.reviewer?.displayName ?? 'Learner'}</span>
                  <StarRating value={review.rating} />
                  <span className="ml-auto text-xs text-white/25">{new Date(review.createdAt).toLocaleDateString()}</span>
                </div>
                {review.body && <p className="text-sm text-white/50">{review.body}</p>}
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
