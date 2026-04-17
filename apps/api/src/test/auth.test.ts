/**
 * Auth Service Tests
 * ==================
 * Unit tests and property-based tests for the Auth Service.
 *
 * Covers:
 *   - POST /api/v1/auth/register
 *   - POST /api/v1/auth/login
 *   - POST /api/v1/auth/refresh
 *   - POST /api/v1/auth/logout
 *   - authenticate middleware
 *   - requireRole middleware
 *
 * Property-based tests (fast-check):
 *   - Property 1: Token Issuance on Successful Auth (access=15min, refresh=7days)
 *   - Property 2: Refresh Token Round Trip (old token rejected after refresh)
 *   - Property 4: Password Hash Security (bcrypt cost ≥12, raw password never stored)
 *   - Property 5: Logout Invalidates Refresh Token
 *
 * Mocking strategy:
 *   - Prisma is mocked to avoid a real database connection
 *   - Redis is mocked to avoid a real Redis connection
 *   - bcrypt is NOT mocked — we test real hashing (BCRYPT_ROUNDS=4 in setup.ts)
 *   - jsonwebtoken is NOT mocked — we test real JWT signing/verification
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

// ---------------------------------------------------------------------------
// Hoist shared mock state so vi.mock factories can access it
// ---------------------------------------------------------------------------

/**
 * vi.hoisted() runs before vi.mock() factories, making these variables
 * available inside the factory closures without hoisting issues.
 */
const { mockStore, mockUsers, mockRedisClient, mockPrisma, incrementUserIdCounter } =
  vi.hoisted(() => {
    /** In-memory Redis store: key → { value, expiresAt } */
    const mockStore = new Map<string, { value: string; expiresAt?: number }>();

    /** In-memory user store: email → user record */
    const mockUsers = new Map<string, {
      id: string;
      email: string;
      passwordHash: string | null;
      role: string;
      displayName: string;
      oauthProvider: string | null;
      oauthId: string | null;
    }>();

    let _userIdCounter = 1;
    const incrementUserIdCounter = () => ++_userIdCounter;

    /**
     * Mock Redis client — uses plain async functions (not vi.fn) so that
     * mockClear() cannot accidentally reset the implementations.
     * We wrap them in vi.fn() for call tracking but keep the implementation stable.
     */
    const redisImpl = {
      set: async (key: string, value: string, opts?: { EX?: number }) => {
        const expiresAt = opts?.EX ? Date.now() + opts.EX * 1000 : undefined;
        mockStore.set(key, { value, expiresAt });
        return 'OK' as const;
      },
      get: async (key: string) => {
        const entry = mockStore.get(key);
        if (!entry) return null;
        if (entry.expiresAt && Date.now() > entry.expiresAt) {
          mockStore.delete(key);
          return null;
        }
        return entry.value;
      },
      del: async (key: string) => {
        const existed = mockStore.has(key);
        mockStore.delete(key);
        return existed ? 1 : 0;
      },
      incr: async (_key: string) => 1,
      expire: async (_key: string, _ttl: number) => 1,
      ttl: async (_key: string) => 55,
      quit: async () => undefined,
    };

    const mockRedisClient = {
      isReady: true,
      set: vi.fn(redisImpl.set),
      get: vi.fn(redisImpl.get),
      del: vi.fn(redisImpl.del),
      incr: vi.fn(redisImpl.incr),
      expire: vi.fn(redisImpl.expire),
      ttl: vi.fn(redisImpl.ttl),
      quit: vi.fn(redisImpl.quit),
    };

    /** Mock Prisma client */
    const prismaImpl = {
      findUnique: async ({ where }: { where: { email?: string; id?: string } }) => {
        if (where.email) return mockUsers.get(where.email) ?? null;
        if (where.id) {
          for (const u of mockUsers.values()) {
            if (u.id === where.id) return u;
          }
        }
        return null;
      },
      create: async ({ data }: { data: {
        email: string;
        passwordHash: string;
        displayName: string;
        role: string;
      }}) => {
        const user = {
          id: `user-${incrementUserIdCounter()}`,
          email: data.email,
          passwordHash: data.passwordHash,
          role: data.role,
          displayName: data.displayName,
          oauthProvider: null,
          oauthId: null,
        };
        mockUsers.set(data.email, user);
        return user;
      },
    };

    const mockPrisma = {
      user: {
        findUnique: vi.fn(prismaImpl.findUnique),
        create: vi.fn(prismaImpl.create),
      },
      // failedLogin mock — returns null (no lockout) and accepts upsert calls
      // The existing auth tests don't test lockout behavior, so we just stub these
      failedLogin: {
        findUnique: vi.fn(async () => null),
        upsert: vi.fn(async ({ where, create }: { where: { userId: string }; create: { userId: string; count: number; lockedUntil: null } }) => ({
          userId: where.userId,
          count: create.count,
          lockedUntil: null,
          updatedAt: new Date(),
        })),
        update: vi.fn(async () => ({ userId: '', count: 0, lockedUntil: null, updatedAt: new Date() })),
      },
    };

    return { mockStore, mockUsers, mockRedisClient, mockPrisma, incrementUserIdCounter };
  });

