/**
 * Search Service â€” Full-Text Search and Filters
 * ===============================================
 * Implements course discovery via PostgreSQL full-text search (pg_trgm + tsvector)
 * with filter support, pagination, and Redis caching.
 *
 * Key responsibilities:
 *   searchCourses  â€” full-text search + filters + pagination + Redis cache (Req 3.1â€“3.5)
 *   buildQueryHash â€” deterministic hash of query params for cache key generation
 *
 * Search strategy:
 *   - When a query string is provided (â‰¥1 char): use tsvector full-text search
 *     ranked by ts_rank, combined with pg_trgm similarity for fuzzy matching.
 *     Searches across: title, description, category, instructor name, tags.
 *   - When no query is provided (discovery feed): return published courses ordered
 *     by enrollmentCount DESC as a popularity proxy (AI scoring comes in Task 12).
 *
 * Filters supported (Req 3.3):
 *   - category       â€” exact match (case-insensitive)
 *   - difficulty     â€” BEGINNER | INTERMEDIATE | ADVANCED
 *   - minCertPrice   â€” minimum certificatePrice (null = free certificate)
 *   - maxCertPrice   â€” maximum certificatePrice (null = free certificate)
 *   - language       â€” ISO 639-1 code (e.g. "en", "es")
 *
 * Pagination (Req 3.5):
 *   - Max 20 results per page (SEARCH_DEFAULT_PAGE_SIZE)
 *   - Page is 1-based; defaults to page 1
 *
 * Caching (Req 3.2):
 *   - Cache key: `search:cache:{queryHash}` where queryHash is a SHA-256 hex
 *     digest of the sorted, serialized query parameters.
 *   - TTL: SEARCH_CACHE_TTL (300 seconds = 5 minutes)
 *   - On cache miss: execute the DB query and store the result in Redis.
 *   - On Redis failure: log a warning and fall through to the DB query.
 *
 * searchVector column:
 *   The `searchVector` tsvector column on Course is maintained by a DB trigger
 *   (created in the initial migration). On course publish, publishCourse() in
 *   course.service.ts explicitly refreshes it so the course is searchable within
 *   60 seconds (Req 2.2). This service reads that column via $queryRaw.
 *
 * Instructor name search:
 *   The tsvector trigger does not include instructor name. We handle this by
 *   joining to the User table and filtering with a separate ILIKE clause when
 *   a query is provided, so instructor name matches are included in results.
 *
 * Note on certificatePrice:
 *   `certificatePrice` is nullable â€” null means the course offers a free
 *   certificate only (no paid verified certificate). When filtering by price
 *   range, null prices are treated as $0 (free) for comparison purposes.
 */

