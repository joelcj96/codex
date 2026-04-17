'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useSearch } from '@/hooks/useSearch';
import CourseCard3D from '@/components/CourseCard3D';
import LoadingSkeleton from '@/components/LoadingSkeleton';

type CourseSummary = {
  id: string; title: string; description: string; category: string;
  difficulty: string; certificatePrice: number | null; instructorId: string;
  instructorName?: string; tags: string[]; language: string;
  thumbnailUrl: string | null; _count?: { enrollments: number; lessons: number };
};
type Suggestion = { id: string; title: string; category: string };
type CareerArea = { category: string; headline: string; description: string; searchTerms: string[] };

const DIFFICULTY_OPTIONS = [
  { value: '', label: 'Any difficulty' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
] as const;

const CAREER_AREAS: CareerArea[] = [
  {
    category: 'Coding',
    headline: 'Coding careers',
    description: 'Frontend and backend foundations for learners searching by skill or role.',
    searchTerms: ['html', 'javascript', 'react', 'node'],
  },
  {
    category: 'AI',
    headline: 'AI careers',
    description: 'Start with generative AI and machine-learning foundations you can use on the job.',
    searchTerms: ['generative ai', 'prompt engineering', 'machine learning', 'llm basics'],
  },
  {
    category: 'Business',
    headline: 'Business careers',
    description: 'Communication and delivery skills for admin, coordination, and operations roles.',
    searchTerms: ['business communication', 'project management', 'professional emails', 'stakeholder management'],
  },
  {
    category: 'Health & Safety',
    headline: 'Health and safety roles',
    description: 'Practical safety and emergency-response courses for workplace readiness.',
    searchTerms: ['health and safety', 'first aid', 'cpr', 'emergency response'],
  },
  {
    category: 'NDIS Care',
    headline: 'NDIS and care support',
    description: 'Disability support, personal care, and caregiver-focused training students can search directly.',
    searchTerms: ['ndis', 'support worker', 'personal care', 'caregiver'],
  },
];

/**
 * Returns a relevant image URL for a course using loremflickr.com.
 * loremflickr returns real topic-matched photos with no API key required.
 * The `lock` param (course ID hash) ensures each course gets a unique image.
 */

// Topic keyword(s) per category — used as the loremflickr search term
const CATEGORY_KEYWORDS: Record<string, string> = {
  Coding: 'programming,coding',
  AI: 'artificial-intelligence,technology',
  'Web Development': 'programming,coding',
  'Mobile Development': 'smartphone,mobile',
  'Data Science': 'data,analytics',
  'Machine Learning': 'artificial-intelligence,technology',
  'DevOps': 'server,cloud',
  'Cloud Computing': 'cloud,server',
  'Cybersecurity': 'cybersecurity,hacker',
  'Backend Development': 'programming,server',
  'UI/UX Design': 'design,interface',
  'Graphic Design': 'design,creative',
  'Business': 'business,office',
  'Finance': 'finance,money',
  'Marketing': 'marketing,advertising',
  'Medicine': 'medicine,doctor',
  'Healthcare': 'healthcare,hospital',
  'Nursing': 'nurse,medical',
  'Health & Safety': 'safety,workplace',
  'NDIS Care': 'caregiver,wellness',
  'Construction': 'construction,building',
  'Engineering': 'engineering,technology',
  'Fitness': 'fitness,gym',
  'Sports': 'sport,athlete',
  'Photography': 'photography,camera',
  'Art & Design': 'art,creative',
  'Music': 'music,instrument',
  'Cooking': 'cooking,food',
  'Food & Nutrition': 'food,nutrition',
  'Law': 'law,justice',
  'Education': 'education,school',
  'Personal Care': 'beauty,wellness',
  'Wellness': 'wellness,meditation',
  'Agriculture': 'agriculture,farm',
  'Blockchain': 'blockchain,cryptocurrency',
  'Game Development': 'gaming,game',
};

function getCourseImage(course: CourseSummary): string {
  if (course.thumbnailUrl) return course.thumbnailUrl;

  // Pick keyword from category, then refine with title keywords
  const title = course.title.toLowerCase();
  let keyword = CATEGORY_KEYWORDS[course.category] ?? 'education,learning';

  // Title-based overrides for more precision
  if (title.includes('javascript') || title.includes('react') || title.includes('vue') || title.includes('angular') || title.includes('next.js')) keyword = 'javascript,programming';
  else if (title.includes('python')) keyword = 'python,programming';
  else if (title.includes('machine learning') || title.includes('deep learning') || title.includes('neural')) keyword = 'artificial-intelligence,machine-learning';
  else if (title.includes('docker') || title.includes('kubernetes') || title.includes('devops')) keyword = 'devops,cloud';
  else if (title.includes('security') || title.includes('hack') || title.includes('cyber')) keyword = 'cybersecurity,security';
  else if (title.includes('fitness') || title.includes('gym') || title.includes('workout')) keyword = 'fitness,gym';
  else if (title.includes('cook') || title.includes('food') || title.includes('recipe')) keyword = 'cooking,food';
  else if (title.includes('music') || title.includes('guitar') || title.includes('piano')) keyword = 'music,instrument';
  else if (title.includes('photo')) keyword = 'photography,camera';
  else if (title.includes('design') || title.includes('figma') || title.includes('ux')) keyword = 'design,interface';
  else if (title.includes('business') || title.includes('entrepreneur')) keyword = 'business,office';
  else if (title.includes('finance') || title.includes('invest')) keyword = 'finance,money';
  else if (title.includes('construct') || title.includes('civil')) keyword = 'construction,building';
  else if (title.includes('agri') || title.includes('farm')) keyword = 'agriculture,farm';
  else if (title.includes('nurs') || title.includes('medical') || title.includes('doctor')) keyword = 'medicine,doctor';
  else if (title.includes('sport') || title.includes('football') || title.includes('basketball')) keyword = 'sport,athlete';
  else if (title.includes('beauty') || title.includes('care') || title.includes('wellness')) keyword = 'beauty,wellness';
  else if (title.includes('law') || title.includes('legal')) keyword = 'law,justice';
  else if (title.includes('sql') || title.includes('data') || title.includes('analytics')) keyword = 'data,analytics';

  // Stable numeric lock from course ID so same course always gets same image
  const lock = course.id
    ? course.id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) % 9000 + 1000
    : course.title.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) % 9000 + 1000;

  return `https://loremflickr.com/600/400/${encodeURIComponent(keyword)}?lock=${lock}`;
}

