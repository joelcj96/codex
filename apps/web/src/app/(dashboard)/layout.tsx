'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import RealtimeNotificationBridge from '@/components/RealtimeNotificationBridge';
import api from '@/lib/api';
import { getAccessToken } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { buildLoginHref, getCurrentRelativeUrl, getDefaultAuthenticatedPath } from '@/lib/redirects';

const LEARNER_NAV = [
  { href: '/home', label: 'Home', icon: '🏠' },
  { href: '/courses', label: 'Courses', icon: '📚' },
  { href: '/pathways', label: 'Pathways', icon: '🗺️' },
  { href: '/community', label: 'Community', icon: '💬' },
  { href: '/messages', label: 'Messages', icon: '✉️' },
  { href: '/support', label: 'Support', icon: '🛟' },
  { href: '/momentum', label: 'Momentum', icon: '🎯' },
  { href: '/leaderboard', label: 'Leaderboard', icon: '🏆' },
  { href: '/jobs', label: 'Jobs', icon: '💼' },
  { href: '/profile', label: 'Profile', icon: '👤' },
];

const PRIVILEGED_NAV = [
  { href: '/employer/jobs', label: 'Jobs', icon: '💼' },
  { href: '/employer/talent', label: 'Find Talent', icon: '🔎' },
  { href: '/support', label: 'Support', icon: '🛟' },
  { href: '/profile', label: 'Profile', icon: '👤' },
];

// Bottom nav for learners
const LEARNER_BOTTOM_NAV = [
  { href: '/home', label: 'Home', icon: '🏠' },
  { href: '/courses', label: 'Courses', icon: '📚' },
  { href: '/community', label: 'Community', icon: '💬' },
  { href: '/support', label: 'Support', icon: '🛟' },
  { href: '/momentum', label: 'Momentum', icon: '🎯' },
  { href: '/messages', label: 'Messages', icon: '✉️' },
  { href: '/profile', label: 'Profile', icon: '👤' },
];

const PRIVILEGED_BOTTOM_NAV = [
  { href: '/employer/jobs', label: 'Jobs', icon: '💼' },
  { href: '/employer/talent', label: 'Talent', icon: '🔎' },
  { href: '/support', label: 'Support', icon: '🛟' },
  { href: '/profile', label: 'Profile', icon: '👤' },
];

const ADMIN_NAV = [
  { href: '/admin/dashboard', label: 'Dashboard', icon: '📊' },
  { href: '/admin/users', label: 'Users', icon: '👥' },
  { href: '/admin/payments', label: 'Payments', icon: '💳' },
  { href: '/admin/engagement', label: 'Engagement', icon: '⚡' },
  { href: '/admin/messages', label: 'Messages', icon: '✉️' },
  { href: '/admin/support', label: 'Support', icon: '🛟' },
  { href: '/admin/profile', label: 'Profile', icon: '👤' },
];

const ADMIN_BOTTOM_NAV = [
  { href: '/admin/dashboard', label: 'Dash', icon: '📊' },
  { href: '/admin/users', label: 'Users', icon: '👥' },
  { href: '/admin/messages', label: 'Msgs', icon: '✉️' },
  { href: '/admin/support', label: 'Support', icon: '🛟' },
  { href: '/admin/profile', label: 'Profile', icon: '👤' },
];

const PRIVILEGED_ROLES = new Set(['ADMIN', 'EMPLOYER', 'INSTRUCTOR']);
const LEARNER_ONLY_PREFIXES = ['/home', '/courses', '/pathways', '/community', '/momentum', '/leaderboard', '/jobs'];
const EMPLOYER_NAV = [
  { href: '/employer/jobs', label: 'Jobs', icon: '💼' },
  { href: '/employer/talent', label: 'Find Talent', icon: '🔎' },
  { href: '/support', label: 'Support', icon: '🛟' },
  { href: '/profile', label: 'Profile', icon: '👤' },
];

