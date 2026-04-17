import { type Request, type Response, type NextFunction } from 'express';
import { logger } from '../lib/logger.js';

const RATE_LIMIT_AUTHENTICATED = 100;
const RATE_LIMIT_UNAUTHENTICATED = 20;
const WINDOW_SECONDS = 60;

function extractUserIdFromToken(req: Request): string | null {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payloadJson = Buffer.from(parts[1]!, 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson) as Record<string, unknown>;
    const sub = payload['sub'];
    return typeof sub === 'string' && sub.length > 0 ? sub : null;
  } catch { return null; }
}

// In-memory rate limiter — fast, no external dependencies
const memoryCounters = new Map<string, { count: number; resetAt: number }>();

/** Clears all in-memory rate limit counters — used in tests to prevent 429s */
export function clearRateLimitCounters(): void {
  memoryCounters.clear();
}

export async function rateLimiter(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = extractUserIdFromToken(req);
  const key = userId ? `rl:user:${userId}` : `rl:ip:${req.socket.remoteAddress ?? '127.0.0.1'}`;
  const limit = userId ? RATE_LIMIT_AUTHENTICATED : RATE_LIMIT_UNAUTHENTICATED;

  const now = Date.now();
  let entry = memoryCounters.get(key);

  if (!entry || entry.resetAt < now) {
    // New window — reset counter
    entry = { count: 0, resetAt: now + WINDOW_SECONDS * 1000 };
    memoryCounters.set(key, entry);
  }

  entry.count++;
  const remaining = Math.max(0, limit - entry.count);
  const ttl = Math.ceil((entry.resetAt - now) / 1000);

  // Set standard rate limit headers
  res.setHeader('X-RateLimit-Limit', limit);
  res.setHeader('X-RateLimit-Remaining', remaining);
  res.setHeader('X-RateLimit-Reset', Math.ceil(entry.resetAt / 1000));

  if (entry.count > limit) {
    const retryAfter = ttl > 0 ? ttl : WINDOW_SECONDS;
    res.setHeader('Retry-After', retryAfter);
    logger.warn('Rate limit exceeded', { key, count: entry.count, limit });
    res.status(429).json({ error: 'Too many requests. Please slow down.', retryAfter });
    return;
  }

  next();
}

export default rateLimiter;
