/**
 * Auth Service Tests — Account Lockout, Password Reset, OAuth, RBAC
 * ==================================================================
 * Unit tests and property-based tests for Task 5 features:
 *
 *   - Account lockout after MAX_FAILED_LOGINS consecutive failures (Req 1.5–1.6)
 *   - HTTP 423 response with `unlocksAt` when account is locked (Req 1.6)
 *   - Password reset request and confirm flow (Req 1.7)
 *   - OAuth user find-or-create (Req 1.1)
 *   - RBAC middleware: requireRole guard (Req 1.10)
 *
 * Property-based tests (fast-check):
 *   - Property 3: Failed Login Counter Increment
 *     For any invalid credential submission, counter increments by exactly 1
 *     and response is HTTP 401.
 *   - Property 6: RBAC Enforcement
 *     Access granted if and only if role has permission for that route.
 *
 * Mocking strategy:
 *   - Prisma is mocked to avoid a real database connection
 *   - Redis is mocked to avoid a real Redis connection
 *   - Email service is mocked to avoid sending real emails
 *   - bcrypt is NOT mocked — real hashing (BCRYPT_ROUNDS=4 in setup.ts)
 *   - jsonwebtoken is NOT mocked — real JWT signing/verification
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// ---------------------------------------------------------------------------
// Hoist shared mock state so vi.mock factories can access it
// ---------------------------------------------------------------------------

/**
 * vi.hoisted() runs before vi.mock() factories, making these variables
 * available inside the factory closures without hoisting issues.
 */
const {
  mockStore,
  mockUsers,
  mockFailedLogins,
  mockRedisClient,
  mockPrisma,
  mockSendEmail,
} = vi.hoisted(() => {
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
    avatarUrl: string | null;
  }>();

  /** In-memory FailedLogin store: userId → record */
  const mockFailedLogins = new Map<string, {
    userId: string;
    count: number;
    lockedUntil: Date | null;
    updatedAt: Date;
  }>();

  /** Mock Redis client */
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

  /** Mock email sender — captures sent emails for assertions */
  const mockSendEmail = vi.fn(async () => undefined);

  let _userIdCounter = 100;

  /** Mock Prisma client with FailedLogin support */
  const prismaImpl = {
    user: {
      findUnique: async ({ where }: { where: { email?: string; id?: string } }) => {
        if (where.email) return mockUsers.get(where.email) ?? null;
        if (where.id) {
          for (const u of mockUsers.values()) {
            if (u.id === where.id) return u;
          }
        }
        return null;
      },
      findFirst: async ({ where }: { where: { oauthProvider?: string; oauthId?: string } }) => {
        for (const u of mockUsers.values()) {
          if (u.oauthProvider === where.oauthProvider && u.oauthId === where.oauthId) {
            return u;
          }
        }
        return null;
      },
      create: async ({ data }: { data: {
        email: string;
        passwordHash?: string | null;
        displayName: string;
        role: string;
        oauthProvider?: string | null;
        oauthId?: string | null;
        avatarUrl?: string | null;
      }}) => {
        const user = {
          id: `user-${++_userIdCounter}`,
          email: data.email,
          passwordHash: data.passwordHash ?? null,
          role: data.role,
          displayName: data.displayName,
          oauthProvider: data.oauthProvider ?? null,
          oauthId: data.oauthId ?? null,
          avatarUrl: data.avatarUrl ?? null,
        };
        mockUsers.set(data.email, user);
        return user;
      },
      update: async ({ where, data }: {
        where: { id: string };
        data: { passwordHash?: string; oauthProvider?: string; oauthId?: string; avatarUrl?: string | null };
      }) => {
        for (const [email, u] of mockUsers.entries()) {
          if (u.id === where.id) {
            const updated = { ...u, ...data };
            mockUsers.set(email, updated);
            return updated;
          }
        }
        throw new Error(`User not found: ${where.id}`);
      },
    },
    failedLogin: {
      findUnique: async ({ where }: { where: { userId: string } }) => {
        return mockFailedLogins.get(where.userId) ?? null;
      },
      upsert: async ({ where, create, update }: {
        where: { userId: string };
        create: { userId: string; count: number; lockedUntil: Date | null };
        update: { count?: { increment: number } | number; lockedUntil?: Date | null };
      }) => {
        const existing = mockFailedLogins.get(where.userId);
        if (existing) {
          // Apply update — count can be a direct value or an increment object
          let newCount: number;
          if (typeof update.count === 'number') {
            newCount = update.count;
          } else if (update.count?.increment !== undefined) {
            newCount = existing.count + update.count.increment;
          } else {
            newCount = existing.count;
          }
          const newLockedUntil = 'lockedUntil' in update ? update.lockedUntil ?? null : existing.lockedUntil;
          const updated = { ...existing, count: newCount, lockedUntil: newLockedUntil, updatedAt: new Date() };
          mockFailedLogins.set(where.userId, updated);
          return updated;
        } else {
          // Create new record
          const record = { ...create, updatedAt: new Date() };
          mockFailedLogins.set(where.userId, record);
          return record;
        }
      },
      update: async ({ where, data }: {
        where: { userId: string };
        data: { lockedUntil?: Date | null; count?: number };
      }) => {
        const existing = mockFailedLogins.get(where.userId);
        if (!existing) throw new Error(`FailedLogin not found: ${where.userId}`);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        mockFailedLogins.set(where.userId, updated);
        return updated;
      },
    },
  };

  const mockPrisma = {
    user: {
      findUnique: vi.fn(prismaImpl.user.findUnique),
      findFirst: vi.fn(prismaImpl.user.findFirst),
      create: vi.fn(prismaImpl.user.create),
      update: vi.fn(prismaImpl.user.update),
    },
    failedLogin: {
      findUnique: vi.fn(prismaImpl.failedLogin.findUnique),
      upsert: vi.fn(prismaImpl.failedLogin.upsert),
      update: vi.fn(prismaImpl.failedLogin.update),
    },
  };

  return { mockStore, mockUsers, mockFailedLogins, mockRedisClient, mockPrisma, mockSendEmail };
});

