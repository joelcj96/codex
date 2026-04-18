/**
 * Auth Router
 * ===========
 * Defines all authentication endpoints under `/api/v1/auth/`:
 *
 *   POST /register                    â€” create account, return tokens
 *   POST /login                       â€” verify credentials, return tokens (with lockout)
 *   POST /refresh                     â€” exchange refresh token for new access token
 *   POST /logout                      â€” invalidate refresh token
 *   POST /password-reset/request      â€” send password reset email (Req 1.7)
 *   POST /password-reset/confirm      â€” validate token, update password (Req 1.7)
 *   GET  /oauth/:provider             â€” redirect to OAuth provider (Req 1.1)
 *   GET  /oauth/:provider/callback    â€” handle OAuth callback, issue tokens (Req 1.1)
 *
 * Request validation is handled by Zod schemas before the service layer is
 * called. This ensures the service always receives well-typed, validated data.
 *
 * Refresh token delivery:
 *   The refresh token is set as an httpOnly, Secure, SameSite=Strict cookie
 *   so it is never accessible to JavaScript (XSS protection). The access token
 *   is returned in the JSON response body for the client to store in memory.
 *
 * Error mapping:
 *   EmailAlreadyInUseError    â†’ 409 Conflict
 *   InvalidCredentialsError   â†’ 401 Unauthorized
 *   AccountLockedError        â†’ 423 Locked (with unlocksAt)
 *   InvalidRefreshTokenError  â†’ 401 Unauthorized
 *   InvalidResetTokenError    â†’ 400 Bad Request
 *   ZodError                  â†’ 422 Unprocessable Entity
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { z, ZodError } from 'zod';
import passport from 'passport';
import {
  register,
  login,
  refresh,
  logout,
  requestPasswordReset,
  confirmPasswordReset,
  EmailAlreadyInUseError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  AccountLockedError,
  InvalidResetTokenError,
  UserModerationError,
  type AuthTokens,
  type RegisterResult,
} from '../services/auth.service.js';
import { logger } from '../lib/logger.js';
import { REFRESH_TOKEN_TTL_SECONDS } from '../lib/constants.js';
import { getRedis } from '../lib/redis.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for all auth endpoints.
 * Mounted at `/api/v1/auth` in routes/index.ts.
 */
const authRouter = Router();

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Schema for POST /register request body.
 * Validates email format and minimum password length (Req 1.2).
 */
