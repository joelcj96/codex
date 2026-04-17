/**
 * Payment Service — Business Logic
 * ==================================
 * Implements all payment-related operations for the platform:
 *
 *   - enrollInCourse:        Free enrollment — creates an Enrollment record immediately,
 *                            no payment required (Req 4.1). All courses are free to access.
 *
 *   - purchaseCertificate:   Initiates a hosted Flutterwave checkout for a verified certificate.
 *                            The learner must have completed the course first (Req 4.2).
 *
 *   - handleFlutterwaveWebhook:
 *                            Processes provider webhook events and finalizes
 *                            certificate verification on successful payment.
 *
 *   - refundCertificate:     Validates the 30-day refund window, marks local transaction
 *                            as refunded, and revokes Certificate.verified (Req 4.6).
 *
 *   - getCertificate:        Retrieves a learner's certificate for a specific course.
 *
 * Payment model:
 *   ALL courses are FREE to enroll in and study. Payment only applies when a learner
 *   wants a VERIFIED certificate after completing a course. The `certificatePrice` on
 *   a Course sets the fee ($10–$50). Raw card numbers and CVV values are NEVER stored (Req 4.7).
 *
 * Payment integration:
 *   - Uses Flutterwave hosted checkout (Req 4.2).
 *   - Webhook hash is verified using FLUTTERWAVE_WEBHOOK_SECRET_HASH.
 */

import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

type PaymentProvider = 'FLUTTERWAVE';

interface CertificateCheckoutOptions {
  finalPrice?: number;
  discountCode?: string;
}

interface PaymentMetadata {
  learnerId: string;
  courseId: string;
  enrollmentId: string;
  discountCode?: string;
}

// ---------------------------------------------------------------------------
// Custom error types
// ---------------------------------------------------------------------------

/** Thrown when a learner tries to enroll in a course they are already enrolled in. */
export class AlreadyEnrolledError extends Error {
  constructor(courseId: string) {
    super(`Already enrolled in course ${courseId}`);
    this.name = 'AlreadyEnrolledError';
  }
}

/** Thrown when the requested course does not exist. */
export class CourseNotFoundError extends Error {
  constructor(courseId: string) {
    super(`Course not found: ${courseId}`);
    this.name = 'CourseNotFoundError';
  }
}

/** Thrown when the learner has not completed the course yet. */
export class CourseNotCompletedError extends Error {
  constructor(courseId: string) {
    super(`Course not completed: ${courseId}`);
    this.name = 'CourseNotCompletedError';
  }
}

/** Thrown when the course does not offer a paid verified certificate. */
export class NoCertificatePriceError extends Error {
  constructor(courseId: string) {
    super(`Course ${courseId} does not offer a paid verified certificate`);
    this.name = 'NoCertificatePriceError';
  }
}

/** Thrown when the certificate is not found or does not belong to the learner. */
export class CertificateNotFoundError extends Error {
  constructor(certificateId: string) {
    super(`Certificate not found: ${certificateId}`);
    this.name = 'CertificateNotFoundError';
  }
}

/** Thrown when the refund window (30 days) has expired. */
export class RefundWindowExpiredError extends Error {
  constructor() {
    super('Refund window of 30 days has passed');
    this.name = 'RefundWindowExpiredError';
  }
}