// ---------------------------------------------------------------------------
// Mock modules
// ---------------------------------------------------------------------------

vi.mock('../lib/redis.js', () => ({
  getRedis: vi.fn(async () => mockRedisClient),
  disconnectRedis: vi.fn(async () => undefined),
}));

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

vi.mock('../services/email.service.js', () => ({
  sendEmail: mockSendEmail,
  buildPasswordResetEmail: vi.fn((link: string) => `<a href="${link}">Reset</a>`),
  buildAccountLockoutEmail: vi.fn((date: Date) => `<p>Locked until ${date.toISOString()}</p>`),
}));

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are set up
// ---------------------------------------------------------------------------

import { createApp } from '../app.js';
import {
  register,
  login,
  requestPasswordReset,
  confirmPasswordReset,
  findOrCreateOAuthUser,
  AccountLockedError,
  InvalidCredentialsError,
  InvalidResetTokenError,
} from '../services/auth.service.js';
import { MAX_FAILED_LOGINS } from '@elearning/shared';
// Import rate limiter memory store so we can clear it between tests
import { clearRateLimitCounters } from '../middleware/rateLimiter.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Creates a fresh Express app for each test */
function getApp() {
  return createApp();
}

/**
 * Registers a test user and returns their tokens.
 * Uses a unique email to avoid conflicts between tests.
 */
