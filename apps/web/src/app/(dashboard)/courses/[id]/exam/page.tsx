'use client';

/**
 * Final Exam Page — /courses/[id]/exam
 * 25 questions, 80% pass mark, 24h cooldown on fail, unlimited retries.
 * Shows "what to focus on" feedback after each attempt.
 */

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import api, { ApiError } from '@/lib/api';
import { usePopup } from '@/contexts/PopupContext';

interface ExamQuestion {
  id: string;
  question: string;
  options: string[];
  order: number;
  topic: string;
}

interface ExamStatus {
  hasExam: boolean;
  enrolled: boolean;
  eligible: boolean;
  canStart: boolean;
  passed: boolean;
  totalAttempts: number;
  bestScore: number | null;
  cooldownMinutes: number;
  canRetake: boolean;
  completedLessons: number;
  totalLessons: number;
  remainingLessons: number;
  lockedReason: string | null;
}

interface ExamResult {
  score: number;
  passed: boolean;
  passMark: number;
  total: number;
  correct: number;
  attemptNum: number;
  detailed: Array<{ questionId: string; selectedIndex: number; isCorrect: boolean; explanation: string }>;
  focusAreas: Array<{ topic: string; wrongCount: number; message: string }>;
  message: string;
  cooldownHours: number;
}

