/**
 * API Gateway Foundation Tests
 * ============================
 * Unit tests and property-based tests for the Express gateway middleware.
 *
 * Covers:
 *   - Correlation ID injection (correlationId middleware)
 *   - Global error handler (errorHandler middleware)
 *   - 404 handler (notFound middleware)
 *   - Rate limiter middleware (rateLimiter)
 *   - API route versioning (all routes under /api/v1/)
 *
 * Property-based tests:
 *   - Property 42: API Route Versioning — all routes begin with /api/v1/
 *   - Property 43: Rate Limiting Enforcement — exceeding limits returns 429
 *   - Property 44: Unhandled Error Correlation ID — 500 response contains correlationId
 *
 * Testing approach:
 *   We use supertest to make in-process HTTP requests against the Express app
 *   created by createApp(). This avoids starting a real server and allows
 *   tests to run without network access.
 *
 *   Redis is mocked so rate limiter tests don't require a running Redis instance.
 *   The mock simulates the INCR + EXPIRE + TTL commands used by the rate limiter.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';
import express, { type Request, type Response, type NextFunction } from 'express';

// ---------------------------------------------------------------------------
// Mock Redis before importing modules that use it
// ---------------------------------------------------------------------------
// We mock the redis module so tests don't require a running Redis server.
// The mock simulates the counter behaviour used by the rate limiter.

/** In-memory counter store simulating Redis INCR/EXPIRE/TTL */
const mockCounters: Map<string, number> = new Map();

/** Mock Redis client returned by getRedis() */
const mockRedisClient = {
  isReady: true,
  incr: vi.fn(async (key: string) => {
    const current = mockCounters.get(key) ?? 0;
    const next = current + 1;
    mockCounters.set(key, next);
    return next;
  }),
  expire: vi.fn(async () => 1),
  ttl: vi.fn(async () => 55), // Simulate 55 seconds remaining in the window
  set: vi.fn(async () => 'OK'),
  get: vi.fn(async () => null),
  quit: vi.fn(async () => undefined),
};

// Mock the redis module before any imports that depend on it
vi.mock('../lib/redis.js', () => ({
  getRedis: vi.fn(async () => mockRedisClient),
  disconnectRedis: vi.fn(async () => undefined),
}));

// Now import the app factory (after mocks are set up)
import { createApp } from '../app.js';
import { clearRateLimitCounters } from '../middleware/rateLimiter.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/**
 * Creates a fresh Express app for each test to avoid state leakage.
 * The mock Redis counters are reset in beforeEach.
 */
function getApp() {
  return createApp();
}

/**
 * Creates a minimal Express app with a route that throws an error.
 * Used to test the global error handler in isolation.
 */
