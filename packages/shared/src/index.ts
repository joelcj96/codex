/**
 * @elearning/shared — public API
 *
 * Re-exports all shared types, utilities, and constants so consumers
 * can import from a single entry point:
 *
 *   import { CourseSummary, isValidCoursePrice, XP_LESSON_COMPLETE } from '@elearning/shared';
 */

// Types
export * from './types/user.js';
export * from './types/course.js';
export * from './types/api.js';

// Utilities
export * from './utils/validation.js';
export * from './utils/constants.js';