const RegisterSchema = z.object({
  email: z.string().email('Must be a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  displayName: z.string().min(1, 'Display name is required').max(100),
});

/**
 * Schema for POST /login request body.
 */
const LoginSchema = z.object({
  email: z.string().email('Must be a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

/**
 * Schema for POST /password-reset/request body.
 */
const PasswordResetRequestSchema = z.object({
  email: z.string().email('Must be a valid email address'),
});

/**
 * Schema for POST /password-reset/confirm body.
 */
const PasswordResetConfirmSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

const OAuthExchangeSchema = z.object({
  code: z.string().min(1, 'OAuth exchange code is required'),
});

function oauthExchangeKey(code: string): string {
  return `auth:oauth-exchange:${code}`;
}

// ---------------------------------------------------------------------------
// Cookie configuration helper
// ---------------------------------------------------------------------------

/**
 * Returns the cookie options for the refresh token httpOnly cookie.
 * In production, the frontend and API can live on different domains, so the
 * refresh cookie must be cross-site compatible.
 */
function refreshCookieOptions() {
  const isProduction = process.env['NODE_ENV'] === 'production';

  return {
    httpOnly: true,                                    // Not accessible via JS (XSS protection)
    secure: isProduction,                              // HTTPS only in production
    sameSite: (isProduction ? 'none' : 'strict') as const,
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,          // Convert seconds to milliseconds
    path: '/api/v1/auth',                              // Scope cookie to auth routes only
  };
}

// ---------------------------------------------------------------------------
// Helper: extract refresh token from cookie or body
// ---------------------------------------------------------------------------

/**
 * Reads the refresh token from the `refreshToken` httpOnly cookie.
 * Falls back to `req.body.refreshToken` for clients that cannot use cookies
 * (e.g. mobile apps, API testing tools).
 */
function extractRefreshToken(req: Request): string | undefined {
  // Primary: parse Cookie header for the refreshToken cookie.
  // This keeps auth flows working even when cookie-parser is not installed.
  const cookieHeader = req.headers['cookie'];
  const cookieString = Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader;
  const cookieToken = cookieString
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('refreshToken='))
    ?.slice('refreshToken='.length);
  if (cookieToken) return cookieToken;

  // Fallback: request body (for non-browser clients)
  const bodyToken = req.body?.refreshToken as string | undefined;
  return bodyToken;
}

// ---------------------------------------------------------------------------
// Helper: set tokens and respond
// ---------------------------------------------------------------------------

/**
 * Sets the refresh token cookie and returns the access token in the response body.
 * Extracted as a helper to avoid duplication across login/register/OAuth routes.
 *
 * @param res                - Express response object
 * @param tokens             - The token pair from the auth service
 * @param status             - HTTP status code (default 200)
 * @param onboardingRequired - When true, include the onboarding flag in the response
 *                             body so the frontend can redirect to the onboarding flow.
 */
function sendTokenResponse(
  res: Response,
  tokens: AuthTokens,
  status = 200,
  onboardingRequired?: boolean,
): void {
  // Set refresh token as httpOnly cookie (not in response body)
  res.cookie('refreshToken', tokens.refreshToken, refreshCookieOptions());

  // Return access token in response body, plus optional onboarding flag
  res.status(status).json({
    data: {
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      // Only include onboardingRequired when explicitly set to avoid confusion
      ...(onboardingRequired !== undefined && { onboardingRequired }),
    },
  });
}

// ---------------------------------------------------------------------------
// POST /register
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/auth/register
 *
 * Creates a new user account and returns a token pair.
 *
 * Request body:
 *   { email: string, password: string (â‰¥8 chars), displayName: string }
 *
 * Response 201:
 *   { data: { accessToken, expiresIn } }
 *   Set-Cookie: refreshToken=<token>; HttpOnly; Secure; SameSite=Strict
 *
 * Errors:
 *   422 â€” validation failed (invalid email, short password)
 *   409 â€” email already registered
 */
authRouter.post(
  '/register',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Validate request body with Zod
      const { email, password, displayName } = RegisterSchema.parse(req.body);

      // Extract optional role from body — defaults to LEARNER if not provided
      // LEARNER, INSTRUCTOR, and EMPLOYER are allowed via self-registration
      const rawRole = (req.body as Record<string, unknown>)['role'];
      const role: 'LEARNER' | 'INSTRUCTOR' | 'EMPLOYER' =
        rawRole === 'INSTRUCTOR' ? 'INSTRUCTOR' : 
        rawRole === 'EMPLOYER' ? 'EMPLOYER' :
        'LEARNER';

      // Delegate to the auth service
      const result = await register(email, password, displayName, role);

      // Send token response with 201 Created.
      // Pass onboardingRequired so the frontend knows to redirect to the
      // onboarding flow (interests + learning goals) for new users.
      sendTokenResponse(res, result, 201, result.onboardingRequired);
    } catch (err) {
      if (err instanceof ZodError) {
        // Validation error â€” map Zod issues to field-level errors
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }

      if (err instanceof EmailAlreadyInUseError) {
        res.status(409).json({ error: 'Email already in use' });
        return;
      }

      // Unexpected error â€” pass to global error handler
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /login
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/auth/login
 *
 * Authenticates a user and returns a rotated token pair.
 * Checks for account lockout before verifying credentials (Req 1.6).
 *
 * Request body:
 *   { email: string, password: string }
 *
 * Response 200:
 *   { data: { accessToken, expiresIn } }
 *   Set-Cookie: refreshToken=<token>; HttpOnly; Secure; SameSite=Strict
 *
 * Errors:
 *   422 â€” validation failed
 *   401 â€” invalid credentials
 *   423 â€” account locked (with unlocksAt in body)
 */
authRouter.post(
  '/login',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Validate request body
      const { email, password } = LoginSchema.parse(req.body);

      // Delegate to the auth service (includes lockout check)
      const tokens = await login(email, password);

      // Send token response
      sendTokenResponse(res, tokens, 200);
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }

      if (err instanceof AccountLockedError) {
        // HTTP 423 Locked â€” account is temporarily locked (Req 1.6)
        res.status(423).json({
          error: 'Account locked',
          unlocksAt: err.unlocksAt.toISOString(),
        });
        return;
      }

      if (err instanceof UserModerationError) {
        res.status(403).json({
          error: err.action === 'BLOCK' ? 'Account blocked' : 'Account temporarily banned',
          message: err.reason,
          action: err.action,
          ...(err.expiresAt ? { expiresAt: err.expiresAt.toISOString() } : {}),
        });
        return;
      }

      if (err instanceof InvalidCredentialsError) {
        // Use a generic message to prevent email enumeration (Req 1.5)
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /refresh
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/auth/refresh
 *
 * Exchanges a valid refresh token for a new access token.
 * The old refresh token is invalidated and a new one is issued (rotation).
 *
 * The refresh token is read from the httpOnly cookie or request body.
 *
 * Response 200:
 *   { data: { accessToken, expiresIn } }
 *   Set-Cookie: refreshToken=<new token>; HttpOnly; Secure; SameSite=Strict
 *
 * Errors:
 *   401 â€” refresh token missing, invalid, or expired
 */
authRouter.post(
  '/oauth/exchange',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { code } = OAuthExchangeSchema.parse(req.body);
      const redis = await getRedis();
      const payload = await redis.get(oauthExchangeKey(code));

      if (!payload) {
        res.status(401).json({ error: 'OAuth exchange code is invalid or expired' });
        return;
      }

      await redis.del(oauthExchangeKey(code));
      const tokens = JSON.parse(payload) as AuthTokens;
      sendTokenResponse(res, tokens, 200);
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(err.errors.map((e) => [e.path.join('.'), e.message])),
        });
        return;
      }

      next(err);
    }
  },
);

