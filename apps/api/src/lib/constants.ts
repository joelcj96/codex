/**
 * Local constants — inlined from @elearning/shared to avoid ESM resolution
 * issues with the monorepo shared package in tsx/Node.js ESM mode.
 */

// Auth
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
export const RESET_TOKEN_TTL_SECONDS = 30 * 60;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_DURATION_MINUTES = 15;
export const FAILED_LOGIN_WINDOW_MINUTES = 10;

// Gamification
export const XP_LESSON_COMPLETE = 10;
export const XP_ASSESSMENT_FIRST_PASS = 25;
export const XP_DAILY_STREAK = 5;
export const XP_COURSE_COMPLETE = 100;

// AI
export const AI_RECOMMENDATION_MAX = 10;
export const AI_RECOMMENDATION_CACHE_TTL = 30 * 60;
export const AI_STRUGGLE_THRESHOLD_PERCENT = 60;
export const AI_STRUGGLE_CONSECUTIVE_COUNT = 2;

// Rate limiting
export const RATE_LIMIT_AUTHENTICATED = 100;
export const RATE_LIMIT_UNAUTHENTICATED = 20;

// Realtime
export const WS_MAX_RECONNECT_ATTEMPTS = 5;
export const WS_RECONNECT_BASE_DELAY_MS = 1000;

// Leaderboard
export const LEADERBOARD_CACHE_TTL = 60 * 60;

// Search
export const SEARCH_CACHE_TTL = 5 * 60;
export const SEARCH_DEFAULT_PAGE_SIZE = 20;

// Certificate pricing
export const CERTIFICATE_PRICE_MIN = 10;
export const CERTIFICATE_PRICE_MAX = 50;

// File sizes
export const POST_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const LESSON_FILE_MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB

// Types (re-exported for convenience)
export type Difficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type ContentType = 'VIDEO' | 'AUDIO' | 'TEXT' | 'QUIZ';
