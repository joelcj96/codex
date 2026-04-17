/**
 * AI Service â€” Business Logic
 * ============================
 * Implements all AI-powered features for the platform using the OpenAI API:
 *
 *   getRecommendations(userId)
 *     â€” Query GPT-4o with the learner's skill profile + history, return a
 *       ranked list of â‰¤10 recommended courses (Req 6.2).
 *       Results are cached in Redis at `ai:recommendations:{userId}` with a
 *       30-minute TTL (AI_RECOMMENDATION_CACHE_TTL = 1800s).
 *
 *   generateQuiz(lessonId, learnerId)
 *     â€” Generate adaptive quiz questions via GPT-4o, calibrated to the
 *       learner's current skill level for the lesson's topic (Req 6.4).
 *       All generated content passes through content moderation before
 *       being returned (Req 6.6).
 *
 *   submitQuiz(lessonId, learnerId, answers)
 *     â€” Score a quiz submission. Detect two consecutive sub-60% scores on
 *       the same topic and surface supplementary lessons (Req 6.3).
 *
 *   contentAssist(lessonId, instructorId)
 *     â€” Generate lesson summaries and suggested quiz questions for an
 *       instructor to review before publication (Req 6.5).
 *       All generated content passes through content moderation (Req 6.6).
 *
 *   moderateContent(text)
 *     â€” Run text through OpenAI's moderation endpoint. Throws
 *       ContentModerationError if the content is flagged (Req 6.6).
 *
 * IMPORTANT: Raw OpenAI API responses are NEVER returned directly to learners.
 * Every AI-generated string must pass through moderateContent() first (Req 6.6).
 *
 * Recommendation recalculation (Req 6.1):
 *   The recommendation cache is invalidated (deleted) whenever a learner
 *   completes a lesson or assessment, so the next request triggers a fresh
 *   GPT-4o call. The invalidation is triggered by calling
 *   invalidateRecommendationCache(userId) from the learning service.
 */

import OpenAI from 'openai';
import { prisma } from '../lib/prisma.js';
import { getRedis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';
import {
  AI_RECOMMENDATION_MAX,
  AI_RECOMMENDATION_CACHE_TTL,
  AI_STRUGGLE_THRESHOLD_PERCENT,
  AI_STRUGGLE_CONSECUTIVE_COUNT,
} from '../lib/constants.js';

// ---------------------------------------------------------------------------
// OpenAI client singleton
// ---------------------------------------------------------------------------

/**
 * Lazily-initialised OpenAI client.
 * The API key is read from the OPENAI_API_KEY environment variable.
 * The model is read from OPENAI_MODEL (defaults to "gpt-4o").
 */
let _openai: OpenAI | undefined;

/**
 * Returns the shared OpenAI client, creating it on first call.
 * Exported for testing â€” tests can replace this with a mock.
 */
export function getOpenAI(): OpenAI {
  if (!_openai) {
    _openai = new OpenAI({
      apiKey: process.env['OPENAI_API_KEY'],
    });
  }
  return _openai;
}

/**
 * Resets the cached OpenAI client singleton.
 * Used in tests to ensure each test gets a fresh mock instance.
 * @internal â€” only for use in test environments
 */
export function _resetOpenAIClient(): void {
  _openai = undefined;
}

/** The GPT model to use â€” configurable via environment variable. */
export const OPENAI_MODEL = process.env['OPENAI_MODEL'] ?? 'gpt-4o';

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

/**
 * Thrown when OpenAI's moderation endpoint flags content as unsafe.
 * This prevents flagged AI-generated content from reaching learners (Req 6.6).
 */
export class ContentModerationError extends Error {
  /** The moderation categories that were flagged */
  public readonly flaggedCategories: string[];

  constructor(flaggedCategories: string[]) {
    super(`Content flagged by moderation: ${flaggedCategories.join(', ')}`);
    this.name = 'ContentModerationError';
    this.flaggedCategories = flaggedCategories;
  }
}

/** Thrown when a lesson is not found during AI operations. */
export class AILessonNotFoundError extends Error {
  constructor(lessonId: string) {
    super(`Lesson not found: ${lessonId}`);
    this.name = 'AILessonNotFoundError';
  }
}

/** Thrown when a user is not found during AI operations. */
export class AIUserNotFoundError extends Error {
  constructor(userId: string) {
    super(`User not found: ${userId}`);
    this.name = 'AIUserNotFoundError';
  }
}

/** Thrown when the caller is not authorised to perform an AI operation. */
export class AIForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIForbiddenError';
  }
}

