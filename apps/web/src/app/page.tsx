'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/contexts/I18nContext';

const ExplodingBook = dynamic(() => import('@/components/ExplodingBook'), {
  ssr: false,
  loading: () => (
    <div style={{ display: 'flex', height: 400, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 40, height: 40, borderRadius: '50%', border: '2px solid transparent', borderTopColor: '#00f5ff', animation: 'spin 1s linear infinite' }} />
    </div>
  ),
});

const LANGS = [
  { code: 'en', label: 'EN', flag: 'English' },
];

function LangSwitcher() {
  const { locale, setLocale } = useTranslation();
  const [open, setOpen] = useState(false);
  const current = LANGS.find(l => l.code === locale) ?? LANGS[0]!;
  return (
    <div style={{ position: 'relative' }}>
      <button onClick={() => setOpen(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.7)', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>
         {current.label}
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '110%', right: 0, borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(10,10,26,0.97)', minWidth: 130, zIndex: 100 }}>
          {LANGS.map(l => (
            <button key={l.code} onClick={() => { setLocale('en'); setOpen(false); }}
              style={{ display: 'block', width: '100%', padding: '10px 16px', textAlign: 'left', fontSize: 13, color: locale === l.code ? '#00f5ff' : 'rgba(255,255,255,0.7)', background: locale === l.code ? 'rgba(0,245,255,0.08)' : 'transparent', border: 'none', cursor: 'pointer', fontWeight: locale === l.code ? 600 : 400 }}>
              {l.label}  {l.flag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ResponsiveLabel({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="label-full">{full}</span>
      <span className="label-short">{short}</span>
    </>
  );
}

interface CourseInfo { title: string; category: string }

function LoginPromptModal({ course, onClose }: { course: CourseInfo; onClose: () => void }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(5,5,16,0.88)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}>
      <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }}
        style={{ width: '100%', maxWidth: 380, borderRadius: 20, padding: 'clamp(24px,5vw,40px)', textAlign: 'center', background: 'rgba(10,10,26,0.98)', border: '1px solid rgba(0,245,255,0.25)', boxShadow: '0 0 60px rgba(0,245,255,0.12)' }}
        onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 48, marginBottom: 12 }}></div>
        <h3 style={{ color: '#fff', fontSize: 20, fontWeight: 700, marginBottom: 4 }}>{course.title}</h3>
        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12, marginBottom: 8 }}>{course.category}</p>
        <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, marginBottom: 24 }}>Create a free account to start this course. All courses are free to study.</p>
        <div style={{ display: 'flex', gap: 12 }}>
          <Link href="/register" style={{ flex: 1, borderRadius: 12, padding: '10px 0', fontSize: 14, fontWeight: 600, color: '#000', textAlign: 'center', textDecoration: 'none', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)' }}>Sign up free</Link>
          <Link href="/login" style={{ flex: 1, borderRadius: 12, padding: '10px 0', fontSize: 14, color: 'rgba(255,255,255,0.7)', textAlign: 'center', textDecoration: 'none', border: '1px solid rgba(255,255,255,0.12)' }}>Sign in</Link>
        </div>
        <button onClick={onClose} style={{ marginTop: 16, fontSize: 12, color: 'rgba(255,255,255,0.25)', background: 'none', border: 'none', cursor: 'pointer' }}>Maybe later</button>
      </motion.div>
    </motion.div>
  );
}

const COURSES = [
  { title: 'Python for Everybody', category: 'Programming', instructor: 'Dr. Chuck - Coursera', color: '#00f5ff' },
  { title: 'Machine Learning Crash Course', category: 'AI & Data Science', instructor: 'Google', color: '#8b5cf6' },
  { title: 'CS50: Intro to Computer Science', category: 'Computer Science', instructor: 'Harvard - edX', color: '#10b981' },
  { title: 'The Web Developer Bootcamp', category: 'Web Development', instructor: 'Colt Steele', color: '#f59e0b' },
  { title: 'React - The Complete Guide', category: 'Frontend', instructor: 'Maximilian Schwarzmuller', color: '#00f5ff' },
  { title: 'SQL for Data Analysis', category: 'Data Science', instructor: 'Mode Analytics', color: '#8b5cf6' },
  { title: 'Digital Marketing Fundamentals', category: 'Business', instructor: 'Google Digital Garage', color: '#10b981' },
  { title: 'UI/UX Design Essentials', category: 'Design', instructor: 'Figma Community', color: '#ec4899' },
  { title: 'Introduction to Cybersecurity', category: 'Security', instructor: 'Cisco NetAcad', color: '#f59e0b' },
  { title: 'Entrepreneurship 101', category: 'Business', instructor: 'MIT OpenCourseWare', color: '#00f5ff' },
  { title: 'Data Structures and Algorithms', category: 'Computer Science', instructor: 'Stanford Coursera', color: '#8b5cf6' },
  { title: 'Graphic Design Masterclass', category: 'Design', instructor: 'Lindsay Marsh', color: '#ec4899' },
];

