/**
 * Scaffolding smoke tests for apps/api.
 *
 * Verifies that:
 * 1. Vitest is correctly configured and can run tests
 * 2. fast-check is installed and the global numRuns config is applied
 * 3. Shared package constants and validators are importable and correct
 *
 * These tests are intentionally minimal — they validate the project setup,
 * not business logic (which is covered in later tasks).
 *
 * Payment model note:
 *   All courses are FREE to enroll in. Payment only applies when a learner
 *   requests a verified certificate after completing a course ($10–$50).
 *   isValidCertificatePrice validates the certificate price range.
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  isValidCertificatePrice,
  isValidPassword,
  isValidEmail,
  CERTIFICATE_PRICE_MIN,
  CERTIFICATE_PRICE_MAX,
  PASSWORD_MIN_LENGTH,
  XP_LESSON_COMPLETE,
  XP_COURSE_COMPLETE,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from '@elearning/shared';

// ─── Unit tests ───────────────────────────────────────────────────────────────

describe('Shared validation utilities', () => {
  // Certificate price validation: $10–$50 (Req 2.4)
  // All courses are FREE to enroll in; certificatePrice is the optional fee
  // for a verified certificate after course completion.
  describe('isValidCertificatePrice', () => {
    it('accepts certificate prices within the valid range ($10–$50)', () => {
      expect(isValidCertificatePrice(10)).toBe(true);
      expect(isValidCertificatePrice(25)).toBe(true);
      expect(isValidCertificatePrice(50)).toBe(true);
    });

    it('rejects certificate prices below the minimum ($10)', () => {
      expect(isValidCertificatePrice(9.99)).toBe(false);
      expect(isValidCertificatePrice(0)).toBe(false);
      expect(isValidCertificatePrice(-1)).toBe(false);
    });

    it('rejects certificate prices above the maximum ($50)', () => {
      expect(isValidCertificatePrice(50.01)).toBe(false);
      expect(isValidCertificatePrice(100)).toBe(false);
    });
  });

  describe('isValidPassword', () => {
    it('accepts passwords meeting the minimum length', () => {
      expect(isValidPassword('password')).toBe(true); // exactly 8 chars
      expect(isValidPassword('supersecurepassword')).toBe(true);
    });

    it('rejects passwords shorter than the minimum', () => {
      expect(isValidPassword('short')).toBe(false);
      expect(isValidPassword('')).toBe(false);
    });
  });

  describe('isValidEmail', () => {
    it('accepts valid email addresses', () => {
      expect(isValidEmail('user@example.com')).toBe(true);
      expect(isValidEmail('user+tag@sub.domain.org')).toBe(true);
    });

    it('rejects invalid email addresses', () => {
      expect(isValidEmail('notanemail')).toBe(false);
      expect(isValidEmail('@nodomain')).toBe(false);
      expect(isValidEmail('missing@')).toBe(false);
    });
  });
});

describe('Shared constants', () => {
  it('has correct certificate price bounds ($10–$50, Req 2.4)', () => {
    // All courses are FREE to enroll in.
    // certificatePrice is the fee for a verified certificate after completion.
    expect(CERTIFICATE_PRICE_MIN).toBe(10);
    expect(CERTIFICATE_PRICE_MAX).toBe(50);
  });

  it('has correct password minimum length', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
  });

  it('has correct XP award amounts (Req 7.1)', () => {
    expect(XP_LESSON_COMPLETE).toBe(10);
    expect(XP_COURSE_COMPLETE).toBe(100);
  });

  it('has correct token TTLs (Req 1.2, 1.3)', () => {
    // Access token: 15 minutes = 900 seconds
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    // Refresh token: 7 days = 604800 seconds
    expect(REFRESH_TOKEN_TTL_SECONDS).toBe(604800);
  });
});

// ─── Property-based tests ─────────────────────────────────────────────────────

describe('Property-based tests — shared validation', () => {
  /**
   * Property: any certificatePrice in [$10, $50] is valid; any price outside is invalid.
   * Validates the boundary conditions of certificate price validation (Req 2.4).
   * All courses are FREE to enroll in -- certificatePrice is only for verified certs.
   */
  it('isValidCertificatePrice: valid for all prices in [10, 50]', () => {
    fc.assert(
      fc.property(
        // Generate certificate prices within the valid range
        fc.float({ min: 10, max: 50, noNaN: true }),
        (price) => isValidCertificatePrice(price),
      ),
    );
  });

  it('isValidCertificatePrice: invalid for all prices below 10', () => {
    fc.assert(
      fc.property(
        // Generate prices below the minimum ($10)
        fc.float({ min: Math.fround(-1000), max: Math.fround(9.999), noNaN: true }),
        (price) => !isValidCertificatePrice(price),
      ),
    );
  });

  it('isValidCertificatePrice: invalid for all prices above 50', () => {
    fc.assert(
      fc.property(
        // Generate prices above the maximum ($50)
        fc.float({ min: Math.fround(50.001), max: Math.fround(10000), noNaN: true }),
        (price) => !isValidCertificatePrice(price),
      ),
    );
  });

  /**
   * Property: any password with length >= 8 is valid.
   * Validates the password length requirement (Req 1.2).
   */
  it('isValidPassword: valid for any string of length >= 8', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 8, maxLength: 128 }),
        (password) => isValidPassword(password),
      ),
    );
  });

  it('isValidPassword: invalid for any string of length < 8', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 7 }),
        (password) => !isValidPassword(password),
      ),
    );
  });

  /**
   * Property: fast-check global config is applied (numRuns: 100).
   * This test verifies the setup file correctly configured fast-check.
   */
  it('fast-check global numRuns is set to 100', () => {
    // fc.readConfigureGlobal() returns the current global config
    const config = fc.readConfigureGlobal();
    expect(config?.numRuns).toBe(100);
  });
});
