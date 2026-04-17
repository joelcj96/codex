/**
 * API client utility for the AI E-Learning Platform frontend.
 *
 * Features:
 * - Base URL from NEXT_PUBLIC_API_URL environment variable
 * - JWT access token injection on every request (from in-memory store)
 * - Automatic token refresh on 401 responses (calls /auth/refresh)
 * - Typed request/response helpers: get, post, put, patch, del
 * - Refresh token stored in httpOnly cookie (set by the server)
 *
 * Usage:
 *   import api from '@/lib/api';
 *   const courses = await api.get<Course[]>('/courses');
 */

// ─── Token store ──────────────────────────────────────────────────────────────

/**
 * In-memory access token store.
 * The access token is kept in memory (not localStorage) to reduce XSS risk.
 * The refresh token lives in an httpOnly cookie managed by the server.
 */
let accessToken: string | null = null;

/** Set the in-memory access token (called after login / token refresh) */
export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** Get the current in-memory access token */
export function getAccessToken(): string | null {
  return accessToken;
}

// ─── Base URL ─────────────────────────────────────────────────────────────────

/**
 * API base URL — defaults to localhost:4000 for local development.
 * Override via NEXT_PUBLIC_API_URL in .env.local.
 */
const BASE_URL =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) ||
  'http://localhost:4000/api/v1';

// ─── Types ────────────────────────────────────────────────────────────────────

/** HTTP methods supported by the client */
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Options passed to the internal request function */
interface RequestOptions {
  method: HttpMethod;
  path: string;
  body?: unknown;
  /** Skip auth token injection (e.g. for login/register) */
  skipAuth?: boolean;
}

/** API error with HTTP status code */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// ─── Refresh logic ────────────────────────────────────────────────────────────

/** Prevent multiple simultaneous refresh calls */
let refreshPromise: Promise<string | null> | null = null;
/** Backoff window after refresh failures to avoid repeated 401 spam */
let refreshBlockedUntil = 0;

/**
 * Attempts to refresh the access token using the refresh token cookie.
 * Returns the new access token, or null if refresh fails.
 */
async function refreshAccessToken(): Promise<string | null> {
  if (Date.now() < refreshBlockedUntil) {
    return null;
  }

  // Deduplicate concurrent refresh calls
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include', // send httpOnly refresh token cookie
        headers: { 'Content-Type': 'application/json' },
      });

      if (!res.ok) {
        // Refresh failed — clear the stale access token
        accessToken = null;
        refreshBlockedUntil = Date.now() + 30_000;
        return null;
      }

      const data = (await res.json()) as { data?: { accessToken?: string } };
      accessToken = data?.data?.accessToken ?? null;
      refreshBlockedUntil = 0;
      return accessToken;
    } catch {
      accessToken = null;
      refreshBlockedUntil = Date.now() + 30_000;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ─── Core request function ────────────────────────────────────────────────────

/**
 * Internal fetch wrapper with:
 * - Authorization header injection
 * - Automatic 401 → refresh → retry
 * - JSON serialization / deserialization
 * - ApiError on non-2xx responses
 */
async function request<T>(options: RequestOptions): Promise<T> {
  const { method, path, body, skipAuth = false } = options;

  const url = `${BASE_URL}${path}`;

  const buildHeaders = (token: string | null): HeadersInit => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (!skipAuth && token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  };

  const fetchOptions: RequestInit = {
    method,
    headers: buildHeaders(accessToken),
    credentials: 'include', // always send cookies for refresh token
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  let res = await fetch(url, fetchOptions);

  // ── Auto-refresh on 401 ──────────────────────────────────────────────────
  if (res.status === 401 && !skipAuth) {
    const newToken = await refreshAccessToken();

    if (newToken) {
      // Retry the original request with the new token
      res = await fetch(url, {
        ...fetchOptions,
        headers: buildHeaders(newToken),
      });
    }
  }

  // ── Parse response ───────────────────────────────────────────────────────
  if (!res.ok) {
    let errorBody: unknown;
    try {
      errorBody = await res.json();
    } catch {
      errorBody = await res.text();
    }

    const message =
      typeof errorBody === 'object' &&
      errorBody !== null &&
      'error' in errorBody
        ? String((errorBody as Record<string, unknown>)['error'])
        : `HTTP ${res.status}`;

    throw new ApiError(res.status, message, errorBody);
  }

  // Handle 204 No Content
  if (res.status === 204) {
    return undefined as unknown as T;
  }

  return res.json() as Promise<T>;
}

// ─── Public API client ────────────────────────────────────────────────────────

/**
 * Typed API client with convenience methods for each HTTP verb.
 *
 * @example
 * const user = await api.get<User>('/users/me');
 * const course = await api.post<Course>('/courses', { title: 'My Course' });
 */
const api = {
  /** GET request */
  get<T>(path: string, skipAuth = false): Promise<T> {
    return request<T>({ method: 'GET', path, skipAuth });
  },

  /** POST request with JSON body */
  post<T>(path: string, body?: unknown, skipAuth = false): Promise<T> {
    return request<T>({ method: 'POST', path, body, skipAuth });
  },

  /** PUT request with JSON body */
  put<T>(path: string, body?: unknown): Promise<T> {
    return request<T>({ method: 'PUT', path, body });
  },

  /** PATCH request with JSON body */
  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>({ method: 'PATCH', path, body });
  },

  /** DELETE request */
  del<T>(path: string): Promise<T> {
    return request<T>({ method: 'DELETE', path });
  },
};

export default api;