/** Thrown when the certificate has no associated transaction (not a paid cert). */
export class NoTransactionError extends Error {
  constructor(certificateId: string) {
    super(`Certificate ${certificateId} has no associated transaction`);
    this.name = 'NoTransactionError';
  }
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Number of days within which a certificate purchase can be refunded (Req 4.6). */
const REFUND_WINDOW_DAYS = 30;

function getPaymentProvider(): PaymentProvider {
  const configured = process.env['PAYMENT_PROVIDER']?.toUpperCase();
  if (configured && configured !== 'FLUTTERWAVE') {
    throw new Error('Only Flutterwave is supported for payments in this deployment');
  }
  return 'FLUTTERWAVE';
}

function getFlutterwaveSecretKey(): string {
  const key = process.env['FLUTTERWAVE_SECRET_KEY'];
  if (!key) {
    throw new Error('FLUTTERWAVE_SECRET_KEY environment variable is not set');
  }

  return key;
}

function getFlutterwaveWebhookHash(): string | undefined {
  return process.env['FLUTTERWAVE_WEBHOOK_SECRET_HASH'];
}

function buildCertificateTxRef(courseId: string, learnerId: string): string {
  return `cert_${courseId}_${learnerId}_${randomUUID()}`;
}

async function createFlutterwaveCertificateCheckout(input: {
  learnerEmail: string;
  learnerName: string;
  courseId: string;
  courseTitle: string;
  amount: number;
  metadata: PaymentMetadata;
}): Promise<{ sessionUrl: string; sessionId: string }> {
  const appUrl = process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';
  const txRef = buildCertificateTxRef(input.courseId, input.metadata.learnerId);

  const response = await fetch('https://api.flutterwave.com/v3/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getFlutterwaveSecretKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tx_ref: txRef,
      amount: input.amount.toFixed(2),
      currency: 'USD',
      redirect_url: `${appUrl}/certificates/${input.courseId}?payment=return&tx_ref=${txRef}`,
      payment_options: 'card,banktransfer,ussd,mobilemoney',
      customer: {
        email: input.learnerEmail,
        name: input.learnerName,
      },
      customizations: {
        title: `Verified Certificate - ${input.courseTitle}`,
        description: `Verified certificate payment for ${input.courseTitle}`,
      },
      meta: input.metadata,
    }),
  });

  const body = (await response.json()) as {
    status?: string;
    message?: string;
    data?: { link?: string };
  };

  if (!response.ok || body.status !== 'success' || !body.data?.link) {
    throw new Error(body.message ?? 'Failed to initialize Flutterwave checkout');
  }

  return {
    sessionUrl: body.data.link,
    sessionId: txRef,
  };
}

// ---------------------------------------------------------------------------
// enrollInCourse
// ---------------------------------------------------------------------------

/**
 * Enrolls a learner in a course for free.
 *
 * All courses are free to enroll in — no payment is required to access course
 * content (Req 4.1). This function creates an Enrollment record immediately.
 *
 * @param learnerId - The ID of the authenticated learner
 * @param courseId  - The ID of the course to enroll in
 * @returns The newly created Enrollment record
 * @throws AlreadyEnrolledError if the learner is already enrolled
 * @throws CourseNotFoundError  if the course does not exist
 */
export async function enrollInCourse(learnerId: string, courseId: string) {
  logger.info('Enrolling learner in course', { learnerId, courseId });

  // Verify the course exists
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) {
    throw new CourseNotFoundError(courseId);
  }

  // Check for duplicate enrollment — a learner can only enroll once (Req 4.1)
  const existing = await prisma.enrollment.findUnique({
    where: { learnerId_courseId: { learnerId, courseId } },
  });
  if (existing) {
    throw new AlreadyEnrolledError(courseId);
  }

  // Create the enrollment record immediately — no payment needed (Req 4.1)
  const enrollment = await prisma.enrollment.create({
    data: { learnerId, courseId },
    include: {
      course: { select: { id: true, title: true, certificatePrice: true } },
    },
  });

  logger.info('Enrollment created successfully', {
    enrollmentId: enrollment.id,
    learnerId,
    courseId,
  });

  return enrollment;
}

// ---------------------------------------------------------------------------
// purchaseCertificate
// ---------------------------------------------------------------------------

/**
 * Initiates a hosted checkout session for a verified certificate purchase.
 *
 * The learner must have completed the course before purchasing a verified
 * certificate (Req 4.2). The course must have a `certificatePrice` set.
 *
 * Returns a hosted checkout URL for the client to redirect to.
 *
 * @param learnerId  - The ID of the authenticated learner
 * @param courseId   - The ID of the course whose certificate is being purchased
 * @param learnerEmail - The learner's email address
 * @returns The hosted checkout URL
 * @throws CourseNotFoundError      if the course does not exist
 * @throws CourseNotCompletedError  if the learner has not completed the course
 * @throws NoCertificatePriceError  if the course has no paid certificate
 */
