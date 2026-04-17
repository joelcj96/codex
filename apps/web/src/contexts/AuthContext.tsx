'use client';

/**
 * AuthContext — global authentication state for the AI E-Learning Platform.
 *
 * Provides:
 * - `user`          — decoded JWT payload (or null when logged out)
 * - `isAuthenticated` — boolean convenience flag
 * - `isLoading`     — true while the initial session check is in progress
 * - `login()`       — call after a successful login API response
 * - `logout()`      — clears in-memory token and calls the logout API
 *
 * The access token is stored in memory via `setAccessToken` from api.ts
 * (never in localStorage/sessionStorage to reduce XSS risk).
 * The refresh token lives in an httpOnly cookie managed by the server.
 *
 * On mount, AuthProvider attempts a silent token refresh so that users who
 * already have a valid refresh-token cookie are automatically logged in.
 *
 * Requirements: 1.1, 1.2, 1.3
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import api from '@/lib/api';
import { setAccessToken } from '@/lib/api';
import { parseJWT, type JWTPayload } from '@/lib/auth';

// React StrictMode remounts providers in development, which can fire duplicate
// silent refresh requests and spam 401 logs when no refresh cookie exists.
let initialRefreshAttempted = false;

// ─── Types ────────────────────────────────────────────────────────────────────

/** Shape of the data returned by the login / register / refresh API endpoints */
interface AuthApiResponse {
  data: {
    accessToken: string;
    expiresIn?: number;
    onboardingRequired?: boolean;
  };
}

/** Value exposed by AuthContext */
interface AuthContextValue {
  /** Decoded JWT payload — null when not authenticated */
  user: JWTPayload | null;
  /** True when a valid access token is present */
  isAuthenticated: boolean;
  /** True while the initial silent-refresh check is running */
  isLoading: boolean;
  /**
   * Call this after a successful login or register API response.
   * Stores the access token in memory and updates the user state.
   */
  login: (accessToken: string) => void;
  /**
   * Clears the in-memory access token and calls POST /auth/logout
   * to invalidate the refresh token cookie on the server.
   */
  logout: () => Promise<void>;
}

// ─── Context ──────────────────────────────────────────────────────────────────

/** Default context value — replaced by AuthProvider */
const AuthContext = createContext<AuthContextValue>({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  login: () => {},
  logout: async () => {},
});

// ─── Provider ─────────────────────────────────────────────────────────────────

interface AuthProviderProps {
  children: React.ReactNode;
}

/**
 * AuthProvider wraps the application and manages authentication state.
 *
 * On mount it attempts a silent token refresh (POST /auth/refresh) so that
 * users with a valid httpOnly refresh-token cookie are automatically signed in
 * without needing to re-enter credentials.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  // Decoded JWT payload — null when logged out
  const [user, setUser] = useState<JWTPayload | null>(null);

  // True while the initial silent-refresh is in flight
  const [isLoading, setIsLoading] = useState(true);

  // ── Helpers ────────────────────────────────────────────────────────────────

  /**
   * Given a raw access token string, store it in memory and decode the
   * payload to populate the `user` state.
   */
  const applyToken = useCallback((token: string) => {
    setAccessToken(token);
    const payload = parseJWT(token);
    setUser(payload);
  }, []);

  // ── login ──────────────────────────────────────────────────────────────────

  /**
   * Called by the login / register pages after a successful API response.
   * Stores the access token in memory and updates user state.
   */
  const login = useCallback(
    (accessToken: string) => {
      applyToken(accessToken);
    },
    [applyToken]
  );

  // ── logout ─────────────────────────────────────────────────────────────────

  /**
   * Clears the in-memory access token, resets user state, and calls the
   * server logout endpoint to invalidate the refresh token cookie.
   * Req 1.9: logout SHALL invalidate the refresh token immediately.
   */
  const logout = useCallback(async () => {
    // Clear in-memory token first so no further authenticated requests are made
    setAccessToken(null);
    setUser(null);

    try {
      // Tell the server to invalidate the refresh token stored in Redis
      await api.post('/auth/logout', undefined, false);
    } catch {
      // Ignore errors — the client-side state is already cleared
    }
  }, []);

  // ── Silent refresh on mount ────────────────────────────────────────────────

  /**
   * On first render, attempt to silently refresh the access token using the
   * httpOnly refresh-token cookie. This keeps users logged in across page
   * reloads without exposing the refresh token to JavaScript.
   */
  useEffect(() => {
    if (initialRefreshAttempted) {
      setIsLoading(false);
      return;
    }

    initialRefreshAttempted = true;

    let cancelled = false;

    const silentRefresh = async () => {
      try {
        // POST /auth/refresh sends the httpOnly cookie automatically
        const data = await api.post<AuthApiResponse>(
          '/auth/refresh',
          undefined,
          true // skipAuth — no access token yet
        );

        if (!cancelled && data?.data?.accessToken) {
          applyToken(data.data.accessToken);
        }
      } catch {
        // No valid refresh token — user is not logged in, which is fine
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    silentRefresh();

    return () => {
      cancelled = true;
    };
  }, [applyToken]);

  // ── Context value ──────────────────────────────────────────────────────────

  const value: AuthContextValue = {
    user,
    isAuthenticated: user !== null,
    isLoading,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * useAuth — consume the AuthContext in any client component.
 *
 * @example
 * const { user, isAuthenticated, login, logout } = useAuth();
 */
export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

export default AuthContext;
