/**
 * Bundle Service — Business Logic
 * =================================
 * Implements discount code validation and course bundle purchase logic (Task 32).
 *
 *   validateDiscountCode(code, originalPrice)
 *     — Validates a discount code and returns the discounted price.
 *
 *   applyDiscountToCertificate(learnerId, courseId, learnerEmail, discountCode?)
 *     — Initiates hosted checkout with an optional discount applied.
 *
 *   listBundles()
 *     — Returns all active course bundles.
 *
 *   purchaseBundle(learnerId, bundleId, learnerEmail)
 *     — Initiates hosted checkout for a bundle purchase.
 *
 *   createDiscountCode(data)
 *     — Admin: creates a new discount code.
 *
 *   createBundle(data)
 *     — Admin: creates a new course bundle.
 */

import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Custom error types
// ---------------------------------------------------------------------------

/** Thrown when a discount code is invalid, expired, or exhausted. */
export class InvalidDiscountCodeError extends Error {
  constructor(reason: string) {
    super(`Invalid discount code: ${reason}`);
    this.name = 'InvalidDiscountCodeError';
  }
}

/** Thrown when the requested bundle does not exist or is inactive. */
export class BundleNotFoundError extends Error {
  constructor(bundleId: string) {
    super(`Bundle not found: ${bundleId}`);
    this.name = 'BundleNotFoundError';
  }
}

function getFlutterwaveSecretKey(): string {
  const key = process.env['FLUTTERWAVE_SECRET_KEY'];
  if (!key) {
    throw new Error('FLUTTERWAVE_SECRET_KEY environment variable is not set');
  }

  return key;
}

function buildBundleTxRef(bundleId: string, learnerId: string): string {
  return `bundle_${bundleId}_${learnerId}_${randomUUID()}`;
}

async function enrollLearnerInBundleCourses(learnerId: string, bundleId: string): Promise<void> {
  const bundle = await prisma.bundle.findUnique({ where: { id: bundleId } });
  if (!bundle || !bundle.isActive) {
    throw new BundleNotFoundError(bundleId);
  }

  const courses = await prisma.course.findMany({
    where: { id: { in: bundle.courseIds } },
    select: { id: true },
  });

  if (courses.length === 0) {
    return;
  }

  await prisma.enrollment.createMany({
    data: courses.map((course) => ({ learnerId, courseId: course.id })),
    skipDuplicates: true,
  });
}

// ---------------------------------------------------------------------------
// validateDiscountCode
// ---------------------------------------------------------------------------

/**
 * Validates a discount code and calculates the discounted price.
 *
 * Validation rules:
 *   - Code must exist and be active
 *   - Code must not be expired (expiresAt > now)
 *   - Code must not have exceeded its maxUses limit
 *
 * @param code          - The discount code string (case-insensitive)
 * @param originalPrice - The original price in USD
 * @returns The discounted price and the discount code record
 *
 * @throws InvalidDiscountCodeError if the code is invalid, expired, or exhausted
 */
export async function validateDiscountCode(
  code: string,
  originalPrice: number,
): Promise<{ discountedPrice: number; discountCode: { id: string; code: string } }> {
  // Look up the code (case-insensitive by uppercasing both sides)
  const discountCode = await prisma.discountCode.findUnique({
    where: { code: code.toUpperCase() },
  });

  if (!discountCode) {
    throw new InvalidDiscountCodeError('code does not exist');
  }

  if (!discountCode.isActive) {
    throw new InvalidDiscountCodeError('code is no longer active');
  }

  // Check expiry
  if (discountCode.expiresAt && new Date() > discountCode.expiresAt) {
    throw new InvalidDiscountCodeError('code has expired');
  }

  // Check usage limit
  if (discountCode.maxUses !== null && discountCode.usedCount >= discountCode.maxUses) {
    throw new InvalidDiscountCodeError('code has reached its usage limit');
  }

  // Calculate the discounted price
  let discountedPrice = originalPrice;

  if (discountCode.percentage !== null) {
    // Percentage discount: reduce by the given percentage
    discountedPrice = originalPrice * (1 - discountCode.percentage / 100);
  } else if (discountCode.fixedAmount !== null) {
    // Fixed amount discount: subtract the fixed amount (minimum $0)
    discountedPrice = Math.max(0, originalPrice - Number(discountCode.fixedAmount));
  }

  // Round to 2 decimal places
  discountedPrice = Math.round(discountedPrice * 100) / 100;

  logger.info('Discount code validated', {
    code: discountCode.code,
    originalPrice,
    discountedPrice,
  });

  return {
    discountedPrice,
    discountCode: { id: discountCode.id, code: discountCode.code },
  };
}

// ---------------------------------------------------------------------------
// listBundles
// ---------------------------------------------------------------------------

