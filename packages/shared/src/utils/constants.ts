/**
 * Platform-wide constants shared between API and frontend.
 * Centralising these prevents magic numbers scattered across the codebase.
 */

// ─── Auth constants (Req 1.2–1.9) ────────────────────────────────────────────

/** Access token lifetime in seconds (15 minutes) */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Refresh token lifetime in seconds (7 days) */
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Password reset token lifetime in seconds (30 minutes) */
export const RESET_TOKEN_TTL_SECONDS = 30 * 60;

/** Number of consecutive failed logins before account lockout (Req 1.5) */
export const MAX_FAILED_LOGINS = 5;

/** Account lockout duration in minutes (Req 1.6) */
export const LOCKOUT_DURATION_MINUTES = 15;

/** Window in which failed logins are counted, in minutes (Req 1.5) */
export const FAILED_LOGIN_WINDOW_MINUTES = 10;

// ─── Gamification constants (Req 7.1) ────────────────────────────────────────

/** XP awarded for completing a lesson */
export const XP_LESSON_COMPLETE = 10;

/** XP awarded for passing an assessment on the first attempt */
export const XP_ASSESSMENT_FIRST_PASS = 25;

/** XP awarded for maintaining a daily streak */
export const XP_DAILY_STREAK = 5;

/** XP awarded for completing an entire course */
export const XP_COURSE_COMPLETE = 100;

// ─── AI Engine constants (Req 6.2) ───────────────────────────────────────────

/** Maximum number of AI course recommendations returned per request */
export const AI_RECOMMENDATION_MAX = 10;

/** Redis TTL for cached AI recommendations in seconds (30 minutes) */
export const AI_RECOMMENDATION_CACHE_TTL = 30 * 60;

/** Score threshold below which a learner is considered struggling (Req 6.3) */
export const AI_STRUGGLE_THRESHOLD_PERCENT = 60;

/** Number of consecutive sub-threshold scores that trigger supplementary content */
export const AI_STRUGGLE_CONSECUTIVE_COUNT = 2;

// ─── Rate limiting (Req 11.3) ────────────────────────────────────────────────

/** Max requests per minute for authenticated users */
export const RATE_LIMIT_AUTHENTICATED = 100;

/** Max requests per minute for unauthenticated IPs */
export const RATE_LIMIT_UNAUTHENTICATED = 20;

// ─── Realtime (Req 9.7) ──────────────────────────────────────────────────────

/** Maximum WebSocket reconnection attempts before giving up */
export const WS_MAX_RECONNECT_ATTEMPTS = 5;

/** Base delay in milliseconds for exponential backoff reconnection */
export const WS_RECONNECT_BASE_DELAY_MS = 1000;

// ─── Leaderboard (Req 7.3) ───────────────────────────────────────────────────

/** Redis TTL for the weekly leaderboard cache in seconds (60 minutes) */
export const LEADERBOARD_CACHE_TTL = 60 * 60;

// ─── Search (Req 3.5) ────────────────────────────────────────────────────────

/** Redis TTL for search result cache in seconds (5 minutes) */
export const SEARCH_CACHE_TTL = 5 * 60;

/** Default page size for paginated search results */
export const SEARCH_DEFAULT_PAGE_SIZE = 20;

// ─── Certificate pricing and post image limits are defined in validation.ts ───
// CERTIFICATE_PRICE_MIN, CERTIFICATE_PRICE_MAX, POST_IMAGE_MAX_BYTES are
// exported from validation.ts to avoid duplicate star-export conflicts.
