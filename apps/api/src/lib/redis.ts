/**
 * Redis Client Singleton
 * ======================
 * Exports a single shared Redis client for the entire API process.
 *
 * Why a singleton?
 *   Each Redis client opens a TCP connection to the Redis server. Creating
 *   multiple clients (e.g. one per request) would exhaust file descriptors
 *   and degrade performance. A module-level singleton ensures one connection
 *   is shared across all callers.
 *
 * Usage in this platform:
 *   - Rate limiting (Req 11.3): keys `rate:api:{userId}` and `rate:auth:{ip}`
 *   - Session tokens (Req 1.4, 1.9): key `session:refresh:{token}`
 *   - Leaderboard (Req 7.3): sorted set `leaderboard:weekly`
 *   - Search cache (Req 3.2): key `search:cache:{queryHash}`
 *   - AI recommendations (Req 6.2): key `ai:recommendations:{userId}`
 *   - Password reset tokens (Req 1.7): key `reset:token:{token}`
 *
 * Error handling:
 *   Redis errors are logged but do NOT crash the process. If Redis is
 *   unavailable, rate limiting falls back to allowing requests (fail-open)
 *   to avoid a Redis outage taking down the entire API.
 */

import { createClient, type RedisClientType } from 'redis';
import { logger } from './logger.js';

function formatRedisError(err: unknown): string {
  if (err instanceof AggregateError) {
    const nested = err.errors
      .map((entry) => {
        if (entry instanceof Error && entry.message) return entry.message;
        return String(entry);
      })
      .filter(Boolean);

    if (nested.length > 0) {
      return `AggregateError: ${nested.join('; ')}`;
    }

    return 'AggregateError';
  }

  if (err instanceof Error) {
    return err.message || err.name;
  }

  return String(err);
}

// ---------------------------------------------------------------------------
// Type augmentation — attach the singleton to globalThis for hot-reload safety
// in development (mirrors the pattern used in prisma.ts).
// ---------------------------------------------------------------------------
declare global {
  // eslint-disable-next-line no-var
  var __redis: RedisClientType | undefined;
}

/**
 * Build and connect a new Redis client using the REDIS_URL environment variable.
 * Falls back to `redis://localhost:6379` if the variable is not set.
 */
async function createRedisClient(): Promise<RedisClientType> {
  const url = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
  const allowSocketReconnect = process.env['NODE_ENV'] === 'production';
  const logSocketErrors = process.env['NODE_ENV'] === 'production';

  // Create the client — connection is not established until .connect() is called
  const client = createClient({
    url,
    socket: {
      // Fail fast if Redis is not available — don't hang requests
      connectTimeout: 2000,
      reconnectStrategy: (retries) => {
        if (!allowSocketReconnect) return false;
        // Exponential backoff capped at 10 seconds
        if (retries > 10) return false; // stop retrying after 10 attempts
        return Math.min(retries * 500, 10000);
      },
    },
  }) as RedisClientType;

  // Log Redis errors without crashing the process
  client.on('error', (err: Error) => {
    if (!logSocketErrors) {
      return;
    }

    logger.error('Redis client error', { error: formatRedisError(err) });
  });

  // Log successful reconnections for observability
  client.on('reconnecting', () => {
    logger.warn('Redis client reconnecting...');
  });

  client.on('ready', () => {
    logger.info('Redis client connected', { url: url.replace(/\/\/.*@/, '//***@') });
  });

  // Establish the connection
  await client.connect();

  return client;
}

// ---------------------------------------------------------------------------
// Lazy singleton — the client is created on first access.
// This avoids connecting to Redis during module import in test environments
// where Redis may not be available.
// ---------------------------------------------------------------------------

let _redisClient: RedisClientType | undefined;
let _connectPromise: Promise<RedisClientType> | undefined;
let _nextReconnectAllowedAt = 0;

function getRedisRetryCooldownMs(): number {
  return process.env['NODE_ENV'] === 'production' ? 0 : 30_000;
}

/**
 * Returns the shared Redis client, connecting on first call.
 *
 * Usage:
 *   import { getRedis } from '../lib/redis.js';
 *   const redis = await getRedis();
 *   await redis.set('key', 'value', { EX: 60 });
 */
export async function getRedis(): Promise<RedisClientType> {
  // Return existing connected client immediately
  if (_redisClient?.isReady) {
    return _redisClient;
  }

  const now = Date.now();
  if (_nextReconnectAllowedAt > now) {
    throw new Error('Redis temporarily unavailable');
  }

  // Deduplicate concurrent connection attempts
  if (!_connectPromise) {
    _connectPromise = Promise.race([
      createRedisClient(),
      // Timeout after 3 seconds — fail open rather than hang requests
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Redis connection timeout')), 3000)
      ),
    ]).then((client) => {
      _redisClient = client as RedisClientType;
      _connectPromise = undefined;
      _nextReconnectAllowedAt = 0;
      return _redisClient;
    }).catch((err) => {
      _connectPromise = undefined;
      _redisClient = undefined;
      _nextReconnectAllowedAt = Date.now() + getRedisRetryCooldownMs();
      logger.warn('Redis unavailable — running without cache/rate-limiting', { error: String(err) });
      throw err;
    });
  }

  return _connectPromise;
}

/**
 * Gracefully disconnect the Redis client.
 * Called during server shutdown to allow in-flight commands to complete.
 */
export async function disconnectRedis(): Promise<void> {
  if (_redisClient?.isReady) {
    await _redisClient.quit();
    _redisClient = undefined;
    logger.info('Redis client disconnected');
  }
}

export default getRedis;
