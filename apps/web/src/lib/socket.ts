/**
 * Socket.IO Client Singleton
 * ==========================
 * Creates and exports a single Socket.IO client instance for the entire
 * frontend application. Using a singleton prevents multiple connections
 * from being opened when components mount/unmount.
 *
 * Features:
 *   - JWT authentication via `auth.token` on the handshake (Req 9.1)
 *   - Exponential backoff reconnection up to WS_MAX_RECONNECT_ATTEMPTS (Req 9.7)
 *   - Lazy initialisation â€” the socket is only created when first requested
 *   - `getSocket()` returns the singleton, creating it if needed
 *   - `disconnectSocket()` tears down the connection (call on logout)
 *
 * Reconnection strategy (Req 9.7):
 *   Attempt 1: 1 000 ms delay  (base Ã— 2^0)
 *   Attempt 2: 2 000 ms delay  (base Ã— 2^1)
 *   Attempt 3: 4 000 ms delay  (base Ã— 2^2)
 *   Attempt 4: 8 000 ms delay  (base Ã— 2^3)
 *   Attempt 5: 16 000 ms delay (base Ã— 2^4)
 *   After 5 attempts the client stops retrying.
 *
 * Usage:
 *   import { getSocket } from '@/lib/socket';
 *   const socket = getSocket(accessToken);
 *   socket.emit('channel:join', { channelId });
 */

import { io, type Socket } from 'socket.io-client';
// Inlined from @elearning/shared
const WS_MAX_RECONNECT_ATTEMPTS = 5;
const WS_RECONNECT_BASE_DELAY_MS = 1000;

// â”€â”€â”€ Module-level singleton â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/** The single Socket.IO client instance â€” null until first call to getSocket() */
let _socket: Socket | null = null;
let _socketToken: string | null = null;

// â”€â”€â”€ Server URL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * WebSocket server URL â€” defaults to localhost:4000 for local development.
 * Override via NEXT_PUBLIC_WS_URL in .env.local.
 */
const WS_URL =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_WS_URL) ||
  'http://localhost:4000';

// â”€â”€â”€ getSocket â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Returns the Socket.IO client singleton, creating it on first call.
 *
 * If the socket already exists but the token has changed (e.g. after a token
 * refresh), the existing socket is disconnected and a new one is created with
 * the updated token.
 *
 * @param accessToken - The current JWT access token for authentication
 * @returns The Socket.IO client instance
 */
export function getSocket(accessToken: string): Socket {
  // Reuse the existing socket when the token has not changed.
  // This avoids disconnecting a socket that is still in-flight during
  // React dev strict-mode double effects.
  if (_socket && _socketToken === accessToken) {
    if (!_socket.connected) {
      _socket.connect();
    }
    return _socket;
  }

  // Disconnect any stale socket before creating a new one when token changed
  if (_socket) {
    _socket.disconnect();
    _socket = null;
    _socketToken = null;
  }

  // Create a new Socket.IO client with JWT auth and reconnection config
  _socket = io(WS_URL, {
    // Pass the JWT in the handshake auth object â€” the server reads it from
    // socket.handshake.auth.token (see apps/api/src/lib/socket.ts)
    auth: { token: accessToken },

    // Use WebSocket transport first, fall back to long-polling
    transports: ['websocket', 'polling'],

    // Reconnection settings (Req 9.7)
    reconnection: true,
    reconnectionAttempts: WS_MAX_RECONNECT_ATTEMPTS, // max 5 attempts
    reconnectionDelay: WS_RECONNECT_BASE_DELAY_MS,   // base delay 1 000 ms
    reconnectionDelayMax: WS_RECONNECT_BASE_DELAY_MS * Math.pow(2, WS_MAX_RECONNECT_ATTEMPTS - 1),
    // Socket.IO uses exponential backoff internally: delay Ã— randomizationFactor
    randomizationFactor: 0, // deterministic backoff for predictability

    // Do not auto-connect â€” we connect explicitly after auth is confirmed
    autoConnect: false,
  });

  // Connect now that the socket is configured
  _socketToken = accessToken;
  _socket.connect();

  return _socket;
}

// â”€â”€â”€ disconnectSocket â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Disconnects and destroys the Socket.IO singleton.
 * Call this when the user logs out to clean up the WebSocket connection.
 */
export function disconnectSocket(): void {
  if (_socket) {
    _socket.disconnect();
    _socket = null;
    _socketToken = null;
  }
}

// â”€â”€â”€ getExistingSocket â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Returns the existing socket instance without creating a new one.
 * Returns null if no socket has been initialised yet.
 *
 * Useful for components that want to listen to events but should not
 * trigger a new connection (e.g. notification panels).
 */
export function getExistingSocket(): Socket | null {
  return _socket;
}