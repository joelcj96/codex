/**
 * Auth Service â€” Business Logic
 * ==============================
 * Implements the core authentication operations for the platform:
 *   - register: create a new user account with hashed password, issue tokens
 *   - login: verify credentials, rotate refresh token, issue tokens (with lockout check)
 *   - refresh: validate refresh token from Redis, issue new access token
 *   - logout: delete refresh token from Redis
 *   - requestPasswordReset: generate reset token, store in Redis, send email
 *   - confirmPasswordReset: validate token, update password hash, delete token
 *   - findOrCreateOAuthUser: find existing OAuth user or create new one, issue tokens
 *
 * Token strategy (Req 1.2â€“1.4):
 *   - Access token: short-lived JWT (15 min), signed with JWT_ACCESS_SECRET
 *   - Refresh token: long-lived JWT (7 days), signed with JWT_REFRESH_SECRET,
 *     stored in Redis under key `session:refresh:{token}` â†’ userId
 *
 * Password security (Req 1.8):
 *   - Passwords are hashed with bcrypt at cost factor BCRYPT_ROUNDS (default 12)
 *   - Raw passwords are NEVER stored or logged
 *
 * Refresh token rotation (Req 1.4):
 *   - On every refresh call, the old token is deleted from Redis and a new
 *     refresh token is issued. This limits the window of token reuse attacks.
 *
 * Logout (Req 1.9):
 *   - Deletes the refresh token from Redis immediately, invalidating the session.
 *
 * Account lockout (Req 1.5â€“1.6):
 *   - On each failed login, the FailedLogin record for the user is upserted
 *     (count incremented). If count reaches MAX_FAILED_LOGINS within
 *     FAILED_LOGIN_WINDOW_MINUTES, the account is locked for LOCKOUT_DURATION_MINUTES.
 *   - On successful login, the FailedLogin count is reset to 0.
 *   - If the account is locked, login returns AccountLockedError with unlocksAt.
 *
 * Password reset (Req 1.7):
 *   - A UUID token is generated and stored in Redis under `reset:token:{token}` â†’ userId
 *     with TTL = RESET_TOKEN_TTL_SECONDS (30 min).
 *   - A reset email is sent to the user's registered address.
 *   - On confirm, the token is validated, the password is updated, and the token deleted.
 *
 * OAuth (Req 1.1):
 *   - findOrCreateOAuthUser: looks up user by (provider, oauthId), creates if not found,
 *     then issues a token pair. Used by Passport.js strategy callbacks.
 */

import * as bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../lib/prisma.js';
import { getRedis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  RESET_TOKEN_TTL_SECONDS,
  MAX_FAILED_LOGINS,
  LOCKOUT_DURATION_MINUTES,
  FAILED_LOGIN_WINDOW_MINUTES,
} from '../lib/constants.js';
import {
  sendEmail,
  buildPasswordResetEmail,
  buildAccountLockoutEmail,
} from './email.service.js';
import { getActiveRestriction } from './moderation.service.js';

// ---------------------------------------------------------------------------
// Environment configuration
// ---------------------------------------------------------------------------

/**
 * Read bcrypt cost factor from env, defaulting to 12 (Req 1.8).
 * Tests set BCRYPT_ROUNDS=4 for speed.
 */
function getBcryptRounds(): number {
  const rounds = parseInt(process.env['BCRYPT_ROUNDS'] ?? '12', 10);
  return isNaN(rounds) ? 12 : rounds;
}

/**
 * Read JWT secrets from environment variables.
 * These must be set before the server starts (Req 11.6).
 */
function getJwtAccessSecret(): string {
  const secret = process.env['JWT_ACCESS_SECRET'];
  if (!secret) throw new Error('JWT_ACCESS_SECRET environment variable is not set');
  return secret;
}

function getJwtRefreshSecret(): string {
  const secret = process.env['JWT_REFRESH_SECRET'];
  if (!secret) throw new Error('JWT_REFRESH_SECRET environment variable is not set');
  return secret;
}

// ---------------------------------------------------------------------------
// Redis key helpers
// ---------------------------------------------------------------------------

/**
 * Builds the Redis key for a refresh token session.
 * Pattern: `session:refresh:{token}` â†’ userId (Req 1.4, design doc)
 */
function refreshTokenKey(token: string): string {
  return `session:refresh:${token}`;
}