// ---------------------------------------------------------------------------
// Content moderation
// ---------------------------------------------------------------------------

/**
 * Runs text through OpenAI's moderation endpoint (Req 6.6).
 *
 * This function MUST be called on every AI-generated string before it is
 * returned to any learner. Raw OpenAI responses must never bypass this check.
 *
 * @param text - The AI-generated text to moderate
 * @throws ContentModerationError if the content is flagged as unsafe
 */
export async function moderateContent(text: string): Promise<void> {
  const openai = getOpenAI();

  logger.debug('Running content moderation check', {
    textLength: text.length,
  });

  // Call OpenAI's moderation endpoint â€” this is a separate, cheaper API call
  const moderation = await openai.moderations.create({
    input: text,
  });

  // Check the first result (we always send a single input)
  const result = moderation.results[0];
  if (!result) {
    // If no result is returned, treat as safe (defensive)
    logger.warn('Moderation API returned no results â€” treating as safe');
    return;
  }

  if (result.flagged) {
    // Collect the names of all flagged categories for the error message
    const flaggedCategories = Object.entries(result.categories)
      .filter(([, flagged]) => flagged)
      .map(([category]) => category);

    logger.warn('Content flagged by moderation', { flaggedCategories });

    // Throw â€” the caller must NOT return this content to the learner
    throw new ContentModerationError(flaggedCategories);
  }

  logger.debug('Content passed moderation check');
}

// ---------------------------------------------------------------------------
// Recommendation cache helpers
// ---------------------------------------------------------------------------

/**
 * Redis key for a learner's cached AI recommendations.
 * Pattern: `ai:recommendations:{userId}` (Req 6.2)
 */
function recommendationCacheKey(userId: string): string {
  return `ai:recommendations:${userId}`;
}

/**
 * Invalidates the recommendation cache for a learner.
 *
 * Called within 30 seconds of lesson/assessment completion (Req 6.1) so that
 * the next call to getRecommendations() triggers a fresh GPT-4o query.
 *
 * @param userId - The learner whose cache should be invalidated
 */
