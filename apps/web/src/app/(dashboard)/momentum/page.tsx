'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { usePopup } from '@/contexts/PopupContext';

interface MissionItem {
  id: string;
  title: string;
  done: boolean;
  href: string;
}

interface EngagementData {
  dailyMissions: {
    date: string;
    items: MissionItem[];
    allDone: boolean;
    claimed: boolean;
    rewardXP: number;
  };
  sessionStarter: {
    title: string;
    href: string;
  };
  streak: {
    current: number;
    freezeTokens: number;
  };
  rewards: {
    totalXP: number;
    level: number;
    badges: number;
    nextLevelXP: number | null;
    progressToNext: number;
  };
  comeback: {
    show: boolean;
    daysAway: number;
    message: string;
  };
  sprints: Array<{
    id: string;
    name: string;
    activeMembers: number;
    maxParticipants: number;
    isFull: boolean;
    isMember: boolean;
    daysRemaining: number;
  }>;
  referral: {
    code: string;
    shareText: string;
    applied: boolean;
    converted: boolean;
    inviterId: string | null;
  };
  smartReminder: {
    quietHoursStart: number;
    quietHoursEnd: number;
    withinQuietHours: boolean;
    promptedToday: boolean;
    eligibleNow: boolean;
  };
}

interface SprintLeaderboardEntry {
  userId: string;
  displayName: string;
  checkIns: number;
}

