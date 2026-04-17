'use client';

/**
 * Instructor Layout  wraps all /instructor/* pages
 * Guards: only INSTRUCTOR or ADMIN roles can access
 */

import { useEffect, useState, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { buildLoginHref, getCurrentRelativeUrl, getDefaultAuthenticatedPath } from '@/lib/redirects';

const NAV_ITEMS = [
  { href: '/instructor/studio', label: 'Course Studio', icon: '🎓' },
  { href: '/instructor/courses', label: 'My Courses', icon: '📚' },
  { href: '/instructor/analytics', label: 'Analytics', icon: '📊' },
  { href: '/home', label: 'Back to Dashboard', icon: '🏠' },
] as const;

export default function InstructorLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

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

    if (!['INSTRUCTOR', 'ADMIN'].includes(user.role?.toUpperCase() ?? '')) {
      router.replace(getDefaultAuthenticatedPath(user.role));
    }
  }, [user, isLoading, router]);

  if (isLoading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.5)' }}>Loading...</div>;
  if (!user || !['INSTRUCTOR', 'ADMIN'].includes(user.role?.toUpperCase() ?? '')) return null;

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {isMobile && sidebarOpen && (
        <div onClick={closeSidebar} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 40, backdropFilter: 'blur(2px)' }} aria-hidden />
      )}
      <aside style={{ position: 'fixed', left: isMobile ? (sidebarOpen ? 0 : -260) : 0, top: 0, width: 240, height: '100%', display: 'flex', flexDirection: 'column', background: 'rgba(5,5,16,0.95)', borderRight: '1px solid rgba(255,255,255,0.06)', zIndex: 50, transition: 'left 0.25s ease' }}>
        <div style={{ padding: '20px 20px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ color: '#8b5cf6', fontWeight: 700, fontSize: 16 }}>Instructor Hub</div>
          <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12, marginTop: 2 }}>Create and Teach</div>
        </div>
        <nav style={{ flex: 1, padding: '12px' }}>
          {NAV_ITEMS.map(({ href, label, icon }) => {
            const active = pathname === href || pathname.startsWith(href + '/');
            return (
              <Link key={href} href={href} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, marginBottom: 2, fontSize: 14, fontWeight: 500, textDecoration: 'none', color: active ? '#8b5cf6' : 'rgba(255,255,255,0.55)', background: active ? 'rgba(139,92,246,0.08)' : 'transparent', border: active ? '1px solid rgba(139,92,246,0.15)' : '1px solid transparent' }}>
                <span>{icon}</span>{label}
              </Link>
            );
          })}
        </nav>
        <div style={{ padding: '12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'linear-gradient(135deg,#8b5cf6,#00f5ff)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#000', flexShrink: 0 }}>
              {user.email?.charAt(0)?.toUpperCase() ?? 'I'}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email?.split('@')[0]}</div>
              <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Instructor</div>
            </div>
          </div>
          <button onClick={() => { void logout().then(() => router.push('/login')); }} style={{ width: '100%', padding: '8px', borderRadius: 8, fontSize: 12, color: 'rgba(255,255,255,0.4)', background: 'none', border: '1px solid rgba(255,255,255,0.08)', cursor: 'pointer' }}>Sign out</button>
        </div>
      </aside>

      {isMobile && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', background: 'rgba(5,5,16,0.97)', borderBottom: '1px solid rgba(255,255,255,0.06)', zIndex: 30 }}>
          <button onClick={() => setSidebarOpen(o => !o)} style={{ fontSize: 20, background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: '4px 8px', borderRadius: 6 }} aria-label="Open menu">☰</button>
          <span style={{ color: '#8b5cf6', fontWeight: 700, fontSize: 15 }}>Instructor Hub</span>
          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#8b5cf6,#00f5ff)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#000' }}>{user.email?.charAt(0)?.toUpperCase() ?? 'I'}</div>
        </div>
      )}

      <div style={{ flex: 1, marginLeft: isMobile ? 0 : 240, background: 'rgba(5,5,16,0.85)' }}>
        <main style={{ minHeight: '100vh', padding: isMobile ? '72px 16px 24px' : '32px' }}>{children}</main>
      </div>
    </div>
  );
}