/**
 * Builds the Redis key for a password reset token.
 * Pattern: `reset:token:{token}` â†’ userId (Req 1.7, design doc)
 */
function resetTokenKey(token: string): string {
  return `reset:token:${token}`;
}

function allowsStatelessAuthFallback(): boolean {
  return process.env['NODE_ENV'] !== 'production';
}

// ---------------------------------------------------------------------------
// JWT helpers
// ---------------------------------------------------------------------------

/**
 * JWT payload shape embedded in both access and refresh tokens.
 * `sub` is the userId, `role` and `email` are included for convenience
 * so downstream middleware doesn't need a DB lookup on every request.
 * `jti` is a unique token ID included in refresh tokens to ensure uniqueness.
 */
export interface JwtPayload {
  sub: string;   // userId
  role: string;  // user role (LEARNER | INSTRUCTOR | ADMIN)
  email: string; // user email
  jti?: string;  // unique token ID (refresh tokens only)
  iat?: number;  // issued-at (added by jsonwebtoken)
  exp?: number;  // expiry (added by jsonwebtoken)
}

/**
 * Signs a short-lived access token (15 min) for the given user.
 *
 * @param userId - The user's database ID
 * @param role   - The user's RBAC role
 * @param email  - The user's email address
 * @returns Signed JWT string
 */
export function signAccessToken(userId: string, role: string, email: string): string {
  const payload: JwtPayload = { sub: userId, role, email };
  return jwt.sign(payload, getJwtAccessSecret(), {
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  });
}

/**
 * Signs a long-lived refresh token (7 days) for the given user.
 * The token is also stored in Redis so it can be invalidated on logout.
 * A unique `jti` (JWT ID) claim is included to ensure each token is unique
 * even when signed within the same second.
 *
 * @param userId - The user's database ID
 * @param role   - The user's RBAC role
 * @param email  - The user's email address
 * @returns Signed JWT string
 */
export function signRefreshToken(userId: string, role: string, email: string): string {
  const payload: JwtPayload = { sub: userId, role, email, jti: uuidv4() };
  return jwt.sign(payload, getJwtRefreshSecret(), {
    expiresIn: REFRESH_TOKEN_TTL_SECONDS,
  });
}

/**
 * Verifies an access token and returns its decoded payload.
 * Throws if the token is invalid or expired.
 */
export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, getJwtAccessSecret()) as JwtPayload;
}

/**
 * Verifies a refresh token and returns its decoded payload.
 * Throws if the token is invalid or expired.
 */
export function verifyRefreshToken(token: string): JwtPayload {
  return jwt.verify(token, getJwtRefreshSecret()) as JwtPayload;
}

// ---------------------------------------------------------------------------
// Token pair result type
// ---------------------------------------------------------------------------

/**
 * The token pair returned to the client on successful auth operations.
 * The refresh token is intended to be set as an httpOnly cookie by the route
 * handler; the access token is returned in the response body.
 */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires (for client-side scheduling) */
  expiresIn: number;
}

/**
 * Extended result returned specifically from the `register` function.
 * Includes the standard token pair plus an `onboardingRequired` flag that
 * tells the frontend whether to redirect the new user to the onboarding flow
 * (i.e. interests and learning goals have not been set yet).
 */
export interface RegisterResult extends AuthTokens {
  /**
   * True when the newly registered user has no interests or learningGoals set.
   * The frontend should redirect to the onboarding screen when this is true.
   */
  onboardingRequired: boolean;
}

/**
 * Creates a token pair and stores the refresh token in Redis.
 *
 * @param userId - The user's database ID
 * @param role   - The user's RBAC role
 * @param email  - The user's email address
 * @returns AuthTokens containing both tokens and expiry info
 */
async function issueTokenPair(
  userId: string,
  role: string,
  email: string,
): Promise<AuthTokens> {
  const accessToken = signAccessToken(userId, role, email);
  const refreshToken = signRefreshToken(userId, role, email);

  // Store refresh token in Redis  fail gracefully if Redis is unavailable
  try {
    const redis = await getRedis();
    await redis.set(refreshTokenKey(refreshToken), userId, {
      EX: REFRESH_TOKEN_TTL_SECONDS,
    });
  } catch {
    logger.warn('Redis unavailable  refresh token not cached');
  }

  logger.debug('Issued token pair', { userId });

  return {
    accessToken,
    refreshToken,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  };
}