import { prisma } from '../lib/prisma.js';
import { getRedis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';
import { createHash } from 'crypto';
import {
  SEARCH_CACHE_TTL,
  SEARCH_DEFAULT_PAGE_SIZE,
} from '../lib/constants.js';
import type { Difficulty } from '../lib/constants.js';

// ---------------------------------------------------------------------------
// Input / output types
// ---------------------------------------------------------------------------

/**
 * Validated query parameters for the course search endpoint.
 * All fields are optional â€” omitting all fields returns the discovery feed.
 */
export interface SearchCoursesInput {
  /** Full-text search query string (Req 3.1) */
  q?: string;
  /** Filter by category (case-insensitive exact match, Req 3.3) */
  category?: string;
  /** Filter by difficulty level (Req 3.3) */
  difficulty?: Difficulty;
  /** Minimum certificatePrice in USD; null = include free-cert courses (Req 3.3) */
  minCertPrice?: number;
  /** Maximum certificatePrice in USD; null = include free-cert courses (Req 3.3) */
  maxCertPrice?: number;
  /** Filter by language ISO 639-1 code (Req 3.3) */
  language?: string;
  /** 1-based page number (Req 3.5) */
  page?: number;
  /** Only return courses that have at least one lesson with a video URL */
  hasVideo?: boolean | undefined;
}

/**
 * A single course result returned by the search service.
 * Includes instructor name for display and enrollmentCount for ranking.
 */
export interface CourseSearchResult {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  /** Fee for a verified certificate in USD, or null if no paid cert is offered */
  certificatePrice: number | null;
  language: string;
  tags: string[];
  published: boolean;
  instructorId: string;
  instructorName: string;
  enrollmentCount: number;
  createdAt: Date;
}

/**
 * Paginated search response returned by searchCourses.
 */
export interface SearchCoursesResult {
  /** Array of matching courses for the current page */
  courses: CourseSearchResult[];
  /** Total number of matching courses (across all pages) */
  total: number;
  /** Current 1-based page number */
  page: number;
  /** Number of results per page (max SEARCH_DEFAULT_PAGE_SIZE = 20) */
  pageSize: number;
  /** Total number of pages */
  totalPages: number;
}

// ---------------------------------------------------------------------------
// Cache helpers
// ---------------------------------------------------------------------------

/**
 * Builds a deterministic SHA-256 hash of the search query parameters.
 * Used as the Redis cache key suffix: `search:cache:{hash}`.
 *
 * The hash is computed over a sorted, JSON-serialized representation of the
 * input so that equivalent queries (regardless of key order) produce the same
 * cache key.
 *
 * @param input - The search query parameters
 * @returns A 64-character hex SHA-256 digest
 */
export function buildQueryHash(input: SearchCoursesInput): string {
  // Sort keys to ensure deterministic serialization regardless of input order
  const sorted = Object.fromEntries(
    Object.entries(input)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}

/**
 * Attempts to read a cached search result from Redis.
 * Returns null on cache miss or Redis failure (fail-open).
 *
 * @param cacheKey - The full Redis key (e.g. `search:cache:{hash}`)
 * @returns Parsed SearchCoursesResult or null
 */
async function getCachedResult(cacheKey: string): Promise<SearchCoursesResult | null> {
  try {
    const redis = await getRedis();
    const cached = await redis.get(cacheKey);
    if (cached) {
      logger.debug('Search cache hit', { cacheKey });
      return JSON.parse(cached) as SearchCoursesResult;
    }
  } catch (err) {
    // Redis failure is non-fatal â€” fall through to DB query
    logger.warn('Search cache read failed', {
      cacheKey,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return null;
}

/**
 * Stores a search result in Redis with the configured TTL.
 * Failures are logged but do not affect the response.
 *
 * @param cacheKey - The full Redis key
 * @param result   - The search result to cache
 */
async function setCachedResult(cacheKey: string, result: SearchCoursesResult): Promise<void> {
  try {
    const redis = await getRedis();
    await redis.set(cacheKey, JSON.stringify(result), { EX: SEARCH_CACHE_TTL });
    logger.debug('Search result cached', { cacheKey, ttl: SEARCH_CACHE_TTL });
  } catch (err) {
    // Redis failure is non-fatal â€” the response is still returned to the client
    logger.warn('Search cache write failed', {
      cacheKey,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// Raw SQL result type
// ---------------------------------------------------------------------------

/**
 * Shape of a row returned by the raw SQL search query.
 * Prisma's $queryRaw returns unknown[], so we cast to this type.
 */
interface RawCourseRow {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  certificatePrice: string | null; // Decimal comes back as string from pg
  language: string;
  tags: string[];
  published: boolean;
  instructorId: string;
  instructorName: string;
  enrollmentCount: bigint; // COUNT returns bigint in pg
  createdAt: Date;
  totalCount: bigint; // Window function total
}

// ---------------------------------------------------------------------------
// Main search function
// ---------------------------------------------------------------------------

/**
 * Searches published courses with full-text search, filters, and pagination.
 *
 * Algorithm:
 *   1. Build a deterministic cache key from the input parameters.
 *   2. Check Redis for a cached result â€” return immediately on hit.
 *   3. On cache miss, execute a raw SQL query using tsvector search or
 *      popularity ordering (for the discovery feed).
 *   4. Apply filters as SQL WHERE clauses.
 *   5. Paginate with LIMIT/OFFSET (max 20 per page, Req 3.5).
 *   6. Store the result in Redis with a 5-minute TTL.
 *   7. Return the paginated result.
 *
 * @param input - Validated search parameters
 * @returns Paginated search results
 */
export async function searchCourses(input: SearchCoursesInput): Promise<SearchCoursesResult> {
  // Clamp page to a positive integer; default to 1
  const page = Math.max(1, Math.floor(input.page ?? 1));
  // Enforce the 20-result-per-page limit (Req 3.5)
  const pageSize = SEARCH_DEFAULT_PAGE_SIZE;
  const offset = (page - 1) * pageSize;

  // Build the cache key from the normalized input (including resolved page)
  const normalizedInput: SearchCoursesInput = { ...input, page };
  const queryHash = buildQueryHash(normalizedInput);
  const cacheKey = `search:cache:${queryHash}`;

  // --- Step 1: Check Redis cache ---
  const cached = await getCachedResult(cacheKey);
  if (cached) {
    return cached;
  }

  // --- Step 2: Execute DB query ---
  logger.debug('Search cache miss â€” querying DB', { cacheKey, input: normalizedInput });

  let result: SearchCoursesResult;

  if (input.q && input.q.trim().length > 0) {
    // Full-text search mode: use tsvector + pg_trgm (Req 3.1)
    result = await executeFullTextSearch(input, page, pageSize, offset);
  } else {
    // Discovery feed mode: return popular courses ordered by enrollmentCount DESC
    result = await executeDiscoveryFeed(input, page, pageSize, offset);
  }

  // --- Step 3: Cache the result ---
  await setCachedResult(cacheKey, result);

  return result;
}

// ---------------------------------------------------------------------------
// Full-text search query
// ---------------------------------------------------------------------------

/**
 * Executes a full-text search query using PostgreSQL tsvector and pg_trgm.
 *
 * The query:
 *   - Matches against the pre-computed `searchVector` tsvector column (Req 3.1)
 *   - Also matches instructor name via a JOIN to the User table (Req 3.1)
 *   - Ranks results by ts_rank (relevance score)
 *   - Applies all active filters as WHERE clauses (Req 3.3)
 *   - Paginates with LIMIT/OFFSET (Req 3.5)
 *   - Uses a window function (COUNT(*) OVER()) to get the total count in one query
 *
 * We use prisma.$queryRaw with tagged template literals to safely parameterize
 * the query and prevent SQL injection.
 *
 * @param input    - Search parameters (q is guaranteed non-empty here)
 * @param page     - Current page number (1-based)
 * @param pageSize - Results per page (max 20)
 * @param offset   - SQL OFFSET value
 */
async function executeFullTextSearch(
  input: SearchCoursesInput,
  page: number,
  pageSize: number,
  offset: number,
): Promise<SearchCoursesResult> {
  const query = input.q!.trim();

  // Build the tsquery from the search string.
  // We use plainto_tsquery which handles multi-word queries gracefully
  // (no need for the user to know tsquery syntax).
  // The || operator combines tsvector match with instructor name ILIKE match.

  // Build filter conditions as SQL fragments.
  // We use Prisma's Sql tagged template to safely compose dynamic WHERE clauses.
  const { Prisma } = await import('@prisma/client');

  // Collect WHERE clause fragments (always include published=true)
  const filterClauses: ReturnType<typeof Prisma.sql>[] = [
    Prisma.sql`c.published = true`,
  ];

  // Full-text search: match against searchVector OR instructor name
  filterClauses.push(
    Prisma.sql`(
      c."searchVector" @@ plainto_tsquery('english', ${query})
      OR u."displayName" ILIKE ${'%' + query + '%'}
      OR c.title ILIKE ${'%' + query + '%'}
    )`,
  );

  // Category filter (case-insensitive, Req 3.3)
  if (input.category) {
    filterClauses.push(Prisma.sql`LOWER(c.category) = LOWER(${input.category})`);
  }

  // Difficulty filter (Req 3.3)
  if (input.difficulty) {
    filterClauses.push(Prisma.sql`c.difficulty = ${input.difficulty}::"Difficulty"`);
  }

  // Language filter (Req 3.3)
  if (input.language) {
    filterClauses.push(Prisma.sql`c.language = ${input.language}`);
  }

  // certificatePrice range filter (Req 3.3)
  if (input.minCertPrice !== undefined) {
    filterClauses.push(
      Prisma.sql`COALESCE(c."certificatePrice", 0) >= ${input.minCertPrice}`,
    );
  }
  if (input.maxCertPrice !== undefined) {
    filterClauses.push(
      Prisma.sql`COALESCE(c."certificatePrice", 0) <= ${input.maxCertPrice}`,
    );
  }

  // hasVideo filter — only show courses with at least one lesson that has a video URL
  if (input.hasVideo) {
    filterClauses.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "Lesson" l WHERE l."courseId" = c.id AND l."contentUrl" IS NOT NULL)`,
    );
  }

  // Combine all WHERE clauses with AND
  const whereClause = Prisma.join(filterClauses, ' AND ');

  // Execute the full-text search query with ranking and pagination
  const rows = await prisma.$queryRaw<RawCourseRow[]>`
    SELECT
      c.id,
      c.title,
      c.description,
      c.category,
      c.difficulty::text,
      c."certificatePrice",
      c.language,
      c.tags,
      c.published,
      c."instructorId",
      u."displayName" AS "instructorName",
      COUNT(e.id) AS "enrollmentCount",
      COUNT(*) OVER() AS "totalCount",
      c."createdAt"
    FROM "Course" c
    JOIN "User" u ON u.id = c."instructorId"
    LEFT JOIN "Enrollment" e ON e."courseId" = c.id
    WHERE ${whereClause}
    GROUP BY c.id, u."displayName"
    ORDER BY
      ts_rank(c."searchVector", plainto_tsquery('english', ${query})) DESC,
      COUNT(e.id) DESC,
      c."createdAt" DESC
    LIMIT ${pageSize}
    OFFSET ${offset}
  `;

  return buildResult(rows, page, pageSize);
}

// ---------------------------------------------------------------------------
// Discovery feed query (no search query)
// ---------------------------------------------------------------------------

/**
 * Executes the discovery feed query when no search string is provided.
 *
 * Returns published courses ordered by enrollmentCount DESC as a popularity
 * proxy. AI-personalized scoring will be layered on top in Task 12.
 *
 * Applies the same filter clauses as the full-text search path (Req 3.3).
 *
 * @param input    - Search parameters (q is empty/undefined here)
 * @param page     - Current page number (1-based)
 * @param pageSize - Results per page (max 20)
 * @param offset   - SQL OFFSET value
 */
async function executeDiscoveryFeed(
  input: SearchCoursesInput,
  page: number,
  pageSize: number,
  offset: number,
): Promise<SearchCoursesResult> {
  const { Prisma } = await import('@prisma/client');

  // Collect WHERE clause fragments (always include published=true)
  const filterClauses: ReturnType<typeof Prisma.sql>[] = [
    Prisma.sql`c.published = true`,
  ];

  // Category filter (case-insensitive, Req 3.3)
  if (input.category) {
    filterClauses.push(Prisma.sql`LOWER(c.category) = LOWER(${input.category})`);
  }

  // Difficulty filter (Req 3.3)
  if (input.difficulty) {
    filterClauses.push(Prisma.sql`c.difficulty = ${input.difficulty}::"Difficulty"`);
  }

  // Language filter (Req 3.3)
  if (input.language) {
    filterClauses.push(Prisma.sql`c.language = ${input.language}`);
  }

  // certificatePrice range filter (Req 3.3)
  if (input.minCertPrice !== undefined) {
    filterClauses.push(
      Prisma.sql`COALESCE(c."certificatePrice", 0) >= ${input.minCertPrice}`,
    );
  }
  if (input.maxCertPrice !== undefined) {
    filterClauses.push(
      Prisma.sql`COALESCE(c."certificatePrice", 0) <= ${input.maxCertPrice}`,
    );
  }

  // hasVideo filter — only show courses with at least one lesson that has a video URL
  if (input.hasVideo) {
    filterClauses.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "Lesson" l WHERE l."courseId" = c.id AND l."contentUrl" IS NOT NULL)`,
    );
  }

  // Combine all WHERE clauses with AND
  const whereClause = Prisma.join(filterClauses, ' AND ');

  // Execute the discovery feed query ordered by popularity
  const rows = await prisma.$queryRaw<RawCourseRow[]>`
    SELECT
      c.id,
      c.title,
      c.description,
      c.category,
      c.difficulty::text,
      c."certificatePrice",
      c.language,
      c.tags,
      c.published,
      c."instructorId",
      u."displayName" AS "instructorName",
      COUNT(e.id) AS "enrollmentCount",
      COUNT(*) OVER() AS "totalCount",
      c."createdAt"
    FROM "Course" c
    JOIN "User" u ON u.id = c."instructorId"
    LEFT JOIN "Enrollment" e ON e."courseId" = c.id
    WHERE ${whereClause}
    GROUP BY c.id, u."displayName"
    ORDER BY
      COUNT(e.id) DESC,
      c."createdAt" DESC
    LIMIT ${pageSize}
    OFFSET ${offset}
  `;

  return buildResult(rows, page, pageSize);
}

// ---------------------------------------------------------------------------
// Result builder
// ---------------------------------------------------------------------------

/**
 * Converts raw SQL rows into a typed SearchCoursesResult.
 *
 * Handles PostgreSQL type conversions:
 *   - bigint enrollmentCount / totalCount â†’ number
 *   - Decimal certificatePrice string â†’ number | null
 *
 * @param rows     - Raw rows from prisma.$queryRaw
 * @param page     - Current page number
 * @param pageSize - Results per page
 */
function buildResult(
  rows: RawCourseRow[],
  page: number,
  pageSize: number,
): SearchCoursesResult {
  // Extract total count from the window function (same value in every row)
  const total = rows.length > 0 ? Number(rows[0]!.totalCount) : 0;
  const totalPages = Math.ceil(total / pageSize);

  // Map raw rows to typed CourseSearchResult objects
  const courses: CourseSearchResult[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    difficulty: row.difficulty,
    // Convert Decimal string to number, or null for free-cert courses
    certificatePrice: row.certificatePrice != null ? Number(row.certificatePrice) : null,
    language: row.language,
    tags: row.tags,
    published: row.published,
    instructorId: row.instructorId,
    instructorName: row.instructorName,
    // Convert bigint to number for JSON serialization
    enrollmentCount: Number(row.enrollmentCount),
    createdAt: row.createdAt,
  }));

  return {
    courses,
    total,
    page,
    pageSize,
    totalPages,
  };
}