authRouter.post(
  '/refresh',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Extract refresh token from cookie or body
      const refreshToken = extractRefreshToken(req);
      if (!refreshToken) {
        res.status(401).json({ error: 'Refresh token is required' });
        return;
      }

      // Delegate to the auth service (validates JWT + Redis lookup + rotation)
      const tokens = await refresh(refreshToken);

      // Send token response
      sendTokenResponse(res, tokens, 200);
    } catch (err) {
      if (err instanceof InvalidRefreshTokenError) {
        res.status(401).json({ error: 'Invalid refresh token' });
        return;
      }

      if (err instanceof UserModerationError) {
        res.status(403).json({
          error: err.action === 'BLOCK' ? 'Account blocked' : 'Account temporarily banned',
          message: err.reason,
          action: err.action,
          ...(err.expiresAt ? { expiresAt: err.expiresAt.toISOString() } : {}),
        });
        return;
      }

      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /logout
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/auth/logout
 *
 * Invalidates the user's refresh token, ending their session.
 * The refresh token is deleted from Redis so it cannot be reused (Req 1.9).
 *
 * The refresh token is read from the httpOnly cookie or request body.
 *
 * Response 204: No Content (session ended)
 *
 * Note: We return 204 even if the token was not found in Redis â€” idempotent
 * logout is safer UX (the user is effectively already logged out).
 */
authRouter.post(
  '/logout',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const refreshToken = extractRefreshToken(req);

      if (refreshToken) {
        // Invalidate the token in Redis
        await logout(refreshToken);
      } else {
        logger.debug('Logout called without a refresh token');
      }

      // Clear the cookie regardless of whether a token was provided
      res.clearCookie('refreshToken', {
        httpOnly: true,
        secure: process.env['NODE_ENV'] === 'production',
        sameSite: 'strict',
        path: '/api/v1/auth',
      });

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /password-reset/request
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/auth/password-reset/request
 *
 * Initiates a password reset by sending a reset link to the user's email.
 * Always returns 200 regardless of whether the email exists (prevents enumeration).
 *
 * Request body:
 *   { email: string }
 *
 * Response 200:
 *   { message: "If that email is registered, a reset link has been sent." }
 *
 * Errors:
 *   422 â€” validation failed (invalid email format)
 */
authRouter.post(
  '/password-reset/request',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Validate request body
      const { email } = PasswordResetRequestSchema.parse(req.body);

      // Delegate to the auth service â€” silently succeeds if email not found
      await requestPasswordReset(email);

      // Always return 200 to prevent email enumeration (Req 1.5 principle)
      res.status(200).json({
        message: 'If that email is registered, a reset link has been sent.',
      });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }

      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /password-reset/confirm
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/auth/password-reset/confirm
 *
 * Confirms a password reset using the token from the reset email.
 * Validates the token, updates the password, and deletes the token.
 *
 * Request body:
 *   { token: string, newPassword: string (â‰¥8 chars) }
 *
 * Response 200:
 *   { message: "Password has been reset successfully." }
 *
 * Errors:
 *   400 â€” invalid or expired reset token
 *   422 â€” validation failed
 */
authRouter.post(
  '/password-reset/confirm',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Validate request body
      const { token, newPassword } = PasswordResetConfirmSchema.parse(req.body);

      // Delegate to the auth service
      await confirmPasswordReset(token, newPassword);

      res.status(200).json({ message: 'Password has been reset successfully.' });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }

      if (err instanceof InvalidResetTokenError) {
        res.status(400).json({ error: 'Invalid or expired reset token' });
        return;
      }

      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /oauth/:provider â€” initiate OAuth flow
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/auth/oauth/:provider
 *
 * Redirects the user to the OAuth provider's authorization page.
 * Supported providers: "google", "github"
 *
 * The Passport strategy handles the redirect automatically.
 *
 * Response: 302 redirect to provider's auth page
 *
 * Errors:
 *   400 â€” unsupported provider
 */
authRouter.get(
  '/oauth/:provider',
  (req: Request, res: Response, next: NextFunction): void => {
    const { provider } = req.params;

    // Validate the provider is supported
    if (provider !== 'google' && provider !== 'github') {
      res.status(400).json({ error: `Unsupported OAuth provider: ${provider}` });
      return;
    }

    // Delegate to Passport â€” it will redirect to the provider's auth page
    // The scope is configured in the strategy definition in passport.ts
    passport.authenticate(provider, {
      session: false, // We use JWT, not sessions
    })(req, res, next);
  },
);

// ---------------------------------------------------------------------------
// GET /oauth/:provider/callback â€” handle OAuth callback
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/auth/oauth/:provider/callback
 *
 * Handles the OAuth callback from the provider.
 * Passport verifies the code, calls findOrCreateOAuthUser, and the "user"
 * object (which is actually our AuthTokens) is passed to this handler.
 *
 * On success: redirects to the frontend with the access token in the query string.
 * On failure: redirects to the frontend login page with an error.
 *
 * Response: 302 redirect to frontend
 */
authRouter.get(
  '/oauth/:provider/callback',
  (req: Request, res: Response, next: NextFunction): void => {
    const { provider } = req.params;

    // Validate the provider is supported
    if (provider !== 'google' && provider !== 'github') {
      res.status(400).json({ error: `Unsupported OAuth provider: ${provider}` });
      return;
    }

    // Use Passport to handle the callback
    // failureRedirect sends the user to the login page if OAuth fails
    const frontendUrl = process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';

    passport.authenticate(provider, {
      session: false, // We use JWT, not sessions
      failureRedirect: `${frontendUrl}/login?error=oauth_failed`,
    })(req, res, (err: unknown) => {
      if (err) {
        logger.error('OAuth callback error', {
          provider,
          error: err instanceof Error ? err.message : String(err),
        });
        res.redirect(`${frontendUrl}/login?error=oauth_failed`);
        return;
      }

      // req.user is the AuthTokens object set by the Passport strategy
      // (we pass tokens as the "user" in the strategy's done() callback)
      const tokens = req.user as unknown as AuthTokens;
      if (!tokens?.accessToken) {
        res.redirect(`${frontendUrl}/login?error=oauth_failed`);
        return;
      }

      const oauthCode = randomUUID();
      void getRedis()
        .then((redis) => redis.set(oauthExchangeKey(oauthCode), JSON.stringify(tokens), { EX: 60 }))
        .then(() => {
          res.redirect(`${frontendUrl}/login?oauth=1&code=${oauthCode}`);
        })
        .catch((exchangeError) => {
          logger.error('OAuth exchange staging failed', {
            provider,
            error: exchangeError instanceof Error ? exchangeError.message : String(exchangeError),
          });
          res.redirect(`${frontendUrl}/login?error=oauth_failed`);
        });
    });
  },
);

export default authRouter;