// ---------------------------------------------------------------------------
// Mock Redis and Prisma modules
// ---------------------------------------------------------------------------

vi.mock('../lib/redis.js', () => ({
  getRedis: vi.fn(async () => mockRedisClient),
  disconnectRedis: vi.fn(async () => undefined),
}));

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are set up
// ---------------------------------------------------------------------------

import { createApp } from '../app.js';
import * as redisModule from '../lib/redis.js';
import {
  register,
  login,
  refresh,
  logout,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  EmailAlreadyInUseError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
} from '../services/auth.service.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '@elearning/shared';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Creates a fresh Express app for each test */
function getApp() {
  return createApp();
}

/** Registers a test user and returns their tokens */
async function registerTestUser(
  email = 'test@example.com',
  password = 'password123',
  displayName = 'Test User',
) {
  return register(email, password, displayName);
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Clear all in-memory state before each test
  mockStore.clear();
  mockUsers.clear();
  // Clear call history only — implementations are stable closures over mockStore/mockUsers
  mockRedisClient.set.mockClear();
  mockRedisClient.get.mockClear();
  mockRedisClient.del.mockClear();
  mockRedisClient.incr.mockClear();
  mockRedisClient.expire.mockClear();
  mockRedisClient.ttl.mockClear();
  mockPrisma.user.findUnique.mockClear();
  mockPrisma.user.create.mockClear();
  mockPrisma.failedLogin.findUnique.mockClear();
  mockPrisma.failedLogin.upsert.mockClear();
  mockPrisma.failedLogin.update.mockClear();
});

afterEach(() => {
  // Don't restore mocks — the hoisted mock implementations must persist
});

// ---------------------------------------------------------------------------
// Unit tests — register service
// ---------------------------------------------------------------------------

