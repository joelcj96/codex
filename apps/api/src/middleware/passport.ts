/**
 * Passport.js Strategy Configuration
 * ====================================
 * Configures OAuth 2.0 strategies for Google and GitHub authentication (Req 1.1).
 *
 * Strategies registered:
 *   - google: passport-google-oauth20 — uses GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET
 *   - github: passport-github2 — uses GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET
 *
 * OAuth flow:
 *   1. User visits GET /api/v1/auth/oauth/:provider
 *   2. Passport redirects to the provider's authorization page
 *   3. Provider redirects back to GET /api/v1/auth/oauth/:provider/callback
 *   4. Passport calls the strategy's verify callback with the user's profile
 *   5. findOrCreateOAuthUser is called to find/create the user in our DB
 *   6. A token pair is issued and the user is redirected to the frontend
 *      with the access token in the query string
 *
 * Security notes:
 *   - Client secrets are read from environment variables (Req 11.6)
 *   - We do NOT use Passport sessions — we issue our own JWT tokens instead
 *   - The callback URL must match the registered redirect URI in the OAuth app
 *
 * Usage:
 *   import { configurePassport } from '../middleware/passport.js';
 *   configurePassport(); // Call once during app initialization
 */

import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as GitHubStrategy } from 'passport-github2';
import { findOrCreateOAuthUser } from '../services/auth.service.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Callback URL builder
// ---------------------------------------------------------------------------

/**
 * Builds the OAuth callback URL for a given provider.
 * Uses OAUTH_CALLBACK_BASE_URL from environment (defaults to localhost:4000).
 *
 * @param provider - The OAuth provider name (e.g. "google", "github")
 * @returns The full callback URL string
 */
function buildCallbackUrl(provider: string): string {
  const base = process.env['OAUTH_CALLBACK_BASE_URL'] ?? 'http://localhost:4000';
  return `${base}/api/v1/auth/oauth/${provider}/callback`;
}

// ---------------------------------------------------------------------------
// Passport configuration
// ---------------------------------------------------------------------------

/**
 * Configures and registers all Passport.js OAuth strategies.
 *
 * Must be called once during application startup (before routes are registered).
 * Reads OAuth credentials from environment variables.
 *
 * Strategies registered:
 *   - 'google': Google OAuth 2.0 via passport-google-oauth20
 *   - 'github': GitHub OAuth 2.0 via passport-github2
 */
export function configurePassport(): void {
  // -------------------------------------------------------------------------
  // Google OAuth 2.0 Strategy
  // -------------------------------------------------------------------------
  // Requires: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET environment variables
  // Scopes: 'profile' (display name, avatar) and 'email' (email address)
  const googleClientId = process.env['GOOGLE_CLIENT_ID'];
  const googleClientSecret = process.env['GOOGLE_CLIENT_SECRET'];

  if (googleClientId && googleClientSecret) {
    passport.use(
      'google',
      new GoogleStrategy(
        {
          clientID: googleClientId,
          clientSecret: googleClientSecret,
          callbackURL: buildCallbackUrl('google'),
          // Request email and profile scopes from Google
          scope: ['profile', 'email'],
        },
        /**
         * Google strategy verify callback.
         * Called after Google authenticates the user and returns their profile.
         *
         * @param _accessToken  - Google access token (not used — we issue our own)
         * @param _refreshToken - Google refresh token (not used)
         * @param profile       - Google user profile object
         * @param done          - Passport callback: done(err, user)
         */
        async (_accessToken, _refreshToken, profile, done) => {
          try {
            // Extract user data from the Google profile
            const email = profile.emails?.[0]?.value;
            if (!email) {
              return done(new Error('No email returned from Google OAuth'));
            }

            const displayName = profile.displayName || email.split('@')[0] || 'User';
            const avatarUrl = profile.photos?.[0]?.value;

            // Find or create the user in our database
            const tokens = await findOrCreateOAuthUser(
              'google',
              profile.id,
              email,
              displayName,
              avatarUrl,
            );

            // Pass the token pair to the route handler via done()
            // We pass tokens as the "user" object — the route handler will use it
            done(null, tokens as unknown as Express.User);
          } catch (err) {
            logger.error('Google OAuth strategy error', {
              error: err instanceof Error ? err.message : String(err),
            });
            done(err instanceof Error ? err : new Error(String(err)));
          }
        },
      ),
    );
    logger.info('Google OAuth strategy registered');
  } else {
    logger.warn('Google OAuth not configured — GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET missing');
  }

  // -------------------------------------------------------------------------
  // GitHub OAuth 2.0 Strategy
  // -------------------------------------------------------------------------
  // Requires: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET environment variables
  // Scope: 'user:email' to access the user's email address
  const githubClientId = process.env['GITHUB_CLIENT_ID'];
  const githubClientSecret = process.env['GITHUB_CLIENT_SECRET'];

  if (githubClientId && githubClientSecret) {
    passport.use(
      'github',
      new GitHubStrategy(
        {
          clientID: githubClientId,
          clientSecret: githubClientSecret,
          callbackURL: buildCallbackUrl('github'),
          // Request email scope — GitHub may return null email for private accounts
          scope: ['user:email'],
        },
        /**
         * GitHub strategy verify callback.
         * Called after GitHub authenticates the user and returns their profile.
         *
         * @param _accessToken  - GitHub access token (not used — we issue our own)
         * @param _refreshToken - GitHub refresh token (not used)
         * @param profile       - GitHub user profile object
         * @param done          - Passport callback: done(err, user)
         */
        async (_accessToken: string, _refreshToken: string, profile: { id: string; displayName: string; emails?: Array<{ value: string }>; photos?: Array<{ value: string }> }, done: (err: Error | null, user?: Express.User) => void) => {
          try {
            // GitHub may return multiple emails — prefer the primary one
            const email = profile.emails?.[0]?.value;
            if (!email) {
              return done(new Error('No email returned from GitHub OAuth. Ensure your GitHub account has a public email or grant user:email scope.'));
            }

            const displayName = profile.displayName || email.split('@')[0] || 'User';
            const avatarUrl = profile.photos?.[0]?.value;

            // Find or create the user in our database
            const tokens = await findOrCreateOAuthUser(
              'github',
              profile.id,
              email,
              displayName,
              avatarUrl,
            );

            // Pass the token pair to the route handler via done()
            done(null, tokens as unknown as Express.User);
          } catch (err) {
            logger.error('GitHub OAuth strategy error', {
              error: err instanceof Error ? err.message : String(err),
            });
            done(err instanceof Error ? err : new Error(String(err)));
          }
        },
      ),
    );
    logger.info('GitHub OAuth strategy registered');
  } else {
    logger.warn('GitHub OAuth not configured — GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET missing');
  }

  // Disable Passport sessions — we use JWT tokens instead
  // serializeUser and deserializeUser are required by Passport even when sessions are disabled
  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((user, done) => done(null, user as Express.User));
}
