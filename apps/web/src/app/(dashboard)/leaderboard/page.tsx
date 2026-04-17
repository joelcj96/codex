'use client';

/**
 * Leaderboard Page — /leaderboard
 * Shows the weekly XP leaderboard from Redis sorted set.
 */

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import api from '@/lib/api';

interface LeaderboardEntry {
  rank: number;
  userId: string;
  weeklyXP: number;
}

const RANK_COLORS = ['#f59e0b', '#9ca3af', '#cd7c2f'];
const RANK_ICONS = ['🥇', '🥈', '🥉'];

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<any>('/leaderboard/weekly?limit=50')
      .then((res) => setEntries(res?.data?.leaderboard ?? res?.leaderboard ?? []))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8">
        <h1 className="font-display text-2xl font-bold text-white md:text-3xl" style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
          🏆 Weekly Leaderboard
        </h1>
        <p className="mt-1 text-sm text-white/40">Top learners by XP earned this week</p>
      </div>

      {loading ? (
        <LoadingSkeleton variant="card" count={5} />
      ) : entries.length === 0 ? (
        <GlassCard className="p-8 text-center">
          <p className="text-white/40">No entries yet. Complete lessons to earn XP and appear here!</p>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {entries.map((entry, i) => (
            <motion.div
              key={entry.userId}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04 }}
              className="flex items-center gap-4 rounded-2xl px-5 py-4"
              style={{
                background: i < 3 ? `rgba(${i === 0 ? '245,158,11' : i === 1 ? '156,163,175' : '205,124,47'},0.08)` : 'rgba(255,255,255,0.03)',
                border: `1px solid ${i < 3 ? RANK_COLORS[i] + '30' : 'rgba(255,255,255,0.07)'}`,
              }}
            >
              <div className="w-8 text-center text-lg">
                {i < 3 ? RANK_ICONS[i] : <span className="text-sm text-white/30">#{entry.rank}</span>}
              </div>
              <div
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold text-dark-900"
                style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
              >
                {entry.userId.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-white">{entry.userId.slice(0, 8)}…</p>
                <p className="text-xs text-white/40">Learner</p>
              </div>
              <div className="text-right">
                <p
                  className="font-display text-lg font-bold"
                  style={{ color: i < 3 ? RANK_COLORS[i] : '#00f5ff' }}
                >
                  {entry.weeklyXP.toLocaleString()}
                </p>
                <p className="text-xs text-white/30">XP this week</p>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