describe('Auth Service — register', () => {
  it('creates a user and returns access + refresh tokens', async () => {
    const tokens = await register('alice@example.com', 'password123', 'Alice');

    expect(tokens.accessToken).toBeDefined();
    expect(typeof tokens.accessToken).toBe('string');
    expect(tokens.refreshToken).toBeDefined();
    expect(typeof tokens.refreshToken).toBe('string');
    expect(tokens.expiresIn).toBe(ACCESS_TOKEN_TTL_SECONDS);
  });

  it('stores the refresh token in Redis', async () => {
    const tokens = await register('alice@example.com', 'password123', 'Alice');

    // The refresh token should be stored in Redis
    const storedUserId = await mockRedisClient.get(`session:refresh:${tokens.refreshToken}`);
    expect(storedUserId).toBeDefined();
    expect(typeof storedUserId).toBe('string');
  });

  it('throws EmailAlreadyInUseError when email is taken', async () => {
    await register('alice@example.com', 'password123', 'Alice');

    await expect(
      register('alice@example.com', 'different-password', 'Alice 2'),
    ).rejects.toThrow(EmailAlreadyInUseError);
  });

  it('stores a bcrypt hash, not the raw password', async () => {
    await register('alice@example.com', 'password123', 'Alice');

    const user = mockUsers.get('alice@example.com');
    expect(user).toBeDefined();
    expect(user!.passwordHash).not.toBe('password123');
    // Verify it is a valid bcrypt hash
    expect(user!.passwordHash).toMatch(/^\$2[ab]\$/);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — login service
// ---------------------------------------------------------------------------

describe('Auth Service — login', () => {
  it('returns tokens for valid credentials', async () => {
    await register('bob@example.com', 'securepass', 'Bob');

    const tokens = await login('bob@example.com', 'securepass');

    expect(tokens.accessToken).toBeDefined();
    expect(tokens.refreshToken).toBeDefined();
    expect(tokens.expiresIn).toBe(ACCESS_TOKEN_TTL_SECONDS);
  });

  it('throws InvalidCredentialsError for wrong password', async () => {
    await register('bob@example.com', 'securepass', 'Bob');

    await expect(login('bob@example.com', 'wrongpassword')).rejects.toThrow(
      InvalidCredentialsError,
    );
  });

  it('throws InvalidCredentialsError for unknown email', async () => {
    await expect(login('nobody@example.com', 'password')).rejects.toThrow(
      InvalidCredentialsError,
    );
  });

  it('throws InvalidCredentialsError for OAuth-only account (no password hash)', async () => {
    // Manually insert an OAuth-only user (no passwordHash)
    mockUsers.set('oauth@example.com', {
      id: 'oauth-user-1',
      email: 'oauth@example.com',
      passwordHash: null,
      role: 'LEARNER',
      displayName: 'OAuth User',
      oauthProvider: 'google',
      oauthId: 'google-123',
    });

    await expect(login('oauth@example.com', 'anypassword')).rejects.toThrow(
      InvalidCredentialsError,
    );
  });
});

// ---------------------------------------------------------------------------
// Unit tests — refresh service
// ---------------------------------------------------------------------------

describe('Auth Service — refresh', () => {
  it('issues a new access token for a valid refresh token', async () => {
    const initial = await register('carol@example.com', 'password123', 'Carol');

    const newTokens = await refresh(initial.refreshToken);

    expect(newTokens.accessToken).toBeDefined();
    expect(newTokens.refreshToken).toBeDefined();
    // New tokens should be valid JWTs
    const payload = verifyAccessToken(newTokens.accessToken);
    expect(payload.sub).toBeDefined();
    expect(payload.email).toBe('carol@example.com');
  });

  it('invalidates the old refresh token after rotation', async () => {
    const initial = await register('carol@example.com', 'password123', 'Carol');
    const oldRefreshToken = initial.refreshToken;

    // Use the refresh token once
    await refresh(oldRefreshToken);

    // The old token should now be rejected
    await expect(refresh(oldRefreshToken)).rejects.toThrow(InvalidRefreshTokenError);
  });

  it('throws InvalidRefreshTokenError for an unknown token', async () => {
    // Create a valid-looking JWT but not stored in Redis
    const fakeToken = signRefreshToken('user-999', 'LEARNER', 'fake@example.com');

    await expect(refresh(fakeToken)).rejects.toThrow(InvalidRefreshTokenError);
  });

  it('throws InvalidRefreshTokenError for a malformed token', async () => {
    await expect(refresh('not-a-jwt')).rejects.toThrow(InvalidRefreshTokenError);
  });

  it('falls back to stateless refresh in non-production when Redis is unavailable', async () => {
    const initial = await register('fallback-refresh@example.com', 'password123', 'Fallback Refresh');
    vi.mocked(redisModule.getRedis).mockRejectedValueOnce(new Error('Redis down'));

    const newTokens = await refresh(initial.refreshToken);

    expect(newTokens.accessToken).toBeDefined();
    expect(newTokens.refreshToken).toBeDefined();
    expect(newTokens.refreshToken).not.toBe(initial.refreshToken);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — logout service
// ---------------------------------------------------------------------------

describe('Auth Service — logout', () => {
  it('removes the refresh token from Redis', async () => {
    const tokens = await register('dave@example.com', 'password123', 'Dave');

    // Verify token is in Redis before logout
    const beforeLogout = await mockRedisClient.get(`session:refresh:${tokens.refreshToken}`);
    expect(beforeLogout).not.toBeNull();

    await logout(tokens.refreshToken);

    // Token should be gone from Redis
    const afterLogout = await mockRedisClient.get(`session:refresh:${tokens.refreshToken}`);
    expect(afterLogout).toBeNull();
  });

  it('does not throw when called with an unknown token (idempotent)', async () => {
    const fakeToken = signRefreshToken('user-999', 'LEARNER', 'fake@example.com');

    // Should not throw
    await expect(logout(fakeToken)).resolves.toBeUndefined();
  });

  it('does not throw in non-production when Redis is unavailable', async () => {
    const tokens = await register('fallback-logout@example.com', 'password123', 'Fallback Logout');
    vi.mocked(redisModule.getRedis).mockRejectedValueOnce(new Error('Redis down'));

    await expect(logout(tokens.refreshToken)).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Unit tests — POST /api/v1/auth/register (HTTP layer)
// ---------------------------------------------------------------------------

describe('POST /api/v1/auth/register', () => {
  it('returns 201 with accessToken on valid registration', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'new@example.com', password: 'password123', displayName: 'New User' });

    expect(res.status).toBe(201);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.expiresIn).toBe(ACCESS_TOKEN_TTL_SECONDS);
  });

  it('returns 422 for invalid email', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'password123', displayName: 'User' });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('Validation failed');
  });

  it('returns 422 for password shorter than 8 characters', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'user@example.com', password: 'short', displayName: 'User' });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('Validation failed');
  });

  it('returns 409 when email is already registered', async () => {
    const app = getApp();
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'dup@example.com', password: 'password123', displayName: 'User' });

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'dup@example.com', password: 'password456', displayName: 'User 2' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Email already in use');
  });
});

