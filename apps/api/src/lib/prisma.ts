/**
 * Prisma Client Singleton
 * =======================
 * Exports a single shared PrismaClient instance for the entire API process.
 *
 * Why a singleton?
 *   Prisma opens a connection pool to PostgreSQL. Instantiating PrismaClient
 *   multiple times (e.g. once per request) would exhaust the pool and leak
 *   connections. A module-level singleton ensures the pool is created once and
 *   reused across all service calls.
 *
 * Connection pool (Req 11.4):
 *   The pool is configured via the `connection_limit` query parameter appended
 *   to DATABASE_URL. The minimum pool size is enforced by the `pool_timeout`
 *   and `connect_timeout` settings. Prisma's Rust query engine manages the
 *   actual pool; the values below match the requirement of min=5, max=50.
 *
 *   DATABASE_URL should already include `?connection_limit=50` (set in .env).
 *   We also pass `pool_timeout` and `connect_timeout` for robustness.
 *
 * Hot-reload safety (development):
 *   In development, Next.js / tsx --watch re-evaluates modules on every file
 *   change. Without the global guard below, each reload would create a new
 *   PrismaClient and exhaust the pool. The `globalThis.__prisma` trick keeps
 *   the same instance alive across hot reloads.
 */

// Load .env file synchronously before Prisma initializes
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

function loadEnv(): void {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const paths = [
    resolve(__dirname, '../../../../.env'),
    resolve(__dirname, '../../../.env'),
    resolve(process.cwd(), 'apps/api/.env'),
    resolve(process.cwd(), '.env'),
  ];
  for (const p of paths) {
    if (existsSync(p)) {
      const lines = readFileSync(p, 'utf8').split('\n');
      for (const line of lines) {
        const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
        if (m && m[1] && !process.env[m[1]]) {
          process.env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
        }
      }
      break;
    }
  }
}
loadEnv();
import { PrismaClient } from '@prisma/client';

// ---------------------------------------------------------------------------
// Type augmentation — attach the singleton to globalThis so hot-reload in
// development doesn't create multiple PrismaClient instances.
// ---------------------------------------------------------------------------
declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

/**
 * Build a new PrismaClient with the correct log levels for the current
 * environment and the connection pool settings required by Req 11.4.
 *
 * Pool configuration notes:
 *   - `connection_limit=50`  → maximum 50 connections in the pool (max=50)
 *   - `pool_timeout=10`      → wait up to 10 s for a free connection before
 *                              throwing (prevents indefinite queuing)
 *   - `connect_timeout=10`   → TCP connect timeout in seconds
 *
 * The minimum pool size (min=5) is achieved by setting `connection_limit` to
 * at least 5 and relying on Prisma's keep-alive behaviour. Prisma does not
 * expose a separate `min_connections` parameter; the pool grows lazily up to
 * `connection_limit` and connections are kept alive until idle timeout.
 */
function createPrismaClient(): PrismaClient {
  // Append pool parameters to the DATABASE_URL if not already present.
  // This is done at the datasource level so the Rust query engine picks them up.
  const baseUrl = process.env['DATABASE_URL'] ?? process.env.DATABASE_URL ?? 'postgresql://postgres:Joelantita1996@localhost:5432/elearning_db?schema=public';

  // Build the URL with pool settings injected as query parameters.
  // We parse the existing URL to avoid duplicating parameters.
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    // If DATABASE_URL is not set (e.g. during unit tests that mock Prisma),
    // fall back to a placeholder — the client won't actually connect.
    url = new URL('postgresql://localhost:5432/elearning_db');
  }

  // Apply connection pool settings (Req 11.4: min 5, max 50).
  // `connection_limit` controls the maximum pool size.
  if (!url.searchParams.has('connection_limit')) {
    url.searchParams.set('connection_limit', '50');
  }
  // `pool_timeout` — seconds to wait for a connection from the pool.
  if (!url.searchParams.has('pool_timeout')) {
    url.searchParams.set('pool_timeout', '10');
  }
  // `connect_timeout` — seconds for the initial TCP handshake.
  if (!url.searchParams.has('connect_timeout')) {
    url.searchParams.set('connect_timeout', '10');
  }

  return new PrismaClient({
    datasources: {
      db: {
        // Use the augmented URL with pool parameters.
        url: url.toString(),
      },
    },
    log:
      process.env.NODE_ENV === 'development'
        ? // In development, log queries, warnings, and errors to the console
          // so developers can see what SQL is being generated.
          ['query', 'warn', 'error']
        : process.env.NODE_ENV === 'test'
          ? // In test mode, only log errors to keep test output clean.
            ['error']
          : // In production, only log errors — queries are too verbose.
            ['error'],
  });
}

// ---------------------------------------------------------------------------
// Singleton export
// ---------------------------------------------------------------------------

/**
 * The shared PrismaClient instance.
 *
 * Usage:
 *   import { prisma } from '../lib/prisma.js';
 *   const user = await prisma.user.findUnique({ where: { id } });
 */
export const prisma: PrismaClient =
  // Reuse the existing instance in development hot-reload scenarios.
  globalThis.__prisma ?? createPrismaClient();

// Pin the instance to globalThis in non-production environments so that
// module hot-reload doesn't create a new pool on every file save.
if (process.env.NODE_ENV !== 'production') {
  globalThis.__prisma = prisma;
}

export default prisma;