export async function purchaseCertificate(
  learnerId: string,
  courseId: string,
  learnerEmail: string,
  options: CertificateCheckoutOptions = {},
): Promise<{ sessionUrl: string; sessionId: string }> {
  logger.info('Initiating certificate purchase', { learnerId, courseId });

  // Verify the course exists and has a certificate price
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) {
    throw new CourseNotFoundError(courseId);
  }
  if (!course.certificatePrice) {
    throw new NoCertificatePriceError(courseId);
  }

  // Verify the learner has completed the course (Req 4.2)
  const enrollment = await prisma.enrollment.findUnique({
    where: { learnerId_courseId: { learnerId, courseId } },
  });
  if (!enrollment || !enrollment.completedAt) {
    throw new CourseNotCompletedError(courseId);
  }

  // Build hosted checkout
  const finalPrice = options.finalPrice ?? Number(course.certificatePrice);
  const metadata: PaymentMetadata = {
    learnerId,
    courseId,
    enrollmentId: enrollment.id,
    ...(options.discountCode ? { discountCode: options.discountCode } : {}),
  };

  const learner = await prisma.user.findUnique({
    where: { id: learnerId },
    select: { displayName: true },
  });

  getPaymentProvider();
  const checkoutResult = await createFlutterwaveCertificateCheckout({
    learnerEmail,
    learnerName: learner?.displayName ?? learnerEmail,
    courseId,
    courseTitle: course.title,
    amount: finalPrice,
    metadata,
  });

  logger.info('Certificate checkout initialized', {
    sessionId: checkoutResult.sessionId,
    learnerId,
    courseId,
    provider: getPaymentProvider(),
    finalPrice,
  });

  return checkoutResult;
}

async function finalizeSuccessfulCertificatePayment(input: {
  learnerId: string;
  courseId: string;
  enrollmentId: string;
  providerTxId: string;
  amountDollars: number;
  currency: string;
  discountCode?: string;
}): Promise<void> {
  const existingCertificate = await prisma.certificate.findUnique({
    where: {
      learnerId_courseId: {
        learnerId: input.learnerId,
        courseId: input.courseId,
      },
    },
  });
  const shouldCountDiscount = Boolean(input.discountCode) && !existingCertificate?.verified;

  await prisma.$transaction(async (tx) => {
    const certificate = await tx.certificate.upsert({
      where: { learnerId_courseId: { learnerId: input.learnerId, courseId: input.courseId } },
      create: {
        learnerId: input.learnerId,
        courseId: input.courseId,
        enrollmentId: input.enrollmentId,
        verified: true,
      },
      update: {
        verified: true,
      },
    });

    await tx.transaction.upsert({
      where: { certificateId: certificate.id },
      create: {
        certificateId: certificate.id,
        amount: input.amountDollars,
        currency: input.currency,
        providerTxId: input.providerTxId,
        status: 'COMPLETED',
      },
      update: {
        amount: input.amountDollars,
        currency: input.currency,
        providerTxId: input.providerTxId,
        status: 'COMPLETED',
      },
    });

    if (shouldCountDiscount && input.discountCode) {
      await tx.discountCode.update({
        where: { code: input.discountCode.toUpperCase() },
        data: { usedCount: { increment: 1 } },
      });
    }
  });
}

export async function handleFlutterwaveWebhook(
  event: unknown,
  verificationHash?: string,
): Promise<{ received: boolean; eventType: string }> {
  const configuredHash = getFlutterwaveWebhookHash();
  if (configuredHash && configuredHash !== verificationHash) {
    throw new Error('Webhook signature verification failed: invalid Flutterwave hash');
  }

  const payload = event as {
    event?: string;
    data?: {
      status?: string;
      tx_ref?: string;
      id?: number | string;
      amount?: number;
      currency?: string;
      meta?: PaymentMetadata;
    };
  };

  const eventType = payload.event ?? 'unknown';
  const data = payload.data;

  if (data?.status === 'successful' && data.meta?.learnerId && data.meta.courseId && data.meta.enrollmentId) {
    await finalizeSuccessfulCertificatePayment({
      learnerId: data.meta.learnerId,
      courseId: data.meta.courseId,
      enrollmentId: data.meta.enrollmentId,
      providerTxId: String(data.id ?? data.tx_ref ?? ''),
      amountDollars: Number(data.amount ?? 0),
      currency: (data.currency ?? 'USD').toUpperCase(),
      ...(data.meta.discountCode ? { discountCode: data.meta.discountCode } : {}),
    });
  }

  return { received: true, eventType };
}