export async function invalidateRecommendationCache(userId: string): Promise<void> {
  try {
    const redis = await getRedis();
    const key = recommendationCacheKey(userId);
    await redis.del(key);
    logger.info('Recommendation cache invalidated', { userId, key });
  } catch (err) {
    // Cache invalidation failure is non-fatal â€” log and continue
    logger.warn('Failed to invalidate recommendation cache', {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// getRecommendations
// ---------------------------------------------------------------------------

/**
 * Returns a ranked list of up to AI_RECOMMENDATION_MAX (10) recommended
 * courses for the learner (Req 6.2).
 *
 * Algorithm:
 *   1. Check Redis cache â€” return cached result if present (TTL 30 min)
 *   2. Fetch the learner's enrollment history and completed courses from DB
 *   3. Fetch all published courses not yet enrolled in
 *   4. Build a GPT-4o prompt with the learner's profile + available courses
 *   5. Parse the ranked course IDs from the GPT-4o response
 *   6. Run moderation on the raw GPT response text (Req 6.6)
 *   7. Return the top â‰¤10 courses and cache the result
 *
 * @param userId - The authenticated learner's user ID
 * @returns Array of up to 10 recommended course objects
 * @throws AIUserNotFoundError if the user does not exist
 * @throws ContentModerationError if the AI response is flagged
 */
export async function getRecommendations(userId: string) {

  logger.info('Fetching AI recommendations', { userId });

  // Step 1: Fetch the user's profile and check role
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      displayName: true,
      role: true,
      interests: true,
      learningGoals: true,
      enrollments: {
        select: {
          courseId: true,
          completedAt: true,
          course: {
            select: {
              id: true,
              title: true,
              category: true,
              difficulty: true,
              tags: true,
            },
          },
        },
      },
      xpRecord: {
        select: { total: true, level: true, streak: true },
      },
    },
  });

  if (!user) {
    throw new AIUserNotFoundError(userId);
  }

  // Only LEARNER or ADMIN can get recommendations
  const role = (user.role ?? '').toUpperCase();
  if (role !== 'LEARNER' && role !== 'ADMIN') {
    throw new AIForbiddenError('Only learners can receive recommendations.');
  }

  // Step 2: Check Redis cache first (Req 6.2 — 30-min TTL)
  let redis: Awaited<ReturnType<typeof getRedis>> | null = null;
  try {
    redis = await getRedis();
  } catch (err) {
    logger.warn('Redis unavailable — skipping AI recommendation cache read', {
      userId,
      error: err instanceof Error ? (err.message || err.name) : String(err),
    });
  }
  const cacheKey = recommendationCacheKey(userId);

  const cached = redis ? await redis.get(cacheKey) : null;
  if (cached) {
    logger.info('Returning cached recommendations', { userId });
    return JSON.parse(cached) as RecommendedCourse[];
  }

  // Step 3: Fetch published courses the learner is NOT yet enrolled in
  const enrolledCourseIds = user.enrollments.map((e) => e.courseId);

  const availableCourses = await prisma.course.findMany({
    where: {
      published: true,
      // Exclude courses the learner is already enrolled in
      id: { notIn: enrolledCourseIds.length > 0 ? enrolledCourseIds : ['__none__'] },
    },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      difficulty: true,
      tags: true,
      language: true,
    },
    // Limit to a reasonable number to keep the prompt manageable
    take: 50,
  });

  // If no courses are available, return an empty list
  if (availableCourses.length === 0) {
    logger.info('No available courses for recommendations', { userId });
    return [];
  }

  // Step 4: Build the GPT-4o prompt with the learner's skill profile
  const completedCourses = user.enrollments
    .filter((e) => e.completedAt !== null)
    .map((e) => `${e.course.title} (${e.course.category}, ${e.course.difficulty})`);

  const inProgressCourses = user.enrollments
    .filter((e) => e.completedAt === null)
    .map((e) => `${e.course.title} (${e.course.category}, ${e.course.difficulty})`);

  // Format available courses as a numbered list for the prompt
  const courseList = availableCourses
    .map((c, i) => `${i + 1}. [${c.id}] ${c.title} â€” ${c.category}, ${c.difficulty}, tags: ${c.tags.join(', ')}`)
    .join('\n');

  const prompt = `You are a personalized learning recommendation engine.

Learner profile:
- XP level: ${user.xpRecord?.level ?? 1}
- Total XP: ${user.xpRecord?.total ?? 0}
- Learning streak: ${user.xpRecord?.streak ?? 0} days
- Interests: ${user.interests.length > 0 ? user.interests.join(', ') : 'not specified'}
- Learning goals: ${user.learningGoals.length > 0 ? user.learningGoals.join('; ') : 'not specified'}
- Completed courses: ${completedCourses.length > 0 ? completedCourses.join('; ') : 'none'}
- In-progress courses: ${inProgressCourses.length > 0 ? inProgressCourses.join('; ') : 'none'}

Available courses (not yet enrolled):
${courseList}

Task: Return a JSON array of up to ${AI_RECOMMENDATION_MAX} course IDs from the list above, ranked by relevance to this learner's profile and learning goals. Consider:
  1. Courses that match the learner's stated interests should rank highest.
  2. Courses that align with the learner's learning goals should rank second.
  3. Skill progression, topic diversity, and difficulty calibration should be used as tiebreakers.

Respond ONLY with a valid JSON array of course IDs, e.g.: ["id1", "id2", "id3"]
Do not include any explanation or additional text.`;

  // Step 5: Call GPT-4o for recommendations
  const openai = getOpenAI();

  logger.info('Calling GPT-4o for recommendations', {
    userId,
    availableCourseCount: availableCourses.length,
  });

  const completion = await openai.chat.completions.create({
    model: OPENAI_MODEL,
    messages: [{ role: 'user', content: prompt }],
    // Use a low temperature for deterministic ranking
    temperature: 0.3,
    max_tokens: 200,
  });

  const rawResponse = completion.choices[0]?.message?.content ?? '[]';

  // Step 6: Run content moderation on the raw GPT response (Req 6.6)
  // Raw OpenAI responses must NEVER be returned without moderation
  await moderateContent(rawResponse);

  // Step 7: Parse the ranked course IDs from the response
  let rankedIds: string[] = [];
  try {
    const parsed = JSON.parse(rawResponse);
    if (Array.isArray(parsed)) {
      rankedIds = parsed
        .filter((id): id is string => typeof id === 'string')
        // Enforce the maximum recommendation count (Req 6.2)
        .slice(0, AI_RECOMMENDATION_MAX);
    }
  } catch (parseErr) {
    logger.warn('Failed to parse GPT-4o recommendation response', {
      userId,
      rawResponse,
      error: parseErr instanceof Error ? parseErr.message : String(parseErr),
    });
    // Fall back to returning the first N available courses by default
    rankedIds = availableCourses.slice(0, AI_RECOMMENDATION_MAX).map((c) => c.id);
  }

  // Build the final recommendation list â€” only include courses that exist in our DB
  const courseMap = new Map(availableCourses.map((c) => [c.id, c]));
  const recommendations: RecommendedCourse[] = rankedIds
    .map((id) => courseMap.get(id))
    .filter((c): c is NonNullable<typeof c> => c !== undefined)
    .map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      category: c.category,
      difficulty: String(c.difficulty), // cast Prisma Difficulty enum to string
      tags: c.tags,
      language: c.language,
    }))
    // Final safety cap â€” never exceed AI_RECOMMENDATION_MAX (Req 6.2)
    .slice(0, AI_RECOMMENDATION_MAX);

  // Cache the result in Redis with the configured TTL (Req 6.2)
  if (redis) {
    await redis.set(cacheKey, JSON.stringify(recommendations), {
      EX: AI_RECOMMENDATION_CACHE_TTL,
    });
  }

  logger.info('Recommendations generated and cached', {
    userId,
    count: recommendations.length,
    cacheTTL: AI_RECOMMENDATION_CACHE_TTL,
  });

  return recommendations;
}

