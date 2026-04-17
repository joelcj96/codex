'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import api, { ApiError } from '@/lib/api';
import { parseJWT } from '@/lib/auth';
import { buildLoginHref, getDefaultAuthenticatedPath, getSafeRedirectTarget } from '@/lib/redirects';

// Role options shown to the user
const ROLES = [
  { value: 'learner', label: 'Student', icon: '', desc: 'Learn new skills, earn certificates, build your career' },
  { value: 'instructor', label: 'Instructor', icon: '', desc: 'Create courses, teach students, share your expertise' },
  { value: 'employer', label: 'Employer', icon: '', desc: 'Post jobs, discover talent, hire skilled graduates' },
];

function RegisterPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();
  const redirectTarget = getSafeRedirectTarget(searchParams.get('redirect'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [role, setRole] = useState('learner');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Please enter your name.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setLoading(true);
    try {
      // Convert role to API format (uppercase)
      const apiRole = role.toUpperCase();
      const res = await api.post<{ data: { accessToken: string; onboardingRequired?: boolean } }>(
        '/auth/register',
        { displayName: name, email, password, role: apiRole },
        true
      );
      login(res.data.accessToken);
      const payload = parseJWT(res.data.accessToken);
      const r = payload?.role?.toUpperCase();
      if (res.data.onboardingRequired) {
        router.replace('/onboarding');
      } else {
        router.replace(redirectTarget ?? getDefaultAuthenticatedPath(r));
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message?.trim() || 'Please check your details and try again.');
      } else {
        setError('Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto' }}>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        style={{ borderRadius: 20, padding: '36px 32px', background: 'rgba(10,10,26,0.92)', border: '1px solid rgba(139,92,246,0.25)', boxShadow: '0 0 40px rgba(139,92,246,0.1)', backdropFilter: 'blur(20px)' }}>

        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <h1 style={{ color: '#fff', fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Create your account</h1>
          <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13 }}>Start learning for free today</p>
        </div>

        {/* Role selector */}
        <div style={{ marginBottom: 20 }}>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, marginBottom: 10, fontWeight: 500 }}>I am joining as a...</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            {ROLES.map((r) => (
              <button key={r.value} type="button" onClick={() => setRole(r.value)}
                style={{ padding: '12px 8px', borderRadius: 12, border: role === r.value ? '2px solid #8b5cf6' : '1px solid rgba(255,255,255,0.1)', background: role === r.value ? 'rgba(139,92,246,0.15)' : 'rgba(255,255,255,0.03)', cursor: 'pointer', textAlign: 'center', transition: 'all 0.2s' }}>
                <div style={{ fontSize: 22, marginBottom: 4 }}>{r.icon}</div>
                <div style={{ color: role === r.value ? '#8b5cf6' : 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: 600 }}>{r.label}</div>
              </button>
            ))}
          </div>
          <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 11, marginTop: 8, textAlign: 'center' }}>
            {ROLES.find(r => r.value === role)?.desc}
          </p>
        </div>

        {/* OAuth */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          <a href={`${API_BASE}/auth/oauth/google`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '10px 16px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.75)', fontSize: 13, textDecoration: 'none' }}>
            <svg width="16" height="16" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
            Continue with Google
          </a>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.08)' }} />
          <span style={{ color: 'rgba(255,255,255,0.25)', fontSize: 11 }}>or register with email</span>
          <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.08)' }} />
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[
            { id: 'name', label: 'Full name', type: 'text', value: name, onChange: setName, placeholder: 'Ada Lovelace', autoComplete: 'name' },
            { id: 'email', label: 'Email address', type: 'email', value: email, onChange: setEmail, placeholder: 'you@example.com', autoComplete: 'email' },
          ].map((f) => (
            <div key={f.id}>
              <label htmlFor={f.id} style={{ display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: 500, marginBottom: 6 }}>{f.label}</label>
              <input id={f.id} type={f.type} value={f.value} onChange={(e) => f.onChange(e.target.value)} placeholder={f.placeholder} autoComplete={f.autoComplete} required
                style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
            </div>
          ))}

          <div>
            <label htmlFor="password" style={{ display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: 500, marginBottom: 6 }}>
              Password (min. 8 characters)
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
                style={{ width: '100%', padding: '10px 72px 10px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.65)', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="confirm" style={{ display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: 500, marginBottom: 6 }}>
              Confirm password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="confirm"
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                required
                style={{ width: '100%', padding: '10px 72px 10px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.65)', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                {showConfirmPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error && (
            <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#f87171', fontSize: 12 }}>
              <strong style={{ fontWeight: 700 }}>Something went wrong.</strong> {error}
            </div>
          )}

          <button type="submit" disabled={loading}
            style={{ padding: '12px', borderRadius: 12, fontSize: 14, fontWeight: 600, color: '#000', border: 'none', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1, background: 'linear-gradient(135deg,#8b5cf6,#00f5ff)', marginTop: 4 }}>
            {loading ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: 16, fontSize: 12, color: 'rgba(255,255,255,0.35)' }}>
          Already have an account?{' '}
          <Link href={buildLoginHref(redirectTarget)} style={{ color: '#8b5cf6', textDecoration: 'none' }}>Sign in</Link>
        </p>
      </motion.div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div style={{ width: '100%', maxWidth: 480, margin: '0 auto' }}><div style={{ borderRadius: 20, padding: '36px 32px', background: 'rgba(10,10,26,0.92)', border: '1px solid rgba(139,92,246,0.25)', boxShadow: '0 0 40px rgba(139,92,246,0.1)', backdropFilter: 'blur(20px)', textAlign: 'center', color: 'rgba(255,255,255,0.5)' }}>Loading registration...</div></div>}>
      <RegisterPageContent />
    </Suspense>
  );
}
