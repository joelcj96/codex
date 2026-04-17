'use client';

/**
 * Login page — /login
 *
 * Renders a glassmorphic sign-in form on top of the persistent NeuralBackground.
 * Features:
 * - Email + password fields with validation
 * - Framer Motion staggered entrance animation
 * - OAuth buttons for Google and GitHub (server-side redirect)
 * - Wired to POST /api/v1/auth/login via the api.ts client
 * - Stores access token in memory via AuthContext.login()
 * - Refresh token is set as an httpOnly cookie by the server
 *
 * Requirements: 1.1, 1.2, 1.3
 */

import { Suspense, useState, useEffect, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';

import GlassCard from '@/components/GlassCard';
import { useAuth } from '@/contexts/AuthContext';
import api, { ApiError } from '@/lib/api';
import { buildRegisterHref, getDefaultAuthenticatedPath, getSafeRedirectTarget } from '@/lib/redirects';

// ─── Animation variants ───────────────────────────────────────────────────────

/** Stagger container — children animate in sequence */
const containerVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.08 },
  },
};

/** Each form field fades in and slides up */
const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
};

// ─── OAuth base URL ───────────────────────────────────────────────────────────

const API_BASE =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) ||
  'http://localhost:4000/api/v1';

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * LoginPage renders the sign-in form.
 *
 * On successful login the access token is stored in memory via AuthContext
 * and the user is redirected to /home.
 */