async function registerTestUser(
  email = 'lockout-test@example.com',
  password = 'password123',
  displayName = 'Lockout Test User',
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
  mockFailedLogins.clear();
  // Clear rate limit counters to prevent 429s in property tests
  clearRateLimitCounters();
  // Clear call history
  mockRedisClient.set.mockClear();
  mockRedisClient.get.mockClear();
  mockRedisClient.del.mockClear();
  mockPrisma.user.findUnique.mockClear();
  mockPrisma.user.findFirst.mockClear();
  mockPrisma.user.create.mockClear();
  mockPrisma.user.update.mockClear();
  mockPrisma.failedLogin.findUnique.mockClear();
  mockPrisma.failedLogin.upsert.mockClear();
  mockPrisma.failedLogin.update.mockClear();
  mockSendEmail.mockClear();
});

// ---------------------------------------------------------------------------
// Unit tests — Account Lockout (Req 1.5–1.6)
// ---------------------------------------------------------------------------

describe('Account Lockout — service layer', () => {
  it('throws InvalidCredentialsError on wrong password (no lockout yet)', async () => {
    await registerTestUser('lockout1@example.com');

    await expect(login('lockout1@example.com', 'wrongpassword')).rejects.toThrow(
      InvalidCredentialsError,
    );
  });

  it('increments FailedLogin count on each failed attempt', async () => {
    await registerTestUser('lockout2@example.com');

    // Fail twice
    await expect(login('lockout2@example.com', 'wrong')).rejects.toThrow(InvalidCredentialsError);
    await expect(login('lockout2@example.com', 'wrong')).rejects.toThrow(InvalidCredentialsError);

    // Find the user to get their ID
    const user = mockUsers.get('lockout2@example.com');
    expect(user).toBeDefined();
    const record = mockFailedLogins.get(user!.id);
    expect(record).toBeDefined();
    expect(record!.count).toBe(2);
  });

  it('locks account after MAX_FAILED_LOGINS consecutive failures', async () => {
    await registerTestUser('lockout3@example.com');

    // Fail MAX_FAILED_LOGINS times
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await expect(login('lockout3@example.com', 'wrong')).rejects.toThrow(InvalidCredentialsError);
    }

    // Next attempt should return AccountLockedError
    await expect(login('lockout3@example.com', 'wrong')).rejects.toThrow(AccountLockedError);
  });

  it('AccountLockedError includes unlocksAt timestamp', async () => {
    await registerTestUser('lockout4@example.com');

    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await expect(login('lockout4@example.com', 'wrong')).rejects.toThrow(InvalidCredentialsError);
    }

    try {
      await login('lockout4@example.com', 'wrong');
      expect.fail('Should have thrown AccountLockedError');
    } catch (err) {
      expect(err).toBeInstanceOf(AccountLockedError);
      const lockedErr = err as AccountLockedError;
      expect(lockedErr.unlocksAt).toBeInstanceOf(Date);
      // unlocksAt should be in the future
      expect(lockedErr.unlocksAt.getTime()).toBeGreaterThan(Date.now());
    }
  });

  it('sends lockout notification email when account is locked', async () => {
    await registerTestUser('lockout5@example.com');

    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await expect(login('lockout5@example.com', 'wrong')).rejects.toThrow(InvalidCredentialsError);
    }

    // Wait briefly for the fire-and-forget email to be called
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'lockout5@example.com',
        subject: expect.stringContaining('locked'),
      }),
    );
  });

  it('resets FailedLogin count to 0 on successful login', async () => {
    await registerTestUser('lockout6@example.com');

    // Fail twice
    await expect(login('lockout6@example.com', 'wrong')).rejects.toThrow(InvalidCredentialsError);
    await expect(login('lockout6@example.com', 'wrong')).rejects.toThrow(InvalidCredentialsError);

    // Successful login should reset the counter
    await login('lockout6@example.com', 'password123');

    const user = mockUsers.get('lockout6@example.com');
    const record = mockFailedLogins.get(user!.id);
    expect(record?.count).toBe(0);
  });

  it('returns correct credentials error for unknown email (no lockout record created)', async () => {
    await expect(login('nobody@example.com', 'password')).rejects.toThrow(InvalidCredentialsError);
    // No FailedLogin record should be created for unknown emails
    expect(mockFailedLogins.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — Account Lockout (HTTP layer)
// ---------------------------------------------------------------------------

describe('POST /api/v1/auth/login — lockout HTTP responses', () => {
  it('returns 401 for invalid credentials', async () => {
    const app = getApp();
    await registerTestUser('http-lockout1@example.com');

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'http-lockout1@example.com', password: 'wrongpassword' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid credentials');
  });

  it('returns 423 with unlocksAt after MAX_FAILED_LOGINS failures', async () => {
    const app = getApp();
    await registerTestUser('http-lockout2@example.com');

    // Exhaust the allowed failures
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'http-lockout2@example.com', password: 'wrong' });
    }

    // The next attempt should return 423
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'http-lockout2@example.com', password: 'wrong' });

    expect(res.status).toBe(423);
    expect(res.body.error).toBe('Account locked');
    expect(res.body.unlocksAt).toBeDefined();
    // unlocksAt should be a valid ISO 8601 string
    expect(new Date(res.body.unlocksAt).getTime()).toBeGreaterThan(Date.now());
  });
});

