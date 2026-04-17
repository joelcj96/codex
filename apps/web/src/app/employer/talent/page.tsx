'use client';

/**
 * Employer Talent — /employer/talent
 *
 * Allows employers to browse learner profiles and portfolios.
 * Integrates with GET /api/v1/users (public profiles) endpoint.
 * Learners who have completed courses and earned certificates appear here.
 */

import { useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';

interface TalentProfile {
  id: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  city?: string | null;
  country?: string | null;
  interests?: string[];
  xpRecord?: {
    total: number;
    level: number;
  };
  _count?: {
    certificates?: number;
  };
  enrollments?: Array<{ courseId: string }>;
  completedCourses?: number;
  certificates?: number;
}

export default function EmployerTalentPage() {
  const [talent, setTalent] = useState<TalentProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [filter, setFilter] = useState<'all' | 'certified'>('all');
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const fetchTalent = async (query = '') => {
    setLoading(true);
    setError(null);
    try {
      const endpoint = `/talent?q=${encodeURIComponent(query.trim())}`;
      const r = await api.get<any>(endpoint);
      setTalent(r.data?.talent ?? r.data?.data?.talent ?? []);
    } catch {
      setTalent([]);
      setError('Failed to load talent profiles. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchInput.trim();
    if (!query) return;
    setSearch(query);
    setHasSearched(true);
    await fetchTalent(query);
  };

  // Filter talent by search query
  const filtered = talent.filter(t => {
    const matchesSearch = !search ||
      t.displayName?.toLowerCase().includes(search.toLowerCase()) ||
      t.bio?.toLowerCase().includes(search.toLowerCase()) ||
      t.interests?.some(s => s.toLowerCase().includes(search.toLowerCase()));
    const certificatesCount = t.certificates ?? t._count?.certificates ?? 0;
    const matchesFilter = filter === 'all' || (filter === 'certified' && certificatesCount > 0);
    return matchesSearch && matchesFilter;
  });

  const cardStyle: React.CSSProperties = {
    borderRadius: 16,
    padding: 20,
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.07)',
    transition: 'border-color 0.2s',
  };

  const inputStyle: React.CSSProperties = {
    borderRadius: 10,
    padding: '10px 14px',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)',
    color: '#fff',
    fontSize: 14,
    outline: 'none',
  };

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Find Talent</h1>
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>
          Browse verified learners who have completed courses on our platform
        </p>
      </div>

      {/* Search + filter bar */}
      <form onSubmit={handleSearch} style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <input
          value={searchInput}
          onChange={e => setSearchInput(e.target.value)}
          placeholder="Search by name, skill, or bio..."
          style={{ ...inputStyle, flex: 1, minWidth: 200 }}
        />
        <button
          type="submit"
          style={{
            padding: '10px 16px',
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 700,
            border: 'none',
            cursor: 'pointer',
            background: 'linear-gradient(135deg,#f59e0b,#ef4444)',
            color: '#000',
          }}
        >
          Search
        </button>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['all', 'certified'] as const).map(f => (
            <button
              type="button"
              key={f}
              onClick={() => setFilter(f)}
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: filter === f ? 'linear-gradient(135deg,#f59e0b,#ef4444)' : 'rgba(255,255,255,0.05)',
                color: filter === f ? '#000' : 'rgba(255,255,255,0.5)',
              }}
            >
              {f === 'all' ? 'All Learners' : 'Certified Only'}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10, padding: '10px 14px', color: '#f87171', fontSize: 13, marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Talent grid */}
      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading talent profiles...</p>
      ) : !hasSearched ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 48 }}>
          <p style={{ color: 'rgba(255,255,255,0.5)', marginBottom: 8 }}>Search to find talent</p>
          <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 13 }}>
            Search by name, skills, course titles, city, or country.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 48 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}></div>
          <p style={{ color: 'rgba(255,255,255,0.4)', marginBottom: 8 }}>
            {search ? 'No learners match your search' : 'No learner profiles available yet'}
          </p>
          <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 13 }}>
            Learners appear here once they join the platform and start learning
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 16 }}>
          {filtered.map(person => (
            <div key={person.id} style={cardStyle}>
              {/* Avatar + name */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <div style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg,#f59e0b,#8b5cf6)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 18,
                  fontWeight: 700,
                  color: '#000',
                  flexShrink: 0,
                }}>
                  {person.displayName?.charAt(0)?.toUpperCase() ?? '?'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: '#fff', fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {person.displayName ?? 'Anonymous'}
                  </div>
                  <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12 }}>
                    Level {person.xpRecord?.level ?? 1}  {(person.xpRecord?.total ?? 0).toLocaleString()} XP
                  </div>
                  {(person.city || person.country) && (
                    <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: 11 }}>
                      {person.city ?? ''}{person.city && person.country ? ', ' : ''}{person.country ?? ''}
                    </div>
                  )}
                </div>
                {(person.certificates ?? person._count?.certificates ?? 0) > 0 && (
                  <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'rgba(16,185,129,0.15)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)', flexShrink: 0 }}>
                     Certified
                  </span>
                )}
              </div>

              {/* Bio */}
              {person.bio && (
                <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, lineHeight: 1.5, marginBottom: 12 }}>
                  {person.bio.slice(0, 100)}{person.bio.length > 100 ? '...' : ''}
                </p>
              )}

              {/* Skills */}
              {person.interests && person.interests.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                  {person.interests.slice(0, 4).map(skill => (
                    <span key={skill} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'rgba(245,158,11,0.1)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.2)' }}>
                      {skill}
                    </span>
                  ))}
                  {person.interests.length > 4 && (
                    <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>+{person.interests.length - 4} more</span>
                  )}
                </div>
              )}

              {/* Stats row */}
              <div style={{ display: 'flex', gap: 16, marginBottom: 14 }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: '#8b5cf6', fontWeight: 700, fontSize: 16 }}>{person.completedCourses ?? person.enrollments?.length ?? 0}</div>
                  <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: 11 }}>Courses</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: '#10b981', fontWeight: 700, fontSize: 16 }}>{person.certificates ?? person._count?.certificates ?? 0}</div>
                  <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: 11 }}>Certs</div>
                </div>
              </div>

              {/* View profile link */}
              <Link
                href={`/profile/${person.id}`}
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '8px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#f59e0b',
                  background: 'rgba(245,158,11,0.08)',
                  border: '1px solid rgba(245,158,11,0.15)',
                  textDecoration: 'none',
                }}
              >
                View Profile 
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}