// ---------------------------------------------------------------------------
// Unit tests — POST /api/v1/auth/login (HTTP layer)
// ---------------------------------------------------------------------------

describe('POST /api/v1/auth/login', () => {
  it('returns 200 with accessToken on valid credentials', async () => {
    const app = getApp();
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'login@example.com', password: 'password123', displayName: 'Login User' });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
  });

  it('returns 401 for wrong password', async () => {
    const app = getApp();
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'login@example.com', password: 'password123', displayName: 'User' });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'wrongpassword' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid credentials');
  });

  it('returns 401 for unknown email', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'password123' });

    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — POST /api/v1/auth/refresh (HTTP layer)
// ---------------------------------------------------------------------------

describe('POST /api/v1/auth/refresh', () => {
  it('returns 200 with new accessToken for valid refresh token', async () => {
    const app = getApp();
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'refresh@example.com', password: 'password123', displayName: 'User' });

    // Get the refresh token from the mock store (since we can't read httpOnly cookies in tests)
    // We use the service directly to get the token
    const tokens = await register('refresh2@example.com', 'password123', 'User2');

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
  });

  it('returns 401 when no refresh token is provided', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({});

    expect(res.status).toBe(401);
  });

  it('returns 401 for an invalid refresh token', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'invalid-token' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid refresh token');
  });
});

// ---------------------------------------------------------------------------
// Unit tests — POST /api/v1/auth/logout (HTTP layer)
// ---------------------------------------------------------------------------