/**
 * Returns all active course bundles.
 *
 * @returns Array of active Bundle records
 */
export async function listBundles() {
  return prisma.bundle.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'desc' },
  });
}

// ---------------------------------------------------------------------------
// purchaseBundle
// ---------------------------------------------------------------------------

/**
 * Initiates a Flutterwave hosted checkout for a bundle purchase.
 *
 * The learner will be enrolled in all courses in the bundle after successful payment.
 * Enrollment is finalized when payment is verified.
 *
 * @param learnerId    - The ID of the authenticated learner
 * @param bundleId     - The ID of the bundle to purchase
 * @param learnerEmail - The learner's email address
 * @returns Hosted checkout URL and reference ID
 *
 * @throws BundleNotFoundError if the bundle does not exist or is inactive
 */
export async function purchaseBundle(
  learnerId: string,
  bundleId: string,
  learnerEmail: string,
): Promise<{ sessionUrl: string; sessionId: string }> {
  logger.info('Initiating bundle purchase', { learnerId, bundleId });

  // Fetch the bundle
  const bundle = await prisma.bundle.findUnique({
    where: { id: bundleId },
  });

  if (!bundle || !bundle.isActive) {
    throw new BundleNotFoundError(bundleId);
  }

  const appUrl = process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';
  const txRef = buildBundleTxRef(bundleId, learnerId);

  const response = await fetch('https://api.flutterwave.com/v3/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getFlutterwaveSecretKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tx_ref: txRef,
      amount: Number(bundle.price).toFixed(2),
      currency: 'USD',
      redirect_url: `${appUrl}/bundles?payment=return&tx_ref=${txRef}&bundle_id=${bundleId}`,
      payment_options: 'card,banktransfer,ussd,mobilemoney',
      customer: {
        email: learnerEmail,
      },
      customizations: {
        title: bundle.name,
        description: bundle.description,
      },
      meta: {
        learnerId,
        bundleId,
        type: 'bundle',
      },
    }),
  });

  const body = (await response.json()) as {
    status?: string;
    message?: string;
    data?: { link?: string };
  };

  if (!response.ok || body.status !== 'success' || !body.data?.link) {
    throw new Error(body.message ?? 'Failed to initialize bundle checkout');
  }

  logger.info('Bundle Flutterwave checkout initialized', {
    txRef,
    learnerId,
    bundleId,
  });

  return {
    sessionUrl: body.data.link,
    sessionId: txRef,
  };
}

export async function verifyBundlePayment(
  learnerId: string,
  bundleId: string,
  txRef: string,
): Promise<void> {
  const response = await fetch(`https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`, {
    headers: {
      Authorization: `Bearer ${getFlutterwaveSecretKey()}`,
      'Content-Type': 'application/json',
    },
  });

  const body = (await response.json()) as {
    status?: string;
    message?: string;
    data?: {
      status?: string;
      meta?: {
        learnerId?: string;
        bundleId?: string;
        type?: string;
      };
    };
  };

  if (!response.ok || body.status !== 'success' || body.data?.status !== 'successful') {
    throw new Error(body.message ?? 'Payment has not been confirmed yet');
  }

  const meta = body.data?.meta;
  if (!meta || meta.type !== 'bundle' || meta.learnerId !== learnerId || meta.bundleId !== bundleId) {
    throw new Error('Verified payment does not belong to this learner or bundle');
  }

  await enrollLearnerInBundleCourses(learnerId, bundleId);
}

// ---------------------------------------------------------------------------
// createDiscountCode (Admin)
// ---------------------------------------------------------------------------

/**
 * Creates a new discount code (admin only).
 *
 * @param data - Discount code configuration
 * @returns The created DiscountCode record
 */
export async function createDiscountCode(data: {
  code: string;
  percentage?: number;
  fixedAmount?: number;
  maxUses?: number;
  expiresAt?: Date;
}) {
  logger.info('Creating discount code', { code: data.code });

  return prisma.discountCode.create({
    data: {
      // Store codes in uppercase for case-insensitive matching
      code: data.code.toUpperCase(),
      percentage: data.percentage,
      fixedAmount: data.fixedAmount,
      maxUses: data.maxUses,
      expiresAt: data.expiresAt,
    },
  });
}

// ---------------------------------------------------------------------------
// createBundle (Admin)
// ---------------------------------------------------------------------------

/**
 * Creates a new course bundle (admin only).
 *
 * @param data - Bundle configuration
 * @returns The created Bundle record
 */
export async function createBundle(data: {
  name: string;
  description: string;
  price: number;
  courseIds: string[];
}) {
  logger.info('Creating bundle', { name: data.name, courseCount: data.courseIds.length });

  return prisma.bundle.create({
    data: {
      name: data.name,
      description: data.description,
      price: data.price,
      courseIds: data.courseIds,
    },
  });
}
