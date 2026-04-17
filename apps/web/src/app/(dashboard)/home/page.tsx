'use client';

/**
 * Home Dashboard Page — `/home`
 *
 * The learner's personalized hub showing:
 * - AI-powered course recommendations (from GET /api/v1/ai/recommendations)
 * - Social activity feed (from GET /api/v1/feed)
 * - Real-time notification panel (Socket.IO push)
 * - Quick stats: XP, streak, level
 *
 * Design: futuristic dark UI with glassmorphism cards, neon accents,
 * animated 3D course recommendation cards, and live notification badge.
 *
 * Requirements: 8.3, 8.4, 8.5, 8.6, 9.1, 9.2, 9.4, 9.5
 */

import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { getSocket } from '@/lib/socket';
import { getAccessToken } from '@/lib/api';
import api from '@/lib/api';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { usePopup } from '@/contexts/PopupContext';

// ─── Types ────────────────────────────────────────────────────────────────────

interface RecommendedCourse {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  tags: string[];
  language: string;
}

interface FeedPost {
  id: string;
  content: string;
  imageUrl: string | null;
  createdAt: string;
  author: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
  _count?: { comments: number; reactions: number };
}

interface Notification {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

interface UserProfile {
  totalXP: number;
  level: number;
  streak: number;
  completionPercent: number;
}

interface SuggestedConnection {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  score: number;
}

// ─── Difficulty badge colors ──────────────────────────────────────────────────

const DIFFICULTY_COLORS: Record<string, string> = {
  BEGINNER: '#10b981',
  INTERMEDIATE: '#f59e0b',
  ADVANCED: '#ef4444',
};

// ─── Page component ───────────────────────────────────────────────────────────

export default function HomePage() {
  const { user, isAuthenticated } = useAuth();
  const userRole = (user?.role ?? '').toUpperCase();
  const showRecommendations = userRole === 'LEARNER' || userRole === 'ADMIN';
  const { confirm, notify } = usePopup();

  // Data state
  const [recommendations, setRecommendations] = useState<RecommendedCourse[]>([]);
  const [feed, setFeed] = useState<FeedPost[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [newPostContent, setNewPostContent] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestedConnection[]>([]);

  // Loading / UI state
  const [loadingRecs, setLoadingRecs] = useState(showRecommendations);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingSuggestions, setLoadingSuggestions] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);
  const [postingFeed, setPostingFeed] = useState(false);
  const [followingUserId, setFollowingUserId] = useState<string | null>(null);

  // ── Fetch data on mount ──────────────────────────────────────────────────

  useEffect(() => {
    if (!isAuthenticated || !user) return;

    // Fetch AI recommendations only for LEARNER/ADMIN
    if (showRecommendations) {
      api
        .get<any>('/ai/recommendations')
        .then((res) => setRecommendations(res?.data?.recommendations ?? []))
        .catch(() => setRecommendations([]))
        .finally(() => setLoadingRecs(false));
    }

    // Fetch social feed
    api
      .get<{ data: { posts: FeedPost[] } }>('/feed')
      .then((res) => setFeed(res.data.posts ?? []))
      .catch(() => setFeed([]))
      .finally(() => setLoadingFeed(false));

    // Fetch notifications
    api
      .get<{ data: { notifications: Notification[] } }>('/notifications')
      .then((res) => setNotifications(res.data.notifications ?? []))
      .catch(() => setNotifications([]));

    // Fetch user profile for stats
    api
      .get<any>(`/users/${user.sub}/profile`)
      .then((res) => setProfile(res?.data?.profile ?? res?.data ?? null))
      .catch(() => setProfile(null));

    api
      .get<{ data: { suggestions: SuggestedConnection[] } }>('/users/suggestions')
      .then((res) => setSuggestions(res.data.suggestions ?? []))
      .catch(() => setSuggestions([]))
      .finally(() => setLoadingSuggestions(false));
  }, [isAuthenticated, user, showRecommendations]);

  // ── Socket.IO — real-time notifications ──────────────────────────────────

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;

    const socket = getSocket(token);