export default function MomentumPage() {
  const { notify } = usePopup();
  const [data, setData] = useState<EngagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [creatingSprint, setCreatingSprint] = useState(false);
  const [referralInput, setReferralInput] = useState('');
  const [applyingReferral, setApplyingReferral] = useState(false);
  const [savingQuietHours, setSavingQuietHours] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState(22);
  const [quietHoursEnd, setQuietHoursEnd] = useState(7);
  const [activeSprintId, setActiveSprintId] = useState<string | null>(null);
  const [sprintLeaderboard, setSprintLeaderboard] = useState<SprintLeaderboardEntry[]>([]);
  const [loadingSprintLeaderboard, setLoadingSprintLeaderboard] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ data: EngagementData }>('/engagement/overview');
      setData(res.data);
      setQuietHoursStart(res.data.smartReminder.quietHoursStart);
      setQuietHoursEnd(res.data.smartReminder.quietHoursEnd);
    } catch {
      notify('Could not load momentum data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const completeCount = useMemo(() => data?.dailyMissions.items.filter((m) => m.done).length ?? 0, [data]);

  const claimDaily = useCallback(async () => {
    if (!data || claiming || !data.dailyMissions.allDone || data.dailyMissions.claimed) return;
    setClaiming(true);
    try {
      await api.post('/engagement/daily/claim');
      notify(`Daily reward claimed: +${data.dailyMissions.rewardXP} XP`, 'success');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not claim daily reward.', 'error');
    } finally {
      setClaiming(false);
    }
  }, [data, claiming, notify, load]);

  const createSprint = useCallback(async () => {
    if (creatingSprint) return;
    setCreatingSprint(true);
    try {
      const today = new Date();
      const title = `Sprint: ${today.toLocaleDateString()} Focus Group`;
      const res = await api.post<{ data: { room: { id: string } } }>('/engagement/sprints/create', {
        name: title,
        description: '7-day accountability sprint room',
        maxParticipants: 12,
      });

      notify('Sprint room created.', 'success');
      await load();

      const roomId = res?.data?.room?.id;
      if (roomId) {
        window.location.href = `/study-rooms/${roomId}`;
      }
    } catch {
      notify('Could not create sprint room.', 'error');
    } finally {
      setCreatingSprint(false);
    }
  }, [creatingSprint, notify, load]);

  const copyReferral = useCallback(async () => {
    if (!data) return;
    const text = `${data.referral.shareText}\nCode: ${data.referral.code}`;
    try {
      await navigator.clipboard.writeText(text);
      notify('Referral text copied.', 'success');
    } catch {
      notify('Could not copy referral text.', 'error');
    }
  }, [data, notify]);

  const applyReferral = useCallback(async () => {
    if (!referralInput.trim() || applyingReferral) return;
    setApplyingReferral(true);
    try {
      await api.post('/engagement/referrals/apply', { code: referralInput.trim() });
      notify('Referral code applied successfully.', 'success');
      setReferralInput('');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not apply referral code.', 'error');
    } finally {
      setApplyingReferral(false);
    }
  }, [referralInput, applyingReferral, notify, load]);

  const saveQuietHours = useCallback(async () => {
    if (savingQuietHours) return;
    setSavingQuietHours(true);
    try {
      await api.put('/engagement/notification-preferences', {
        quietHoursStart,
        quietHoursEnd,
      });
      notify('Reminder schedule updated.', 'success');
      await load();
    } catch {
      notify('Could not update reminder schedule.', 'error');
    } finally {
      setSavingQuietHours(false);
    }
  }, [savingQuietHours, quietHoursStart, quietHoursEnd, notify, load]);

  const loadSprintLeaderboard = useCallback(async (roomId: string) => {
    setLoadingSprintLeaderboard(true);
    try {
      const res = await api.get<{ data: { leaderboard: SprintLeaderboardEntry[] } }>(`/engagement/sprints/${roomId}/leaderboard`);
      setSprintLeaderboard(res.data.leaderboard ?? []);
      setActiveSprintId(roomId);
    } catch {
      notify('Could not load sprint leaderboard.', 'error');
    } finally {
      setLoadingSprintLeaderboard(false);
    }
  }, [notify]);

  const checkInSprint = useCallback(async () => {
    if (!activeSprintId || checkingIn) return;
    setCheckingIn(true);
    try {
      await api.post(`/engagement/sprints/${activeSprintId}/check-in`);
      notify('Sprint check-in completed.', 'success');
      await loadSprintLeaderboard(activeSprintId);
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not check in to sprint.', 'error');
    } finally {
      setCheckingIn(false);
    }
  }, [activeSprintId, checkingIn, notify, loadSprintLeaderboard, load]);

  if (loading) {
    return <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 14 }}>Loading momentum...</div>;
  }

  if (!data) {
    return <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 14 }}>Momentum data unavailable.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 6 }}>Momentum Center</h1>
        <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13 }}>
          High-retention actions without cluttering your home dashboard.
        </p>
      </div>

      <div style={{ borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>Session Starter</h2>
            <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>{data.sessionStarter.title}</p>
          </div>
          <Link href={data.sessionStarter.href} style={{ borderRadius: 10, padding: '9px 12px', fontSize: 12, fontWeight: 700, color: '#000', textDecoration: 'none', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)' }}>
            Start Now
          </Link>
        </div>
      </div>

      {data.comeback.show && (
        <div style={{ borderRadius: 16, border: '1px solid rgba(251,191,36,0.35)', background: 'rgba(251,191,36,0.08)', padding: 14 }}>
          <h2 style={{ color: '#fbbf24', fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Comeback Prompt</h2>
          <p style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13 }}>{data.comeback.message}</p>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 12 }}>
        <section style={{ borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 14 }}>
          <h2 style={{ color: '#fff', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Daily Missions</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {data.dailyMissions.items.map((m) => (
              <Link
                key={m.id}
                href={m.href}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  textDecoration: 'none',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.08)',
                  background: m.done ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.02)',
                  color: '#fff',
                  padding: '8px 10px',
                  fontSize: 12,
                }}
              >
                <span>{m.title}</span>
                <span style={{ color: m.done ? '#22c55e' : 'rgba(255,255,255,0.45)', fontWeight: 700 }}>{m.done ? 'Done' : 'Go'}</span>
              </Link>
            ))}
          </div>

          <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>{completeCount}/3 complete</span>
            <button
              type="button"
              onClick={() => void claimDaily()}
              disabled={!data.dailyMissions.allDone || data.dailyMissions.claimed || claiming}
              style={{
                border: 'none',
                borderRadius: 10,
                padding: '8px 10px',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                color: '#000',
                opacity: !data.dailyMissions.allDone || data.dailyMissions.claimed || claiming ? 0.45 : 1,
                background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)',
              }}
            >
              {data.dailyMissions.claimed ? 'Claimed' : claiming ? 'Claiming...' : `Claim +${data.dailyMissions.rewardXP} XP`}
            </button>
          </div>
        </section>

        <section style={{ borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 14 }}>
          <h2 style={{ color: '#fff', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Rewards and Streak</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, marginBottom: 10 }}>
            <div style={{ borderRadius: 10, background: 'rgba(255,255,255,0.04)', padding: 10 }}>
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Total XP</p>
              <p style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{data.rewards.totalXP}</p>
            </div>
            <div style={{ borderRadius: 10, background: 'rgba(255,255,255,0.04)', padding: 10 }}>
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Level</p>
              <p style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{data.rewards.level}</p>
            </div>
            <div style={{ borderRadius: 10, background: 'rgba(255,255,255,0.04)', padding: 10 }}>
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Badges</p>
              <p style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{data.rewards.badges}</p>
            </div>
            <div style={{ borderRadius: 10, background: 'rgba(255,255,255,0.04)', padding: 10 }}>
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Streak Freeze</p>
              <p style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{data.streak.freezeTokens}</p>
            </div>
          </div>

          <div style={{ marginTop: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255,255,255,0.5)', fontSize: 11, marginBottom: 5 }}>
              <span>Progress to next level</span>
              <span>{data.rewards.nextLevelXP ? `${data.rewards.progressToNext}%` : 'MAX'}</span>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
              <div style={{ width: `${data.rewards.progressToNext}%`, height: '100%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)' }} />
            </div>
          </div>
        </section>

        <section style={{ borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 14 }}>
          <h2 style={{ color: '#fff', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Accountability Sprints</h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 176, overflowY: 'auto', marginBottom: 10 }}>
            {data.sprints.length === 0 ? (
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>No active sprint groups yet.</p>
            ) : (
              data.sprints.map((s) => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.07)', background: 'rgba(255,255,255,0.02)', padding: '8px 10px' }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ color: '#fff', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</p>
                    <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>{s.activeMembers}/{s.maxParticipants} members • {s.daysRemaining}d left</p>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => void loadSprintLeaderboard(s.id)}
                      style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '6px 8px', color: '#fff', background: 'rgba(255,255,255,0.03)', fontSize: 11, cursor: 'pointer' }}
                    >
                      Board
                    </button>
                    <Link href={`/study-rooms/${s.id}`} style={{ textDecoration: 'none', color: '#000', fontSize: 11, fontWeight: 700, borderRadius: 8, background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', padding: '6px 8px', opacity: s.isFull ? 0.45 : 1, pointerEvents: s.isFull ? 'none' : 'auto' }}>
                      {s.isFull ? 'Full' : s.isMember ? 'Open' : 'Join'}
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>

          {activeSprintId && (
            <div style={{ borderRadius: 10, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.02)', padding: 10, marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <p style={{ color: '#fff', fontSize: 12, fontWeight: 700 }}>Sprint Leaderboard</p>
                <button
                  type="button"
                  onClick={() => void checkInSprint()}
                  disabled={checkingIn}
                  style={{ border: 'none', borderRadius: 8, padding: '6px 8px', color: '#000', fontSize: 11, fontWeight: 700, cursor: 'pointer', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', opacity: checkingIn ? 0.6 : 1 }}
                >
                  {checkingIn ? 'Checking...' : 'Check In'}
                </button>
              </div>
              {loadingSprintLeaderboard ? (
                <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Loading leaderboard...</p>
              ) : sprintLeaderboard.length === 0 ? (
                <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>No entries yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {sprintLeaderboard.slice(0, 5).map((entry, idx) => (
                    <div key={entry.userId} style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 11 }}>
                      <span>{idx + 1}. {entry.displayName}</span>
                      <span style={{ color: 'rgba(255,255,255,0.65)' }}>{entry.checkIns} days</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void createSprint()}
            disabled={creatingSprint}
            style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '8px 10px', color: '#fff', background: 'rgba(255,255,255,0.02)', fontSize: 12, cursor: 'pointer', width: '100%' }}
          >
            {creatingSprint ? 'Creating...' : 'Create New Sprint Room'}
          </button>
        </section>

        <section style={{ borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 14 }}>
          <h2 style={{ color: '#fff', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Referral Loop</h2>
          <div style={{ borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', padding: 10, marginBottom: 8 }}>
            <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Your invite code</p>
            <p style={{ color: '#fff', fontSize: 16, letterSpacing: '0.08em', fontWeight: 700 }}>{data.referral.code}</p>
          </div>
          <button
            type="button"
            onClick={() => void copyReferral()}
            style={{ width: '100%', border: 'none', borderRadius: 10, padding: '8px 10px', color: '#000', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)' }}
          >
            Copy Invite Text
          </button>

          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
            <input
              value={referralInput}
              onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
              placeholder="Enter referral code"
              style={{ width: '100%', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)', color: '#fff', fontSize: 12, padding: '8px 10px', outline: 'none' }}
            />
            <button
              type="button"
              onClick={() => void applyReferral()}
              disabled={applyingReferral || !referralInput.trim() || data.referral.applied}
              style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '8px 10px', color: '#fff', background: 'rgba(255,255,255,0.02)', fontSize: 12, cursor: 'pointer', opacity: applyingReferral || !referralInput.trim() || data.referral.applied ? 0.5 : 1 }}
            >
              {data.referral.applied ? 'Applied' : applyingReferral ? '...' : 'Apply'}
            </button>
          </div>

          <p style={{ marginTop: 8, color: data.referral.converted ? '#22c55e' : 'rgba(255,255,255,0.45)', fontSize: 11 }}>
            {data.referral.converted
              ? 'Referral conversion complete. Rewards granted.'
              : data.referral.applied
                ? 'Referral applied. Complete your first lesson to unlock rewards.'
                : 'Apply a referral and complete your first lesson to unlock rewards.'}
          </p>
        </section>

        <section style={{ borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 14 }}>
          <h2 style={{ color: '#fff', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Smart Reminder Schedule</h2>

          <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, marginBottom: 8 }}>
            Set quiet hours to avoid comeback prompts when users are likely offline.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, marginBottom: 8 }}>
            <label style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11 }}>
              Quiet Start (UTC)
              <input
                type="number"
                min={0}
                max={23}
                value={quietHoursStart}
                onChange={(e) => setQuietHoursStart(Math.max(0, Math.min(23, Number(e.target.value) || 0)))}
                style={{ width: '100%', marginTop: 5, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)', color: '#fff', fontSize: 12, padding: '7px 9px', outline: 'none' }}
              />
            </label>
            <label style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11 }}>
              Quiet End (UTC)
              <input
                type="number"
                min={0}
                max={23}
                value={quietHoursEnd}
                onChange={(e) => setQuietHoursEnd(Math.max(0, Math.min(23, Number(e.target.value) || 0)))}
                style={{ width: '100%', marginTop: 5, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)', color: '#fff', fontSize: 12, padding: '7px 9px', outline: 'none' }}
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => void saveQuietHours()}
            disabled={savingQuietHours}
            style={{ width: '100%', border: 'none', borderRadius: 10, padding: '8px 10px', color: '#000', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', opacity: savingQuietHours ? 0.6 : 1 }}
          >
            {savingQuietHours ? 'Saving...' : 'Save Reminder Schedule'}
          </button>

          <p style={{ marginTop: 8, color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>
            {data.smartReminder.withinQuietHours
              ? 'Currently within quiet hours. Comeback prompts are paused.'
              : data.smartReminder.eligibleNow
                ? 'Comeback prompt is eligible now based on behavior and schedule.'
                : 'Comeback prompt will trigger when inactivity and schedule conditions match.'}
          </p>
        </section>
      </div>

      {/* Features Hub */}
      <div style={{ marginTop: 24 }}>
        <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 700, marginBottom: 14 }}>🌟 Features Hub</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
          <Link href="/leaderboard" style={{ textDecoration: 'none', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(251,146,60,0.1)', padding: 14, cursor: 'pointer', transition: 'all 0.2s' }}>
            <h3 style={{ color: '#fb923c', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>🏆 Leaderboard</h3>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>View global XP rankings</p>
          </Link>

          <Link href="/cosmetics" style={{ textDecoration: 'none', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(168,85,247,0.1)', padding: 14, cursor: 'pointer' }}>
            <h3 style={{ color: '#d8b4fe', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>✨ Cosmetics Shop</h3>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>Unlock profile badges & banners</p>
          </Link>

          <Link href="/weekly-challenges" style={{ textDecoration: 'none', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(234,179,8,0.1)', padding: 14, cursor: 'pointer' }}>
            <h3 style={{ color: '#fcd34d', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>⚡ Weekly Challenges</h3>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>Earn bonus XP weekly</p>
          </Link>

          <Link href="/referral-tracking" style={{ textDecoration: 'none', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(34,197,94,0.1)', padding: 14, cursor: 'pointer' }}>
            <h3 style={{ color: '#86efac', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>🎯 Referral Tracking</h3>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>Track conversions & earnings</p>
          </Link>
        </div>
      </div>
    </div>
  );
}
