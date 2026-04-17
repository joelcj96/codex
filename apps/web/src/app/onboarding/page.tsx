'use client';

/**
 * Onboarding Page — /onboarding
 * Shown to new users after registration to collect interests and learning goals.
 * Redirects to /home after completion.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import api from '@/lib/api';

const INTEREST_OPTIONS = [
  'Web Development', 'Mobile Development', 'Data Science', 'Machine Learning',
  'Cybersecurity', 'Cloud Computing', 'UI/UX Design', 'Digital Marketing',
  'Business & Entrepreneurship', 'Python', 'JavaScript', 'SQL',
  'DevOps', 'Blockchain', 'Game Development', 'Graphic Design',
];

const GOAL_OPTIONS = [
  'Get a job as a developer',
  'Start my own business',
  'Advance in my current career',
  'Learn for personal growth',
  'Build a portfolio project',
  'Switch careers',
  'Earn a certificate',
  'Freelance / work remotely',
];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const toggleInterest = (item: string) => {
    setSelectedInterests((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const toggleGoal = (item: string) => {
    setSelectedGoals((prev) =>
      prev.includes(item) ? prev.filter((g) => g !== item) : [...prev, item]
    );
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await api.put('/users/me/profile', {
        interests: selectedInterests,
        learningGoals: selectedGoals,
      });
    } catch {
      // Non-fatal — proceed anyway
    } finally {
      setSaving(false);
      router.push('/home');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#050510] px-4">
      <div className="w-full max-w-lg">
        {/* Progress dots */}
        <div className="mb-8 flex justify-center gap-2">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-2 rounded-full transition-all"
              style={{
                width: step === i ? 24 : 8,
                background: step >= i ? '#00f5ff' : 'rgba(255,255,255,0.1)',
              }}
            />
          ))}
        </div>

        <motion.div
          key={step}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          className="rounded-2xl p-8"
          style={{
            background: 'rgba(10,10,26,0.9)',
            border: '1px solid rgba(0,245,255,0.15)',
            backdropFilter: 'blur(20px)',
          }}
        >
          {step === 0 && (
            <>
              <h2 className="mb-2 font-display text-xl font-bold text-white">What are you interested in?</h2>
              <p className="mb-6 text-sm text-white/40">Select all that apply — we'll personalize your recommendations.</p>
              <div className="flex flex-wrap gap-2">
                {INTEREST_OPTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleInterest(item)}
                    className="rounded-full px-3 py-1.5 text-xs font-medium transition-all"
                    style={{
                      background: selectedInterests.includes(item) ? 'rgba(0,245,255,0.15)' : 'rgba(255,255,255,0.05)',
                      border: `1px solid ${selectedInterests.includes(item) ? '#00f5ff' : 'rgba(255,255,255,0.1)'}`,
                      color: selectedInterests.includes(item) ? '#00f5ff' : 'rgba(255,255,255,0.6)',
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="mt-8 w-full rounded-xl py-3 text-sm font-semibold text-dark-900 transition hover:opacity-90"
                style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
              >
                Next →
              </button>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="mb-2 font-display text-xl font-bold text-white">What's your learning goal?</h2>
              <p className="mb-6 text-sm text-white/40">Pick your main motivation — you can always change this later.</p>
              <div className="space-y-2">
                {GOAL_OPTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleGoal(item)}
                    className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm transition-all"
                    style={{
                      background: selectedGoals.includes(item) ? 'rgba(139,92,246,0.12)' : 'rgba(255,255,255,0.03)',
                      border: `1px solid ${selectedGoals.includes(item) ? '#8b5cf6' : 'rgba(255,255,255,0.08)'}`,
                      color: selectedGoals.includes(item) ? '#8b5cf6' : 'rgba(255,255,255,0.7)',
                    }}
                  >
                    <span>{selectedGoals.includes(item) ? '✓' : '○'}</span>
                    {item}
                  </button>
                ))}
              </div>
              <div className="mt-8 flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="flex-1 rounded-xl py-3 text-sm font-medium text-white/60 transition hover:text-white"
                  style={{ border: '1px solid rgba(255,255,255,0.1)' }}
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={handleFinish}
                  disabled={saving}
                  className="flex-1 rounded-xl py-3 text-sm font-semibold text-dark-900 transition hover:opacity-90 disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg, #8b5cf6, #00f5ff)' }}
                >
                  {saving ? 'Saving…' : 'Start Learning 🚀'}
                </button>
              </div>
            </>
          )}
        </motion.div>

        <button
          type="button"
          onClick={() => router.push('/home')}
          className="mt-4 w-full text-center text-xs text-white/20 hover:text-white/40 transition"
        >
          Skip for now
        </button>
      </div>
    </div>
  );
}