export default function CoursesPage() {
  const router = useRouter();
  const { query, debouncedQuery, filters, page, setQuery, setFilter, resetFilters, setPage } = useSearch(400);

  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Autocomplete suggestions
  useEffect(() => {
    if (query.length < 2) { setSuggestions([]); setShowSuggestions(false); return; }
    const t = setTimeout(async () => {
      try {
        const res = await api.get<any>(`/courses/suggestions?q=${encodeURIComponent(query)}`);
        const d = res?.data ?? res;
        setSuggestions(d?.suggestions ?? []);
        setShowSuggestions(true);
      } catch { setSuggestions([]); }
    }, 200);
    return () => clearTimeout(t);
  }, [query]);

  // Close suggestions on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setShowSuggestions(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const fetchCourses = useCallback(async (pageNum: number, append: boolean) => {
    setIsLoading(true);
    setShowSkeleton(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery.length >= 2) params.set('q', debouncedQuery);
      if (filters.category) params.set('category', filters.category);
      if (filters.difficulty) params.set('difficulty', filters.difficulty);
      if (filters.minCertPrice !== null) params.set('minCertPrice', String(filters.minCertPrice));
      if (filters.maxCertPrice !== null) params.set('maxCertPrice', String(filters.maxCertPrice));
      params.set('page', String(pageNum));
      params.set('limit', '20');
      params.set('hasVideo', 'true');
      const res = await api.get<any>(`/courses?${params.toString()}`);
      const data = res?.data ?? res;
      const courseList: CourseSummary[] = data.courses ?? [];
      const totalPagesVal: number = data.totalPages ?? data.pagination?.totalPages ?? 1;
      setCourses(prev => append ? [...prev, ...courseList] : courseList);
      setTotalPages(totalPagesVal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load courses');
    } finally {
      setShowSkeleton(false);
      setIsLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, filters.category, filters.difficulty, filters.minCertPrice, filters.maxCertPrice]);

  useEffect(() => {
    fetchCourses(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, filters.category, filters.difficulty, filters.minCertPrice, filters.maxCertPrice]);

  const handleLoadMore = useCallback(() => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchCourses(nextPage, true);
  }, [page, setPage, fetchCourses]);

  const handleSuggestionClick = (s: Suggestion) => {
    setQuery(s.title);
    setShowSuggestions(false);
    router.push(`/courses/${s.id}`);
  };

  const handleAreaSearch = (area: CareerArea, term?: string) => {
    setFilter('category', area.category);
    setQuery(term ?? '');
    setShowSuggestions(false);
  };

  const clearBrowseState = () => {
    setQuery('');
    resetFilters();
    setShowSuggestions(false);
  };

  return (
    <div className="flex gap-6">
      {/* Desktop filter sidebar */}
      <aside className="hidden w-56 shrink-0 lg:block" aria-label="Course filters">
        <div className="sticky top-6 rounded-2xl p-5"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(20px)' }}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white/80">Filters</h2>
            <button onClick={resetFilters} className="text-xs text-white/40 transition-colors hover:text-white/70">Reset</button>
          </div>
          <div className="mb-4">
            <label htmlFor="filter-category" className="mb-1.5 block text-xs font-medium text-white/50">Category</label>
            <input id="filter-category" type="text" value={filters.category} onChange={e => setFilter('category', e.target.value)}
              placeholder="e.g. Coding"
              className="w-full rounded-lg bg-white/5 px-3 py-2 text-xs text-white placeholder-white/25 outline-none ring-1 ring-white/10 transition focus:ring-cyan-400/40" />
          </div>
          <div className="mb-4">
            <label htmlFor="filter-difficulty" className="mb-1.5 block text-xs font-medium text-white/50">Difficulty</label>
            <select id="filter-difficulty" value={filters.difficulty} onChange={e => setFilter('difficulty', e.target.value as typeof filters.difficulty)}
              className="w-full rounded-lg bg-white/5 px-3 py-2 text-xs text-white outline-none ring-1 ring-white/10 transition focus:ring-cyan-400/40">
              {DIFFICULTY_OPTIONS.map(opt => <option key={opt.value} value={opt.value} className="bg-dark-800">{opt.label}</option>)}
            </select>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0">
        {/* Header + search */}
        <div className="mb-6">
          <h1 className="mb-4 text-2xl font-bold text-white" style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
            {debouncedQuery ? `Results for "${debouncedQuery}"` : 'Discover Courses'}
          </h1>
          <div className="flex gap-2">
            <div className="relative flex-1" ref={searchRef}>
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30" aria-hidden="true">🔍</span>
              <input type="search" value={query}
                onChange={e => setQuery(e.target.value)}
                onFocus={() => { if (suggestions.length > 0) setShowSuggestions(true); }}
                placeholder="Search courses, topics…"
                aria-label="Search courses"
                className="w-full rounded-xl bg-white/5 py-3 pl-10 pr-4 text-sm text-white placeholder-white/25 outline-none ring-1 ring-white/10 transition focus:ring-cyan-400/40"
                style={{ backdropFilter: 'blur(10px)' }} />
              {query !== debouncedQuery && (
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/30" aria-live="polite">Searching...</span>
              )}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 rounded-xl overflow-hidden"
                  style={{ background: 'rgba(10,10,25,0.97)', border: '1px solid rgba(0,245,255,0.2)', backdropFilter: 'blur(20px)' }}
                  role="listbox">
                  {suggestions.map(s => (
                    <button key={s.id} onClick={() => handleSuggestionClick(s)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left text-sm text-white/70 hover:bg-white/5 hover:text-white transition-colors"
                      role="option">
                      <span className="text-white/30">🔍</span>
                      <span className="flex-1 truncate">{s.title}</span>
                      <span className="text-xs text-white/25 shrink-0">{s.category}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* Mobile filter button */}
            <button onClick={() => setShowMobileFilters(true)} className="lg:hidden shrink-0 rounded-xl px-3 py-3 text-sm text-white/60"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
              aria-label="Open filters">
              ⚙️
            </button>
          </div>
        </div>

        <div className="mb-6 rounded-3xl p-5"
          style={{ background: 'linear-gradient(135deg, rgba(0,245,255,0.08), rgba(255,255,255,0.03))', border: '1px solid rgba(0,245,255,0.16)', backdropFilter: 'blur(20px)' }}>
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300/80">Career Areas In Codex</p>
              <h2 className="mt-2 text-xl font-bold text-white" style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}>
                Search by the career path you actually want
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-white/55">
                The catalog is now focused on Coding, AI, Business, Health &amp; Safety, and NDIS Care. Use the search phrases below if you want fast results instead of guessing category names.
              </p>
            </div>
            <Link href="/pathways"
              className="inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold text-cyan-200 transition-colors hover:text-white"
              style={{ background: 'rgba(0,245,255,0.1)', border: '1px solid rgba(0,245,255,0.24)' }}>
              Open Pathways →
            </Link>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {CAREER_AREAS.map((area) => (
              <div key={area.category} className="rounded-2xl p-4"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <button onClick={() => handleAreaSearch(area)} className="text-left">
                  <p className="text-sm font-semibold text-white">{area.headline}</p>
                  <p className="mt-1 text-xs text-cyan-300/80">{area.category}</p>
                </button>
                <p className="mt-2 text-sm leading-6 text-white/45">{area.description}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {area.searchTerms.map((term) => (
                    <button key={term} onClick={() => handleAreaSearch(area, term)}
                      className="rounded-full px-3 py-1 text-xs font-medium text-white/75 transition-colors hover:text-white"
                      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)' }}>
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Mobile filter drawer */}
        {showMobileFilters && (
          <>
            <div onClick={() => setShowMobileFilters(false)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 40, backdropFilter: 'blur(4px)' }} />
            <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50, borderRadius: '20px 20px 0 0', background: 'rgba(8,8,22,0.99)', border: '1px solid rgba(255,255,255,0.1)', padding: 24, maxHeight: '80vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, margin: 0 }}>Filters</h3>
                <button onClick={() => setShowMobileFilters(false)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', fontSize: 20, cursor: 'pointer' }}>✕</button>
              </div>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Category</label>
                <input type="text" value={filters.category} onChange={e => setFilter('category', e.target.value)}
                  placeholder="e.g. Coding"
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '10px 12px', fontSize: 14, outline: 'none' }} />
              </div>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Difficulty</label>
                <select value={filters.difficulty} onChange={e => setFilter('difficulty', e.target.value as typeof filters.difficulty)}
                  style={{ width: '100%', borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '10px 12px', fontSize: 14, outline: 'none' }}>
                  {DIFFICULTY_OPTIONS.map(opt => <option key={opt.value} value={opt.value} style={{ background: '#0a0a1a' }}>{opt.label}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 20 }}>
                <button onClick={() => { resetFilters(); setShowMobileFilters(false); }}
                  style={{ flex: 1, padding: '12px', borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', fontSize: 14, cursor: 'pointer' }}>
                  Reset
                </button>
                <button onClick={() => setShowMobileFilters(false)}
                  style={{ flex: 1, padding: '12px', borderRadius: 10, background: 'rgba(0,245,255,0.15)', border: '1px solid rgba(0,245,255,0.3)', color: '#00f5ff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                  Apply
                </button>
              </div>
            </div>
          </>
        )}

        {/* Loading skeleton */}
        {showSkeleton && (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-label="Loading courses">
            <LoadingSkeleton variant="course" count={6} />
          </div>
        )}

        {/* Error */}
        {error && !isLoading && (
          <div className="rounded-xl p-6 text-center text-sm text-red-400"
            style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }} role="alert">
            {error}
          </div>
        )}

        {/* Empty state */}
        {!isLoading && !showSkeleton && !error && courses.length === 0 && (
          <div className="py-12 text-center">
            <div className="mb-4 text-5xl">🔍</div>
            <h2 className="mb-2 text-xl font-bold text-white">
              {debouncedQuery ? `No results for "${debouncedQuery}"` : 'No courses found'}
            </h2>
            <p className="mb-6 text-sm text-white/40">
              {debouncedQuery
                ? "We don't have that course yet, but here are some related ones you might like."
                : 'Try adjusting your filters.'}
            </p>
            {debouncedQuery && (
              <button onClick={clearBrowseState}
                className="rounded-xl px-6 py-2.5 text-sm font-semibold text-white"
                style={{ background: 'rgba(0,245,255,0.1)', border: '1px solid rgba(0,245,255,0.3)' }}>
                Browse all courses
              </button>
            )}
          </div>
        )}

        {/* Course grid */}
        {!showSkeleton && courses.length > 0 && (
          <>
            <p className="text-sm text-white/40 mb-4">
              {debouncedQuery
                ? `Search results for "${debouncedQuery}" — ${courses.length} course${courses.length !== 1 ? 's' : ''} found`
                : `✨ Featured Courses — ${courses.length} available`}
            </p>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-label="Course results">
              {courses.map((course, idx) => (
                <CourseCard3D key={course.id}
                  title={course.title}
                  instructor={course.instructorName ?? 'Instructor'}
                  thumbnailUrl={getCourseImage(course)}
                  category={course.category}
                  animationDelay={Math.min(idx * 0.05, 0.4)}
                  onClick={() => router.push(`/courses/${course.id}`)} />
              ))}
            </div>
            {page < totalPages && (
              <div className="mt-8 flex justify-center">
                <button onClick={handleLoadMore} disabled={isLoading}
                  className="rounded-xl px-8 py-3 text-sm font-semibold text-white transition-all duration-200 disabled:opacity-50"
                  style={{ background: 'rgba(0,245,255,0.1)', border: '1px solid rgba(0,245,255,0.3)' }}>
                  {isLoading ? 'Loading…' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