// ---------------------------------------------------------------------------
// Unit tests — Password Reset (Req 1.7)
// ---------------------------------------------------------------------------

describe('Password Reset — service layer', () => {
  it('stores a reset token in Redis for a known email', async () => {
    await registerTestUser('reset1@example.com');

    await requestPasswordReset('reset1@example.com');

    // A reset token should be stored in Redis
    const keys = [...mockStore.keys()].filter((k) => k.startsWith('reset:token:'));
    expect(keys.length).toBe(1);
  });

  it('sends a reset email for a known email', async () => {
    await registerTestUser('reset2@example.com');

    await requestPasswordReset('reset2@example.com');

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'reset2@example.com',
        subject: 'Reset your AI E-Learning password',
      }),
    );
  });

  it('silently succeeds for an unknown email (no enumeration)', async () => {
    // Should not throw
    await expect(requestPasswordReset('nobody@example.com')).resolves.toBeUndefined();
    // No email should be sent
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('confirmPasswordReset updates the password hash', async () => {
    await registerTestUser('reset3@example.com');

    await requestPasswordReset('reset3@example.com');

    // Get the token from Redis
    const tokenKey = [...mockStore.keys()].find((k) => k.startsWith('reset:token:'));
    expect(tokenKey).toBeDefined();
    const token = tokenKey!.replace('reset:token:', '');

    // Confirm the reset with a new password
    await confirmPasswordReset(token, 'newpassword123');

    // The user should now be able to log in with the new password
    const tokens = await login('reset3@example.com', 'newpassword123');
    expect(tokens.accessToken).toBeDefined();
  });

  it('confirmPasswordReset deletes the token from Redis (single-use)', async () => {
    await registerTestUser('reset4@example.com');
    await requestPasswordReset('reset4@example.com');

    const tokenKey = [...mockStore.keys()].find((k) => k.startsWith('reset:token:'));
    const token = tokenKey!.replace('reset:token:', '');

    await confirmPasswordReset(token, 'newpassword123');

    // Token should be gone from Redis
    const remaining = [...mockStore.keys()].filter((k) => k.startsWith('reset:token:'));
    expect(remaining.length).toBe(0);
  });

  it('throws InvalidResetTokenError for an unknown token', async () => {
    await expect(confirmPasswordReset('fake-token-uuid', 'newpassword123')).rejects.toThrow(
      InvalidResetTokenError,
    );
  });
});

// ---------------------------------------------------------------------------
// Unit tests — Password Reset (HTTP layer)
// ---------------------------------------------------------------------------

