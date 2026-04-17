/**
 * Certificates Router
 * ====================
 * Handles verified certificate purchase, refund, and retrieval.
 *
 *   POST /api/v1/certificates/:courseId/purchase
 *     — Initiates a hosted Flutterwave checkout session for a verified certificate.
 *       The learner must have completed the course first (Req 4.2).
 *       Accepts an optional `discountCode` body param (Task 32).
 *
 *   POST /api/v1/certificates/:id/refund
 *     — Validates the 30-day refund window, revokes verification locally,
 *       sets Transaction.status=REFUNDED, sets Certificate.verified=false (Req 4.6).
 *
 *   GET /api/v1/certificates/:courseId
 *     — Returns the authenticated learner's certificate for a course.
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 *
 * Error mapping:
 *   CourseNotFoundError      → 404 Not Found
 *   CourseNotCompletedError  → 403 Forbidden (must complete course first)
 *   NoCertificatePriceError  → 422 Unprocessable Entity
 *   CertificateNotFoundError → 404 Not Found
 *   NoTransactionError       → 400 Bad Request
 *   RefundWindowExpiredError → 400 Bad Request
 *   InvalidDiscountCodeError → 400 Bad Request
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import {
  purchaseCertificate,
  refundCertificate,
  getCertificate,
  verifyCertificatePayment,
  CourseNotFoundError,
  CourseNotCompletedError,
  NoCertificatePriceError,
  CertificateNotFoundError,
  NoTransactionError,
  RefundWindowExpiredError,
} from '../services/payment.service.js';
import {
  validateDiscountCode,
  InvalidDiscountCodeError,
} from '../services/bundle.service.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for certificate endpoints.
 * Mounted at `/api/v1/certificates` in routes/index.ts.
 */
const certificatesRouter = Router();

// ---------------------------------------------------------------------------
// POST /api/v1/certificates/:courseId/purchase
// ---------------------------------------------------------------------------

/**
 * Initiate a hosted checkout session for a verified certificate purchase.
 *
 * The learner must have completed the course before purchasing a verified
 * certificate (Req 4.2). Returns a hosted checkout URL.
 *
 * Optionally accepts a `discountCode` in the request body (Task 32).
 * If provided, the discount is validated and applied before creating the
 * hosted checkout session.
 *
 * Request:
 *   POST /api/v1/certificates/:courseId/purchase
 *   Authorization: Bearer <access_token>
 *   Content-Type: application/json
 *   { "discountCode": "SAVE20" }  // optional
 *
 * Response 200:
 *   { data: { sessionUrl: string, sessionId: string } }
 *
 * Response 400:
 *   { error: "Invalid discount code: ..." }
 *
 * Response 403:
 *   { error: "Course not completed" }
 *
 * Response 404:
 *   { error: "Course not found" }
 *
 * Response 422:
 *   { error: "Course does not offer a paid verified certificate" }
 */
certificatesRouter.post(
  '/:courseId/purchase',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authUser = req.user as { sub: string; email: string };
      const learnerId = authUser.sub;
      const learnerEmail = authUser.email;
      const courseParam = req.params['courseId'];
      const courseId = Array.isArray(courseParam) ? courseParam[0] : courseParam;
      // Optional discount code from the request body (Task 32)
      const discountCode = req.body?.discountCode as string | undefined;

      if (!courseId) {
        res.status(422).json({ error: 'courseId is required' });
        return;
      }

      logger.info('Certificate purchase request received', { learnerId, courseId, hasDiscount: !!discountCode });

      // If a discount code was provided, validate it before proceeding
      let finalPrice: number | undefined;

      if (discountCode) {
        // Fetch the course price to calculate the discount
        const course = await prisma.course.findUnique({
          where: { id: courseId },
          select: { certificatePrice: true },
        });

        if (course?.certificatePrice) {
          try {
            // Validate the discount code — throws InvalidDiscountCodeError if invalid
            const discount = await validateDiscountCode(discountCode, Number(course.certificatePrice));
            finalPrice = discount.discountedPrice;
          } catch (discountErr) {
            if (discountErr instanceof InvalidDiscountCodeError) {
              res.status(400).json({ error: discountErr.message });
              return;
            }
            throw discountErr;
          }
        }
      }

      // Initiate hosted checkout (Req 4.2)
      const result = await purchaseCertificate(learnerId, courseId, learnerEmail, {
        ...(typeof finalPrice === 'number' ? { finalPrice } : {}),
        ...(discountCode ? { discountCode } : {}),
      });

      res.status(200).json({ data: result });
    } catch (err) {
      if (err instanceof CourseNotFoundError) {
        res.status(404).json({ error: 'Course not found' });
        return;
      }
      if (err instanceof CourseNotCompletedError) {
        // Learner must complete the course before purchasing a certificate
        res.status(403).json({ error: 'Course must be completed before purchasing a certificate' });
        return;
      }
      if (err instanceof NoCertificatePriceError) {
        // The course does not offer a paid verified certificate
        res.status(422).json({ error: 'Course does not offer a paid verified certificate' });
        return;
      }
      next(err);
    }
  },
);