/** Shape of a recommended course returned by getRecommendations */
export interface RecommendedCourse {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  tags: string[];
  language: string;
}

// ---------------------------------------------------------------------------
// generateQuiz
// ---------------------------------------------------------------------------

/**
 * Generates adaptive quiz questions for a lesson via GPT-4o (Req 6.4).
 *
 * The questions are calibrated to the learner's current skill level for the
 * lesson's topic. All generated content passes through content moderation
 * before being returned (Req 6.6).
 *
 * @param lessonId  - The lesson to generate a quiz for
 * @param learnerId - The authenticated learner's user ID
 * @returns Array of quiz questions with options and correct answer index
 * @throws AILessonNotFoundError if the lesson does not exist
 * @throws ContentModerationError if the AI response is flagged
 */
export async function generateQuiz(lessonId: string, learnerId: string) {
  logger.info('Generating adaptive quiz', { lessonId, learnerId });

  // Fetch the lesson with its course details
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      title: true,
      textContent: true,
      contentType: true,
      course: {
        select: {
          id: true,
          title: true,
          category: true,
          difficulty: true,
        },
      },
    },
  });

  if (!lesson) {
    throw new AILessonNotFoundError(lessonId);
  }

  // Fetch the learner's XP level to calibrate question difficulty
  const xpRecord = await prisma.xPRecord.findUnique({
    where: { userId: learnerId },
    select: { level: true, total: true },
  });

  const learnerLevel = xpRecord?.level ?? 1;

  // Build the prompt â€” calibrate difficulty to the learner's level
  const difficultyHint =
    learnerLevel <= 3
      ? 'beginner-friendly, focusing on core concepts'
      : learnerLevel <= 7
        ? 'intermediate, testing applied understanding'
        : 'advanced, requiring deep knowledge and analysis';

  const prompt = `You are an adaptive quiz generator for an e-learning platform.

Course: ${lesson.course.title} (${lesson.course.category}, ${lesson.course.difficulty})
Lesson: ${lesson.title}
${lesson.textContent ? `Lesson content summary: ${lesson.textContent.slice(0, 500)}` : ''}
Learner level: ${learnerLevel} (${difficultyHint})

Generate 5 multiple-choice quiz questions for this lesson. Each question should be ${difficultyHint}.

Respond ONLY with a valid JSON array in this exact format:
[
  {
    "question": "Question text here?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctIndex": 0
  }
]

The correctIndex is the 0-based index of the correct answer in the options array.
Do not include any explanation or additional text outside the JSON.`;

  const openai = getOpenAI();

  const completion = await openai.chat.completions.create({
    model: OPENAI_MODEL,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.7,
    max_tokens: 1000,
  });

  const rawResponse = completion.choices[0]?.message?.content ?? '[]';

  // MANDATORY: Run content moderation before returning to learner (Req 6.6)
  await moderateContent(rawResponse);

  // Parse the quiz questions from the response
  let questions: QuizQuestion[] = [];
  try {
    const parsed = JSON.parse(rawResponse);
    if (Array.isArray(parsed)) {
      questions = parsed.filter(
        (q): q is QuizQuestion =>
          typeof q.question === 'string' &&
          Array.isArray(q.options) &&
          typeof q.correctIndex === 'number',
      );
    }
  } catch (parseErr) {
    logger.warn('Failed to parse GPT-4o quiz response', {
      lessonId,
      learnerId,
      error: parseErr instanceof Error ? parseErr.message : String(parseErr),
    });
    // Return empty quiz on parse failure â€” caller handles gracefully
    questions = [];
  }

  logger.info('Quiz generated', {
    lessonId,
    learnerId,
    questionCount: questions.length,
    learnerLevel,
  });

  return {
    lessonId,
    lessonTitle: lesson.title,
    questions,
  };
}