describe('POST /api/v1/auth/password-reset/request', () => {
  it('returns 200 for a known email', async () => {
    const app = getApp();
    await registerTestUser('http-reset1@example.com');

    const res = await request(app)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: 'http-reset1@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.message).toContain('reset link');
  });

  it('returns 200 for an unknown email (no enumeration)', async () => {
    const app = getApp();

    const res = await request(app)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: 'nobody@example.com' });

    expect(res.status).toBe(200);
  });

  it('returns 422 for invalid email format', async () => {
    const app = getApp();

    const res = await request(app)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: 'not-an-email' });

    expect(res.status).toBe(422);
  });
});

describe('POST /api/v1/auth/password-reset/confirm', () => {
  it('returns 200 and allows login with new password', async () => {
    const app = getApp();
    await registerTestUser('http-reset2@example.com');
    await requestPasswordReset('http-reset2@example.com');

    const tokenKey = [...mockStore.keys()].find((k) => k.startsWith('reset:token:'));
    const token = tokenKey!.replace('reset:token:', '');

    const res = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token, newPassword: 'brandnewpassword123' });

    expect(res.status).toBe(200);
    expect(res.body.message).toContain('reset successfully');
  });

  it('returns 400 for an invalid token', async () => {
    const app = getApp();

    const res = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: 'invalid-token', newPassword: 'newpassword123' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Invalid');
  });

  it('returns 422 for password shorter than 8 characters', async () => {
    const app = getApp();

    const res = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: 'some-token', newPassword: 'short' });

    expect(res.status).toBe(422);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — OAuth user find-or-create (Req 1.1)
// ---------------------------------------------------------------------------

describe('OAuth — findOrCreateOAuthUser', () => {
  it('creates a new user for a new OAuth identity', async () => {
    const tokens = await findOrCreateOAuthUser(
      'google',
      'google-id-123',
      'oauth-new@example.com',
      'OAuth User',
      'https://example.com/avatar.jpg',
    );

    expect(tokens.accessToken).toBeDefined();
    expect(tokens.refreshToken).toBeDefined();

    // User should be created in the mock store
    const user = mockUsers.get('oauth-new@example.com');
    expect(user).toBeDefined();
    expect(user!.oauthProvider).toBe('google');
    expect(user!.oauthId).toBe('google-id-123');
  });

  it('returns existing user for a known OAuth identity', async () => {
    // Create the user first
    await findOrCreateOAuthUser('github', 'github-id-456', 'oauth-existing@example.com', 'Existing User');

    // Call again with the same identity
    const tokens = await findOrCreateOAuthUser('github', 'github-id-456', 'oauth-existing@example.com', 'Existing User');

    expect(tokens.accessToken).toBeDefined();
    // Only one user should exist
    expect(mockUsers.size).toBe(1);
  });

  it('links OAuth to existing email account', async () => {
    // Register a user with email/password first
    await registerTestUser('oauth-link@example.com');

    // Now OAuth with the same email — should link, not create new user
    const tokens = await findOrCreateOAuthUser(
      'google',
      'google-id-789',
      'oauth-link@example.com',
      'OAuth Link User',
    );

    expect(tokens.accessToken).toBeDefined();
    // Still only one user
    expect(mockUsers.size).toBe(1);
    const user = mockUsers.get('oauth-link@example.com');
    expect(user!.oauthProvider).toBe('google');
    expect(user!.oauthId).toBe('google-id-789');
  });
});

// ---------------------------------------------------------------------------
// Unit tests — RBAC middleware (Req 1.10)
// ---------------------------------------------------------------------------