export default function ExamPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params.id as string;
  const { notify } = usePopup();

  const [status, setStatus] = useState<ExamStatus | null>(null);
  const [exam, setExam] = useState<{ examId: string; title: string; passMark: number; questions: ExamQuestion[]; attemptNumber: number } | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [currentQ, setCurrentQ] = useState(0);
  const [result, setResult] = useState<ExamResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null); // seconds

  const loadStatus = useCallback(async () => {
    try {
      const res = await api.get<any>(`/quiz/course/${courseId}/exam/status`);
      setStatus(res?.data ?? res);
    } catch { /* ignore */ }
    setLoading(false);
  }, [courseId]);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  // 30-minute countdown timer — auto-submit when time runs out
  useEffect(() => {
    if (timeLeft === null || !exam) return;
    if (timeLeft <= 0) { void handleSubmit(); return; }
    const t = setTimeout(() => setTimeLeft(s => (s ?? 1) - 1), 1000);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, exam]);

  const startExam = async () => {
    setLoading(true);
    try {
      const res = await api.get<any>(`/quiz/course/${courseId}/exam`);
      const d = res?.data ?? res;
      setExam(d);
      setAnswers({});
      setCurrentQ(0);
      setResult(null);
      setTimeLeft(30 * 60); // 30 minutes
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const body = typeof err.body === 'object' && err.body !== null ? err.body as { message?: string } : null;
        notify('Cooldown active', 'warning', body?.message ?? 'Please wait before retaking.');
      } else if (err instanceof ApiError && err.status === 403) {
        const body = typeof err.body === 'object' && err.body !== null ? err.body as { message?: string } : null;
        notify('Exam locked', 'warning', body?.message ?? 'Complete the course before taking the final exam.');
        await loadStatus();
      } else {
        notify('Failed to load exam', 'error');
      }
    }
    setLoading(false);
  };

  const handleSubmit = async () => {
    if (!exam) return;
    setSubmitting(true);
    try {
      const answerArray = exam.questions.map((_, i) => answers[i] ?? -1);
      const res = await api.post<any>(`/quiz/course/${courseId}/exam/submit`, { answers: answerArray });
      const d = res?.data ?? res;
      setResult(d);
      setExam(null);
      if (d.passed) {
        notify('🎓 Exam passed!', 'success', d.message);
      } else {
        notify('Exam not passed', 'warning', `Score: ${d.score}%. Review focus areas and retry in 24h.`);
      }
      loadStatus();
    } catch {
      notify('Failed to submit exam', 'error');
    }
    setSubmitting(false);
  };

  const card: React.CSSProperties = {
    borderRadius: 20, padding: 32,
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.08)',
    maxWidth: 700, margin: '0 auto',
  };

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', border: '2px solid transparent', borderTopColor: '#00f5ff', animation: 'spin 1s linear infinite' }} />
    </div>
  );

  // Results view
  if (result) {
    return (
      <div style={card}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>{result.passed ? '🎓' : '📚'}</div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, marginBottom: 8 }}>
            {result.passed ? 'Congratulations!' : 'Keep Going!'}
          </h1>
          <div style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 80, height: 80, borderRadius: '50%', fontSize: 24, fontWeight: 800,
            background: result.passed ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.12)',
            border: `3px solid ${result.passed ? '#10b981' : '#ef4444'}`,
            color: result.passed ? '#10b981' : '#ef4444',
            margin: '12px auto',
          }}>
            {result.score}%
          </div>
          <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14 }}>
            {result.correct} / {result.total} correct · Pass mark: {result.passMark}% · Attempt #{result.attemptNum}
          </p>
          <p style={{ color: result.passed ? '#10b981' : '#f59e0b', fontSize: 14, marginTop: 8, fontWeight: 600 }}>
            {result.passed
              ? 'You passed! Your completion certificate is ready.'
              : result.message}
          </p>
          {result.passed && (
            <div style={{ marginTop: 16, padding: '16px 20px', borderRadius: 12, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)' }}>
              <p style={{ color: '#10b981', fontSize: 14, fontWeight: 700, marginBottom: 8 }}>🎓 Course Complete!</p>
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, marginBottom: 12 }}>
                You've earned a free completion certificate. Want a verified certificate to share with employers?
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button onClick={() => router.push('/certificates')}
                  style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                  View My Certificate →
                </button>
                <button onClick={() => router.push(`/courses/${courseId}`)}
                  style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 13 }}>
                  Back to Course
                </button>
              </div>
            </div>
          )}
        </div>

        {result.focusAreas.length > 0 && (
          <div style={{ marginBottom: 24 }}>
            <h3 style={{ color: '#f59e0b', fontSize: 15, fontWeight: 700, marginBottom: 12 }}>
              📌 What to focus on before your next attempt:
            </h3>
            {result.focusAreas.map((area, i) => (
              <div key={i} style={{ borderRadius: 12, padding: '12px 16px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', marginBottom: 10 }}>
                <p style={{ color: '#f59e0b', fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{area.topic}</p>
                <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, lineHeight: 1.5 }}>{area.message}</p>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginBottom: 24 }}>
          <h3 style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Question breakdown:</h3>
          {result.detailed.map((d, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 16, flexShrink: 0 }}>{d.isCorrect ? '✅' : '❌'}</span>
              {!d.isCorrect && (
                <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, lineHeight: 1.5 }}>
                  💡 {d.explanation}
                </p>
              )}
            </div>
          ))}
        </div>

        {!result.passed && (
          <div style={{ display: 'flex', gap: 12 }}>
            <button onClick={() => router.push(`/courses/${courseId}`)}
              style={{ flex: 1, padding: '12px', borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 14 }}>
              Back to Course
            </button>
            {result.cooldownHours === 0 && (
              <button onClick={startExam}
                style={{ flex: 1, padding: '12px', borderRadius: 12, background: 'rgba(0,245,255,0.15)', border: '1px solid rgba(0,245,255,0.3)', color: '#00f5ff', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>
                Retry Exam
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Active exam
  if (exam) {
    const q = exam.questions[currentQ];
    if (!q) return null;
    const allAnswered = Object.keys(answers).length === exam.questions.length;

    return (
      <div style={card}>
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h1 style={{ color: '#fff', fontSize: 18, fontWeight: 800 }}>{exam.title}</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {timeLeft !== null && (
                <span style={{
                  fontSize: 14, fontWeight: 700, fontFamily: 'monospace',
                  color: timeLeft < 300 ? '#ef4444' : timeLeft < 600 ? '#f59e0b' : '#00f5ff',
                  background: timeLeft < 300 ? 'rgba(239,68,68,0.1)' : 'rgba(0,245,255,0.08)',
                  border: `1px solid ${timeLeft < 300 ? 'rgba(239,68,68,0.3)' : 'rgba(0,245,255,0.2)'}`,
                  borderRadius: 8, padding: '4px 10px',
                }}>
                  ⏱ {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, '0')}
                </span>
              )}
              <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>
                {currentQ + 1} / {exam.questions.length}
              </span>
            </div>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.08)' }}>
            <div style={{ height: '100%', borderRadius: 3, background: 'linear-gradient(90deg,#00f5ff,#8b5cf6)', width: `${((currentQ + 1) / exam.questions.length) * 100}%`, transition: 'width 0.3s' }} />
          </div>
          <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, marginTop: 6 }}>
            Pass mark: {exam.passMark}% · Attempt #{exam.attemptNumber}
          </p>
        </div>

        <p style={{ color: '#fff', fontSize: 16, fontWeight: 600, marginBottom: 20, lineHeight: 1.6 }}>{q.question}</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
          {q.options.map((opt, i) => {
            const selected = answers[currentQ] === i;
            return (
              <button key={i} onClick={() => setAnswers(prev => ({ ...prev, [currentQ]: i }))}
                style={{
                  padding: '14px 18px', borderRadius: 12, textAlign: 'left', cursor: 'pointer', fontSize: 14,
                  background: selected ? 'rgba(0,245,255,0.12)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${selected ? 'rgba(0,245,255,0.4)' : 'rgba(255,255,255,0.08)'}`,
                  color: selected ? '#00f5ff' : 'rgba(255,255,255,0.7)',
                  transition: 'all 0.15s',
                }}>
                <span style={{ marginRight: 12, opacity: 0.5, fontWeight: 700 }}>{String.fromCharCode(65 + i)}.</span>
                {opt}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {currentQ > 0 && (
            <button onClick={() => setCurrentQ(q => q - 1)}
              style={{ padding: '12px 20px', borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 14 }}>
              ← Back
            </button>
          )}
          {currentQ < exam.questions.length - 1 ? (
            <button onClick={() => setCurrentQ(q => q + 1)} disabled={answers[currentQ] === undefined}
              style={{ flex: 1, padding: '12px', borderRadius: 12, background: 'rgba(0,245,255,0.15)', border: '1px solid rgba(0,245,255,0.3)', color: '#00f5ff', cursor: 'pointer', fontSize: 14, fontWeight: 700, opacity: answers[currentQ] === undefined ? 0.4 : 1 }}>
              Next →
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={submitting || !allAnswered}
              style={{ flex: 1, padding: '12px', borderRadius: 12, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981', cursor: 'pointer', fontSize: 14, fontWeight: 700, opacity: (submitting || !allAnswered) ? 0.4 : 1 }}>
              {submitting ? 'Submitting…' : `Submit Exam (${Object.keys(answers).length}/${exam.questions.length} answered)`}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Status / start screen
  if (!status?.hasExam) {
    return (
      <div style={{ ...card, textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
        <h1 style={{ color: '#fff', fontSize: 22, fontWeight: 800, marginBottom: 8 }}>No Final Exam</h1>
        <p style={{ color: 'rgba(255,255,255,0.4)', marginBottom: 24 }}>This course does not have a final exam yet.</p>
        <button onClick={() => router.push(`/courses/${courseId}`)}
          style={{ padding: '12px 28px', borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 14 }}>
          Back to Course
        </button>
      </div>
    );
  }

  return (
    <div style={card}>
      <div style={{ textAlign: 'center', marginBottom: 28 }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🎓</div>
        <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, marginBottom: 8 }}>Final Exam</h1>
        <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14, marginBottom: 16 }}>
          20 questions · 30 minutes · Pass mark: 80% · Unlimited retries (24h cooldown after fail)
        </p>

        {(!status.enrolled || !status.eligible) && (
          <div style={{ borderRadius: 12, padding: '12px 20px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', marginBottom: 16 }}>
            <p style={{ color: '#f59e0b', fontWeight: 700, marginBottom: 4 }}>🔒 Exam locked</p>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, lineHeight: 1.6 }}>
              {status.lockedReason ?? 'Complete the course before taking the final exam.'}
            </p>
            {status.totalLessons > 0 && (
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, marginTop: 6 }}>
                Progress: {status.completedLessons}/{status.totalLessons} lessons completed
              </p>
            )}
          </div>
        )}

        {status.passed && (
          <div style={{ borderRadius: 12, padding: '12px 20px', background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)', marginBottom: 16 }}>
            <p style={{ color: '#10b981', fontWeight: 700 }}>✓ You have already passed this exam!</p>
            <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Best score: {status.bestScore}%</p>
          </div>
        )}

        {status.totalAttempts > 0 && !status.passed && (
          <div style={{ borderRadius: 12, padding: '12px 20px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', marginBottom: 16 }}>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>
              Attempts: {status.totalAttempts} · Best score: {status.bestScore}%
            </p>
          </div>
        )}

        {status.cooldownMinutes > 0 && (
          <div style={{ borderRadius: 12, padding: '12px 20px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', marginBottom: 16 }}>
            <p style={{ color: '#f59e0b', fontWeight: 600 }}>⏳ Cooldown active</p>
            <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>
              You can retake in {status.cooldownMinutes} minutes
            </p>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 12 }}>
        <button onClick={() => router.push(`/courses/${courseId}`)}
          style={{ flex: 1, padding: '12px', borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 14 }}>
          Back to Course
        </button>
        {status.canStart && !status.passed && (
          <button onClick={startExam}
            style={{ flex: 1, padding: '12px', borderRadius: 12, background: 'linear-gradient(135deg,rgba(0,245,255,0.2),rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)', color: '#00f5ff', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>
            {status.totalAttempts === 0 ? 'Start Exam' : 'Retake Exam'}
          </button>
        )}
        {status.passed && status.canStart && (
          <button onClick={startExam}
            style={{ flex: 1, padding: '12px', borderRadius: 12, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>
            Retake for Practice
          </button>
        )}
      </div>
    </div>
  );
}