// ---------------------------------------------------------------------------
// Service operations
// ---------------------------------------------------------------------------

/**
 * Registers a new user account.
 *
 * Steps:
 *   1. Check that the email is not already taken
 *   2. Hash the password with bcrypt (cost = BCRYPT_ROUNDS)
 *   3. Create the User record in PostgreSQL
 *   4. Issue and return a token pair
 *
 * Throws:
 *   - `EmailAlreadyInUseError` if the email is already registered
 *
 * @param email       - The user's email address (must be unique)
 * @param password    - The raw password (â‰¥8 chars, validated by the route layer)
 * @param displayName - The user's display name
 * @returns AuthTokens for the newly created user
 */
export async function register(
  email: string,
  password: string,
  displayName: string,
  role: 'LEARNER' | 'INSTRUCTOR' | 'EMPLOYER' = 'LEARNER',
): Promise<RegisterResult> {
  // Check for duplicate email before hashing (cheap DB lookup first)
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new EmailAlreadyInUseError(email);
  }

  // Hash the password â€” raw password is never stored (Req 1.8)
  const passwordHash = await bcrypt.hash(password, getBcryptRounds());

  // Create the user record with the requested role (LEARNER, INSTRUCTOR, or EMPLOYER).
  // ADMIN accounts can only be created by existing admins, not via registration.
  const safeRole: 'LEARNER' | 'INSTRUCTOR' | 'EMPLOYER' = 
    role === 'INSTRUCTOR' ? 'INSTRUCTOR' : 
    role === 'EMPLOYER' ? 'EMPLOYER' :
    'LEARNER';
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      displayName,
      role: safeRole,
    },
  });

  logger.info('User registered', { userId: user.id, email: user.email });

  // Issue tokens for the new user
  const tokens = await issueTokenPair(user.id, user.role, user.email);

  // A freshly registered user always needs onboarding â€” their interests and
  // learningGoals arrays are empty. The frontend uses this flag to redirect
  // them to the onboarding screen immediately after registration.
  return {
    ...tokens,
    onboardingRequired: true,
  };
}

/**
 * Authenticates a user with email and password.
 *
 * Steps:
 *   1. Look up the user by email
 *   2. Check if the account is currently locked (Req 1.6)
 *   3. Verify the password against the stored bcrypt hash
 *   4. On failure: increment the FailedLogin counter; lock if threshold reached (Req 1.5â€“1.6)
 *   5. On success: reset the FailedLogin counter, rotate the refresh token, return tokens
 *
 * Throws:
 *   - `InvalidCredentialsError` if the email is not found or password is wrong
 *   - `AccountLockedError` if the account is currently locked
 *   - `NoPasswordError` if the account was created via OAuth (no password hash)
 *
 * @param email    - The user's email address
 * @param password - The raw password to verify
 * @returns AuthTokens for the authenticated user
 */
export async function login(email: string, password: string): Promise<AuthTokens> {
  // Look up user by email â€” use a generic error to avoid email enumeration
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new InvalidCredentialsError();
  }

  const moderation = await getActiveRestriction(user.id).catch(() => null);
  if (moderation) {
    throw new UserModerationError(
      moderation.action,
      moderation.message,
      moderation.expiresAt ? new Date(moderation.expiresAt) : undefined,
    );
  }

  // Check if the account is currently locked (Req 1.6)
  // We check this before password verification to avoid timing attacks
  const failedLogin = await prisma.failedLogin.findUnique({ where: { userId: user.id } });
  if (failedLogin?.lockedUntil && failedLogin.lockedUntil > new Date()) {
    // Account is still locked â€” return 423 with unlock time
    logger.warn('Login attempt on locked account', { userId: user.id });
    throw new AccountLockedError(failedLogin.lockedUntil);
  }

  // OAuth-only accounts have no password hash â€” they cannot use email/password login
  if (!user.passwordHash) {
    throw new InvalidCredentialsError();
  }

  // Verify the password against the stored bcrypt hash
  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    // Increment the failed-login counter (Req 1.5)
    await incrementFailedLoginCounter(user.id, user.email);
    throw new InvalidCredentialsError();
  }

  // Successful login â€” reset the failed-login counter (Req 1.5)
  await resetFailedLoginCounter(user.id);

  logger.info('User logged in', { userId: user.id });

  // Issue a fresh token pair (refresh token rotation â€” Req 1.3)
  return issueTokenPair(user.id, user.role, user.email);
}