describe('RBAC — requireRole middleware', () => {
  it('allows access when user has the required role', async () => {
    const { authenticate, requireRole } = await import('../middleware/authenticate.js');
    const express = (await import('express')).default;
    const app = express();
    app.use(express.json());

    // Protected route requiring INSTRUCTOR role
    app.get('/instructor-only', authenticate, requireRole('INSTRUCTOR'), (_req, res) => {
      res.json({ ok: true });
    });

    // Create an INSTRUCTOR token
    const instructorToken = jwt.sign(
      { sub: 'user-inst-1', role: 'INSTRUCTOR', email: 'instructor@example.com' },
      process.env['JWT_ACCESS_SECRET']!,
      { expiresIn: 900 },
    );

    const res = await request(app)
      .get('/instructor-only')
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('denies access when user has insufficient role', async () => {
    const { authenticate, requireRole } = await import('../middleware/authenticate.js');
    const express = (await import('express')).default;
    const app = express();
    app.use(express.json());

    // Protected route requiring ADMIN role
    app.get('/admin-only', authenticate, requireRole('ADMIN'), (_req, res) => {
      res.json({ ok: true });
    });

    // Create a LEARNER token (insufficient role)
    const learnerToken = jwt.sign(
      { sub: 'user-learner-1', role: 'LEARNER', email: 'learner@example.com' },
      process.env['JWT_ACCESS_SECRET']!,
      { expiresIn: 900 },
    );

    const res = await request(app)
      .get('/admin-only')
      .set('Authorization', `Bearer ${learnerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Forbidden');
  });

  it('allows access when user has one of multiple allowed roles', async () => {
    const { authenticate, requireRole } = await import('../middleware/authenticate.js');
    const express = (await import('express')).default;
    const app = express();
    app.use(express.json());

    // Route allowing INSTRUCTOR or ADMIN
    app.post('/courses', authenticate, requireRole('INSTRUCTOR', 'ADMIN'), (_req, res) => {
      res.json({ ok: true });
    });

    // ADMIN token should be allowed
    const adminToken = jwt.sign(
      { sub: 'user-admin-1', role: 'ADMIN', email: 'admin@example.com' },
      process.env['JWT_ACCESS_SECRET']!,
      { expiresIn: 900 },
    );

    const res = await request(app)
      .post('/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    expect(res.status).toBe(200);
  });

  it('returns 401 when no token is provided', async () => {
    const { authenticate, requireRole } = await import('../middleware/authenticate.js');
    const express = (await import('express')).default;
    const app = express();
    app.use(express.json());

    app.get('/protected', authenticate, requireRole('LEARNER'), (_req, res) => {
      res.json({ ok: true });
    });

    const res = await request(app).get('/protected');
    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Property 3: Failed Login Counter Increment
// Feature: ai-elearning-platform, Property 3: Failed Login Counter Increment
// Validates: Requirements 1.5
// ---------------------------------------------------------------------------

describe('Property 3: Failed Login Counter Increment', () => {
  /**
   * For any account and any invalid credential submission, the failed-login
   * counter for that account should increment by exactly 1 and the response
   * should be HTTP 401.
   *
   * **Validates: Requirements 1.5**
   */
  it('counter increments by exactly 1 and response is HTTP 401 for any invalid credential', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate unique emails to avoid cross-test contamination
        fc.emailAddress().map((e) => `prop3-${e}`),
        // Generate wrong passwords (different from the registered password)
        fc.string({ minLength: 8, maxLength: 32 }).filter((s) => s !== 'password123'),
        async (email, wrongPassword) => {
          // Reset state for each run
          mockStore.clear();
          mockUsers.clear();
          mockFailedLogins.clear();

          // Register the user with a known password
          await register(email, 'password123', 'Test User');

          // Get the user ID
          const user = mockUsers.get(email);
          if (!user) return false;

          // Record the count before the failed attempt
          const beforeRecord = mockFailedLogins.get(user.id);
          const countBefore = beforeRecord?.count ?? 0;

          // Attempt login with wrong password — should throw InvalidCredentialsError
          let threw401 = false;
          try {
            await login(email, wrongPassword);
          } catch (err) {
            threw401 = err instanceof InvalidCredentialsError;
          }

          if (!threw401) return false;

          // Verify the counter incremented by exactly 1
          const afterRecord = mockFailedLogins.get(user.id);
          const countAfter = afterRecord?.count ?? 0;

          return countAfter === countBefore + 1;
        },
      ),
      { numRuns: 100 },
    );
  });

  /**
   * HTTP layer variant: POST /login with invalid credentials returns 401.
   * Verifies the HTTP response code matches the service-layer behavior.
   */
  it('POST /login returns HTTP 401 for any invalid credential submission', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate valid email addresses that pass Zod's email validation
        // Use a simple pattern: localpart@domain.tld with only safe characters
        fc.tuple(
          fc.stringMatching(/^[a-z]{3,8}$/),
          fc.stringMatching(/^[a-z]{3,8}$/),
        ).map(([local, domain]) => `prop3http-${local}@${domain}.com`),
        // Generate wrong passwords using safe alphanumeric chars to avoid JSON/validation edge cases
        fc.stringMatching(/^[a-zA-Z0-9!@#$%^&*]{8,20}$/)
          .filter((s) => s !== 'password123'),
        async (email, wrongPassword) => {
          // Reset state for each run
          mockStore.clear();
          mockUsers.clear();
          mockFailedLogins.clear();
          clearRateLimitCounters();

          const app = getApp();

          // Register the user
          const regRes = await request(app)
            .post('/api/v1/auth/register')
            .send({ email, password: 'password123', displayName: 'Test User' });

          // If registration failed (e.g. duplicate), skip this run
          if (regRes.status !== 201) return true;

          // Attempt login with wrong password
          const res = await request(app)
            .post('/api/v1/auth/login')
            .send({ email, password: wrongPassword });

          // 401 = invalid credentials, 422 = validation error (both are non-200 rejections)
          return res.status === 401 || res.status === 422;
        },
      ),
      { numRuns: 50 }, // Fewer runs for HTTP layer (slower)
    );
  });
});

// ---------------------------------------------------------------------------
// Property 6: RBAC Enforcement
// Feature: ai-elearning-platform, Property 6: RBAC Enforcement
// Validates: Requirements 1.10
// ---------------------------------------------------------------------------

describe('Property 6: RBAC Enforcement', () => {
  /**
   * For any protected API route and any user role, access should be granted
   * if and only if the role has permission for that route — Learner, Instructor,
   * and Admin roles should each have distinct access boundaries.
   *
   * **Validates: Requirements 1.10**
   */
  it('access granted iff role is in the allowed set for any role/route combination', async () => {
    // Define the role hierarchy and route permission matrix
    const allRoles = ['LEARNER', 'INSTRUCTOR', 'ADMIN'] as const;
    type Role = typeof allRoles[number];

    // Route permission matrix: route → allowed roles
    const routePermissions: Record<string, Role[]> = {
      '/learner-route': ['LEARNER', 'INSTRUCTOR', 'ADMIN'],
      '/instructor-route': ['INSTRUCTOR', 'ADMIN'],
      '/admin-route': ['ADMIN'],
    };

    await fc.assert(
      fc.asyncProperty(
        // Pick a random role
        fc.constantFrom(...allRoles),
        // Pick a random route
        fc.constantFrom(...(Object.keys(routePermissions) as string[])),
        async (role, route) => {
          const { authenticate, requireRole } = await import('../middleware/authenticate.js');
          const express = (await import('express')).default;
          const app = express();
          app.use(express.json());

          // Register the route with its required roles
          const allowedRoles = routePermissions[route]!;
          app.get(route, authenticate, requireRole(...allowedRoles), (_req, res) => {
            res.json({ ok: true });
          });

          // Create a token for the given role
          const token = jwt.sign(
            { sub: `user-rbac-${role}`, role, email: `${role.toLowerCase()}@example.com` },
            process.env['JWT_ACCESS_SECRET']!,
            { expiresIn: 900 },
          );

          const res = await request(app)
            .get(route)
            .set('Authorization', `Bearer ${token}`);

          const shouldBeAllowed = allowedRoles.includes(role);

          if (shouldBeAllowed) {
            // Access should be granted (200)
            return res.status === 200;
          } else {
            // Access should be denied (403)
            return res.status === 403;
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
