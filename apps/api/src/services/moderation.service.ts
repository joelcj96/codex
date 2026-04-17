import { getRedis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';

export type ModerationAction = 'WARN' | 'TEMP_BAN' | 'BLOCK';

export interface ModerationState {
  action: ModerationAction;
  message: string;
  createdAt: string;
  expiresAt?: string;
}

const MODERATION_KEY_PREFIX = 'user:moderation:';

// ---------------------------------------------------------------------------
// In-memory fallback — used when Redis is unavailable.
// State is scoped to the current server process and lost on restart,
// but prevents a Redis outage from taking down the moderation endpoint.
// ---------------------------------------------------------------------------
const memStore = new Map<string, ModerationState>();

function moderationKey(userId: string): string {
  return `${MODERATION_KEY_PREFIX}${userId}`;
}

export async function setModerationState(
  userId: string,
  state: ModerationState,
  ttlSeconds?: number,
): Promise<void> {
  try {
    const redis = await getRedis();
    const payload = JSON.stringify(state);

    if (ttlSeconds && ttlSeconds > 0) {
      await redis.set(moderationKey(userId), payload, { EX: ttlSeconds });
    } else {
      await redis.set(moderationKey(userId), payload);
    }
    // Keep in-memory store in sync so reads are consistent if Redis drops mid-session
    memStore.set(userId, state);
    if (ttlSeconds && ttlSeconds > 0) {
      setTimeout(() => memStore.delete(userId), ttlSeconds * 1000);
    }
  } catch {
    logger.warn('Redis unavailable — storing moderation state in memory', { userId });
    memStore.set(userId, state);
    if (ttlSeconds && ttlSeconds > 0) {
      setTimeout(() => memStore.delete(userId), ttlSeconds * 1000);
    }
  }
}

export async function clearModerationState(userId: string): Promise<void> {
  memStore.delete(userId);
  try {
    const redis = await getRedis();
    await redis.del(moderationKey(userId));
  } catch {
    logger.warn('Redis unavailable — moderation state cleared from memory only', { userId });
  }
}

export async function getModerationState(userId: string): Promise<ModerationState | null> {
  // Try Redis first
  try {
    const redis = await getRedis();
    const raw = await redis.get(moderationKey(userId));
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as ModerationState;
        if (!parsed || typeof parsed !== 'object' || typeof parsed.action !== 'string') {
          return null;
        }
        return parsed;
      } catch {
        return null;
      }
    }
    // Key not in Redis — check in-memory fallback (set before Redis was down)
    return memStore.get(userId) ?? null;
  } catch {
    // Redis unavailable — fall back to in-memory store
    return memStore.get(userId) ?? null;
  }
}

export async function getActiveRestriction(userId: string): Promise<ModerationState | null> {
  const state = await getModerationState(userId);
  if (!state) return null;
  if (state.action === 'WARN') return null;
  return state;
}
