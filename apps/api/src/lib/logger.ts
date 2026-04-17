/**
 * Winston Logger Singleton
 * ========================
 * Provides a single structured logger instance for the entire API process.
 *
 * Why Winston?
 *   Winston supports multiple transports (console, file, external services),
 *   structured JSON output, and log levels — making it ideal for production
 *   observability. Structured logs allow correlation IDs to be indexed and
 *   searched in log aggregation tools (e.g. Datadog, CloudWatch).
 *
 * Log levels used:
 *   error   — unhandled exceptions, service failures
 *   warn    — recoverable issues (rate limit hits, validation failures)
 *   info    — request lifecycle events, startup messages
 *   debug   — verbose detail for local development only
 *
 * Correlation ID support (Req 11.5):
 *   Every log entry can include a `correlationId` field. The global error
 *   handler passes this field so that a single request's error can be traced
 *   across log lines.
 */

import winston from 'winston';

// ---------------------------------------------------------------------------
// Determine the active log level from the environment.
// In production we only want info+ to avoid verbose output.
// In development/test we want debug-level detail.
// ---------------------------------------------------------------------------
const LOG_LEVEL =
  process.env['NODE_ENV'] === 'production'
    ? 'info'
    : process.env['NODE_ENV'] === 'test'
      ? 'error' // Keep test output clean — only show errors
      : 'debug';

// ---------------------------------------------------------------------------
// Format pipeline
// ---------------------------------------------------------------------------

/**
 * In development, use a human-readable colorized format.
 * In production/test, use compact JSON for log aggregation tools.
 */
const developmentFormat = winston.format.combine(
  // Add a timestamp to every log entry
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  // Colorize the level label for terminal readability
  winston.format.colorize(),
  // Pretty-print: "HH:mm:ss [LEVEL] message { meta }"
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${timestamp} [${level}] ${message}${metaStr}`;
  }),
);

const productionFormat = winston.format.combine(
  // ISO 8601 timestamp for log aggregators
  winston.format.timestamp(),
  // Serialize errors properly (stack traces, etc.)
  winston.format.errors({ stack: true }),
  // Output as a single JSON line per entry
  winston.format.json(),
);

// ---------------------------------------------------------------------------
// Logger instance
// ---------------------------------------------------------------------------

/**
 * The shared Winston logger.
 *
 * Usage:
 *   import { logger } from '../lib/logger.js';
 *   logger.info('Server started', { port: 4000 });
 *   logger.error('Unhandled error', { correlationId, error: err.message });
 */
export const logger = winston.createLogger({
  level: LOG_LEVEL,

  // Choose format based on environment
  format:
    process.env['NODE_ENV'] === 'production' || process.env['NODE_ENV'] === 'test'
      ? productionFormat
      : developmentFormat,

  // Default metadata added to every log entry
  defaultMeta: {
    service: 'api',
  },

  transports: [
    // Always log to stdout — container orchestrators (Docker, ECS) capture this
    new winston.transports.Console({
      // Silence console output during tests to keep test output clean
      silent: process.env['NODE_ENV'] === 'test',
    }),
  ],
});

export default logger;
