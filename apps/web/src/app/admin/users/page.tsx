'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import api from '@/lib/api';

interface User {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
  _count?: { enrollments: number };
  moderation?: {
    action: 'WARN' | 'TEMP_BAN' | 'BLOCK';
    message: string;
    createdAt: string;
    expiresAt?: string;
  } | null;
}

type ModerationAction = 'WARN' | 'TEMP_BAN' | 'BLOCK' | 'UNBLOCK';

const PAGE_SIZE = 6;

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modal state
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [modalMessage, setModalMessage] = useState('');
  const [modalBanHours, setModalBanHours] = useState(24);
  const [modalStatus, setModalStatus] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<ModerationAction | null>(null);

  const roleStyle = useMemo(() => ({
    ADMIN: { bg: 'rgba(239,68,68,0.2)', color: '#fca5a5' },
    INSTRUCTOR: { bg: 'rgba(139,92,246,0.2)', color: '#c4b5fd' },
    EMPLOYER: { bg: 'rgba(245,158,11,0.2)', color: '#fcd34d' },
    LEARNER: { bg: 'rgba(0,245,255,0.15)', color: '#67e8f9' },
  } as Record<string, { bg: string; color: string }>), []);

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', String(PAGE_SIZE));
      if (search.trim()) params.set('search', search.trim());

      const res = await api.get<{
        data: { users: User[]; total: number; page: number; pageSize: number; totalPages: number };
      }>(`/admin/users?${params.toString()}`);

      setUsers(res.data.users ?? []);
      setTotal(res.data.total ?? 0);
      setTotalPages(Math.max(1, res.data.totalPages ?? 1));
    } catch {
      setUsers([]);
      setError('Could not load users. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchUsers();
  }, [page, search]);

  // Debounce: fire search 350ms after the user stops typing
  const handleQueryChange = (value: string) => {
    setQuery(value);
    setShowSuggestions(value.trim().length > 0);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setPage(1);
      setSearch(value);
    }, 350);
  };

  // Close suggestions when clicking outside the search box
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const selectSuggestion = (user: User) => {
    setQuery(user.displayName);
    setSearch(user.displayName);
    setPage(1);
    setShowSuggestions(false);
    openModal(user);
  };

  const runSearch = () => {
    setPage(1);
    setSearch(query);
    setShowSuggestions(false);
  };

  const openModal = (user: User) => {
    setSelectedUser(user);
    setModalMessage('');
    setModalBanHours(24);
    setModalStatus(null);
    setActionLoading(null);
  };

  const closeModal = () => {
    setSelectedUser(null);
    setModalMessage('');
    setModalStatus(null);
    setActionLoading(null);
  };

  const moderateUser = async (action: ModerationAction) => {
    if (!selectedUser) return;

    if (action !== 'UNBLOCK') {
      if (modalMessage.trim().length < 5) {
        setModalStatus('Please enter a message (min 5 characters).');
        return;
      }
    }

    if (action === 'TEMP_BAN' && (!modalBanHours || modalBanHours < 1)) {
      setModalStatus('Duration must be at least 1 hour.');
      return;
    }

    setActionLoading(action);
    try {
      await api.post('/admin/users/' + selectedUser.id + '/moderation', {
        action,
        message: action !== 'UNBLOCK' ? modalMessage.trim() : 'Your account restriction has been lifted.',
        ...(action === 'TEMP_BAN' ? { durationHours: modalBanHours } : {}),
      });

      const successText =
        action === 'UNBLOCK'
          ? 'User unblocked and notified.'
          : action === 'BLOCK'
            ? 'User blocked and notified.'
            : action === 'TEMP_BAN'
              ? `User temporarily banned for ${modalBanHours}h and notified.`
              : 'Warning sent to user.';

      setModalStatus(successText);
      setModalMessage('');
      // Refresh the user list so the status column updates
      void fetchUsers();
    } catch {
      setModalStatus('Action failed. Please try again.');
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div style={{ padding: 32 }}>
      <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>User Management</h1>
      <p style={{ color: 'rgba(255,255,255,0.5)', marginBottom: 20 }}>{total} total users</p>

      {/* Search bar with live suggestions */}
      <div ref={searchRef} style={{ position: 'relative', marginBottom: 20, maxWidth: 520 }}>
        <div style={{ display: 'flex', alignItems: 'center', borderRadius: 12, border: `1px solid ${showSuggestions && users.length > 0 ? 'rgba(0,245,255,0.4)' : 'rgba(255,255,255,0.14)'}`, background: 'rgba(255,255,255,0.04)', transition: 'border-color 0.2s', overflow: 'hidden' }}>
          {/* Search icon */}
          <span style={{ paddingLeft: 14, color: 'rgba(255,255,255,0.35)', fontSize: 16, lineHeight: 1, userSelect: 'none' }}>⌕</span>
          <input
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onFocus={() => query.trim().length > 0 && setShowSuggestions(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSearch();
              if (e.key === 'Escape') setShowSuggestions(false);
            }}
            placeholder="Search users by name or email..."
            style={{ flex: 1, padding: '11px 12px', background: 'transparent', border: 'none', outline: 'none', color: '#fff', fontSize: 14 }}
          />
          {/* Clear button */}
          {query.length > 0 && (
            <button
              onClick={() => { setQuery(''); setSearch(''); setPage(1); setShowSuggestions(false); }}
              style={{ padding: '0 14px', background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: 18, cursor: 'pointer', lineHeight: 1 }}
            >
              ×
            </button>
          )}
        </div>

        {/* Suggestions dropdown */}
        {showSuggestions && users.length > 0 && (
          <div style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 900, borderRadius: 12, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(10,10,22,0.97)', backdropFilter: 'blur(12px)', boxShadow: '0 12px 40px rgba(0,0,0,0.5)', overflow: 'hidden' }}>
            {users.slice(0, 6).map((u, i) => (
              <div
                key={u.id}
                onClick={() => selectSuggestion(u)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', cursor: 'pointer', borderTop: i === 0 ? 'none' : '1px solid rgba(255,255,255,0.06)', transition: 'background 0.12s' }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'rgba(0,245,255,0.07)'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'transparent'; }}
              >
                {/* Avatar initial */}
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(0,245,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00f5ff', fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
                  {u.displayName.charAt(0).toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: '#fff', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.displayName}</div>
                  <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.email}</div>
                </div>
                <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 10, fontWeight: 600, background: roleStyle[u.role]?.bg ?? 'rgba(0,245,255,0.15)', color: roleStyle[u.role]?.color ?? '#67e8f9', flexShrink: 0 }}>{u.role}</span>
              </div>
            ))}
            {users.length > 6 && (
              <div style={{ padding: '8px 14px', color: 'rgba(255,255,255,0.35)', fontSize: 11, borderTop: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
                {users.length - 6} more — keep typing to narrow results
              </div>
            )}
          </div>
        )}
      </div>

      {error && (
        <div style={{ marginBottom: 16, borderRadius: 10, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#fca5a5', padding: '10px 12px', fontSize: 13 }}>
          {error}
        </div>
      )}

      {loading ? <p style={{ color: 'rgba(255,255,255,0.5)' }}>Loading...</p> : (
        <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.4)', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 600 }}>
            <thead>
              <tr style={{ background: 'rgba(255,255,255,0.08)' }}>
                {['Name', 'Email', 'Role', 'Joined', 'Enrollments', 'Status'].map(h => (
                  <th key={h} style={{ padding: '14px 16px', textAlign: 'left', color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u, i) => (
                <tr
                  key={u.id}
                  onClick={() => openModal(u)}
                  style={{
                    borderTop: '1px solid rgba(255,255,255,0.06)',
                    background: i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)',
                    cursor: 'pointer',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLTableRowElement).style.background = 'rgba(255,255,255,0.06)'; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLTableRowElement).style.background = i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)'; }}
                >
                  <td style={{ padding: '12px 16px', color: '#fff', fontSize: 14, fontWeight: 500 }}>{u.displayName}</td>
                  <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.75)', fontSize: 14 }}>{u.email}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: roleStyle[u.role]?.bg ?? 'rgba(0,245,255,0.15)', color: roleStyle[u.role]?.color ?? '#67e8f9' }}>{u.role}</span>
                  </td>
                  <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>{new Date(u.createdAt).toLocaleDateString()}</td>
                  <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.75)', fontSize: 14 }}>{u._count?.enrollments ?? 0}</td>
                  <td style={{ padding: '12px 16px' }}>
                    {u.moderation ? (
                      <div>
                        <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: u.moderation.action === 'BLOCK' ? 'rgba(239,68,68,0.2)' : u.moderation.action === 'TEMP_BAN' ? 'rgba(245,158,11,0.2)' : 'rgba(56,189,248,0.2)', color: u.moderation.action === 'BLOCK' ? '#fca5a5' : u.moderation.action === 'TEMP_BAN' ? '#fcd34d' : '#7dd3fc' }}>
                          {u.moderation.action === 'TEMP_BAN' ? 'TEMP BANNED' : u.moderation.action}
                        </span>
                        {u.moderation.expiresAt && (
                          <div style={{ marginTop: 4, color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Until {new Date(u.moderation.expiresAt).toLocaleString()}</div>
                        )}
                      </div>
                    ) : (
                      <span style={{ color: 'rgba(100,255,150,0.7)', fontSize: 12, fontWeight: 600 }}>Active</span>
                    )}
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '22px 16px', color: 'rgba(255,255,255,0.5)', textAlign: 'center' }}>
                    No users found for this search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* Pagination */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <span style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>Page {page} of {totalPages} • Showing up to {PAGE_SIZE} users</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} style={{ borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.75)', padding: '6px 10px', fontSize: 12, cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.5 : 1 }}>Prev</button>
              <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} style={{ borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.75)', padding: '6px 10px', fontSize: 12, cursor: page >= totalPages ? 'not-allowed' : 'pointer', opacity: page >= totalPages ? 0.5 : 1 }}>Next</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Moderation Modal ── */}
      {selectedUser && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
        >
          <div style={{ width: '100%', maxWidth: 520, borderRadius: 20, border: '1px solid rgba(255,255,255,0.12)', background: 'linear-gradient(160deg,rgba(15,15,30,0.98),rgba(10,10,20,0.98))', boxShadow: '0 24px 64px rgba(0,0,0,0.6)', padding: 24, position: 'relative', maxHeight: '90vh', overflowY: 'auto' }}>
            {/* Close button */}
            <button
              onClick={closeModal}
              style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: 8, color: 'rgba(255,255,255,0.6)', width: 32, height: 32, fontSize: 18, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              ×
            </button>

            {/* User info */}
            <div style={{ marginBottom: 24 }}>
              <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 800, margin: 0 }}>{selectedUser.displayName}</h2>
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, margin: '4px 0 8px' }}>{selectedUser.email}</p>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: roleStyle[selectedUser.role]?.bg ?? 'rgba(0,245,255,0.15)', color: roleStyle[selectedUser.role]?.color ?? '#67e8f9' }}>{selectedUser.role}</span>
                {selectedUser.moderation ? (
                  <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: selectedUser.moderation.action === 'BLOCK' ? 'rgba(239,68,68,0.2)' : selectedUser.moderation.action === 'TEMP_BAN' ? 'rgba(245,158,11,0.2)' : 'rgba(56,189,248,0.2)', color: selectedUser.moderation.action === 'BLOCK' ? '#fca5a5' : selectedUser.moderation.action === 'TEMP_BAN' ? '#fcd34d' : '#7dd3fc' }}>
                    {selectedUser.moderation.action === 'TEMP_BAN' ? 'TEMP BANNED' : selectedUser.moderation.action}
                    {selectedUser.moderation.expiresAt ? ` · until ${new Date(selectedUser.moderation.expiresAt).toLocaleString()}` : ''}
                  </span>
                ) : (
                  <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: 'rgba(16,185,129,0.15)', color: '#6ee7b7' }}>Active</span>
                )}
              </div>
            </div>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', marginBottom: 24 }} />

            {/* Message input */}
            <label style={{ display: 'block', color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: 600, marginBottom: 8, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              Message to user
            </label>
            <textarea
              rows={3}
              value={modalMessage}
              onChange={(e) => setModalMessage(e.target.value)}
              placeholder="Explain the reason for this action. This message will be sent to the user."
              style={{ width: '100%', borderRadius: 10, padding: '10px 12px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13, resize: 'vertical', boxSizing: 'border-box', marginBottom: 16, outline: 'none' }}
            />

            {/* Temp ban duration */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
              <label style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                Temp ban duration
              </label>
              <input
                type="number"
                min={1}
                value={modalBanHours}
                onChange={(e) => setModalBanHours(Number(e.target.value))}
                style={{ width: 80, borderRadius: 8, border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.08)', color: '#fcd34d', padding: '7px 10px', fontSize: 13, outline: 'none' }}
              />
              <span style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>hours</span>
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: modalStatus ? 14 : 0 }}>
              <button
                onClick={() => void moderateUser('WARN')}
                disabled={actionLoading !== null}
                style={{ flex: 1, minWidth: 90, borderRadius: 10, border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(56,189,248,0.1)', color: '#7dd3fc', padding: '10px 12px', fontSize: 13, fontWeight: 700, cursor: actionLoading ? 'not-allowed' : 'pointer', opacity: actionLoading ? 0.6 : 1, transition: 'opacity 0.15s' }}
              >
                {actionLoading === 'WARN' ? '...' : 'Warn'}
              </button>
              <button
                onClick={() => void moderateUser('TEMP_BAN')}
                disabled={actionLoading !== null}
                style={{ flex: 1, minWidth: 90, borderRadius: 10, border: '1px solid rgba(245,158,11,0.4)', background: 'rgba(245,158,11,0.1)', color: '#fcd34d', padding: '10px 12px', fontSize: 13, fontWeight: 700, cursor: actionLoading ? 'not-allowed' : 'pointer', opacity: actionLoading ? 0.6 : 1, transition: 'opacity 0.15s' }}
              >
                {actionLoading === 'TEMP_BAN' ? '...' : 'Temp Ban'}
              </button>
              <button
                onClick={() => void moderateUser('BLOCK')}
                disabled={actionLoading !== null}
                style={{ flex: 1, minWidth: 90, borderRadius: 10, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.1)', color: '#fca5a5', padding: '10px 12px', fontSize: 13, fontWeight: 700, cursor: actionLoading ? 'not-allowed' : 'pointer', opacity: actionLoading ? 0.6 : 1, transition: 'opacity 0.15s' }}
              >
                {actionLoading === 'BLOCK' ? '...' : 'Block'}
              </button>
              <button
                onClick={() => void moderateUser('UNBLOCK')}
                disabled={actionLoading !== null}
                style={{ flex: 1, minWidth: 90, borderRadius: 10, border: '1px solid rgba(16,185,129,0.4)', background: 'rgba(16,185,129,0.1)', color: '#6ee7b7', padding: '10px 12px', fontSize: 13, fontWeight: 700, cursor: actionLoading ? 'not-allowed' : 'pointer', opacity: actionLoading ? 0.6 : 1, transition: 'opacity 0.15s' }}
              >
                {actionLoading === 'UNBLOCK' ? '...' : 'Unblock'}
              </button>
            </div>

            {/* Status message */}
            {modalStatus && (
              <div style={{ marginTop: 14, borderRadius: 8, padding: '9px 12px', background: modalStatus.includes('failed') ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)', border: `1px solid ${modalStatus.includes('failed') ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`, color: modalStatus.includes('failed') ? '#fca5a5' : '#6ee7b7', fontSize: 13 }}>
                {modalStatus}
              </div>
            )}

            {/* Grant Free Certificate */}
            {selectedUser.role === 'LEARNER' && (
              <GrantCertificateSection userId={selectedUser.id} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function GrantCertificateSection({ userId }: { userId: string }) {
  const [enrollments, setEnrollments] = useState<Array<{ courseId: string; course: { title: string } }>>([]);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [granting, setGranting] = useState(false);
  const [grantStatus, setGrantStatus] = useState('');

  useEffect(() => {
    api.get<any>(`/users/${userId}/profile`)
      .then(res => {
        const profile = res?.data?.profile ?? res?.data ?? res;
        setEnrollments(profile?.enrollments ?? []);
      })
      .catch(() => {});
  }, [userId]);

  const handleGrant = async () => {
    if (!selectedCourse) { setGrantStatus('Select a course first.'); return; }
    setGranting(true);
    setGrantStatus('');
    try {
      await api.post(`/admin/certificates/${userId}/${selectedCourse}/grant-free`);
      setGrantStatus('✓ Free verified certificate granted!');
      setSelectedCourse('');
    } catch {
      setGrantStatus('Failed to grant certificate.');
    }
    setGranting(false);
  };

  if (enrollments.length === 0) return null;

  return (
    <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
      <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10 }}>
        🎓 Grant Free Verified Certificate
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <select value={selectedCourse} onChange={e => setSelectedCourse(e.target.value)}
          style={{ flex: 1, borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.05)', color: '#fff', padding: '8px 10px', fontSize: 13, outline: 'none' }}>
          <option value="">Select enrolled course…</option>
          {enrollments.map(e => (
            <option key={e.courseId} value={e.courseId}>{e.course?.title ?? e.courseId}</option>
          ))}
        </select>
        <button onClick={handleGrant} disabled={granting}
          style={{ borderRadius: 8, border: '1px solid rgba(16,185,129,0.4)', background: 'rgba(16,185,129,0.15)', color: '#10b981', padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: granting ? 0.6 : 1 }}>
          {granting ? '…' : 'Grant'}
        </button>
      </div>
      {grantStatus && (
        <p style={{ marginTop: 8, fontSize: 12, color: grantStatus.startsWith('✓') ? '#10b981' : '#ef4444' }}>{grantStatus}</p>
      )}
    </div>
  );
}