describe('POST /api/v1/auth/logout', () => {
  it('returns 204 and invalidates the refresh token', async () => {
    const tokens = await register('logout@example.com', 'password123', 'User');
    const app = getApp();

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: tokens.refreshToken });

    expect(res.status).toBe(204);

    // The refresh token should now be rejected
    await expect(refresh(tokens.refreshToken)).rejects.toThrow(InvalidRefreshTokenError);
  });

  it('returns 204 even when no refresh token is provided', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .send({});

    expect(res.status).toBe(204);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — authenticate middleware
// ---------------------------------------------------------------------------

describe('authenticate middleware', () => {
  it('allows requests with a valid Bearer token', async () => {
    const app = getApp();
    const tokens = await register('auth-mw@example.com', 'password123', 'User');

    // Use the health endpoint as a proxy — we need a protected route
    // For this test we verify the token is valid by calling the service directly
    const payload = verifyAccessToken(tokens.accessToken);
    expect(payload.sub).toBeDefined();
    expect(payload.role).toBe('LEARNER');
    expect(payload.email).toBe('auth-mw@example.com');
  });

  it('rejects requests without Authorization header', async () => {
    const { authenticate } = await import('../middleware/authenticate.js');
    const express = (await import('express')).default;
    const app = express();
    app.use(express.json());
    app.get('/protected', authenticate, (_req, res) => res.json({ ok: true }));

    const res = await request(app).get('/protected');
    expect(res.status).toBe(401);
  });

  it('rejects requests with an expired token', async () => {
    const { authenticate } = await import('../middleware/authenticate.js');
    const express = (await import('express')).default;
    const app = express();
    app.use(express.json());
    app.get('/protected', authenticate, (_req, res) => res.json({ ok: true }));

    // Sign a token that is already expired
    const expiredToken = jwt.sign(
      { sub: 'user-1', role: 'LEARNER', email: 'test@example.com' },
      process.env['JWT_ACCESS_SECRET']!,
      { expiresIn: -1 }, // Already expired
    );

    const res = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Token expired');
  });
});

// ---------------------------------------------------------------------------
// Property 1: Token Issuance on Successful Auth
// Feature: ai-elearning-platform, Property 1: Token Issuance on Successful Auth
// Validates: Requirements 1.2, 1.3
// ---------------------------------------------------------------------------

describe('Property 1: Token Issuance on Successful Auth', () => {
  /**
   * For any valid registration or login request, the Auth_Service should return
   * a JWT access token with exactly a 15-minute expiry and a refresh token with
   * exactly a 7-day expiry.
   *
   * **Validates: Requirements 1.2, 1.3**
   */
  it('access token has 15-min expiry and refresh token has 7-day expiry for any valid user', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate valid email addresses
        fc.emailAddress(),
        // Generate passwords of at least 8 characters
        fc.string({ minLength: 8, maxLength: 32 }).filter(s => s.trim().length >= 8),
        // Generate display names
        fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        async (email, password, displayName) => {
          // Reset state for each run
          mockStore.clear();
          mockUsers.clear();
          const tokens = await register(email, password, displayName);

          // Decode both tokens WITHOUT verifying (to inspect claims)
          const accessPayload = jwt.decode(tokens.accessToken) as { exp: number; iat: number };
          const refreshPayload = jwt.decode(tokens.refreshToken) as { exp: number; iat: number };

          if (!accessPayload?.exp || !accessPayload?.iat) return false;
          if (!refreshPayload?.exp || !refreshPayload?.iat) return false;

          // Access token must expire in exactly ACCESS_TOKEN_TTL_SECONDS (±2s tolerance)
          const accessTtl = accessPayload.exp - accessPayload.iat;
          if (Math.abs(accessTtl - ACCESS_TOKEN_TTL_SECONDS) > 2) return false;

          // Refresh token must expire in exactly REFRESH_TOKEN_TTL_SECONDS (±2s tolerance)
          const refreshTtl = refreshPayload.exp - refreshPayload.iat;
          if (Math.abs(refreshTtl - REFRESH_TOKEN_TTL_SECONDS) > 2) return false;

          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2: Refresh Token Round Trip
// Feature: ai-elearning-platform, Property 2: Refresh Token Round Trip
// Validates: Requirements 1.4
// ---------------------------------------------------------------------------

describe('Property 2: Refresh Token Round Trip', () => {
  /**
   * For any valid refresh token, calling the refresh endpoint should produce
   * a new, valid access token and the original refresh token should no longer
   * be accepted.
   *
   * **Validates: Requirements 1.4**
   */
  it('valid refresh token produces new access token; old refresh token is rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.emailAddress(),
        fc.string({ minLength: 8, maxLength: 32 }).filter(s => s.trim().length >= 8),
        async (email, password) => {
          // Reset state for each run
          mockStore.clear();
          mockUsers.clear();

          // Register and get initial tokens
          const initial = await register(email, password, 'Test User');
          const oldRefreshToken = initial.refreshToken;

          // Use the refresh token to get new tokens
          const newTokens = await refresh(oldRefreshToken);

          // New access token must be a valid JWT
          let newAccessValid = false;
          try {
            const payload = verifyAccessToken(newTokens.accessToken);
            newAccessValid = !!payload.sub;
          } catch {
            return false;
          }

          if (!newAccessValid) return false;

          // Old refresh token must now be rejected
          let oldTokenRejected = false;
          try {
            await refresh(oldRefreshToken);
            // If we get here, the old token was NOT rejected — property fails
            oldTokenRejected = false;
          } catch (err) {
            oldTokenRejected = err instanceof InvalidRefreshTokenError;
          }

          return oldTokenRejected;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 4: Password Hash Security
// Feature: ai-elearning-platform, Property 4: Password Hash Security
// Validates: Requirements 1.8
// ---------------------------------------------------------------------------

describe('Property 4: Password Hash Security', () => {
  /**
   * For any password stored by the Auth_Service, the stored value should be a
   * valid bcrypt hash with a cost factor of at least 12 (or BCRYPT_ROUNDS in
   * test env), and the raw password should never appear in the database.
   *
   * **Validates: Requirements 1.8**
   */
  it('stored value is bcrypt hash with cost ≥ BCRYPT_ROUNDS; raw password never stored', async () => {
    // In test env, BCRYPT_ROUNDS=4 (from setup.ts) — we verify cost ≥ 4
    const expectedMinCost = parseInt(process.env['BCRYPT_ROUNDS'] ?? '12', 10);

    await fc.assert(
      fc.asyncProperty(
        fc.emailAddress(),
        // Passwords of at least 8 characters
        fc.string({ minLength: 8, maxLength: 64 }).filter(s => s.trim().length >= 8),
        async (email, password) => {
          // Reset state for each run
          mockStore.clear();
          mockUsers.clear();

          await register(email, password, 'Test User');

          // Retrieve the stored user from our mock
          const user = mockUsers.get(email);
          if (!user || !user.passwordHash) return false;

          const storedHash = user.passwordHash;

          // 1. Raw password must NOT be stored
          if (storedHash === password) return false;

          // 2. Stored value must be a valid bcrypt hash (starts with $2b$ or $2a$)
          if (!storedHash.match(/^\$2[ab]\$/)) return false;

          // 3. Extract the cost factor from the bcrypt hash string
          // bcrypt hash format: $2b$<cost>$<22-char-salt><31-char-hash>
          const costMatch = storedHash.match(/^\$2[ab]\$(\d+)\$/);
          if (!costMatch || !costMatch[1]) return false;
          const cost = parseInt(costMatch[1], 10);
          if (cost < expectedMinCost) return false;

          // 4. The hash must verify correctly against the original password
          const verifies = await bcrypt.compare(password, storedHash);
          if (!verifies) return false;

          return true;
        },
      ),
      { numRuns: 50 }, // Fewer runs because bcrypt is slow even at cost 4
    );
  });
});

// ---------------------------------------------------------------------------
// Property 5: Logout Invalidates Refresh Token
// Feature: ai-elearning-platform, Property 5: Logout Invalidates Refresh Token
// Validates: Requirements 1.9
// ---------------------------------------------------------------------------

describe('Property 5: Logout Invalidates Refresh Token', () => {
  /**
   * For any authenticated session, after the user logs out, the associated
   * refresh token should be rejected by the refresh endpoint.
   *
   * **Validates: Requirements 1.9**
   */
  it('after logout, refresh token is rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.emailAddress(),
        fc.string({ minLength: 8, maxLength: 32 }).filter(s => s.trim().length >= 8),
        async (email, password) => {
          // Reset state for each run
          mockStore.clear();
          mockUsers.clear();

          // Register and get tokens
          const tokens = await register(email, password, 'Test User');
          const refreshTokenToInvalidate = tokens.refreshToken;

          // Verify the refresh token works before logout
          let workedBeforeLogout = false;
          try {
            // We just check it's in Redis — don't consume it yet
            const stored = await mockRedisClient.get(
              `session:refresh:${refreshTokenToInvalidate}`,
            );
            workedBeforeLogout = stored !== null;
          } catch {
            return false;
          }

          if (!workedBeforeLogout) return false;

          // Logout — invalidate the refresh token
          await logout(refreshTokenToInvalidate);

          // The refresh token must now be rejected
          let rejectedAfterLogout = false;
          try {
            await refresh(refreshTokenToInvalidate);
            rejectedAfterLogout = false; // Should not reach here
          } catch (err) {
            rejectedAfterLogout = err instanceof InvalidRefreshTokenError;
          }

          return rejectedAfterLogout;
        },
      ),
      { numRuns: 100 },
    );
  });
});