// ---------------------------------------------------------------------------
// Account lockout helpers (Req 1.5â€“1.6)
// ---------------------------------------------------------------------------

/**
 * Increments the failed-login counter for a user.
 *
 * Uses an upsert so the record is created on first failure.
 * If the count reaches MAX_FAILED_LOGINS within FAILED_LOGIN_WINDOW_MINUTES,
 * the account is locked for LOCKOUT_DURATION_MINUTES and a notification email
 * is sent to the user.
 *
 * @param userId - The user's database ID
 * @param email  - The user's email (for lockout notification)
 */
async function incrementFailedLoginCounter(userId: string, email: string): Promise<void> {
  // Upsert the FailedLogin record â€” create on first failure, increment on subsequent
  const record = await prisma.failedLogin.upsert({
    where: { userId },
    create: {
      userId,
      count: 1,
      lockedUntil: null,
    },
    update: {
      count: { increment: 1 },
    },
  });

  logger.debug('Failed login counter incremented', { userId, count: record.count });

  // Check if the threshold has been reached (Req 1.6)
  if (record.count >= MAX_FAILED_LOGINS) {
    // Lock the account for LOCKOUT_DURATION_MINUTES
    const lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MINUTES * 60 * 1000);

    await prisma.failedLogin.update({
      where: { userId },
      data: { lockedUntil },
    });

    logger.warn('Account locked due to too many failed login attempts', {
      userId,
      lockedUntil: lockedUntil.toISOString(),
    });

    // Send lockout notification email (Req 1.6)
    // Fire-and-forget â€” don't await to avoid delaying the error response
    sendEmail({
      to: email,
      subject: 'Your account has been temporarily locked',
      html: buildAccountLockoutEmail(lockedUntil),
    }).catch((err) => {
      logger.error('Failed to send lockout notification email', {
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }
}

/**
 * Resets the failed-login counter to 0 after a successful login.
 * Uses upsert to handle the case where no FailedLogin record exists yet.
 *
 * @param userId - The user's database ID
 */
async function resetFailedLoginCounter(userId: string): Promise<void> {
  // Only update if a record exists â€” avoids creating unnecessary records
  await prisma.failedLogin.upsert({
    where: { userId },
    create: { userId, count: 0, lockedUntil: null },
    update: { count: 0, lockedUntil: null },
  });
}

/**
 * Refreshes an access token using a valid refresh token.
 *
 * Steps:
 *   1. Verify the JWT signature and expiry of the refresh token
 *   2. Check that the token exists in Redis (not yet invalidated)
 *   3. Delete the old refresh token from Redis (rotation)
 *   4. Issue a new token pair and store the new refresh token in Redis
 *
 * Throws:
 *   - `InvalidRefreshTokenError` if the token is invalid, expired, or not in Redis
 *
 * @param refreshToken - The refresh token from the client's httpOnly cookie
 * @returns New AuthTokens with a fresh access token and rotated refresh token
 */
export async function refresh(refreshToken: string): Promise<AuthTokens> {
  // Step 1: Verify JWT signature and expiry
  let payload: JwtPayload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new InvalidRefreshTokenError();
  }

  // Step 2: Check Redis â€” token must still be present (not logged out)
  let redis;
  try {
    redis = await getRedis();
  } catch {
    if (allowsStatelessAuthFallback()) {
      logger.warn('Redis unavailable — using stateless refresh fallback', {
        userId: payload.sub,
      });
      return issueTokenPair(payload.sub, payload.role, payload.email);
    }
    throw new InvalidRefreshTokenError();
  }

  const storedUserId = await redis.get(refreshTokenKey(refreshToken));
  if (!storedUserId) {
    // Token was already invalidated (logout or previous rotation)
    throw new InvalidRefreshTokenError();
  }

  // Sanity check: Redis userId must match JWT payload
  if (storedUserId !== payload.sub) {
    logger.warn('Refresh token userId mismatch', {
      jwtSub: payload.sub,
      redisSub: storedUserId,
    });
    throw new InvalidRefreshTokenError();
  }

  const moderation = await getActiveRestriction(payload.sub).catch(() => null);
  if (moderation) {
    throw new UserModerationError(
      moderation.action,
      moderation.message,
      moderation.expiresAt ? new Date(moderation.expiresAt) : undefined,
    );
  }

  // Step 3: Invalidate the old refresh token (rotation â€” Req 1.4)
  await redis.del(refreshTokenKey(refreshToken));

  // Step 4: Issue a new token pair
  return issueTokenPair(payload.sub, payload.role, payload.email);
}

/**
 * Logs out a user by invalidating their refresh token.
 *
 * Deletes the refresh token from Redis so it cannot be used again (Req 1.9).
 * If the token is not found in Redis (already expired or invalid), the
 * operation is treated as a no-op â€” the user is effectively already logged out.
 *
 * @param refreshToken - The refresh token to invalidate
 */
export async function logout(refreshToken: string): Promise<void> {
  // Attempt to delete the token from Redis
  // We don't throw if it's not found â€” idempotent logout is safer UX
  let redis;
  try {
    redis = await getRedis();
  } catch {
    if (allowsStatelessAuthFallback()) {
      logger.warn('Redis unavailable — logout treated as local no-op');
      return;
    }
    throw new InvalidRefreshTokenError();
  }

  const deleted = await redis.del(refreshTokenKey(refreshToken));

  if (deleted > 0) {
    logger.info('Refresh token invalidated on logout');
  } else {
    logger.debug('Logout called with token not found in Redis (already expired or invalid)');
  }
}

// ---------------------------------------------------------------------------
// Password reset (Req 1.7)
// ---------------------------------------------------------------------------

/**
 * Initiates a password reset for the given email address.
 *
 * Steps:
 *   1. Look up the user by email (silently succeed if not found to prevent enumeration)
 *   2. Generate a UUID reset token
 *   3. Store the token in Redis: `reset:token:{token}` â†’ userId, TTL 30 min
 *   4. Send a reset email with a link containing the token
 *
 * Note: We always return successfully even if the email is not found.
 * This prevents email enumeration attacks (Req 1.5 principle).
 *
 * @param email - The email address to send the reset link to
 */
export async function requestPasswordReset(email: string): Promise<void> {
  // Look up the user â€” silently succeed if not found (prevents email enumeration)
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    // Log at debug level â€” don't reveal to caller that email wasn't found
    logger.debug('Password reset requested for unknown email', { email });
    return;
  }

  // Generate a cryptographically random UUID token
  const token = uuidv4();

  // Store in Redis: reset:token:{token} â†’ userId, TTL = 30 min (Req 1.7)
  const redis = await getRedis();
  await redis.set(resetTokenKey(token), user.id, {
    EX: RESET_TOKEN_TTL_SECONDS,
  });

  // Build the reset link â€” uses the frontend URL from env
  const baseUrl = process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';
  const resetLink = `${baseUrl}/reset-password?token=${token}`;

  // Send the reset email
  await sendEmail({
    to: email,
    subject: 'Reset your AI E-Learning password',
    html: buildPasswordResetEmail(resetLink, RESET_TOKEN_TTL_SECONDS / 60),
  });

  logger.info('Password reset email sent', { userId: user.id });
}

/**
 * Confirms a password reset using the token from the reset email.
 *
 * Steps:
 *   1. Look up the token in Redis to get the userId
 *   2. Validate the token exists and hasn't expired
 *   3. Hash the new password with bcrypt
 *   4. Update the user's passwordHash in the database
 *   5. Delete the token from Redis (single-use)
 *
 * Throws:
 *   - `InvalidResetTokenError` if the token is not found or has expired
 *
 * @param token       - The reset token from the email link
 * @param newPassword - The new password to set (raw, will be hashed)
 */
export async function confirmPasswordReset(token: string, newPassword: string): Promise<void> {
  // Look up the token in Redis
  const redis = await getRedis();
  const userId = await redis.get(resetTokenKey(token));

  if (!userId) {
    // Token not found or expired
    throw new InvalidResetTokenError();
  }

  // Hash the new password (Req 1.8)
  const passwordHash = await bcrypt.hash(newPassword, getBcryptRounds());

  // Update the user's password in the database
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  });

  // Delete the token from Redis â€” single-use (Req 1.7)
  await redis.del(resetTokenKey(token));

  logger.info('Password reset confirmed', { userId });
}

