'use client';

/**
 * LessonQuiz — Practice quiz shown after each lesson.
 * Shows 5 questions, scores them, and tells the student what to focus on.
 */

import { useState, useEffect } from 'react';
import api from '@/lib/api';

interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  order: number;
  topic: string;
}

interface QuizResult {
  score: number;
  passed: boolean;
  total: number;
  correct: number;
  detailed: Array<{ questionId: string; selectedIndex: number; isCorrect: boolean; explanation: string }>;
  focusAreas: Array<{ topic: string; wrongCount: number; message: string }>;
  message: string;
}

interface Props {
  lessonId: string;
  onComplete?: () => void;
}

export default function LessonQuiz({ lessonId, onComplete }: Props) {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [currentQ, setCurrentQ] = useState(0);

  useEffect(() => {
    api.get<any>(`/quiz/lesson/${lessonId}`)
      .then(res => {
        const d = res?.data ?? res;
        setQuestions(d?.questions ?? []);
      })
      .catch(() => setQuestions([]))
      .finally(() => setLoading(false));
  }, [lessonId]);

  const handleAnswer = (qIdx: number, optIdx: number) => {
    setAnswers(prev => ({ ...prev, [qIdx]: optIdx }));
  };

  const handleSubmit = async () => {
    if (Object.keys(answers).length < questions.length) return;
    setSubmitting(true);
    try {
      const answerArray = questions.map((_, i) => answers[i] ?? -1);
      const res = await api.post<any>(`/quiz/lesson/${lessonId}/submit`, { answers: answerArray });
      const d = res?.data ?? res;
      setResult(d);
    } catch {
      // ignore
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return null;
  if (questions.length === 0) return null;

  const card: React.CSSProperties = {
    borderRadius: 16, padding: 24,
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.08)',
    marginTop: 24,
  };

  // Results view
  if (result) {
    return (
      <div style={card}>
        <h3 style={{ color: '#fff', fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
          📝 Practice Quiz Results
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 22, fontWeight: 800,
            background: result.passed ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.12)',
            border: `2px solid ${result.passed ? '#10b981' : '#ef4444'}`,
            color: result.passed ? '#10b981' : '#ef4444',
          }}>
            {result.score}%
          </div>
          <div>
            <p style={{ color: '#fff', fontWeight: 600, marginBottom: 4 }}>{result.message}</p>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>
              {result.correct} / {result.total} correct
            </p>
          </div>
        </div>

        {/* Focus areas */}
        {result.focusAreas.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <h4 style={{ color: '#f59e0b', fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
              📌 What to focus on:
            </h4>
            {result.focusAreas.map((area, i) => (
              <div key={i} style={{ borderRadius: 10, padding: '10px 14px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', marginBottom: 8 }}>
                <p style={{ color: '#f59e0b', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{area.topic}</p>
                <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, lineHeight: 1.5 }}>{area.message}</p>
              </div>
            ))}
          </div>
        )}

        {/* Per-question breakdown */}
        <div style={{ marginBottom: 20 }}>
          <h4 style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Question breakdown:</h4>
          {result.detailed.map((d, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 16, flexShrink: 0 }}>{d.isCorrect ? '✅' : '❌'}</span>
              <div>
                <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 2 }}>{questions[i]?.question}</p>
                {!d.isCorrect && (
                  <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12 }}>💡 {d.explanation}</p>
                )}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => { setResult(null); setAnswers({}); setCurrentQ(0); }}
            style={{ flex: 1, padding: '10px', borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 13 }}>
            Retry Quiz
          </button>
          {onComplete && (
            <button onClick={onComplete}
              style={{ flex: 1, padding: '10px', borderRadius: 10, background: 'rgba(0,245,255,0.15)', border: '1px solid rgba(0,245,255,0.3)', color: '#00f5ff', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
              Continue →
            </button>
          )}
        </div>
      </div>
    );
  }

  const q = questions[currentQ];
  if (!q) return null;

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>📝 Practice Quiz</h3>
        <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>
          {currentQ + 1} / {questions.length}
        </span>
      </div>

      {/* Progress bar */}
      <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.08)', marginBottom: 20 }}>
        <div style={{ height: '100%', borderRadius: 2, background: '#00f5ff', width: `${((currentQ + 1) / questions.length) * 100}%`, transition: 'width 0.3s' }} />
      </div>

      <p style={{ color: '#fff', fontSize: 15, fontWeight: 600, marginBottom: 16, lineHeight: 1.5 }}>{q.question}</p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
        {q.options.map((opt, i) => {
          const selected = answers[currentQ] === i;
          return (
            <button key={i} onClick={() => handleAnswer(currentQ, i)}
              style={{
                padding: '12px 16px', borderRadius: 10, textAlign: 'left', cursor: 'pointer', fontSize: 14,
                background: selected ? 'rgba(0,245,255,0.12)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${selected ? 'rgba(0,245,255,0.4)' : 'rgba(255,255,255,0.08)'}`,
                color: selected ? '#00f5ff' : 'rgba(255,255,255,0.7)',
                transition: 'all 0.15s',
              }}>
              <span style={{ marginRight: 10, opacity: 0.5 }}>{String.fromCharCode(65 + i)}.</span>
              {opt}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 10 }}>
        {currentQ > 0 && (
          <button onClick={() => setCurrentQ(q => q - 1)}
            style={{ padding: '10px 20px', borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 13 }}>
            ← Back
          </button>
        )}
        {currentQ < questions.length - 1 ? (
          <button onClick={() => setCurrentQ(q => q + 1)} disabled={answers[currentQ] === undefined}
            style={{ flex: 1, padding: '10px', borderRadius: 10, background: 'rgba(0,245,255,0.15)', border: '1px solid rgba(0,245,255,0.3)', color: '#00f5ff', cursor: 'pointer', fontSize: 13, fontWeight: 700, opacity: answers[currentQ] === undefined ? 0.4 : 1 }}>
            Next →
          </button>
        ) : (
          <button onClick={handleSubmit} disabled={submitting || Object.keys(answers).length < questions.length}
            style={{ flex: 1, padding: '10px', borderRadius: 10, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981', cursor: 'pointer', fontSize: 13, fontWeight: 700, opacity: (submitting || Object.keys(answers).length < questions.length) ? 0.4 : 1 }}>
            {submitting ? 'Submitting…' : 'Submit Quiz'}
          </button>
        )}
      </div>
    </div>
  );
}
