'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CheckpointQuestion {
  question: string;
  options: string[];
  correctIndex: number;
}

interface Checkpoint {
  /** Fraction of video duration (0–1) at which to pause */
  at: number;
  questions: CheckpointQuestion[];
  passed: boolean;
}

interface Props {
  videoId: string;
  title: string;
  lessonId: string;
  onComplete: () => void;
  isCompleted: boolean;
}

// ─── Default checkpoint questions (AI-generated per lesson in future) ─────────

function buildCheckpoints(): Checkpoint[] {
  return [
    {
      at: 0.4,
      passed: false,
      questions: [
        {
          question: 'Which of the following best describes what you just watched?',
          options: [
            'An introduction to the core concepts',
            'A deep dive into advanced topics',
            'A review of unrelated material',
            'A summary of the final exam',
          ],
          correctIndex: 0,
        },
        {
          question: 'What is the main purpose of this section?',
          options: [
            'To confuse the learner',
            'To build foundational understanding',
            'To skip to the conclusion',
            'To repeat previous lessons',
          ],
          correctIndex: 1,
        },
        {
          question: 'Which approach is recommended based on what you watched?',
          options: [
            'Skip the basics and jump to advanced topics',
            'Practice the concepts shown step by step',
            'Memorise without understanding',
            'Ignore the examples given',
          ],
          correctIndex: 1,
        },
      ],
    },
    {
      at: 0.75,
      passed: false,
      questions: [
        {
          question: 'What key skill has been demonstrated so far in this video?',
          options: [
            'Applying the concepts in a real scenario',
            'Avoiding the topic entirely',
            'Using unrelated tools',
            'Skipping the practical examples',
          ],
          correctIndex: 0,
        },
        {
          question: 'Based on the video, what should you do after this lesson?',
          options: [
            'Practice the techniques shown',
            'Move on without reviewing',
            'Ignore the examples',
            'Start a different course',
          ],
          correctIndex: 0,
        },
        {
          question: 'Which statement is TRUE based on what you have watched?',
          options: [
            'The concepts shown are only theoretical',
            'The techniques can be applied practically',
            'The video skipped all important details',
            'No examples were provided',
          ],
          correctIndex: 1,
        },
      ],
    },
  ];
}

// ─── Checkpoint Quiz Overlay ──────────────────────────────────────────────────