certificatesRouter.post(
  '/:courseId/verify-payment',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authUser = req.user as { sub: string };
      const learnerId = authUser.sub;
      const courseParam = req.params['courseId'];
      const courseId = Array.isArray(courseParam) ? courseParam[0] : courseParam;
      const txRef = req.body?.txRef as string | undefined;

      if (!courseId) {
        res.status(422).json({ error: 'courseId is required' });
        return;
      }

      if (!txRef) {
        res.status(422).json({ error: 'txRef is required' });
        return;
      }

      await verifyCertificatePayment(learnerId, courseId, txRef);
      const certificate = await getCertificate(learnerId, courseId);

      res.status(200).json({ data: { certificate } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/certificates/:id/refund
// ---------------------------------------------------------------------------

/**
 * Refund a verified certificate purchase.
 *
 * Validates the 30-day refund window and revokes verification locally.
 * sets Transaction.status=REFUNDED and Certificate.verified=false (Req 4.6).
 *
 * Request:
 *   POST /api/v1/certificates/:id/refund
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   { data: { certificate: { id, verified: false, transaction: { status: "REFUNDED" } } } }
 *
 * Response 400:
 *   { error: "Refund window of 30 days has passed" }
 *
 * Response 404:
 *   { error: "Certificate not found" }
 */
certificatesRouter.post(
  '/:id/refund',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authUser = req.user as { sub: string };
      const learnerId = authUser.sub;
      const certificateParam = req.params['id'];
      const certificateId = Array.isArray(certificateParam) ? certificateParam[0] : certificateParam;

      if (!certificateId) {
        res.status(422).json({ error: 'certificateId is required' });
        return;
      }

      logger.info('Certificate refund request received', { learnerId, certificateId });

      // Process the refund — validates window and updates DB (Req 4.6)
      const certificate = await refundCertificate(certificateId, learnerId);

      res.status(200).json({ data: { certificate } });
    } catch (err) {
      if (err instanceof CertificateNotFoundError) {
        res.status(404).json({ error: 'Certificate not found' });
        return;
      }
      if (err instanceof NoTransactionError) {
        res.status(400).json({ error: 'Certificate has no associated payment transaction' });
        return;
      }
      if (err instanceof RefundWindowExpiredError) {
        // 30-day refund window has passed (Req 4.6)
        res.status(400).json({ error: 'Refund window of 30 days has passed' });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/certificates/:courseId
// ---------------------------------------------------------------------------

/**
 * Get the authenticated learner's certificate for a course.
 *
 * Returns the certificate record (with transaction if paid), or 404 if
 * the learner has no certificate for the course.
 *
 * Request:
 *   GET /api/v1/certificates/:courseId
 *   Authorization: Bearer <access_token>
 *
 * Response 200:
 *   { data: { certificate: { id, verified, issuedAt, transaction?, course } } }
 *
 * Response 404:
 *   { error: "Certificate not found" }
 */
certificatesRouter.get(
  '/:courseId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authUser = req.user as { sub: string };
      const learnerId = authUser.sub;
      const courseParam = req.params['courseId'];
      const courseId = Array.isArray(courseParam) ? courseParam[0] : courseParam;

      if (!courseId) {
        res.status(422).json({ error: 'courseId is required' });
        return;
      }

      const certificate = await getCertificate(learnerId, courseId);

      if (!certificate) {
        res.status(404).json({ error: 'Certificate not found' });
        return;
      }

      res.status(200).json({ data: { certificate } });
    } catch (err) {
      next(err);
    }
  },
);

export default certificatesRouter;