const INSTRUCTOR_NAV = [
  { href: '/instructor/courses', label: 'Courses', icon: '📚' },
  { href: '/instructor/analytics', label: 'Analytics', icon: '📊' },
  { href: '/support', label: 'Support', icon: '🛟' },
  { href: '/profile', label: 'Profile', icon: '👤' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [messagesUnread, setMessagesUnread] = useState(0);
  const [supportUnread, setSupportUnread] = useState(0);
  const userRole = (user?.role ?? '').toUpperCase();
  const isPrivileged = PRIVILEGED_ROLES.has(userRole);
  const isAdmin = userRole === 'ADMIN';
  let navItems = LEARNER_NAV;
  let bottomNavItems = LEARNER_BOTTOM_NAV;
  let homeHref = '/home';
  if (isAdmin) {
    navItems = ADMIN_NAV;
    bottomNavItems = ADMIN_BOTTOM_NAV;
    homeHref = '/admin/dashboard';
  } else if (userRole === 'INSTRUCTOR') {
    navItems = INSTRUCTOR_NAV;
    bottomNavItems = INSTRUCTOR_NAV;
    homeHref = '/instructor/courses';
  } else if (userRole === 'EMPLOYER') {
    navItems = EMPLOYER_NAV;
    bottomNavItems = EMPLOYER_NAV;
    homeHref = '/employer/jobs';
  }

  const markContextNotificationsRead = useCallback(async (context: 'dm' | 'support') => {
    const token = getAccessToken();
    if (!token) return;

    try {
      const res = await api.get<{
        data: {
          notifications: Array<{ id: string; type: string; payload?: Record<string, unknown> }>;
        };
      }>('/notifications?unreadOnly=true');

      const unread = res?.data?.notifications ?? [];
      const targetIds = unread
        .filter((n) => {
          if (n.type !== 'NEW_MESSAGE') return false;
          const nContext = typeof n.payload?.context === 'string' ? n.payload.context : 'dm';
          return nContext === context;
        })
        .map((n) => n.id);

      if (targetIds.length === 0) return;

      await Promise.all(targetIds.map((id) => api.patch(`/notifications/${id}/read`).catch(() => null)));
    } catch {
      // Non-fatal: local badges are still updated in UI.
    }
  }, []);

  const applyUnreadCounts = useCallback((notifications: Array<{ type: string; payload?: Record<string, unknown> }>) => {
    let nextMessages = 0;
    let nextSupport = 0;

    for (const n of notifications) {
      if (n.type !== 'NEW_MESSAGE') continue;
      const context = typeof n.payload?.context === 'string' ? n.payload.context : 'dm';
      if (context === 'support') {
        nextSupport += 1;
      } else {
        nextMessages += 1;
      }
    }

    setMessagesUnread(nextMessages);
    setSupportUnread(nextSupport);
  }, []);

  // Detect mobile on mount and on resize
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Close sidebar when route changes on mobile
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  // Close sidebar on Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSidebarOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace(buildLoginHref(getCurrentRelativeUrl()));
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated || !isPrivileged) return;
    if (isAdmin) {
      if (!pathname.startsWith('/admin')) {
        router.replace('/admin/dashboard');
      }
      return;
    }
    const isLearnerOnlyPath = LEARNER_ONLY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + '/'));
    if (isLearnerOnlyPath) {
      router.replace(getDefaultAuthenticatedPath(userRole));
    }
  }, [isAuthenticated, isPrivileged, isAdmin, pathname, router, userRole]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const token = getAccessToken();
    if (!token) return;

    api
      .get<{ data: { notifications: Array<{ type: string; payload?: Record<string, unknown> }> } }>('/notifications?unreadOnly=true')
      .then((res) => applyUnreadCounts(res?.data?.notifications ?? []))
      .catch(() => {
        setMessagesUnread(0);
        setSupportUnread(0);
      });
  }, [isAuthenticated, applyUnreadCounts]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;

    const socket = getSocket(token);

    const handleNotificationNew = (data: { notification?: { type: string; payload?: Record<string, unknown> } }) => {
      const notification = data?.notification;
      if (!notification || notification.type !== 'NEW_MESSAGE') return;

      const context = typeof notification.payload?.context === 'string'
        ? notification.payload.context
        : 'dm';

      if (context === 'support') {
        setSupportUnread((v) => v + 1);
      } else {
        setMessagesUnread((v) => v + 1);
      }
    };

    socket.on('notification:new', handleNotificationNew);

    return () => {
      socket.off('notification:new', handleNotificationNew);
    };
  }, []);

  useEffect(() => {
    if (pathname.startsWith('/messages')) {
      setMessagesUnread(0);
      void markContextNotificationsRead('dm');
    }
    if (pathname.startsWith('/support')) {
      setSupportUnread(0);
      void markContextNotificationsRead('support');
    }
  }, [pathname, markContextNotificationsRead]);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  if (isLoading) return (
    <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', border: '2px solid transparent', borderTopColor: '#00f5ff', animation: 'spin 1s linear infinite' }} />
    </div>
  );

  if (!isAuthenticated) return null;

  const sidebarContent = (
    <>
      {/* Logo */}
      <div style={{ padding: '20px 20px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link href={homeHref} style={{ color: '#00f5ff', fontWeight: 700, fontSize: 18, textDecoration: 'none' }}>⚡ Codex</Link>
        {/* Close button — mobile only */}
        {isMobile && (
          <button onClick={closeSidebar} aria-label="Close menu"
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', fontSize: 20, cursor: 'pointer', lineHeight: 1, padding: '4px 8px' }}>
            ✕
          </button>
        )}
      </div>

      {/* User info + role shortcuts */}
      {user && (
        <div style={{ margin: '0 12px 8px', padding: '12px', borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#000', flexShrink: 0 }}>
              {(user.email ?? 'U').charAt(0).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ color: '#fff', fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</div>
              <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{user.role ?? 'LEARNER'}</div>
            </div>
          </div>
        </div>
      )}

      {/* Nav links */}
      <nav style={{ flex: 1, padding: '4px 12px', overflowY: 'auto' }} aria-label="Main navigation">
        {navItems.map(({ href, label, icon }) => {
          const active = pathname === href || (href !== '/home' && pathname.startsWith(href + '/'));
          const unread = href === '/messages' ? messagesUnread : href === '/support' ? supportUnread : 0;
          return (
            <Link key={href} href={href}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, marginBottom: 2, fontSize: 14, fontWeight: 500, textDecoration: 'none', color: active ? '#00f5ff' : 'rgba(255,255,255,0.55)', background: active ? 'rgba(0,245,255,0.08)' : 'transparent', border: active ? '1px solid rgba(0,245,255,0.15)' : '1px solid transparent', transition: 'all 0.15s' }}>
              <span style={{ fontSize: 16 }}>{icon}</span>
              <span>{label}</span>
              {unread > 0 && (
                <span style={{ marginLeft: 'auto', minWidth: 18, height: 18, borderRadius: 999, background: '#00f5ff', color: '#000', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' }}>
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Sign out */}
      <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.06)', flexShrink: 0 }}>
        <button onClick={() => { void logout().then(() => router.push('/login')); }}
          style={{ width: '100%', padding: '8px 12px', borderRadius: 8, fontSize: 12, color: 'rgba(255,255,255,0.4)', background: 'none', border: '1px solid rgba(255,255,255,0.08)', cursor: 'pointer', textAlign: 'left' }}>
          Sign out
        </button>
      </div>
    </>
  );

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <RealtimeNotificationBridge />

      {/* ── Desktop sidebar ─────────────────────────────────────────────── */}
      {!isMobile && (
        <aside style={{ position: 'fixed', left: 0, top: 0, width: 220, height: '100%', display: 'flex', flexDirection: 'column', background: 'rgba(5,5,16,0.97)', borderRight: '1px solid rgba(255,255,255,0.06)', zIndex: 30, backdropFilter: 'blur(20px)' }}>
          {sidebarContent}
        </aside>
      )}

      {/* ── Mobile: Backdrop + slide-over sidebar ───────────────────────── */}
      {isMobile && sidebarOpen && (
        <>
          {/* Backdrop */}
          <div
            onClick={closeSidebar}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 40, backdropFilter: 'blur(4px)' }}
            aria-hidden="true"
          />
          {/* Drawer */}
          <aside style={{ position: 'fixed', left: 0, top: 0, width: 260, height: '100%', display: 'flex', flexDirection: 'column', background: 'rgba(5,5,16,0.99)', borderRight: '1px solid rgba(255,255,255,0.08)', zIndex: 50, backdropFilter: 'blur(20px)', overflowY: 'auto' }}
            role="dialog" aria-modal="true" aria-label="Navigation menu">
            {sidebarContent}
          </aside>
        </>
      )}

      {/* ── Main content ─────────────────────────────────────────────────── */}
      <div style={{ flex: 1, marginLeft: isMobile ? 0 : 220, display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        {/* Mobile top bar */}
        {isMobile && (
          <header style={{ position: 'sticky', top: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'rgba(5,5,16,0.97)', borderBottom: '1px solid rgba(255,255,255,0.06)', backdropFilter: 'blur(20px)' }}>
            <button onClick={() => setSidebarOpen(true)} aria-label="Open menu" aria-expanded={sidebarOpen}
              style={{ background: 'none', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: 'rgba(255,255,255,0.7)', fontSize: 18, cursor: 'pointer', padding: '6px 10px', lineHeight: 1 }}>
              ☰
            </button>
            <Link href={homeHref} style={{ color: '#00f5ff', fontWeight: 700, fontSize: 16, textDecoration: 'none' }}>⚡ Codex</Link>
            <Link href="/profile" aria-label="Profile"
              style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#000', textDecoration: 'none' }}>
              {(user?.email ?? 'U').charAt(0).toUpperCase()}
            </Link>
          </header>
        )}

        {/* Page content */}
        <main style={{ flex: 1, padding: isMobile ? '20px 16px 80px' : '32px', minHeight: 0 }} id="main-content">
          {children}
        </main>
      </div>

      {/* ── Mobile bottom navigation ─────────────────────────────────────── */}
      {isMobile && (
        <nav style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 20, display: 'flex', background: 'rgba(5,5,16,0.97)', borderTop: '1px solid rgba(255,255,255,0.06)', backdropFilter: 'blur(20px)', padding: '6px 0 max(6px, env(safe-area-inset-bottom))' }}
          aria-label="Bottom navigation">
          {bottomNavItems.map(({ href, label, icon }) => {
            const active = pathname === href || (href !== '/home' && pathname.startsWith(href + '/'));
            const unread = href === '/messages' ? messagesUnread : href === '/support' ? supportUnread : 0;
            return (
              <Link key={href} href={href}
                style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '6px 4px', textDecoration: 'none', color: active ? '#00f5ff' : 'rgba(255,255,255,0.4)', transition: 'color 0.15s' }}>
                <span style={{ fontSize: 20, lineHeight: 1, position: 'relative' }}>
                  {icon}
                  {unread > 0 && (
                    <span style={{ position: 'absolute', right: -9, top: -5, minWidth: 15, height: 15, borderRadius: 999, background: '#00f5ff', color: '#000', fontSize: 9, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' }}>
                      {unread > 9 ? '9+' : unread}
                    </span>
                  )}
                </span>
                <span style={{ fontSize: 9, fontWeight: active ? 600 : 400, letterSpacing: '0.02em' }}>{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