function CheckpointQuiz({
  checkpoint,
  onPass,
  onRetry,
}: {
  checkpoint: Checkpoint;
  onPass: () => void;
  onRetry: () => void;
}) {
  const [answers, setAnswers] = useState<(number | null)[]>(checkpoint.questions.map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);

  const handleSubmit = () => {
    const correct = answers.filter((a, i) => a === checkpoint.questions[i]!.correctIndex).length;
    setScore(correct);
    setSubmitted(true);
    if (correct >= 2) setTimeout(onPass, 1800);
  };

  const passed = submitted && score >= 2;
  const failed = submitted && score < 2;

  return (
    <div style={{
      position: 'absolute', inset: 0, zIndex: 20,
      background: 'rgba(5,5,16,0.97)', backdropFilter: 'blur(12px)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '24px 20px', overflowY: 'auto',
    }}>
      <div style={{ maxWidth: 520, width: '100%' }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>⏸️</div>
          <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 800, margin: '0 0 6px', fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
            Quick Knowledge Check
          </h2>
          <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13, margin: 0 }}>
            Answer 2 of 3 correctly to continue watching
          </p>
        </div>

        {/* Result banner */}
        {submitted && (
          <div style={{
            marginBottom: 20, padding: '12px 16px', borderRadius: 10, textAlign: 'center',
            background: passed ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.1)',
            border: `1px solid ${passed ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.25)'}`,
            color: passed ? '#10b981' : '#ef4444', fontSize: 14, fontWeight: 700,
          }}>
            {passed ? `✅ ${score}/3 correct — Great job! Resuming video...` : `❌ ${score}/3 correct — Try again to continue`}
          </div>
        )}

        {/* Questions */}
        {checkpoint.questions.map((q, qi) => (
          <div key={qi} style={{ marginBottom: 20, padding: '16px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <p style={{ color: '#fff', fontSize: 14, fontWeight: 600, margin: '0 0 12px', lineHeight: 1.5 }}>
              {qi + 1}. {q.question}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {q.options.map((opt, oi) => {
                const isSelected = answers[qi] === oi;
                const isCorrect = submitted && oi === q.correctIndex;
                const isWrong = submitted && isSelected && oi !== q.correctIndex;
                return (
                  <button key={oi} onClick={() => {
                    if (submitted) return;
                    setAnswers(prev => prev.map((a, i) => i === qi ? oi : a));
                  }}
                    style={{
                      padding: '10px 14px', borderRadius: 8, textAlign: 'left', fontSize: 13,
                      cursor: submitted ? 'default' : 'pointer',
                      background: isCorrect ? 'rgba(16,185,129,0.15)' : isWrong ? 'rgba(239,68,68,0.12)' : isSelected ? 'rgba(0,245,255,0.1)' : 'rgba(255,255,255,0.04)',
                      border: `1px solid ${isCorrect ? 'rgba(16,185,129,0.4)' : isWrong ? 'rgba(239,68,68,0.3)' : isSelected ? 'rgba(0,245,255,0.35)' : 'rgba(255,255,255,0.08)'}`,
                      color: isCorrect ? '#10b981' : isWrong ? '#ef4444' : isSelected ? '#00f5ff' : 'rgba(255,255,255,0.75)',
                      transition: 'all 0.15s',
                    }}>
                    {isCorrect && submitted ? '✓ ' : isWrong ? '✗ ' : ''}{opt}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Actions */}
        {!submitted ? (
          <button onClick={handleSubmit}
            disabled={answers.some(a => a === null)}
            style={{
              width: '100%', padding: '13px', borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer',
              background: answers.some(a => a === null) ? 'rgba(255,255,255,0.06)' : 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(139,92,246,0.2))',
              border: `1px solid ${answers.some(a => a === null) ? 'rgba(255,255,255,0.1)' : 'rgba(0,245,255,0.4)'}`,
              color: answers.some(a => a === null) ? 'rgba(255,255,255,0.3)' : '#fff',
            }}>
            Submit Answers
          </button>
        ) : failed ? (
          <button onClick={() => { setAnswers(checkpoint.questions.map(() => null)); setSubmitted(false); setScore(0); onRetry(); }}
            style={{ width: '100%', padding: '13px', borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444' }}>
            Try Again
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

declare global {
  interface Window {
    YT: {
      Player: new (el: HTMLElement, opts: object) => YTPlayer;
      PlayerState: { PLAYING: number; PAUSED: number; ENDED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  pauseVideo(): void;
  playVideo(): void;
  getDuration(): number;
  getCurrentTime(): number;
  destroy(): void;
}

export default function VideoWithCheckpoints({ videoId, title, lessonId, onComplete, isCompleted }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const checkpointsRef = useRef<Checkpoint[]>(buildCheckpoints());
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [activeCheckpoint, setActiveCheckpoint] = useState<number | null>(null);
  const [apiReady, setApiReady] = useState(false);

  // Load YouTube IFrame API
  useEffect(() => {
    if (window.YT?.Player) { setApiReady(true); return; }
    const existing = document.getElementById('yt-iframe-api');
    if (!existing) {
      const script = document.createElement('script');
      script.id = 'yt-iframe-api';
      script.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(script);
    }
    window.onYouTubeIframeAPIReady = () => setApiReady(true);
    return () => { delete window.onYouTubeIframeAPIReady; };
  }, []);

  // Init player once API is ready
  useEffect(() => {
    if (!apiReady || !containerRef.current) return;
    const el = document.createElement('div');
    containerRef.current.appendChild(el);

    playerRef.current = new window.YT.Player(el, {
      videoId,
      playerVars: { rel: 0, modestbranding: 1, enablejsapi: 1 },
      events: {
        onStateChange: (e: { data: number }) => {
          if (e.data === window.YT.PlayerState.ENDED) {
            // Video finished — mark complete
            if (!isCompleted) onComplete();
          }
        },
      },
    });

    return () => {
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady, videoId]);

  // Poll for checkpoint triggers
  useEffect(() => {
    if (!apiReady) return;
    pollRef.current = setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      const duration = player.getDuration();
      const current = player.getCurrentTime();
      if (!duration || duration <= 0) return;
      const progress = current / duration;

      checkpointsRef.current.forEach((cp, idx) => {
        if (!cp.passed && progress >= cp.at && activeCheckpoint === null) {
          player.pauseVideo();
          setActiveCheckpoint(idx);
        }
      });
    }, 1500);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [apiReady, activeCheckpoint]);

  const handleCheckpointPass = useCallback(() => {
    if (activeCheckpoint === null) return;
    checkpointsRef.current[activeCheckpoint]!.passed = true;
    setActiveCheckpoint(null);
    setTimeout(() => playerRef.current?.playVideo(), 300);
  }, [activeCheckpoint]);

  const handleRetry = useCallback(() => {
    // Just re-show the quiz (state already reset in CheckpointQuiz)
  }, []);

  return (
    <div style={{ borderRadius: 14, overflow: 'hidden', background: '#000', position: 'relative' }}>
      {/* 16:9 aspect ratio container */}
      <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0 }}>
        <div ref={containerRef} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />

        {/* Checkpoint quiz overlay */}
        {activeCheckpoint !== null && (
          <CheckpointQuiz
            checkpoint={checkpointsRef.current[activeCheckpoint]!}
            onPass={handleCheckpointPass}
            onRetry={handleRetry}
          />
        )}
      </div>

      {/* Mark complete button */}
      {!isCompleted && activeCheckpoint === null && (
        <button onClick={onComplete}
          style={{ marginTop: 16, width: '100%', padding: '13px', borderRadius: 12, background: 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
          ✓ Mark as Complete & Continue
        </button>
      )}

      {/* Checkpoint progress indicators */}
      <div style={{ display: 'flex', gap: 6, padding: '10px 0 0', justifyContent: 'center' }}>
        {checkpointsRef.current.map((cp, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: cp.passed ? '#10b981' : 'rgba(255,255,255,0.3)' }}>
            {cp.passed ? '✅' : '⏸️'} Check {i + 1} at {Math.round(cp.at * 100)}%
          </div>
        ))}
      </div>
    </div>
  );
}
