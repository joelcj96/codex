/**
 * Express Application Factory
 * ============================
 * Creates and configures the Express 5 application instance.
 *
 * This module is intentionally separated from `index.ts` (the server entry
 * point) so that the app can be imported by tests without starting a real
 * HTTP server. Tests can call `createApp()` and use supertest to make
 * in-process HTTP requests.
 *
 * Middleware pipeline (in order):
 *   1. correlationId  — injects x-correlation-id on every request (Req 11.5)
 *   2. helmet         — sets security-related HTTP headers
 *   3. cors           — allows cross-origin requests from the Next.js frontend
 *   4. json body parser — parses application/json request bodies
 *   5. rateLimiter    — Redis-backed rate limiting (Req 11.3)
 *   6. /api/v1 routes — all service route modules (Req 11.1)
 *   7. notFound       — 404 handler for unmatched routes
 *   8. errorHandler   — global error handler, logs + returns correlationId (Req 11.5)
 *
 * Security headers (helmet):
 *   helmet sets headers like Content-Security-Policy, X-Frame-Options,
 *   X-Content-Type-Options, etc. to harden the API against common web attacks.
 *
 * CORS configuration:
 *   Only the NEXT_PUBLIC_APP_URL origin is allowed in production. In
 *   development/test, all origins are permitted for convenience.
 */

// Load .env file before anything else
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
(function loadEnv() {
  const __dir = dirname(fileURLToPath(import.meta.url));
  const paths = [resolve(__dir, '../../../../.env'), resolve(__dir, '../../../.env'), resolve(process.cwd(), 'apps/api/.env'), resolve(process.cwd(), '.env')];
  for (const p of paths) {
    if (existsSync(p)) {
      for (const line of readFileSync(p, 'utf8').split('\n')) {
        const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
        if (m && m[1] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
      }
      break;
    }
  }
})();
import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import passport from 'passport';

import { correlationIdMiddleware } from './middleware/correlationId.js';
import { rateLimiter } from './middleware/rateLimiter.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { configurePassport } from './middleware/passport.js';
import apiV1Router from './routes/index.js';
import { logger } from './lib/logger.js';

function getAllowedOrigins(): string[] {
  const rawOrigins = [
    process.env['CORS_ORIGINS'] ?? '',
    process.env['NEXT_PUBLIC_APP_URL'] ?? '',
  ];

  return Array.from(
    new Set(
      rawOrigins
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  );
}

/**
 * Creates and returns a fully configured Express application.
 *
 * Exported as a factory function (rather than a module-level singleton) so
 * each test suite can create a fresh app instance with a clean state.
 */
export function createApp(): Express {
  const app = express();

  // -------------------------------------------------------------------------
  // 1. Correlation ID — must be first so all subsequent middleware can read it
  // -------------------------------------------------------------------------
  // Injects x-correlation-id into req.headers and the response headers.
  // The error handler reads this to include the ID in 500 responses (Req 11.5).
  app.use(correlationIdMiddleware);

  // -------------------------------------------------------------------------
  // 2. Security headers (helmet)
  // -------------------------------------------------------------------------
  // Sets a suite of HTTP security headers to protect against common attacks:
  //   - Content-Security-Policy
  //   - X-Frame-Options: DENY
  //   - X-Content-Type-Options: nosniff
  //   - Strict-Transport-Security (HSTS)
  //   - etc.
  app.use(helmet());

  // -------------------------------------------------------------------------
  // 3. CORS — allow the Next.js frontend to call the API
  // -------------------------------------------------------------------------
  // In production, restrict to the configured frontend origin.
  // In development/test, allow all origins for convenience.
  const allowedOrigins = getAllowedOrigins();
  const corsOptions: cors.CorsOptions =
    process.env['NODE_ENV'] === 'production' && allowedOrigins.length > 0
      ? {
          origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes(origin)) {
              callback(null, true);
              return;
            }

            callback(new Error(`Origin ${origin} is not allowed by CORS`));
          },
          credentials: true, // Allow cookies (refresh token httpOnly cookie)
          methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
          allowedHeaders: ['Content-Type', 'Authorization', 'x-correlation-id'],
        }
      : {
          // Development/test: allow all origins
          origin: true,
          credentials: true,
        };

  app.use(cors(corsOptions));

  // -------------------------------------------------------------------------
  // 4. JSON body parser
  // -------------------------------------------------------------------------
  // Parses application/json request bodies and makes them available as
  // req.body. The 50mb limit accommodates large lesson content payloads.
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // -------------------------------------------------------------------------
  // 4b. Passport.js initialization
  // -------------------------------------------------------------------------
  // Configure OAuth strategies (Google, GitHub) and initialize Passport.
  // Must be done after body parser so Passport can read request bodies.
  // We do NOT use Passport sessions — JWT tokens are used instead.
  configurePassport();
  app.use(passport.initialize());

  // -------------------------------------------------------------------------
  // 5. Rate limiter — Redis-backed, per-user and per-IP (Req 11.3)
  // -------------------------------------------------------------------------
  // Applied globally before routes so every request is subject to rate limits.
  // Authenticated users: 100 req/min; unauthenticated IPs: 20 req/min.
  app.use(rateLimiter);

  // -------------------------------------------------------------------------
  // 6. API v1 routes — all service routers mounted under /api/v1/ (Req 11.1)
  // -------------------------------------------------------------------------
  app.use('/api/v1', apiV1Router);

  // -------------------------------------------------------------------------
  // 7. 404 handler — catches requests that didn't match any route
  // -------------------------------------------------------------------------
  // Must come after all route registrations.
  app.use(notFoundHandler);

  // -------------------------------------------------------------------------
  // 8. Global error handler — must be last, after all routes and middleware
  // -------------------------------------------------------------------------
  // Express identifies error handlers by their 4-argument signature.
  // Logs the error with correlation ID and returns { error, correlationId }.
  app.use(errorHandler);

  logger.debug('Express app created with full middleware pipeline');

  return app;
}

export default createApp;