    // Listen for new notifications pushed by the server (Req 9.5)
    const handleNewNotification = (data: { notification: Notification }) => {
      setNotifications((prev) => [data.notification, ...prev]);
    };

    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, []);

  // ── Post creation ─────────────────────────────────────────────────────────

  const handleCreatePost = useCallback(async () => {
    if (!newPostContent.trim() || postingFeed) return;
    setPostingFeed(true);
    try {
      const res = await api.post<{ data: { post: FeedPost } }>('/posts', {
        content: newPostContent.trim(),
      });
      setFeed((prev) => [res.data.post, ...prev]);
      setNewPostContent('');
      notify('Post published.', 'success');
    } catch {
      notify('Something went wrong while posting. Please try again.', 'error');
    } finally {
      setPostingFeed(false);
    }
  }, [newPostContent, postingFeed, notify]);

  const handleDeletePost = useCallback(async (postId: string) => {
    const accepted = await confirm({
      title: 'Delete post',
      message: 'Are you sure you want to delete this post? This action cannot be undone.',
      confirmText: 'Delete',
      cancelText: 'Keep',
    });

    if (!accepted) return;

    try {
      await api.del(`/posts/${postId}`);
      setFeed((prev) => prev.filter((p) => p.id !== postId));
      notify('Post deleted.', 'success');
    } catch {
      notify('Could not delete post. Please try again.', 'error');
    }
  }, [confirm, notify]);

  const handleFollowSuggestion = useCallback(async (targetUserId: string) => {
    if (followingUserId) return;

    setFollowingUserId(targetUserId);
    try {
      await api.post(`/users/${targetUserId}/follow`);
      setSuggestions((prev) => prev.filter((suggestion) => suggestion.id !== targetUserId));
      notify('Connection added to your feed.', 'success');
    } catch {
      notify('Could not follow this learner right now.', 'error');
    } finally {
      setFollowingUserId(null);
    }
  }, [followingUserId, notify]);

  // ── Mark notification as read ─────────────────────────────────────────────

  const markRead = useCallback(async (id: string) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
    } catch {
      // ignore
    }
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="relative min-h-screen">
      {/* ── Header row ──────────────────────────────────────────────────── */}
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1
            className="font-display text-2xl font-bold text-white md:text-3xl"
            style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}
          >
            Welcome back{user?.email ? `, ${user.email.split('@')[0]}` : ''} 👋
          </h1>
          <p className="mt-1 text-sm text-white/40">
            Your personalized learning dashboard
          </p>
        </div>

        {/* Notification bell */}
        <button
          type="button"
          onClick={() => setShowNotifications((v) => !v)}
          className="relative rounded-xl p-2.5 transition hover:bg-white/5"
          aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        >
          <span className="text-xl">🔔</span>
          {unreadCount > 0 && (
            <span
              className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-dark-900"
              style={{ background: '#00f5ff' }}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* ── Notification panel (slide-down) ─────────────────────────────── */}
      <AnimatePresence>
        {showNotifications && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute right-0 top-16 z-50 w-80 rounded-2xl p-4 shadow-2xl"
            style={{
              background: 'rgba(10, 10, 26, 0.95)',
              border: '1px solid rgba(0,245,255,0.15)',
              backdropFilter: 'blur(20px)',
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Notifications</span>
              <button
                type="button"
                onClick={async () => {
                  await api.patch('/notifications/read-all').catch(() => {});
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                }}
                className="text-xs text-white/40 hover:text-white"
              >
                Mark all read
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {notifications.length === 0 ? (
                <p className="py-4 text-center text-xs text-white/30">No notifications yet</p>
              ) : (
                notifications.slice(0, 10).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => markRead(n.id)}
                    className={`w-full rounded-xl p-3 text-left transition hover:bg-white/5 ${
                      n.read ? 'opacity-50' : ''
                    }`}
                    style={{ border: '1px solid rgba(255,255,255,0.05)' }}
                  >
                    <div className="flex items-start gap-2">
                      <span className="text-base">
                        {n.type === 'LEVEL_UP' ? '⬆️' :
                         n.type === 'BADGE_AWARD' ? '🏆' :
                         n.type === 'NEW_FOLLOWER' ? '👤' :
                         n.type === 'AI_RECOMMENDATION' ? '🤖' : '🔔'}
                      </span>
                      <div>
                        <p className="text-xs font-medium text-white">{n.type.replace(/_/g, ' ')}</p>
                        <p className="text-xs text-white/40">
                          {new Date(n.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      {!n.read && (
                        <span
                          className="ml-auto h-2 w-2 flex-shrink-0 rounded-full"
                          style={{ background: '#00f5ff' }}
                        />
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Stats row ───────────────────────────────────────────────────── */}
      {profile && (
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Total XP', value: profile.totalXP.toLocaleString(), icon: '⚡' },
            { label: 'Level', value: profile.level, icon: '🎯' },
            { label: 'Streak', value: `${profile.streak}d`, icon: '🔥' },
            { label: 'Progress', value: `${profile.completionPercent}%`, icon: '📊' },
          ].map((stat) => (
            <GlassCard key={stat.label} className="p-4 text-center">
              <div className="mb-1 text-2xl">{stat.icon}</div>
              <div
                className="font-display text-xl font-bold"
                style={{
                  background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                }}
              >
                {stat.value}
              </div>
              <div className="text-xs text-white/40">{stat.label}</div>
            </GlassCard>
          ))}
        </div>
      )}

      <div className="mb-8">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              👥 Suggested connections
            </h2>
            <p className="text-sm text-white/40">
              Follow people to unlock a useful feed and start private messages from their profile.
            </p>
          </div>
          <Link href="/community" className="text-sm text-[#00f5ff] transition hover:opacity-80">
            Browse community channels
          </Link>
        </div>

        {loadingSuggestions ? (
          <div className="grid gap-4 md:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <LoadingSkeleton key={item} className="h-32 rounded-2xl" />
            ))}
          </div>
        ) : suggestions.length === 0 ? (
          <GlassCard className="p-5 text-sm text-white/40">
            Your suggested connections list is clear for now. Use Community, Profiles, and Messages to keep networking.
          </GlassCard>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {suggestions.slice(0, 6).map((suggestion) => (
              <GlassCard key={suggestion.id} className="p-5">
                <div className="mb-4 flex items-start gap-3">
                  {suggestion.avatarUrl ? (
                    <img
                      src={suggestion.avatarUrl}
                      alt={suggestion.displayName}
                      className="h-11 w-11 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold text-dark-900"
                      style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
                    >
                      {suggestion.displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/profile/${suggestion.id}`}
                      className="block truncate text-sm font-semibold text-white transition hover:text-[#00f5ff]"
                    >
                      {suggestion.displayName}
                    </Link>
                    <p className="text-xs text-white/35">
                      Match score: {suggestion.score}
                    </p>
                  </div>
                </div>
                <p className="mb-4 min-h-[40px] text-xs leading-5 text-white/45 line-clamp-3">
                  {suggestion.bio || 'Learner building practical career skills on Codex.'}
                </p>
                <div className="flex gap-2">
                  <Link
                    href={`/profile/${suggestion.id}`}
                    className="flex-1 rounded-xl border border-white/10 px-3 py-2 text-center text-xs font-medium text-white/70 transition hover:bg-white/5"
                  >
                    View profile
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleFollowSuggestion(suggestion.id)}
                    disabled={followingUserId === suggestion.id}
                    className="rounded-xl px-3 py-2 text-xs font-semibold text-dark-900 transition hover:opacity-90 disabled:opacity-50"
                    style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
                  >
                    {followingUserId === suggestion.id ? '...' : 'Follow'}
                  </button>
                </div>
              </GlassCard>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        {/* ── AI Recommendations (2/3 width) ──────────────────────────── */}
        {showRecommendations && (
          <div className="lg:col-span-2">
            <h2 className="mb-4 font-display text-lg font-semibold text-white">
              🤖 Recommended for you
            </h2>

            {loadingRecs ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {[1, 2, 3, 4].map((i) => (
                  <LoadingSkeleton key={i} className="h-36 rounded-2xl" />
                ))}
              </div>
            ) : recommendations.length === 0 ? (
              <GlassCard className="p-8 text-center">
                <p className="text-white/40">
                  Complete a few lessons to get personalized recommendations.
                </p>
                <Link
                  href="/courses"
                  className="mt-4 inline-block rounded-xl px-6 py-2 text-sm font-medium text-dark-900 transition hover:opacity-90"
                  style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
                >
                  Browse Courses
                </Link>
              </GlassCard>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {recommendations.map((course, i) => (
                  <motion.div
                    key={course.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <Link href={`/courses/${course.id}`}>
                      <GlassCard
                        className="group h-full cursor-pointer p-5 transition-all duration-300 hover:-translate-y-1"
                        glowColor="cyan"
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <h3 className="font-display text-sm font-semibold text-white line-clamp-2">
                            {course.title}
                          </h3>
                          <span
                            className="flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              background: `${DIFFICULTY_COLORS[course.difficulty] ?? '#8b5cf6'}20`,
                              color: DIFFICULTY_COLORS[course.difficulty] ?? '#8b5cf6',
                              border: `1px solid ${DIFFICULTY_COLORS[course.difficulty] ?? '#8b5cf6'}40`,
                            }}
                          >
                            {course.difficulty}
                          </span>
                        </div>
                        <p className="mb-3 text-xs text-white/40 line-clamp-2">
                          {course.description}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {course.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full px-2 py-0.5 text-[10px] text-white/40"
                              style={{ background: 'rgba(255,255,255,0.05)' }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </GlassCard>
                    </Link>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Social Feed (1/3 width) ──────────────────────────────────── */}
        <div>
          <h2 className="mb-4 font-display text-lg font-semibold text-white">
            🌐 Activity Feed
          </h2>

          {/* Post composer */}
          <GlassCard className="mb-4 p-4">
            <textarea
              value={newPostContent}
              onChange={(e) => setNewPostContent(e.target.value)}
              placeholder="Share your learning progress…"
              rows={2}
              className="w-full resize-none bg-transparent text-sm text-white placeholder-white/30 outline-none"
              aria-label="New post content"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={handleCreatePost}
                disabled={!newPostContent.trim() || postingFeed}
                className="rounded-lg px-4 py-1.5 text-xs font-medium text-dark-900 transition hover:opacity-90 disabled:opacity-40"
                style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
              >
                {postingFeed ? 'Posting…' : 'Post'}
              </button>
            </div>
          </GlassCard>

          {/* Feed posts */}
          {loadingFeed ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <LoadingSkeleton key={i} className="h-24 rounded-2xl" />
              ))}
            </div>
          ) : feed.length === 0 ? (
            <GlassCard className="p-6 text-center">
              <p className="text-sm text-white/40">
                Follow other learners above to start filling your activity feed.
              </p>
            </GlassCard>
          ) : (
            <div className="space-y-3">
              <AnimatePresence initial={false}>
                {feed.slice(0, 10).map((post) => (
                  <motion.div
                    key={post.id}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                  >
                    <GlassCard className="p-4">
                      <div className="mb-2 flex items-center gap-2">
                        {/* Avatar */}
                        <Link
                          href={`/profile/${post.author.id}`}
                          className="flex min-w-0 items-center gap-2 transition hover:opacity-85"
                        >
                          <div
                            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-dark-900"
                            style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
                          >
                            {post.author.displayName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-white">
                              {post.author.displayName}
                            </p>
                            <p className="text-[10px] text-white/30">
                              {new Date(post.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </Link>
                        {(post.author.id === user?.sub || user?.role?.toUpperCase() === 'ADMIN') && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(post.id)}
                            className="ml-auto rounded-md px-2 py-1 text-[11px] text-white/45 transition hover:bg-white/10 hover:text-red-300"
                            aria-label="Delete post"
                            title="Delete post"
                          >
                            🗑
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-white/70 line-clamp-3">{post.content}</p>
                      {post._count && (
                        <div className="mt-2 flex gap-3 text-[10px] text-white/30">
                          <span>💬 {post._count.comments}</span>
                          <span>❤️ {post._count.reactions}</span>
                        </div>
                      )}
                    </GlassCard>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
