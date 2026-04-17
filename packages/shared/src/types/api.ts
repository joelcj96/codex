/**
 * Generic API response envelope types.
 * All API endpoints return one of these shapes for consistency.
 */

/** Standard success response wrapper */
export interface ApiSuccess<T> {
  data: T;
  /** Optional pagination metadata for list endpoints */
  pagination?: PaginationMeta;
}

/** Standard error response — always includes a human-readable message */
export interface ApiError {
  error: string;
  /** Field-level validation errors (Req 2.4 — price validation) */
  fields?: Record<string, string>;
  /** Correlation ID for tracing server errors (Req 11.5) */
  correlationId?: string;
  /** ISO 8601 timestamp when a locked account unlocks (Req 1.6) */
  unlocksAt?: string;
}

/** Pagination metadata returned with list responses (Req 3.5) */
export interface PaginationMeta {
  page: number;
  /** Max 20 results per page */
  limit: number;
  total: number;
  totalPages: number;
}

/** JWT token pair returned on login/register (Req 1.2, 1.3) */
export interface TokenPair {
  accessToken: string;
  /** Refresh token is set as an httpOnly cookie — not in the body */
  expiresIn: number; // seconds until access token expires
}

/** WebSocket event names used by Socket.IO (Req 9.1–9.7) */
export const WS_EVENTS = {
  // Client → Server
  CHANNEL_JOIN: 'channel:join',
  CHANNEL_LEAVE: 'channel:leave',
  CHANNEL_MESSAGE: 'channel:message',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',

  // Server → Client
  NOTIFICATION_NEW: 'notification:new',
  LEADERBOARD_UPDATE: 'leaderboard:update',
} as const;