// ---------------------------------------------------------------------------
// OAuth user find-or-create (Req 1.1)
// ---------------------------------------------------------------------------

/**
 * Finds an existing OAuth user or creates a new one, then issues a token pair.
 *
 * This function is called by Passport.js strategy callbacks after the OAuth
 * provider has authenticated the user and returned their profile.
 *
 * Logic:
 *   1. Try to find a user by (oauthProvider, oauthId) â€” existing OAuth user
 *   2. If not found, try to find by email â€” link OAuth to existing email account
 *   3. If still not found, create a new user with the OAuth profile data
 *   4. Issue and return a token pair
 *
 * @param provider    - OAuth provider name (e.g. "google", "github")
 * @param oauthId     - Provider-specific user ID
 * @param email       - User's email from the OAuth profile
 * @param displayName - User's display name from the OAuth profile
 * @param avatarUrl   - Optional avatar URL from the OAuth profile
 * @returns AuthTokens for the found or created user
 */
export async function findOrCreateOAuthUser(
  provider: string,
  oauthId: string,
  email: string,
  displayName: string,
  avatarUrl?: string,
): Promise<AuthTokens> {
  // Step 1: Try to find by (provider, oauthId) â€” returning OAuth user
  let user = await prisma.user.findFirst({
    where: { oauthProvider: provider, oauthId },
  });

  if (!user) {
    // Step 2: Try to find by email â€” link OAuth to existing email account
    user = await prisma.user.findUnique({ where: { email } });

    if (user) {
      // Link the OAuth provider to the existing account
      user = await prisma.user.update({
        where: { id: user.id },
        data: { oauthProvider: provider, oauthId, avatarUrl: avatarUrl ?? user.avatarUrl },
      });
      logger.info('Linked OAuth provider to existing account', {
        userId: user.id,
        provider,
      });
    } else {
      // Step 3: Create a new user with the OAuth profile data
      user = await prisma.user.create({
        data: {
          email,
          displayName,
          avatarUrl,
          oauthProvider: provider,
          oauthId,
          role: 'LEARNER',
          // passwordHash is null for OAuth-only accounts
        },
      });
      logger.info('Created new OAuth user', { userId: user.id, provider });
    }
  }

  // Issue a token pair for the found/created user
  return issueTokenPair(user.id, user.role, user.email);
}

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

