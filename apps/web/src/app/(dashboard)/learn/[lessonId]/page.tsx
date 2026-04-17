'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';

import api, { ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import LessonPlayer from '@/components/LessonPlayer';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import LessonQuiz from '@/components/LessonQuiz';
import { buildLoginHref, getCurrentRelativeUrl } from '@/lib/redirects';

// ─── Types ────────────────────────────────────────────────────────────────────

interface LessonData {
  id: string;
  title: string;
  contentType: 'VIDEO' | 'AUDIO' | 'TEXT' | 'QUIZ';
  contentUrl: string | null;
  textContent: string | null;
  courseId: string;
  courseTitle: string;
  order: number;
}

interface CourseLessonItem {
  id: string;
  title: string;
  order: number;
  contentType: string;
  completed: boolean;
}

interface ExamAccessStatus {
  hasExam: boolean;
  eligible: boolean;
  completedLessons: number;
  totalLessons: number;
  remainingLessons: number;
  lockedReason: string | null;
}

const CHECKPOINT_INTERVAL_MS = 30_000;

// ─── Completion celebration overlay ──────────────────────────────────────────

function CompletionCelebration({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3500);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)',
      animation: 'fadeIn 0.3s ease',
    }} onClick={onClose}>
      <div style={{
        textAlign: 'center', padding: '48px 56px', borderRadius: 24, position: 'relative',
        background: 'linear-gradient(135deg, rgba(0,245,255,0.12), rgba(139,92,246,0.12))',
        border: '2px solid rgba(0,245,255,0.3)',
        animation: 'scaleIn 0.4s cubic-bezier(0.34,1.56,0.64,1)',
        maxWidth: 380,
      }}>
        <div style={{ fontSize: 64, marginBottom: 16, animation: 'bounce 0.6s ease' }}>✅</div>
        <h2 style={{ color: '#fff', fontSize: 26, fontWeight: 800, marginBottom: 8, fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
          Lesson Complete!
        </h2>
        <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 15, marginBottom: 0 }}>
          Great work! Keep going →
        </p>
        {[...Array(12)].map((_, i) => (
          <div key={i} style={{
            position: 'absolute', width: 8, height: 8, borderRadius: '50%',
            background: ['#00f5ff','#8b5cf6','#10b981','#f59e0b','#ef4444'][i % 5],
            top: `${10 + Math.random() * 80}%`, left: `${5 + Math.random() * 90}%`,
            animation: `confetti ${0.8 + Math.random() * 0.8}s ease forwards`,
            animationDelay: `${Math.random() * 0.3}s`,
          }} />
        ))}
      </div>
      <style>{`
        @keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }
        @keyframes scaleIn { from { transform: scale(0.5); opacity: 0 } to { transform: scale(1); opacity: 1 } }
        @keyframes bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-12px) } }
        @keyframes confetti { 0% { transform: translateY(0) scale(0); opacity: 1 } 100% { transform: translateY(-60px) scale(1); opacity: 0 } }
      `}</style>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function LessonPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const lessonId = params.lessonId as string;

  const [lesson, setLesson] = useState<LessonData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCompleted, setIsCompleted] = useState(false);
  const [courseLessons, setCourseLessons] = useState<CourseLessonItem[]>([]);
  const [examStatus, setExamStatus] = useState<ExamAccessStatus | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [celebration, setCelebration] = useState(false);
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);

  const currentTimeRef = useRef<number>(0);
  const checkpointTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace(buildLoginHref(getCurrentRelativeUrl()));
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!lessonId || authLoading || !isAuthenticated) return;
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await api.get<any>(`/lessons/${lessonId}`);
        const rawLesson = res?.data?.lesson ?? res?.data ?? res;
        const progress = res?.data?.progress ?? null;
        // Flatten course.title → courseTitle for the LessonData interface
        const lessonData: LessonData = {
          ...rawLesson,
          courseId: rawLesson.courseId ?? rawLesson.course?.id,
          courseTitle: rawLesson.courseTitle ?? rawLesson.course?.title ?? '',
        };
        if (!cancelled) {
          setLesson(lessonData);
          setIsCompleted(progress?.status === 'COMPLETED');
          currentTimeRef.current = progress?.playbackPosition ?? 0;
          if (lessonData.courseId) {
            const courseRes = await api.get<any>(`/courses/${lessonData.courseId}`);
            const courseData = courseRes?.data?.course ?? courseRes?.data ?? courseRes;
            const allLessons: CourseLessonItem[] = (courseData?.lessons ?? courseData?.modules?.flatMap((m: any) => m.lessons) ?? []).map((l: any) => ({
              id: l.id, title: l.title, order: l.order, contentType: l.contentType, completed: false,
            }));
            const withCompletion = allLessons.map(l => ({
              ...l,
              completed: l.id === lessonId ? (progress?.status === 'COMPLETED') : false,
            }));
            if (!cancelled) setCourseLessons(withCompletion);
          }
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load lesson');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [lessonId, authLoading, isAuthenticated]);

  const saveCheckpoint = useCallback(async () => {
    if (!lessonId || currentTimeRef.current <= 0) return;
    try { await api.post(`/lessons/${lessonId}/progress`, { playbackPosition: Math.floor(currentTimeRef.current) }); }
    catch { /* ignore */ }
  }, [lessonId]);

  const loadExamStatus = useCallback(async (courseId?: string) => {
    if (!courseId) return;
    try {
      const res = await api.get<any>(`/quiz/course/${courseId}/exam/status`);
      setExamStatus(res?.data ?? res);
    } catch {
      setExamStatus(null);
    }
  }, []);

  useEffect(() => {
    if (!lesson) return;
    checkpointTimerRef.current = setInterval(saveCheckpoint, CHECKPOINT_INTERVAL_MS);
    return () => {
      if (checkpointTimerRef.current) clearInterval(checkpointTimerRef.current);
      saveCheckpoint();
    };
  }, [lesson, saveCheckpoint]);

  useEffect(() => {
    if (!lesson?.courseId || !isAuthenticated) return;
    void loadExamStatus(lesson.courseId);
  }, [lesson?.courseId, isAuthenticated, loadExamStatus]);

  const handleProgress = useCallback((t: number) => { currentTimeRef.current = t; }, []);

  // Fetch YouTube video for TEXT lessons
  useEffect(() => {
    if (!lesson || lesson.contentType !== 'TEXT') return;
    // Already has a YouTube embed URL stored in DB
    if (lesson.contentUrl?.includes('youtube.com/embed')) {
      const match = lesson.contentUrl.match(/embed\/([^?&]+)/);
      if (match?.[1]) { setYoutubeVideoId(match[1]); return; }
    }
    // Has a youtu.be short URL
    if (lesson.contentUrl?.includes('youtu.be')) {
      const match = lesson.contentUrl.match(/youtu\.be\/([^?&]+)/);
      if (match?.[1]) { setYoutubeVideoId(match[1]); return; }
    }
    // No URL stored — search YouTube on-demand
    setVideoLoading(true);
    const query = `${lesson.courseTitle ?? ''} ${lesson.title} tutorial`;
    api.get<any>(`/lessons/youtube-search?q=${encodeURIComponent(query)}`)
      .then(res => {
        const vid = res?.data?.videoId ?? null;
        setYoutubeVideoId(vid);
        if (vid) api.post(`/lessons/${lessonId}/set-video`, { videoId: vid }).catch(() => {});
      })
      .catch(() => setYoutubeVideoId(null))
      .finally(() => setVideoLoading(false));
  }, [lesson, lessonId]);

  const handleComplete = useCallback(async () => {
    if (isCompleted || !lessonId || !lesson) return;
    try {
      await api.post(`/lessons/${lessonId}/complete`);
      setIsCompleted(true);
      setCourseLessons(prev => prev.map(l => l.id === lessonId ? { ...l, completed: true } : l));
      setCelebration(true);
      void loadExamStatus(lesson.courseId);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setIsCompleted(true);
    }
  }, [isCompleted, lessonId, lesson, loadExamStatus]);

  const goToNext = useCallback(() => {
    if (!lesson || courseLessons.length === 0) return;
    const sorted = [...courseLessons].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex(l => l.id === lessonId);
    const next = sorted[idx + 1];
    if (next) router.push(`/learn/${next.id}`);
    else router.push(`/courses/${lesson.courseId}/exam`);
  }, [lesson, courseLessons, lessonId, router]);

  const goPrev = useCallback(() => {
    if (!lesson || courseLessons.length === 0) return;
    const sorted = [...courseLessons].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex(l => l.id === lessonId);
    const prev = sorted[idx - 1];
    if (prev) router.push(`/learn/${prev.id}`);
  }, [lesson, courseLessons, lessonId, router]);

  if (authLoading || isLoading) {
    return (
      <div style={{ display: 'flex', gap: 24, maxWidth: 1200, margin: '0 auto', padding: '24px 16px' }}>
        <div style={{ width: 260, flexShrink: 0 }}><LoadingSkeleton variant="text" count={6} /></div>
        <div style={{ flex: 1 }}><LoadingSkeleton variant="card" count={1} className="mb-4" /><LoadingSkeleton variant="text" count={3} /></div>
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl p-8 text-center text-sm text-red-400"
        style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }} role="alert">
        {error ?? 'Lesson not found.'}
      </div>
    );
  }

  const sortedLessons = [...courseLessons].sort((a, b) => a.order - b.order);
  const currentIdx = sortedLessons.findIndex(l => l.id === lessonId);
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx < sortedLessons.length - 1;
  const isQuizType = lesson.contentType === 'QUIZ';

  // Progress: count completed lessons
  const completedCount = sortedLessons.filter(l => l.completed).length;
  const progressPct = sortedLessons.length > 0 ? Math.round((completedCount / sortedLessons.length) * 100) : 0;
  const canTakeExam = Boolean(examStatus?.hasExam && examStatus.eligible);
  const examActionLabel = !examStatus
    ? 'Checking final exam status...'
    : !examStatus.hasExam
      ? 'No final exam available yet'
      : examStatus.lockedReason ?? 'Complete the course to unlock the final exam.';

  // ─── Sidebar ───────────────────────────────────────────────────────────────

  const sidebarContent = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)', flexShrink: 0 }}>
        <Link href={`/courses/${lesson.courseId}`}
          style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 5, marginBottom: 8 }}>
          ← Back to course
        </Link>
        <p style={{ color: '#fff', fontSize: 13, fontWeight: 600, margin: 0, lineHeight: 1.4 }}>
          {lesson.courseTitle ?? 'Course'}
        </p>
        {/* Progress bar */}
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)' }}>Progress</span>
            <span style={{ fontSize: 10, color: '#00f5ff', fontWeight: 700 }}>{progressPct}%</span>
          </div>
          <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.08)' }}>
            <div style={{ height: '100%', borderRadius: 2, background: 'linear-gradient(90deg, #00f5ff, #8b5cf6)', width: `${progressPct}%`, transition: 'width 0.5s ease' }} />
          </div>
        </div>
      </div>

      {/* Flat lesson list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
        <div style={{ padding: '8px 16px 4px' }}>
          <span style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Course Content
          </span>
        </div>

        {sortedLessons.map((l) => {
          const isActive = l.id === lessonId;
          const icon = l.completed ? '✅' : l.contentType === 'QUIZ' ? '📝' : '▶';
          const shortTitle = l.title
            .replace(/^Module \d+:\s*/, '')
            .replace(/^\d+\.\d+\s+/, '');

          return (
            <Link key={l.id} href={`/learn/${l.id}`}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '9px 16px',
                textDecoration: 'none',
                background: isActive ? 'rgba(0,245,255,0.08)' : 'transparent',
                borderLeft: isActive ? '3px solid #00f5ff' : '3px solid transparent',
              }}>
              <span style={{ fontSize: 13, flexShrink: 0 }}>{icon}</span>
              <span style={{ fontSize: 12, lineHeight: 1.4, color: isActive ? '#00f5ff' : l.completed ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.75)', fontWeight: isActive ? 600 : 400 }}>
                {shortTitle}
              </span>
            </Link>
          );
        })}

        {/* Final Exam link */}
        <div style={{ padding: '12px 16px 4px', marginTop: 4, borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <span style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Final Exam</span>
        </div>
        {canTakeExam ? (
          <Link href={`/courses/${lesson.courseId}/exam`}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 16px', textDecoration: 'none' }}>
            <span style={{ fontSize: 13 }}>🎓</span>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>Final Exam</span>
            <span style={{ marginLeft: 'auto', fontSize: 9, color: '#8b5cf6', background: 'rgba(139,92,246,0.12)', borderRadius: 4, padding: '1px 5px' }}>80%</span>
          </Link>
        ) : (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '9px 16px', opacity: 0.75 }}>
            <span style={{ fontSize: 13 }}>🔒</span>
            <div style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>Final Exam</span>
              <span style={{ display: 'block', fontSize: 10, color: 'rgba(255,255,255,0.35)', lineHeight: 1.4 }}>{examActionLabel}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {celebration && <CompletionCelebration onClose={() => setCelebration(false)} />}

      <div style={{ display: 'flex', gap: 0, maxWidth: 1280, margin: '0 auto', minHeight: '80vh', padding: '0 0 40px' }}>

        {/* Desktop sidebar */}
        <aside className="hidden lg:flex" style={{
          width: 260, flexShrink: 0, flexDirection: 'column',
          background: 'rgba(5,5,16,0.8)', border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: 16, marginRight: 24, alignSelf: 'flex-start', position: 'sticky', top: 24,
          maxHeight: 'calc(100vh - 48px)', overflow: 'hidden',
        }}>
          {sidebarContent}
        </aside>

        {/* Mobile sidebar overlay */}
        {sidebarOpen && (
          <>
            <div onClick={() => setSidebarOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 40 }} />
            <aside style={{ position: 'fixed', left: 0, top: 0, width: 280, height: '100%', zIndex: 50, background: 'rgba(5,5,16,0.99)', borderRight: '1px solid rgba(255,255,255,0.08)', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 16px' }}>
                <button onClick={() => setSidebarOpen(false)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', fontSize: 20, cursor: 'pointer' }}>✕</button>
              </div>
              {sidebarContent}
            </aside>
          </>
        )}

        {/* Main content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Top bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'rgba(255,255,255,0.6)', padding: '6px 10px', cursor: 'pointer', fontSize: 16 }}>
              ☰
            </button>
            <button onClick={() => router.back()} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              ← Back
            </button>
            <div style={{ flex: 1 }} />
            <div className="lg:hidden" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 80, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.08)' }}>
                <div style={{ height: '100%', borderRadius: 2, background: '#00f5ff', width: `${progressPct}%` }} />
              </div>
              <span style={{ fontSize: 11, color: '#00f5ff', fontWeight: 700 }}>{progressPct}%</span>
            </div>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)' }}>{currentIdx + 1} / {sortedLessons.length}</span>
          </div>

          {/* Lesson type badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <span style={{
              fontSize: 11, fontWeight: 700, padding: '3px 12px', borderRadius: 20,
              background: isQuizType ? 'rgba(139,92,246,0.15)' : 'rgba(0,245,255,0.1)',
              color: isQuizType ? '#8b5cf6' : '#00f5ff',
              border: `1px solid ${isQuizType ? 'rgba(139,92,246,0.3)' : 'rgba(0,245,255,0.2)'}`,
              textTransform: 'uppercase' as const, letterSpacing: '0.06em',
            }}>
              {isQuizType ? '📝 Quiz' : '▶️ Video'}
            </span>
          </div>

          {/* Lesson title */}
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#fff', marginBottom: 20, fontFamily: 'Space Grotesk, system-ui, sans-serif', lineHeight: 1.3 }}>
            {lesson.title}
          </h1>

          {/* Content */}
          {lesson.contentType === 'VIDEO' && lesson.contentUrl ? (
            lesson.contentUrl.includes('youtube.com/embed') || lesson.contentUrl.includes('youtu.be') ? (
              <div style={{ borderRadius: 14, overflow: 'hidden', background: '#000' }}>
                <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0 }}>
                  <iframe src={lesson.contentUrl} title={lesson.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none', borderRadius: 14 }} />
                </div>
                {!isCompleted && (
                  <button onClick={handleComplete}
                    style={{ marginTop: 16, width: '100%', padding: '13px', borderRadius: 12, background: 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                    ✓ Mark as Complete & Continue
                  </button>
                )}
              </div>
            ) : (
              <LessonPlayer videoUrl={lesson.contentUrl} title={lesson.title} initialPosition={currentTimeRef.current} onProgress={handleProgress} onComplete={handleComplete} />
            )
          ) : lesson.contentType === 'TEXT' ? (
            videoLoading ? (
              <div style={{ paddingBottom: '56.25%', position: 'relative', background: 'rgba(255,255,255,0.04)', borderRadius: 14 }}>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                  <div style={{ width: 40, height: 40, border: '3px solid rgba(0,245,255,0.2)', borderTopColor: '#00f5ff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>Loading video...</span>
                  <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
                </div>
              </div>
            ) : youtubeVideoId ? (
              <div style={{ borderRadius: 14, overflow: 'hidden', background: '#000' }}>
                <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0 }}>
                  <iframe
                    src={`https://www.youtube.com/embed/${youtubeVideoId}?rel=0&modestbranding=1`}
                    title={lesson.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none', borderRadius: 14 }}
                  />
                </div>
                {!isCompleted && (
                  <button onClick={handleComplete}
                    style={{ marginTop: 16, width: '100%', padding: '13px', borderRadius: 12, background: 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                    ✓ Mark as Complete & Continue
                  </button>
                )}
              </div>
            ) : (
              <div style={{ padding: '48px 24px', textAlign: 'center', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid rgba(255,255,255,0.07)' }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>📹</div>
                <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>Video not available for this lesson.</p>
              </div>
            )
          ) : lesson.contentType === 'QUIZ' ? (
            <GlassCard glowColor="violet">
              <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, marginBottom: 16 }}>
                Complete the quiz below to finish this lesson.
              </p>
            </GlassCard>
          ) : (
            <GlassCard glowColor="violet">
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>Content not available.</p>
            </GlassCard>
          )}

          {lesson.textContent && (lesson.contentType === 'VIDEO' || (lesson.contentType === 'TEXT' && youtubeVideoId)) && (
            <GlassCard glowColor="cyan" className="mt-4">
              <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Lesson Notes</h2>
              <div style={{ whiteSpace: 'pre-wrap', color: 'rgba(255,255,255,0.62)', fontSize: 14, lineHeight: 1.7 }}>
                {lesson.textContent}
              </div>
            </GlassCard>
          )}

          {/* Completion banner */}
          {isCompleted && (
            <div style={{ marginTop: 12, borderRadius: 12, padding: '10px 16px', textAlign: 'center', fontSize: 13, fontWeight: 600, color: '#10b981', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)' }}>
              ✓ Completed
            </div>
          )}

          {/* Practice quiz */}
          {lesson.contentType === 'QUIZ' && (
            <LessonQuiz lessonId={lessonId} {...(!isCompleted && { onComplete: () => { void handleComplete(); } })} />
          )}

          {/* Prev / Next navigation */}
          <div style={{ display: 'flex', gap: 12, marginTop: 28 }}>
            {hasPrev && (
              <button onClick={goPrev}
                style={{ flex: 1, padding: '13px', borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', fontSize: 14, cursor: 'pointer' }}>
                ← Previous
              </button>
            )}
            {hasNext ? (
              !isCompleted ? (
                <div style={{ flex: 2, padding: '13px', borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.3)', fontSize: 14, textAlign: 'center', cursor: 'not-allowed' }}>
                  ✓ Complete this lesson first
                </div>
              ) : (
                <button onClick={goToNext}
                  style={{ flex: 2, padding: '13px', borderRadius: 12, background: 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)', color: '#00f5ff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                  Next →
                </button>
              )
            ) : (
              canTakeExam ? (
                <Link href={`/courses/${lesson.courseId}/exam`}
                  style={{ flex: 2, padding: '13px', borderRadius: 12, background: 'linear-gradient(135deg, rgba(139,92,246,0.25), rgba(0,245,255,0.15))', border: '1px solid rgba(139,92,246,0.4)', color: '#8b5cf6', fontSize: 14, fontWeight: 700, textDecoration: 'none', textAlign: 'center', display: 'block' }}>
                  🎓 Take Final Exam
                </Link>
              ) : (
                <div style={{ flex: 2, padding: '13px', borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.35)', fontSize: 13, textAlign: 'center' }}>
                  {examActionLabel}
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </>
  );
}