export async function verifyCertificatePayment(
  learnerId: string,
  courseId: string,
  txRef: string,
): Promise<void> {
  getPaymentProvider();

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
      tx_ref?: string;
      id?: number | string;
      amount?: number;
      currency?: string;
      meta?: PaymentMetadata;
    };
  };

  if (!response.ok || body.status !== 'success' || body.data?.status !== 'successful') {
    throw new Error(body.message ?? 'Payment has not been confirmed yet');
  }

  const meta = body.data.meta;
  if (!meta || meta.learnerId !== learnerId || meta.courseId !== courseId) {
    throw new Error('Verified payment does not belong to this learner or course');
  }

  await finalizeSuccessfulCertificatePayment({
    learnerId: meta.learnerId,
    courseId: meta.courseId,
    enrollmentId: meta.enrollmentId,
    providerTxId: String(body.data.id ?? txRef),
    amountDollars: Number(body.data.amount ?? 0),
    currency: (body.data.currency ?? 'USD').toUpperCase(),
    ...(meta.discountCode ? { discountCode: meta.discountCode } : {}),
  });
}

// ---------------------------------------------------------------------------
// refundCertificate
// ---------------------------------------------------------------------------

/**
 * Processes a refund for a verified certificate purchase.
 *
 * Validates the 30-day refund window, then:
 *   - Sets Transaction.status = REFUNDED
 *   - Sets Transaction.refundedAt = now
 *   - Sets Certificate.verified = false (revokes the verified status, Req 4.6)
 *
 * @param certificateId - The ID of the Certificate to refund
 * @param learnerId     - The ID of the authenticated learner (ownership check)
 * @returns The updated Certificate record
 * @throws CertificateNotFoundError if the certificate does not exist or belong to the learner
 * @throws NoTransactionError       if the certificate has no associated transaction
 * @throws RefundWindowExpiredError if the 30-day refund window has passed
 */
export async function refundCertificate(certificateId: string, learnerId: string) {
  logger.info('Processing certificate refund', { certificateId, learnerId });

  // Fetch the certificate with its transaction
  const certificate = await prisma.certificate.findUnique({
    where: { id: certificateId },
    include: { transaction: true },
  });

  // Verify the certificate exists and belongs to the requesting learner
  if (!certificate || certificate.learnerId !== learnerId) {
    throw new CertificateNotFoundError(certificateId);
  }

  // Verify there is a transaction to refund (only paid verified certs have transactions)
  if (!certificate.transaction) {
    throw new NoTransactionError(certificateId);
  }

  const transaction = certificate.transaction;

  // Validate the 30-day refund window (Req 4.6)
  const purchaseDate = transaction.createdAt;
  const refundDeadline = new Date(purchaseDate);
  refundDeadline.setDate(refundDeadline.getDate() + REFUND_WINDOW_DAYS);

  if (new Date() > refundDeadline) {
    throw new RefundWindowExpiredError();
  }

  logger.info('Certificate refund approved locally (manual provider refund required)', {
    paymentReference: transaction.providerTxId,
    certificateId,
  });

  // Update the database atomically: revoke verified status + mark transaction as refunded
  const updatedCertificate = await prisma.$transaction(async (tx) => {
    // Mark the transaction as REFUNDED and record the refund timestamp (Req 4.6)
    await tx.transaction.update({
      where: { id: transaction.id },
      data: {
        status: 'REFUNDED',
        refundedAt: new Date(),
      },
    });

    // Revoke the verified status of the certificate (Req 4.6)
    return tx.certificate.update({
      where: { id: certificateId },
      data: { verified: false },
      include: { transaction: true },
    });
  });

  logger.info('Certificate refund completed', {
    certificateId,
    learnerId,
    verified: updatedCertificate.verified, // Should be false
  });

  return updatedCertificate;
}

// ---------------------------------------------------------------------------
// getCertificate
// ---------------------------------------------------------------------------

/**
 * Retrieves a learner's certificate for a specific course.
 *
 * Returns null if the learner has no certificate for the course.
 *
 * @param learnerId - The ID of the authenticated learner
 * @param courseId  - The ID of the course
 * @returns The Certificate record (with transaction if paid), or null
 */
export async function getCertificate(learnerId: string, courseId: string) {
  const certificate = await prisma.certificate.findUnique({
    where: { learnerId_courseId: { learnerId, courseId } },
    include: {
      transaction: true,
      course: { select: { id: true, title: true, category: true, certificatePrice: true } },
      learner: { select: { id: true, displayName: true, email: true } },
    },
  });

  return certificate;
}
