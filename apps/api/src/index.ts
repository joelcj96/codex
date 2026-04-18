import './env.js';
/**
 * API Server Entry Point
 * ======================
 * Bootstraps the Express application, attaches Socket.IO, and starts the
 * HTTP server.
 *
 * This file is intentionally thin Ã¢â‚¬â€ all app configuration (middleware, routes,
 * error handling) lives in `app.ts` so it can be imported by tests without
 * starting a real server.
 *
 * Startup sequence:
 *   1. Create the Express app via createApp()
 *   2. Create the HTTP server from the Express app
 *   3. Attach the Socket.IO server to the HTTP server (Req 9.1)
 *   4. Register Socket.IO channel event handlers on each connection
 *   5. Start listening on the configured port
 *   6. Log the startup message with the active environment and API prefix
 *
 * Socket.IO (Req 9.1, 9.2, 9.3, 9.7):
 *   The Socket.IO server is attached to the same HTTP server as Express so
 *   both HTTP and WebSocket traffic share the same port. JWT authentication
 *   is enforced on every connection handshake (see lib/socket.ts).
 *
 * Graceful shutdown:
 *   On SIGTERM (sent by container orchestrators like ECS/Kubernetes when
 *   stopping a container), the server stops accepting new connections and
 *   waits for in-flight requests to complete before exiting.
 */



import http from 'http';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';
import { disconnectRedis } from './lib/redis.js';
import { initSocketIO } from './lib/socket.js';
import { registerChannelHandlers } from './services/realtime.service.js';
import { dispatchComebackPromptsBatch } from './services/engagementScheduler.service.js';
import type { Socket } from 'socket.io';

// Prefer the platform-provided PORT in production, then fall back to API_PORT for local runs.
const PORT = parseInt(process.env['PORT'] ?? process.env['API_PORT'] ?? '4000', 10);

// Create the fully configured Express application
const app = createApp();

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------

/**
 * Create a raw Node.js HTTP server from the Express app.
 * We need the raw server (not the return value of app.listen) so we can
 * attach Socket.IO to it before starting to listen.
 */
const server = http.createServer(app);

// ---------------------------------------------------------------------------
// Socket.IO server (Req 9.1)
// ---------------------------------------------------------------------------

/**
 * Attach the Socket.IO server to the HTTP server.
 * This must happen BEFORE server.listen() so Socket.IO can intercept the
 * WebSocket upgrade requests.
 *
 * initSocketIO() also registers the JWT auth middleware that disconnects
 * unauthenticated connections with code 4001.
 */
const io = initSocketIO(server);

// Run scheduled engagement reminders in-process every 15 minutes.
// This keeps comeback prompts out of request paths and avoids duplicate nudges.
const COMEBACK_SCHEDULE_MS = 15 * 60 * 1000;
let comebackScheduler: NodeJS.Timeout | null = null;

if ((process.env['NODE_ENV'] ?? 'development') !== 'test') {
  comebackScheduler = setInterval(() => {
    void dispatchComebackPromptsBatch().catch((err) => {
      logger.error('Scheduled comeback dispatcher failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, COMEBACK_SCHEDULE_MS);

  // Kick once shortly after startup so reminders do not wait 15 minutes.
  setTimeout(() => {
    void dispatchComebackPromptsBatch().catch((err) => {
      logger.error('Initial comeback dispatcher run failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, 20_000);
}

/**
 * Register channel event handlers on every new Socket.IO connection.
 *
 * The `connection` event fires after the JWT auth middleware has accepted
 * the connection, so `socket.userId` is guaranteed to be set here.
 */
io.on('connection', (socket: Socket) => {
  // Cast to the extended type that includes userId (set by auth middleware)
  const authSocket = socket as Socket & { userId: string; userRole: string };

  // Register channel:join, channel:leave, channel:message, typing:start,
  // typing:stop handlers for this connection (Req 9.2, 9.3)
  registerChannelHandlers(authSocket);

  // Join the user's personal room so notification.service.ts can push
  // `notification:new` events directly to this user (Req 9.4)
  // Convention: the personal room name is the userId itself
  void socket.join(authSocket.userId);

  logger.debug('Socket.IO handlers registered', {
    socketId: socket.id,
    userId: authSocket.userId,
  });
});

// ---------------------------------------------------------------------------
// Start listening
// ---------------------------------------------------------------------------

server.listen(PORT, () => {
  logger.info('API server started', {
    port: PORT,
    environment: process.env['NODE_ENV'] ?? 'development',
    apiPrefix: '/api/v1',
    socketIO: true,
  });
});

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------

/**
 * Handles SIGTERM (container stop) and SIGINT (Ctrl+C) signals.
 * Stops accepting new connections, waits for in-flight requests to finish,
 * then disconnects from Redis and exits cleanly.
 */
async function shutdown(signal: string): Promise<void> {
  logger.info(`Received ${signal} Ã¢â‚¬â€ shutting down gracefully`);

  // Stop accepting new connections
  server.close(async () => {
    logger.info('HTTP server closed');

    if (comebackScheduler) {
      clearInterval(comebackScheduler);
      comebackScheduler = null;
    }

    // Disconnect from Redis to release the connection
    await disconnectRedis();

    logger.info('Shutdown complete');
    process.exit(0);
  });

  // Force exit after 10 seconds if graceful shutdown takes too long
  setTimeout(() => {
    logger.error('Graceful shutdown timed out Ã¢â‚¬â€ forcing exit');
    process.exit(1);
  }, 10_000);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));