export default function LandingPage() {
  const [selected, setSelected] = useState<CourseInfo | null>(null);
  const pick = useCallback((c: CourseInfo) => setSelected(c), []);

  return (
    <div style={{ minHeight: '100vh' }}>
      <AnimatePresence>{selected && <LoginPromptModal course={selected} onClose={() => setSelected(null)} />}</AnimatePresence>

      <nav className="landing-nav" style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px clamp(12px,4vw,48px)', background: 'rgba(5,5,16,0.9)', backdropFilter: 'blur(16px)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <span style={{ color: '#00f5ff', fontWeight: 700, fontSize: 'clamp(15px,4vw,18px)', whiteSpace: 'nowrap' }}>Codex</span>
        <div className="landing-nav-actions" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <LangSwitcher />
          <Link className="landing-nav-link" href="/login" style={{ color: 'rgba(255,255,255,0.6)', padding: '8px clamp(10px,3vw,20px)', borderRadius: 8, fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap' }}>
            <ResponsiveLabel full="Sign in" short="Sign in" />
          </Link>
          <Link className="landing-nav-link landing-nav-link-primary" href="/register" style={{ background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', padding: '8px clamp(10px,3vw,20px)', borderRadius: 8, fontSize: 14, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' }}>
            <ResponsiveLabel full="Get Started" short="Start" />
          </Link>
        </div>
      </nav>

      <section className="landing-hero" style={{ position: 'relative', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '120px 24px 60px', overflow: 'hidden' }}>
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at 18% 22%, rgba(0,245,255,0.16), transparent 28%), radial-gradient(circle at 82% 28%, rgba(16,185,129,0.14), transparent 26%), linear-gradient(180deg, rgba(5,5,16,0.42) 0%, rgba(5,5,16,0.72) 62%, #050510 100%)',
          }}
        />

        <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: 1120, margin: '0 auto' }}>
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
            className="landing-badge"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 999, padding: '6px 16px', fontSize: 12, fontWeight: 500, background: 'rgba(0,245,255,0.08)', border: '1px solid rgba(0,245,255,0.2)', color: '#00f5ff', marginBottom: 24, boxShadow: '0 18px 48px rgba(0, 8, 24, 0.28)' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#00f5ff' }} />
            <ResponsiveLabel
              full="AI-Powered Learning - Free to Study - Pay Only for Certificates"
              short="AI Learning • Free Study • Paid Certificates"
            />
          </motion.div>

          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }}
            style={{ fontSize: 'clamp(40px,7vw,80px)', fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.03em', marginBottom: 24, maxWidth: 900, marginInline: 'auto' }}>
            <span style={{ color: '#fff' }}>Learn anything.</span><br />
            <span style={{ background: 'linear-gradient(135deg,#00f5ff 0%,#8b5cf6 50%,#10b981 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>Prove everything.</span>
          </motion.h1>

          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
            style={{ fontSize: 'clamp(15px,3.8vw,18px)', color: 'rgba(255,255,255,0.58)', maxWidth: 560, lineHeight: 1.7, marginBottom: 40, marginInline: 'auto' }}>
            Study every course for free. Pay $10-$50 only when you want a verified certificate.
          </motion.p>

          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.3 }}
            className="landing-hero-cta"
            style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 60 }}>
            <Link className="landing-hero-cta-link" href="/register" style={{ background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', padding: '14px clamp(18px,6vw,36px)', borderRadius: 12, fontSize: 16, fontWeight: 700, textDecoration: 'none', boxShadow: '0 0 30px rgba(0,245,255,0.3)' }}>Start Learning Free</Link>
            <Link className="landing-hero-cta-link" href="/login" style={{ color: 'rgba(255,255,255,0.74)', padding: '14px clamp(18px,6vw,36px)', borderRadius: 12, fontSize: 16, textDecoration: 'none', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(7, 12, 26, 0.32)', backdropFilter: 'blur(14px)' }}>Sign In</Link>
          </motion.div>

          <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.4 }} style={{ width: '100%', maxWidth: 560, marginInline: 'auto' }}>
            <ExplodingBook />
            <p style={{ marginTop: 8, fontSize: 12, color: 'rgba(255,255,255,0.24)' }}>Hover over the book to explore</p>
          </motion.div>
        </div>
      </section>

      <section style={{ padding: '60px 24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 16, maxWidth: 700, margin: '0 auto' }}>
          {[{ value: '500+', label: 'Free Courses' }, { value: '50K+', label: 'Learners' }, { value: '$10', label: 'Certificate Fee' }, { value: '100%', label: 'Free to Study' }].map((s, i) => (
            <motion.div key={s.label} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.08 }}
              style={{ borderRadius: 16, padding: '20px 16px', textAlign: 'center', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <div style={{ fontSize: 32, fontWeight: 800, background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text', marginBottom: 4 }}>{s.value}</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>{s.label}</div>
            </motion.div>
          ))}
        </div>
      </section>

      <section style={{ padding: '40px 24px 80px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 40 }}>
            <h2 style={{ fontSize: 36, fontWeight: 800, color: '#fff', marginBottom: 12 }}>Top Free Courses</h2>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 15 }}>Click any course to get started - completely free to study</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 16 }}>
            {COURSES.map((c) => (
              <motion.button key={c.title} whileHover={{ y: -4, scale: 1.02 }}
                onClick={() => pick({ title: c.title, category: c.category })}
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: 20, textAlign: 'left', cursor: 'pointer', width: '100%' }}>
                <div style={{ width: 40, height: 4, borderRadius: 2, background: c.color, marginBottom: 12 }} />
                <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 6 }}>{c.title}</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 12 }}>{c.instructor}</div>
                <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: `${c.color}20`, color: c.color, border: `1px solid ${c.color}40` }}>{c.category}</span>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: '60px 24px 100px', textAlign: 'center' }}>
        <div style={{ maxWidth: 560, margin: '0 auto', borderRadius: 24, padding: 'clamp(28px,8vw,60px) clamp(20px,6vw,40px)', background: 'rgba(0,245,255,0.05)', border: '1px solid rgba(0,245,255,0.2)' }}>
          <h2 style={{ color: '#fff', fontSize: 'clamp(26px,7vw,32px)', fontWeight: 800, marginBottom: 16 }}>Ready to start?</h2>
          <p style={{ color: 'rgba(255,255,255,0.5)', marginBottom: 32 }}>Join thousands of learners. Study free, earn certificates.</p>
          <Link href="/register" style={{ background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', padding: '16px clamp(22px,8vw,48px)', borderRadius: 12, fontSize: 16, fontWeight: 700, textDecoration: 'none' }}>Create Free Account</Link>
        </div>
      </section>

      <footer style={{ borderTop: '1px solid rgba(255,255,255,0.05)', padding: '32px 24px', textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.2)' }}>
        Codex - AI E-Learning Platform - All courses free to study - Pay only for certificates
      </footer>

      <style jsx>{`
        .label-short {
          display: none;
        }

        @media (max-width: 420px) {
          .landing-nav {
            align-items: stretch !important;
            justify-content: flex-start !important;
            gap: 8px !important;
          }

          .landing-nav-actions {
            width: 100%;
            justify-content: space-between !important;
            gap: 6px !important;
          }

          .landing-nav-link {
            padding: 7px 10px !important;
            font-size: 13px !important;
          }

          .landing-nav-link-primary {
            font-weight: 700;
          }

          .landing-hero {
            padding-top: 158px !important;
          }

          .landing-badge {
            width: 100%;
            justify-content: center;
            text-align: center;
            line-height: 1.5;
            border-radius: 14px !important;
          }

          .landing-hero-cta {
            width: 100%;
          }

          .landing-hero-cta-link {
            width: 100%;
          }
        }

        @media (max-width: 320px) {
          .landing-nav-link {
            font-size: 12px !important;
            padding: 6px 8px !important;
          }

          .landing-badge {
            font-size: 11px !important;
            padding: 6px 10px !important;
          }

          .label-full {
            display: none;
          }

          .label-short {
            display: inline;
          }
        }
      `}</style>
    </div>
  );
}