/** A single multiple-choice quiz question */
export interface QuizQuestion {
  question: string;
  options: string[];
  /** 0-based index of the correct answer in the options array */
  correctIndex: number;
}

// ---------------------------------------------------------------------------
// submitQuiz
// ---------------------------------------------------------------------------

/**
 * Scores a quiz submission and detects struggling learners (Req 6.3).
 *
 * Scoring:
 *   score% = (correctAnswers / totalQuestions) * 100
 *
 * Struggle detection (Req 6.3):
 *   If the learner scores below AI_STRUGGLE_THRESHOLD_PERCENT (60%) on
 *   AI_STRUGGLE_CONSECUTIVE_COUNT (2) consecutive quizzes for the same
 *   lesson/topic, surface supplementary lessons from the same course.
 *
 * Quiz scores are stored in Redis at `quiz:scores:{learnerId}:{lessonId}`
 * as a JSON array of the last N scores (where N = AI_STRUGGLE_CONSECUTIVE_COUNT).
 *
 * @param lessonId  - The lesson whose quiz was submitted
 * @param learnerId - The authenticated learner's user ID
 * @param answers   - Array of 0-based answer indices chosen by the learner
 * @param questions - The original quiz questions (with correctIndex values)
 * @returns Scoring result including score%, pass/fail, and supplementary lessons if struggling
 */
export async function submitQuiz(
  lessonId: string,
  learnerId: string,
  answers: number[],
  questions: QuizQuestion[],
) {
  logger.info('Scoring quiz submission', { lessonId, learnerId });

  // Calculate the score
  const totalQuestions = questions.length;
  if (totalQuestions === 0) {
    return { score: 0, passed: false, supplementaryLessons: [] };
  }

  const correctAnswers = answers.filter(
    (answer, i) => answer === questions[i]?.correctIndex,
  ).length;

  const scorePercent = Math.round((correctAnswers / totalQuestions) * 100);
  const passed = scorePercent >= AI_STRUGGLE_THRESHOLD_PERCENT;

  logger.info('Quiz scored', {
    lessonId,
    learnerId,
    scorePercent,
    passed,
    correctAnswers,
    totalQuestions,
  });

  // Store the score in Redis for consecutive failure detection
  const redis = await getRedis();
  const scoresKey = `quiz:scores:${learnerId}:${lessonId}`;

  // Retrieve the last N scores for this learner + lesson
  const existingScoresRaw = await redis.get(scoresKey);
  const existingScores: number[] = existingScoresRaw
    ? (JSON.parse(existingScoresRaw) as number[])
    : [];

  // Append the new score and keep only the last AI_STRUGGLE_CONSECUTIVE_COUNT scores
  const updatedScores = [...existingScores, scorePercent].slice(
    -AI_STRUGGLE_CONSECUTIVE_COUNT,
  );

  // Persist the updated scores with a 7-day TTL (scores expire after a week of inactivity)
  await redis.set(scoresKey, JSON.stringify(updatedScores), { EX: 7 * 24 * 60 * 60 });

  // Detect consecutive sub-threshold scores (Req 6.3)
  const isStruggling =
    updatedScores.length >= AI_STRUGGLE_CONSECUTIVE_COUNT &&
    updatedScores.every((s) => s < AI_STRUGGLE_THRESHOLD_PERCENT);

  let supplementaryLessons: SupplementaryLesson[] = [];

  if (isStruggling) {
    logger.info('Learner struggling detected â€” fetching supplementary lessons', {
      learnerId,
      lessonId,
      recentScores: updatedScores,
    });

    // Fetch the lesson's course to find supplementary content
    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      select: {
        courseId: true,
        course: {
          select: {
            lessons: {
              select: { id: true, title: true, contentType: true, order: true },
              orderBy: { order: 'asc' },
            },
          },
        },
      },
    });

    if (lesson) {
      // Surface other lessons in the same course as supplementary material
      // Exclude the current lesson itself
      supplementaryLessons = lesson.course.lessons
        .filter((l) => l.id !== lessonId)
        .slice(0, 3) // Return up to 3 supplementary lessons
        .map((l) => ({
          id: l.id,
          title: l.title,
          contentType: l.contentType,
          order: l.order,
        }));
    }
  }

  // Wire: invalidate recommendation cache after quiz submission (Req 6.1)
  // Fire-and-forget â€” cache invalidation should not block the quiz response
  invalidateRecommendationCache(learnerId).catch(() => {
    // Non-fatal â€” cache will expire naturally
  });

  return {
    scorePercent,
    correctAnswers,
    totalQuestions,
    passed,
    isStruggling,
    supplementaryLessons,
  };
}

