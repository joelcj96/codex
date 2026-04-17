'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePopup } from '@/contexts/PopupContext';

interface Challenge {
  id: string;
  title: string;
  description: string;
  goal: number;
  progress: number;
  completed: boolean;
  rewardXP: number;
}

const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export default function WeeklyChallengesPage() {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const { notify } = usePopup();

  useEffect( () => {
    fetchChallenges();
  }, []);

  async function fetchChallenges() {
    try {
      setLoading(true);
      const res = await fetch(`${base}/engagement/challenges/weekly`, {
        credentials: 'include',
      });
      const data = await res.json();
      setChallenges(data.data.challenges);
    } catch (err) {
      notify('Failed to load challenges', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function completeChallenge(challengeId: string) {
    try {
      setCompleting(true);
      const res = await fetch(`${base}/engagement/challenges/weekly/complete`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId }),
      });

      if (!res.ok) {
        const err = await res.json();
        notify(err.error || 'Failed to complete challenge', 'error');
        return;
      }

      const data = await res.json();
      notify(`Challenge completed! +${data.data.xpAwarded} XP`, 'success');
      fetchChallenges();
    } catch (err) {
      notify('Failed to complete challenge', 'error');
    } finally {
      setCompleting(false);
    }
  }

  const completedCount = challenges.filter((c) => c.completed).length;
  const totalRewardXP = challenges.filter((c) => c.completed).reduce((sum, c) => sum + c.rewardXP, 0);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-slate-800 to-slate-900 p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-yellow-400 to-orange-400 bg-clip-text text-transparent mb-2">
            ⚡ Weekly Challenges
          </h1>
          <p className="text-slate-400">Complete tasks this week to earn bonus XP</p>
        </div>

        {/* Progress Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          <div className="backdrop-blur-xl bg-white/5 rounded-xl border border-white/10 p-6">
            <div className="text-slate-400 text-sm mb-1">Challenges Completed</div>
            <div className="text-4xl font-bold text-yellow-400">
              {completedCount}/{challenges.length}
            </div>
          </div>
          <div className="backdrop-blur-xl bg-white/5 rounded-xl border border-white/10 p-6">
            <div className="text-slate-400 text-sm mb-1">Bonus XP Earned</div>
            <div className="text-4xl font-bold text-amber-300">{totalRewardXP}</div>
          </div>
        </div>

        {/* Challenges List */}
        <div className="space-y-4">
          {loading ? (
            <div className="text-center text-slate-400 py-12">Loading challenges...</div>
          ) : challenges.length === 0 ? (
            <div className="text-center text-slate-400 py-12">No challenges available</div>
          ) : (
            challenges.map((challenge) => (
              <ChallengeCard
                key={challenge.id}
                challenge={challenge}
                onComplete={() => completeChallenge(challenge.id)}
                completing={completing}
              />
            ))
          )}
        </div>

        {/* Tip Box */}
        <div className="mt-8 backdrop-blur-xl bg-purple-500/10 rounded-xl border border-purple-400/20 p-6">
          <h3 className="text-lg font-semibold text-purple-300 mb-2">🎯 Challenge Tips</h3>
          <ul className="text-purple-200/80 space-y-2 text-sm">
            <li>✓ Challenges reset every Monday (UTC)</li>
            <li>✓ Complete all challenges for maximum weekly bonus</li>
            <li>✓ Progress counts automatically from your activities</li>
            <li>✓ Claim rewards here when targets are met</li>
          </ul>
        </div>

        {/* Back Link */}
        <div className="mt-8 text-center">
          <Link
            href="/momentum"
            className="inline-flex items-center gap-2 px-6 py-2 rounded-lg bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-900 font-semibold hover:shadow-lg hover:shadow-cyan-500/50 transition-all"
          >
            ← Back to Momentum
          </Link>
        </div>
      </div>
    </div>
  );
}

interface ChallengeCardProps {
  challenge: Challenge;
  onComplete: () => void;
  completing: boolean;
}

function ChallengeCard({ challenge, onComplete, completing }: ChallengeCardProps) {
  const progressPercent = Math.min(100, (challenge.progress / challenge.goal) * 100);
  const isReady = challenge.progress >= challenge.goal && !challenge.completed;

  return (
    <div className={`backdrop-blur-xl rounded-xl border p-6 transition-all ${
      challenge.completed
        ? 'bg-green-500/10 border-green-400/20'
        : 'bg-white/5 border-white/10 hover:border-white/20'
    }`}>
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex-1">
          <h3 className="text-lg font-bold text-slate-200 mb-1">{challenge.title}</h3>
          <p className="text-slate-400 text-sm mb-4">{challenge.description}</p>

          {/* Progress Bar */}
          <div className="mb-3">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs text-slate-400">Progress</span>
              <span className="text-xs font-semibold text-slate-300">
                {challenge.progress} / {challenge.goal}
              </span>
            </div>
            <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  challenge.completed
                    ? 'bg-green-500'
                    : isReady
                    ? 'bg-yellow-400'
                    : 'bg-gradient-to-r from-cyan-400 to-blue-500'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Status */}
          <div className="flex gap-2">
            {challenge.completed && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-green-500/20 text-green-300 text-xs font-semibold">
                ✓ Completed
              </span>
            )}
            {isReady && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-yellow-500/20 text-yellow-300 text-xs font-semibold">
                ✨ Ready to claim
              </span>
            )}
            {!challenge.completed && challenge.progress < challenge.goal && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-500/20 text-blue-300 text-xs font-semibold">
                {challenge.goal - challenge.progress} more to go
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center gap-3">
          <div className="text-right">
            <div className="text-2xl font-bold text-amber-300">+{challenge.rewardXP}</div>
            <div className="text-xs text-slate-400">XP</div>
          </div>

          {!challenge.completed && (
            <button
              onClick={onComplete}
              disabled={!isReady || completing}
              className={`px-6 py-2 rounded-lg font-semibold transition-all whitespace-nowrap ${
                isReady
                  ? 'bg-gradient-to-r from-yellow-500 to-orange-500 text-white hover:shadow-lg hover:shadow-yellow-500/50'
                  : 'bg-white/5 text-slate-400 cursor-not-allowed'
              }`}
            >
              {completing ? 'Claiming...' : 'Claim'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