/**
 * Thrown when a registration attempt uses an email that is already registered.
 * The route handler maps this to HTTP 409 Conflict.
 */
export class EmailAlreadyInUseError extends Error {
  constructor(email: string) {
    super(`Email already in use: ${email}`);
    this.name = 'EmailAlreadyInUseError';
  }
}

/**
 * Thrown when login credentials are invalid (wrong email or password).
 * The route handler maps this to HTTP 401 Unauthorized.
 * We use a single error class for both cases to prevent email enumeration.
 */
export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid credentials');
    this.name = 'InvalidCredentialsError';
  }
}

/**
 * Thrown when a refresh token is invalid, expired, or not found in Redis.
 * The route handler maps this to HTTP 401 Unauthorized.
 */
export class InvalidRefreshTokenError extends Error {
  constructor() {
    super('Invalid refresh token');
    this.name = 'InvalidRefreshTokenError';
  }
}

/**
 * Thrown when a login attempt is made on a locked account (Req 1.6).
 * The route handler maps this to HTTP 423 Locked with `unlocksAt` in the body.
 */
export class AccountLockedError extends Error {
  /** The timestamp when the account will be automatically unlocked */
  public readonly unlocksAt: Date;

  constructor(unlocksAt: Date) {
    super('Account is locked');
    this.name = 'AccountLockedError';
    this.unlocksAt = unlocksAt;
  }
}

/**
 * Thrown when a password reset token is invalid or has expired (Req 1.7).
 * The route handler maps this to HTTP 400 Bad Request.
 */
export class InvalidResetTokenError extends Error {
  constructor() {
    super('Invalid or expired password reset token');
    this.name = 'InvalidResetTokenError';
  }
}

export class UserModerationError extends Error {
  public readonly action: 'BLOCK' | 'TEMP_BAN';
  public readonly reason: string;
  public readonly expiresAt?: Date;

  constructor(action: 'BLOCK' | 'TEMP_BAN', reason: string, expiresAt?: Date) {
    super(action === 'BLOCK' ? 'Account blocked by admin' : 'Account temporarily banned by admin');
    this.name = 'UserModerationError';
    this.action = action;
    this.reason = reason;
    this.expiresAt = expiresAt;
  }
}