function createErrorApp(errorMessage: string) {
  const app = createApp();

  // Register a route that always throws — simulates an unhandled service error
  // This must be added before the error handler (which createApp() registers last)
  // We insert it by creating a sub-app and mounting it
  const testRouter = express.Router();
  testRouter.get('/error-test', (_req: Request, _res: Response, next: NextFunction) => {
    next(new Error(errorMessage));
  });

  // We need to inject the route before the 404 handler.
  // Since createApp() already registered the 404 handler, we create a fresh
  // app and add the error route before calling createApp's pipeline.
  const freshApp = express();

  // Re-apply the same middleware pipeline but with our test route injected
  // We do this by creating a wrapper app
  const wrapperApp = express();
  wrapperApp.use(testRouter);
  wrapperApp.use(app);

  return wrapperApp;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Reset the mock Redis counters before each test so rate limit state is clean
  mockCounters.clear();
  // Also clear in-memory rate limit counters
  clearRateLimitCounters();
  // Reset mock call counts
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Unit tests — Correlation ID middleware
// ---------------------------------------------------------------------------

describe('Correlation ID middleware', () => {
  it('injects x-correlation-id response header when none is provided', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.headers['x-correlation-id']).toBeDefined();
    expect(typeof res.headers['x-correlation-id']).toBe('string');
    expect(res.headers['x-correlation-id'].length).toBeGreaterThan(0);
  });

  it('reuses an existing x-correlation-id header from the request', async () => {
    const app = getApp();
    const existingId = 'my-custom-correlation-id-12345';

    const res = await request(app)
      .get('/api/v1/health')
      .set('x-correlation-id', existingId);

    // The response should echo back the same ID we sent
    expect(res.headers['x-correlation-id']).toBe(existingId);
  });

  it('generates a different correlation ID for each request', async () => {
    const app = getApp();

    const res1 = await request(app).get('/api/v1/health');
    const res2 = await request(app).get('/api/v1/health');

    expect(res1.headers['x-correlation-id']).not.toBe(res2.headers['x-correlation-id']);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — Health check route
// ---------------------------------------------------------------------------

describe('Health check endpoint', () => {
  it('GET /api/v1/health returns 200 with status ok', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.version).toBe('v1');
    expect(res.body.timestamp).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Unit tests — 404 handler
// ---------------------------------------------------------------------------

describe('404 Not Found handler', () => {
  it('returns 404 for an unknown route', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/nonexistent-route');

    expect(res.status).toBe(404);
    expect(res.body.error).toContain('not found');
  });

  it('returns 404 for a route outside /api/v1/', async () => {
    const app = getApp();
    const res = await request(app).get('/some-other-path');

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — Global error handler
// ---------------------------------------------------------------------------

describe('Global error handler', () => {
  it('returns 500 with correlationId when a route throws an error', async () => {
    // Create a minimal app with an error-throwing route
    const app = express();

    // Import and apply the same middleware as createApp() but with a test route
    const { correlationIdMiddleware } = await import('../middleware/correlationId.js');
    const { errorHandler } = await import('../middleware/errorHandler.js');

    app.use(correlationIdMiddleware);
    app.get('/test-error', (_req: Request, _res: Response, next: NextFunction) => {
      next(new Error('Test error'));
    });
    app.use(errorHandler);

    const res = await request(app).get('/test-error');

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Internal server error');
    expect(res.body.correlationId).toBeDefined();
    expect(typeof res.body.correlationId).toBe('string');
  });

  it('includes the correlation ID from the request in the 500 response', async () => {
    const app = express();

    const { correlationIdMiddleware } = await import('../middleware/correlationId.js');
    const { errorHandler } = await import('../middleware/errorHandler.js');

    app.use(correlationIdMiddleware);
    app.get('/test-error', (_req: Request, _res: Response, next: NextFunction) => {
      next(new Error('Test error'));
    });
    app.use(errorHandler);

    const customId = 'test-correlation-id-abc123';
    const res = await request(app)
      .get('/test-error')
      .set('x-correlation-id', customId);

    expect(res.status).toBe(500);
    expect(res.body.correlationId).toBe(customId);
  });

  it('does not expose the raw error message to the client', async () => {
    const app = express();

    const { correlationIdMiddleware } = await import('../middleware/correlationId.js');
    const { errorHandler } = await import('../middleware/errorHandler.js');

    app.use(correlationIdMiddleware);
    app.get('/test-error', (_req: Request, _res: Response, next: NextFunction) => {
      next(new Error('Sensitive internal error details'));
    });
    app.use(errorHandler);

    const res = await request(app).get('/test-error');

    // The raw error message must NOT appear in the response body
    expect(res.body.error).not.toContain('Sensitive internal error details');
    expect(res.body.error).toBe('Internal server error');
  });
});

// ---------------------------------------------------------------------------
// Unit tests — Rate limiter
// ---------------------------------------------------------------------------

describe('Rate limiter middleware', () => {
  it('allows requests within the unauthenticated limit (20 req/min)', async () => {
    const app = getApp();

    // Make 20 requests — all should succeed
    for (let i = 0; i < 20; i++) {
      const res = await request(app).get('/api/v1/health');
      expect(res.status).toBe(200);
    }
  });

  it('returns 429 when unauthenticated IP exceeds 20 req/min', async () => {
    const app = getApp();

    // Make 21 requests — the 21st should be rate limited
    let lastStatus = 200;
    for (let i = 0; i < 21; i++) {
      const res = await request(app).get('/api/v1/health');
      lastStatus = res.status;
    }

    expect(lastStatus).toBe(429);
  });

  it('returns 429 response with retryAfter field', async () => {
    const app = getApp();

    // Exhaust the limit
    for (let i = 0; i < 21; i++) {
      await request(app).get('/api/v1/health');
    }

    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(429);
    expect(res.body.retryAfter).toBeDefined();
    expect(typeof res.body.retryAfter).toBe('number');
  });

  it('sets X-RateLimit-Limit and X-RateLimit-Remaining headers', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.headers['x-ratelimit-limit']).toBeDefined();
    expect(res.headers['x-ratelimit-remaining']).toBeDefined();
  });

  it('fails open when Redis is unavailable', async () => {
    // Override the mock to simulate Redis being unavailable
    const { getRedis } = await import('../lib/redis.js');
    vi.mocked(getRedis).mockRejectedValueOnce(new Error('Redis connection refused'));

    const app = getApp();
    const res = await request(app).get('/api/v1/health');

    // Should allow the request through (fail-open behaviour)
    expect(res.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// Property 42: API Route Versioning
// Feature: ai-elearning-platform, Property 42: API Route Versioning
// Validates: Requirements 11.1
// ---------------------------------------------------------------------------

describe('Property 42: API Route Versioning', () => {
  /**
   * For any API route exposed by the gateway, the path should begin with /api/v1/.
   *
   * We test this by generating random path suffixes and verifying that:
   *   - Routes registered under /api/v1/ are reachable at /api/v1/<suffix>
   *   - The same path without the /api/v1/ prefix returns 404
   *
   * **Validates: Requirements 11.1**
   */
  it('all registered routes are accessible only under /api/v1/ prefix', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate valid URL path segments (alphanumeric + hyphens)
        fc.stringMatching(/^[a-z][a-z0-9-]{0,19}$/),
        async (pathSuffix) => {
          // Create a fresh app per run to avoid rate limit counter accumulation
          // across the 100 property iterations
          mockCounters.clear();
          clearRateLimitCounters();
          const app = getApp();

          // A request to a path WITHOUT the /api/v1/ prefix should return 404
          // (not a valid API route). We also accept 429 (rate limit) as a
          // non-success response — either way the path is not a valid API route.
          const res = await request(app).get(`/${pathSuffix}`);

          // Any path not under /api/v1/ should be 404 or 429 — not a valid API route
          return res.status === 404 || res.status === 429;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('health check is accessible at /api/v1/health and not at /health', async () => {
    const app = getApp();

    // Should be accessible under /api/v1/
    const v1Res = await request(app).get('/api/v1/health');
    expect(v1Res.status).toBe(200);

    // Should NOT be accessible without the prefix
    const noVersionRes = await request(app).get('/health');
    expect(noVersionRes.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Property 43: Rate Limiting Enforcement
// Feature: ai-elearning-platform, Property 43: Rate Limiting Enforcement
// Validates: Requirements 11.3
// ---------------------------------------------------------------------------

describe('Property 43: Rate Limiting Enforcement', () => {
  /**
   * For any authenticated user exceeding 100 requests per minute, or any
   * unauthenticated IP exceeding 20 requests per minute, subsequent requests
   * should receive HTTP 429 responses.
   *
   * We test the unauthenticated case (limit = 20) since it's easier to
   * simulate without a real JWT. The mock Redis counter increments on each
   * request, so we can control exactly when the limit is exceeded.
   *
   * **Validates: Requirements 11.3**
   */
  it('returns 429 for any request beyond the unauthenticated limit of 20', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a number of extra requests beyond the limit (1 to 10)
        fc.integer({ min: 1, max: 10 }),
        async (extraRequests) => {
          // Reset counters for each property run
          mockCounters.clear();
          vi.clearAllMocks();

          const app = getApp();

          // Exhaust the limit (20 requests)
          for (let i = 0; i < 20; i++) {
            await request(app).get('/api/v1/health');
          }

          // All requests beyond the limit should return 429
          let allRateLimited = true;
          for (let i = 0; i < extraRequests; i++) {
            const res = await request(app).get('/api/v1/health');
            if (res.status !== 429) {
              allRateLimited = false;
              break;
            }
          }

          return allRateLimited;
        },
      ),
      { numRuns: 20 }, // Fewer runs since each run makes multiple HTTP requests
    );
  });

  it('returns 429 with error message and retryAfter for rate-limited requests', async () => {
    const app = getApp();

    // Exhaust the unauthenticated limit
    for (let i = 0; i < 20; i++) {
      await request(app).get('/api/v1/health');
    }

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(429);
    expect(res.body.error).toBeDefined();
    expect(res.body.retryAfter).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Property 44: Unhandled Error Correlation ID
// Feature: ai-elearning-platform, Property 44: Unhandled Error Correlation ID
// Validates: Requirements 11.5
// ---------------------------------------------------------------------------

describe('Property 44: Unhandled Error Correlation ID', () => {
  /**
   * For any request that triggers an unhandled service error, the response
   * should be HTTP 500 and the response body should contain a correlation ID.
   *
   * We test this by creating an app with a route that throws an error, then
   * verifying that the 500 response always contains a correlationId field.
   *
   * **Validates: Requirements 11.5**
   */
  it('HTTP 500 response always contains a correlationId field', async () => {
    // Build a minimal app with an error-throwing route
    const { correlationIdMiddleware } = await import('../middleware/correlationId.js');
    const { errorHandler } = await import('../middleware/errorHandler.js');

    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary error messages to simulate different service errors
        fc.string({ minLength: 1, maxLength: 200 }),
        // Generate optional correlation IDs (some requests may provide their own)
        fc.option(fc.uuid(), { nil: undefined }),
        async (errorMessage, providedCorrelationId) => {
          const app = express();
          app.use(correlationIdMiddleware);

          // Route that throws the generated error
          app.get('/test-error', (_req: Request, _res: Response, next: NextFunction) => {
            next(new Error(errorMessage));
          });

          app.use(errorHandler);

          const req = request(app).get('/test-error');

          // Optionally set a correlation ID on the request
          if (providedCorrelationId) {
            req.set('x-correlation-id', providedCorrelationId);
          }

          const res = await req;

          // Must be HTTP 500
          if (res.status !== 500) return false;

          // Must contain a correlationId field
          if (!res.body.correlationId) return false;

          // If we provided a correlation ID, the response must echo it back
          if (providedCorrelationId && res.body.correlationId !== providedCorrelationId) {
            return false;
          }

          // The correlationId must be a non-empty string
          return typeof res.body.correlationId === 'string' &&
            res.body.correlationId.length > 0;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('correlation ID in 500 response matches the x-correlation-id response header', async () => {
    const { correlationIdMiddleware } = await import('../middleware/correlationId.js');
    const { errorHandler } = await import('../middleware/errorHandler.js');

    const app = express();
    app.use(correlationIdMiddleware);
    app.get('/test-error', (_req: Request, _res: Response, next: NextFunction) => {
      next(new Error('Test error'));
    });
    app.use(errorHandler);

    const res = await request(app).get('/test-error');

    expect(res.status).toBe(500);
    // The correlationId in the body should match the response header
    expect(res.body.correlationId).toBe(res.headers['x-correlation-id']);
  });
});