function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();
  const redirectTarget = getSafeRedirectTarget(searchParams.get('redirect'));

  // ── Form state ─────────────────────────────────────────────────────────────
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Consume OAuth callback token once and continue with normal app flow.
  useEffect(() => {
    const oauthCode = searchParams.get('code');
    if (!oauthCode) return;

    let cancelled = false;

    const exchangeOAuthCode = async () => {
      try {
        const res = await api.post<{ data: { accessToken: string } }>(
          '/auth/oauth/exchange',
          { code: oauthCode },
          true,
        );

        if (cancelled || !res.data?.accessToken) return;

        login(res.data.accessToken);
        const payload = (await import('@/lib/auth')).parseJWT(res.data.accessToken);
        const role = payload?.role?.toUpperCase();
        router.replace(redirectTarget ?? getDefaultAuthenticatedPath(role));
      } catch {
        if (!cancelled) {
          setError('OAuth sign-in failed. Please try again.');
        }
      }
    };

    void exchangeOAuthCode();

    return () => {
      cancelled = true;
    };
  }, [searchParams, login, redirectTarget, router]);

  // ── Submit handler ─────────────────────────────────────────────────────────

  /**
   * Handle form submission.
   * Calls POST /api/v1/auth/login, stores the access token in memory,
   * and redirects to /home on success.
   */
  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      // skipAuth=true — no access token needed for the login endpoint
      const res = await api.post<{ data: { accessToken: string; expiresIn: number } }>(
        '/auth/login',
        { email, password },
        true
      );

      // Store access token in memory via AuthContext (Req 1.3)
      // Refresh token is set as httpOnly cookie by the server
      login(res.data.accessToken);

      // Role-based redirect: send each user type to their appropriate page
      const payload = (await import('@/lib/auth')).parseJWT(res.data.accessToken);
      const role = payload?.role?.toUpperCase();
      router.replace(redirectTarget ?? getDefaultAuthenticatedPath(role));
    } catch (err) {
      if (err instanceof ApiError) {
        const message = err.message?.trim() || 'Please check your details and try again.';
        setError(message);
      } else {
        setError('Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <GlassCard glowColor="cyan" animationDelay={0.1}>
      {/* Page heading */}
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
        className="space-y-6"
      >
        {/* Title */}
        <motion.div variants={itemVariants} className="text-center">
          <h1 className="font-display text-2xl font-bold text-white">
            Welcome back
          </h1>
          <p className="mt-1 text-sm text-white/50">
            Sign in to continue learning
          </p>
        </motion.div>

        {/* OAuth buttons */}
        <motion.div variants={itemVariants} className="space-y-3">
          {/* Google OAuth — redirects to server-side Passport.js handler */}
          <a
            href={`${API_BASE}/auth/oauth/google`}
            className="
              flex w-full items-center justify-center gap-3 rounded-xl
              border border-white/10 bg-white/5 px-4 py-2.5
              text-sm font-medium text-white/80
              transition-colors duration-200
              hover:border-white/20 hover:bg-white/10
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f5ff]
            "
          >
            {/* Google "G" icon */}
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Continue with Google
          </a>

          {/* GitHub OAuth — redirects to server-side Passport.js handler */}
          <a
            href={`${API_BASE}/auth/oauth/github`}
            className="
              flex w-full items-center justify-center gap-3 rounded-xl
              border border-white/10 bg-white/5 px-4 py-2.5
              text-sm font-medium text-white/80
              transition-colors duration-200
              hover:border-white/20 hover:bg-white/10
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f5ff]
            "
          >
            {/* GitHub mark icon */}
            <svg className="h-4 w-4 fill-white" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5.99.11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 3-.4c1.02 0 2.04.14 3 .4 2.28-1.55 3.29-1.23 3.29-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.83.58C20.57 21.8 24 17.3 24 12c0-6.63-5.37-12-12-12z" />
            </svg>
            Continue with GitHub
          </a>
        </motion.div>

        {/* Divider */}
        <motion.div variants={itemVariants} className="flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs text-white/30">or sign in with email</span>
          <div className="h-px flex-1 bg-white/10" />
        </motion.div>

        {/* Email / password form */}
        <motion.form
          variants={itemVariants}
          onSubmit={handleSubmit}
          className="space-y-4"
          noValidate
        >
          {/* Email field */}
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-medium text-white/60"
            >
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="
                w-full rounded-xl border border-white/10 bg-white/5
                px-4 py-2.5 text-sm text-white placeholder-white/25
                transition-colors duration-200
                focus:border-[#00f5ff]/50 focus:bg-white/8 focus:outline-none
              "
            />
          </div>

          {/* Password field */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="text-xs font-medium text-white/60"
              >
                Password
              </label>
              {/* Forgot password link */}
              <Link
                href="/forgot-password"
                className="text-xs text-[#00f5ff]/70 hover:text-[#00f5ff] transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="
                  w-full rounded-xl border border-white/10 bg-white/5
                  px-4 py-2.5 pr-20 text-sm text-white placeholder-white/25
                  transition-colors duration-200
                  focus:border-[#00f5ff]/50 focus:bg-white/8 focus:outline-none
                "
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-white/60 transition-colors hover:text-white"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {/* Error message */}
          {error && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400"
              role="alert"
            >
              <strong className="font-semibold">Something went wrong.</strong> {error}
            </motion.p>
          )}

          {/* Submit button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="
              w-full rounded-xl px-4 py-2.5 text-sm font-semibold
              text-dark-900 transition-all duration-200
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f5ff]
              disabled:cursor-not-allowed disabled:opacity-50
            "
            style={{
              background: isSubmitting
                ? 'rgba(0,245,255,0.4)'
                : 'linear-gradient(135deg, #00f5ff, #8b5cf6)',
              boxShadow: isSubmitting ? 'none' : '0 0 20px rgba(0,245,255,0.3)',
            }}
          >
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </motion.form>

        {/* Register link */}
        <motion.p
          variants={itemVariants}
          className="text-center text-xs text-white/40"
        >
          Don&apos;t have an account?{' '}
          <Link
            href={buildRegisterHref(redirectTarget)}
            className="text-[#00f5ff]/80 hover:text-[#00f5ff] transition-colors"
          >
            Create one
          </Link>
        </motion.p>
      </motion.div>
    </GlassCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<GlassCard glowColor="cyan" animationDelay={0.1}><div className="py-10 text-center text-sm text-white/50">Loading sign-in...</div></GlassCard>}>
      <LoginPageContent />
    </Suspense>
  );
}
