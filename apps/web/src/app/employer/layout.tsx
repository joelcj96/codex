'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import api, { getAccessToken } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { buildLoginHref, getCurrentRelativeUrl, getDefaultAuthenticatedPath } from '@/lib/redirects';

const NAV = [
  { href: '/employer/jobs', label: 'Job Postings', icon: '' },
  { href: '/employer/talent', label: 'Find Talent', icon: '' },
  { href: '/employer/messages', label: 'Messages', icon: '' },
  { href: '/employer/support', label: 'Support', icon: '' },
  { href: '/employer/profile', label: 'Profile', icon: '' },
];

export default function EmployerLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [messagesUnread, setMessagesUnread] = useState(0);
  const [supportUnread, setSupportUnread] = useState(0);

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
      // Ignore badge sync failures.
    }
  }, []);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => { setSidebarOpen(false); }, [pathname]);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSidebar(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closeSidebar]);

  useEffect(() => {
    if (isLoading) {
      return;
    }

    if (!user) {
      router.replace(buildLoginHref(getCurrentRelativeUrl()));
      return;
    }

    if (!['EMPLOYER', 'INSTRUCTOR'].includes(user.role?.toUpperCase() ?? '')) {
      router.replace(getDefaultAuthenticatedPath(user.role));
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (!user) return;
    const token = getAccessToken();
    if (!token) return;

    api
      .get<{ data: { notifications: Array<{ type: string; payload?: Record<string, unknown> }> } }>('/notifications?unreadOnly=true')
      .then((res) => applyUnreadCounts(res?.data?.notifications ?? []))
      .catch(() => {
        setMessagesUnread(0);
        setSupportUnread(0);
      });
  }, [user, applyUnreadCounts]);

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
    if (pathname.startsWith('/employer/messages')) {
      setMessagesUnread(0);
      void markContextNotificationsRead('dm');
    }
    if (pathname.startsWith('/employer/support')) {
      setSupportUnread(0);
      void markContextNotificationsRead('support');
    }
  }, [pathname, markContextNotificationsRead]);

  useEffect(() => {
    if (
      pathname === '/employer/jobs' ||
      pathname.startsWith('/employer/jobs/') ||
      pathname === '/employer/talent' ||
      pathname.startsWith('/employer/talent/') ||
      pathname === '/employer/messages' ||
      pathname.startsWith('/employer/messages/') ||
      pathname === '/employer/support' ||
      pathname.startsWith('/employer/support/') ||
      pathname === '/employer/profile' ||
      pathname.startsWith('/employer/profile/')
    ) {
      return;
    }
    router.replace('/employer/jobs');
  }, [pathname, router]);

  if (isLoading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.5)' }}>Loading...</div>;
  if (!user || !['EMPLOYER', 'INSTRUCTOR'].includes(user.role?.toUpperCase() ?? '')) return null;

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {isMobile && sidebarOpen && (
        <div onClick={closeSidebar} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 40, backdropFilter: 'blur(2px)' }} aria-hidden />
      )}
      <aside style={{ position: 'fixed', left: isMobile ? (sidebarOpen ? 0 : -260) : 0, top: 0, width: 240, height: '100%', display: 'flex', flexDirection: 'column', background: 'rgba(5,5,16,0.95)', borderRight: '1px solid rgba(255,255,255,0.06)', zIndex: 50, transition: 'left 0.25s ease' }}>
        <div style={{ padding: '20px 20px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ color: '#f59e0b', fontWeight: 700, fontSize: 16 }}>Employer Hub</div>
          <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12, marginTop: 2 }}>Manage jobs and find talent</div>
        </div>
        <nav style={{ flex: 1, padding: '12px' }}>
          {NAV.map(({ href, label, icon }) => {
            const active = pathname === href || pathname.startsWith(href + '/');
            const unread = href === '/employer/messages' ? messagesUnread : href === '/employer/support' ? supportUnread : 0;
            return (
              <Link key={href} href={href} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, marginBottom: 2, fontSize: 14, fontWeight: 500, textDecoration: 'none', color: active ? '#f59e0b' : 'rgba(255,255,255,0.55)', background: active ? 'rgba(245,158,11,0.08)' : 'transparent', border: active ? '1px solid rgba(245,158,11,0.15)' : '1px solid transparent' }}>
                <span>{icon}</span>{label}
                {unread > 0 && (
                  <span style={{ marginLeft: 'auto', minWidth: 18, height: 18, borderRadius: 999, background: '#f59e0b', color: '#000', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' }}>
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div style={{ padding: '12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'linear-gradient(135deg,#f59e0b,#ef4444)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#000', flexShrink: 0 }}>
              {user.email?.charAt(0)?.toUpperCase() ?? 'E'}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email?.split('@')[0]}</div>
              <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{user.role ?? 'USER'}</div>
            </div>
          </div>
          <button onClick={() => { void logout().then(() => router.push('/login')); }} style={{ width: '100%', padding: '8px', borderRadius: 8, fontSize: 12, color: 'rgba(255,255,255,0.4)', background: 'none', border: '1px solid rgba(255,255,255,0.08)', cursor: 'pointer' }}>Sign out</button>
        </div>
      </aside>

      {isMobile && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', background: 'rgba(5,5,16,0.97)', borderBottom: '1px solid rgba(255,255,255,0.06)', zIndex: 30 }}>
          <button onClick={() => setSidebarOpen(o => !o)} style={{ fontSize: 20, background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: '4px 8px', borderRadius: 6 }} aria-label="Open menu">☰</button>
          <span style={{ color: '#f59e0b', fontWeight: 700, fontSize: 15 }}>Employer Hub</span>
          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#f59e0b,#ef4444)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#000' }}>{user.email?.charAt(0)?.toUpperCase() ?? 'E'}</div>
        </div>
      )}

      <div style={{ flex: 1, marginLeft: isMobile ? 0 : 240, background: 'rgba(5,5,16,0.85)' }}>
        <main style={{ minHeight: '100vh', padding: isMobile ? '72px 16px 24px' : '32px' }}>{children}</main>
      </div>
    </div>
  );
}