/**
 * Global test setup for apps/api.
 *
 * This file runs before each test file. Use it to:
 * - Configure fast-check global settings
 * - Set up test environment variables
 * - Initialize any shared test utilities
 */
import fc from 'fast-check';

// Ensure fast-check runs 100 iterations per property test (design doc requirement)
fc.configureGlobal({ numRuns: 100 });

// Set test environment variables so services don't crash on import
process.env['NODE_ENV'] = 'test';
process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-at-least-32-chars-long';
process.env['JWT_REFRESH_SECRET'] = 'test-refresh-secret-at-least-32-chars-long';
process.env['JWT_ACCESS_EXPIRES_IN'] = '15m';
process.env['JWT_REFRESH_EXPIRES_IN'] = '7d';
process.env['BCRYPT_ROUNDS'] = '4'; // Lower rounds in tests for speedprocess.env['DATABASE_URL'] = 'postgresql://test:test@localhost:5432/elearning_test';
process.env['REDIS_URL'] = 'redis://localhost:6379/1'; // Use DB 1 for tests
process.env['OPENAI_API_KEY'] = 'test-openai-key'; // Placeholder for tests (real calls are mocked)
process.env['OPENAI_MODEL'] = 'gpt-4o'; // Use gpt-4o in tests

// Clear rate limit counters before each test to prevent 429s from bleeding between tests
// (gateway.test.ts tests rate limiting explicitly and manages its own state)
import { beforeEach } from 'vitest';
import { clearRateLimitCounters } from '../middleware/rateLimiter.js';

beforeEach(() => {
  clearRateLimitCounters();
});