/** A supplementary lesson surfaced when a learner is struggling */
export interface SupplementaryLesson {
  id: string;
  title: string;
  contentType: string;
  order: number;
}

// ---------------------------------------------------------------------------
// contentAssist
// ---------------------------------------------------------------------------

/**
 * Generates AI content assistance for an instructor (Req 6.5).
 *
 * Generates:
 *   - A concise lesson summary for the instructor to review
 *   - 3â€“5 suggested quiz questions for the lesson
 *
 * All generated content passes through content moderation before being
 * returned (Req 6.6). The instructor reviews and approves before publication.
 *
 * @param lessonId     - The lesson to generate content assistance for
 * @param instructorId - The authenticated instructor's user ID
 * @returns { summary, suggestedQuestions } â€” both moderated before return
 * @throws AILessonNotFoundError if the lesson does not exist
 * @throws AIForbiddenError if the caller is not the course instructor
 * @throws ContentModerationError if the AI response is flagged
 */
export async function contentAssist(lessonId: string, instructorId: string) {
  logger.info('Generating AI content assistance', { lessonId, instructorId });

  // Fetch the lesson with its course to verify ownership
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      title: true,
      textContent: true,
      contentType: true,
      course: {
        select: {
          id: true,
          title: true,
          category: true,
          difficulty: true,
          instructorId: true,
        },
      },
    },
  });

  if (!lesson) {
    throw new AILessonNotFoundError(lessonId);
  }

  // Verify the caller is the course instructor (or admin â€” handled at route level)
  if (lesson.course.instructorId !== instructorId) {
    throw new AIForbiddenError(
      `Instructor ${instructorId} does not own course ${lesson.course.id}`,
    );
  }

  const openai = getOpenAI();

  // Build the prompt for lesson summary + quiz questions
  const prompt = `You are an AI content assistant for an e-learning platform.

Course: ${lesson.course.title} (${lesson.course.category}, ${lesson.course.difficulty})
Lesson: ${lesson.title}
${lesson.textContent ? `Lesson content: ${lesson.textContent.slice(0, 1000)}` : 'No text content provided.'}

Please provide:
1. A concise 2-3 sentence summary of this lesson for learners
2. 3-5 multiple-choice quiz questions to test understanding

Respond ONLY with valid JSON in this exact format:
{
  "summary": "Lesson summary here...",
  "suggestedQuestions": [
    {
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0
    }
  ]
}

Do not include any explanation or additional text outside the JSON.`;

  const completion = await openai.chat.completions.create({
    model: OPENAI_MODEL,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.5,
    max_tokens: 1200,
  });

  const rawResponse = completion.choices[0]?.message?.content ?? '{}';

  // MANDATORY: Run content moderation before returning to instructor (Req 6.6)
  await moderateContent(rawResponse);

  // Parse the structured response
  let summary = '';
  let suggestedQuestions: QuizQuestion[] = [];

  try {
    const parsed = JSON.parse(rawResponse) as {
      summary?: string;
      suggestedQuestions?: QuizQuestion[];
    };
    summary = parsed.summary ?? '';
    suggestedQuestions = (parsed.suggestedQuestions ?? []).filter(
      (q): q is QuizQuestion =>
        typeof q.question === 'string' &&
        Array.isArray(q.options) &&
        typeof q.correctIndex === 'number',
    );
  } catch (parseErr) {
    logger.warn('Failed to parse GPT-4o content assist response', {
      lessonId,
      instructorId,
      error: parseErr instanceof Error ? parseErr.message : String(parseErr),
    });
  }

  logger.info('Content assistance generated', {
    lessonId,
    instructorId,
    summaryLength: summary.length,
    questionCount: suggestedQuestions.length,
  });

  return {
    lessonId,
    lessonTitle: lesson.title,
    summary,
    suggestedQuestions,
  };
}

