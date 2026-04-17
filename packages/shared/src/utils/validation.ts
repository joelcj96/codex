/**
 * Shared validation utilities used by both API (server-side) and web (client-side).
 * Keeping validation logic here ensures consistent rules across the stack.
 *
 * Payment model: ALL courses are FREE to enroll in and study.
 * Payment only applies when a learner requests a verified certificate of
 * completion after finishing a course (certificate fee: $10–$50).
 */

// ─── Certificate price constraints (Req 2.4) ─────────────────────────────────
// Courses no longer have a price — the certificatePrice is the fee a learner
// pays for a VERIFIED certificate after completing a course.

/** Minimum certificate price in USD ($10) */
export const CERTIFICATE_PRICE_MIN = 10;

/** Maximum certificate price in USD ($50) */
export const CERTIFICATE_PRICE_MAX = 50;

/**
 * Validates that a certificate price is within the allowed range [$10, $50].
 * Returns true if valid, false otherwise.
 * A null/undefined certificatePrice is valid (means no paid certificate offered).
 *
 * @param price - The certificate price value to validate (in USD)
 */
export function isValidCertificatePrice(price: number): boolean {
  return price >= CERTIFICATE_PRICE_MIN && price <= CERTIFICATE_PRICE_MAX;
}

/** Minimum password length (Req 1.2) */
export const PASSWORD_MIN_LENGTH = 8;

/**
 * Validates that a password meets the minimum length requirement.
 *
 * @param password - The raw password string to validate
 */
export function isValidPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH;
}

/**
 * Validates an email address using a basic RFC-compliant regex.
 *
 * @param email - The email string to validate
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/** Minimum search query length (Req 3.2) */
export const SEARCH_QUERY_MIN_LENGTH = 2;

/**
 * Validates that a search query meets the minimum character requirement.
 *
 * @param query - The search query string
 */
export function isValidSearchQuery(query: string): boolean {
  return query.trim().length >= SEARCH_QUERY_MIN_LENGTH;
}

/** Maximum results per search page (Req 3.5) */
export const SEARCH_PAGE_SIZE_MAX = 20;

/** Maximum file size for lesson uploads in bytes: 500 MB (Req 2.5) */
export const LESSON_FILE_MAX_BYTES = 500 * 1024 * 1024;

/** Maximum file size for post images in bytes: 5 MB (Req 8.4) */
export const POST_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
