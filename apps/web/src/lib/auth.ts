/**
 * Auth helper utilities for the AI E-Learning Platform frontend.
 *
 * Provides:
 * - parseJWT: decode a JWT payload without verifying the signature
 * - isTokenExpired: check if a JWT has passed its `exp` claim
 *
 * NOTE: These helpers are for CLIENT-SIDE convenience only (e.g. reading the
 * user's name/role from the token, or deciding whether to attempt a refresh).
 * They do NOT replace server-side signature verification.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * The subset of JWT claims we care about on the frontend.
 * Matches the payload shape produced by the backend Auth Service.
 */
export interface JWTPayload {
  /** User's database UUID */
  sub: string;
  /** User's email address */
  email: string;
  /** Role: LEARNER | INSTRUCTOR | EMPLOYER | ADMIN */
  role: 'LEARNER' | 'INSTRUCTOR' | 'EMPLOYER' | 'ADMIN';
  /** Issued-at timestamp (seconds since epoch) */
  iat: number;
  /** Expiry timestamp (seconds since epoch) */
  exp: number;
}

// ─── parseJWT ─────────────────────────────────────────────────────────────────

/**
 * Decode the payload section of a JWT without verifying the signature.
 *
 * A JWT has three base64url-encoded sections separated by dots:
 *   header.payload.signature
 *
 * We only decode the payload (index 1).
 *
 * @param token - A raw JWT string
 * @returns The decoded payload, or null if the token is malformed
 */
export function parseJWT(token: string): JWTPayload | null {
  try {
    // Split into three parts
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    // Base64url → base64 → decode
    const base64 = parts[1]!
      .replace(/-/g, '+') // base64url uses - instead of +
      .replace(/_/g, '/'); // base64url uses _ instead of /

    // atob is available in browsers and Node 16+
    const jsonStr = atob(base64);
    return JSON.parse(jsonStr) as JWTPayload;
  } catch {
    // Malformed token — return null rather than throwing
    return null;
  }
}

// ─── isTokenExpired ───────────────────────────────────────────────────────────

/**
 * Check whether a JWT has expired based on its `exp` claim.
 *
 * Adds a 10-second buffer so we treat tokens as expired slightly before they
 * actually expire, avoiding race conditions on slow networks.
 *
 * @param token - A raw JWT string
 * @returns true if the token is expired (or unparseable), false if still valid
 */
export function isTokenExpired(token: string): boolean {
  const payload = parseJWT(token);
  if (!payload) return true; // treat unparseable tokens as expired

  const nowSeconds = Math.floor(Date.now() / 1000);
  const bufferSeconds = 10; // expire 10 s early to avoid edge-case races

  return payload.exp < nowSeconds + bufferSeconds;
}
