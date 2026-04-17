/**
 * Flutterwave Payment Service Tests
 * =================================
 * Focused unit tests for certificate payment flows after Stripe removal.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockPrisma,
  txMocks,
} = vi.hoisted(() => {
  const txMocks = {
    certificateUpsert: vi.fn(async () => ({ id: 'cert-1' })),
    transactionUpsert: vi.fn(async () => ({ id: 'tx-1' })),
    discountUpdate: vi.fn(async () => ({ id: 'discount-1' })),
    transactionUpdate: vi.fn(async () => ({ id: 'tx-1', status: 'REFUNDED' })),
    certificateUpdate: vi.fn(async () => ({ id: 'cert-1', verified: false, transaction: { id: 'tx-1' } })),
  };

  const mockPrisma = {
    course: {
      findUnique: vi.fn(async (): Promise<any> => ({
        id: 'course-1',
        title: 'Advanced TypeScript',
        certificatePrice: 25,
      })),
    },
    enrollment: {
      findUnique: vi.fn(async (): Promise<any> => ({
        id: 'enroll-1',
        learnerId: 'learner-1',
        courseId: 'course-1',
        completedAt: new Date(),
      })),
    },
    user: {
      findUnique: vi.fn(async (): Promise<any> => ({ displayName: 'Ada Learner' })),
    },
    certificate: {
      findUnique: vi.fn(async (): Promise<any> => null),
    },
    transaction: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(async (callback: (tx: any) => Promise<unknown>) => {
      const tx = {
        certificate: {
          upsert: txMocks.certificateUpsert,
          update: txMocks.certificateUpdate,
        },
        transaction: {
          upsert: txMocks.transactionUpsert,
          update: txMocks.transactionUpdate,
        },
        discountCode: {
          update: txMocks.discountUpdate,
        },
      };
      return callback(tx);
    }),
  };

  return { mockPrisma, txMocks };
});

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

vi.mock('../lib/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  purchaseCertificate,
  verifyCertificatePayment,
  handleFlutterwaveWebhook,
  refundCertificate,
  CourseNotCompletedError,
  NoCertificatePriceError,
  CertificateNotFoundError,
} from '../services/payment.service.js';

function mockFetchJson(body: unknown, ok = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok,
      json: async () => body,
    })) as unknown as typeof fetch,
  );
}

describe('Payment Service — Flutterwave', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['FLUTTERWAVE_SECRET_KEY'] = 'flw_test_123';
    process.env['FLUTTERWAVE_WEBHOOK_SECRET_HASH'] = 'hash-123';
    process.env['NEXT_PUBLIC_APP_URL'] = 'http://localhost:3000';

    mockPrisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      title: 'Advanced TypeScript',
      certificatePrice: 25,
    });
    mockPrisma.enrollment.findUnique.mockResolvedValue({
      id: 'enroll-1',
      learnerId: 'learner-1',
      courseId: 'course-1',
      completedAt: new Date(),
    });
    mockPrisma.user.findUnique.mockResolvedValue({ displayName: 'Ada Learner' });
    mockPrisma.certificate.findUnique.mockResolvedValue(null);
  });

  it('creates Flutterwave hosted checkout for completed course', async () => {
    mockFetchJson({ status: 'success', data: { link: 'https://checkout.flutterwave.com/pay/123' } }, true);

    const result = await purchaseCertificate('learner-1', 'course-1', 'ada@example.com', {
      finalPrice: 20,
      discountCode: 'SAVE20',
    });

    expect(result.sessionUrl).toContain('flutterwave.com');

    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(String(requestInit.body)) as Record<string, unknown>;

    expect(payload['payment_options']).toBe('card,banktransfer,ussd,mobilemoney');
    expect(payload['currency']).toBe('USD');
    expect(payload['meta']).toMatchObject({
      learnerId: 'learner-1',
      courseId: 'course-1',
      enrollmentId: 'enroll-1',
      discountCode: 'SAVE20',
    });
  });

  it('throws when certificate price is missing', async () => {
    mockPrisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      title: 'Advanced TypeScript',
      certificatePrice: null,
    });

    await expect(
      purchaseCertificate('learner-1', 'course-1', 'ada@example.com'),
    ).rejects.toBeInstanceOf(NoCertificatePriceError);
  });

  it('throws when learner has not completed course', async () => {
    mockPrisma.enrollment.findUnique.mockResolvedValue({
      id: 'enroll-1',
      learnerId: 'learner-1',
      courseId: 'course-1',
      completedAt: null,
    });

    mockFetchJson({ status: 'success', data: { link: 'https://checkout.flutterwave.com/pay/123' } }, true);

    await expect(
      purchaseCertificate('learner-1', 'course-1', 'ada@example.com'),
    ).rejects.toBeInstanceOf(CourseNotCompletedError);
  });

  it('verifies tx_ref and finalizes certificate transaction', async () => {
    mockFetchJson(
      {
        status: 'success',
        data: {
          status: 'successful',
          id: 9001,
          amount: 25,
          currency: 'usd',
          meta: {
            learnerId: 'learner-1',
            courseId: 'course-1',
            enrollmentId: 'enroll-1',
            discountCode: 'SAVE20',
          },
        },
      },
      true,
    );

    await verifyCertificatePayment('learner-1', 'course-1', 'tx_ref_123');

    expect(txMocks.certificateUpsert).toHaveBeenCalledTimes(1);
    expect(txMocks.transactionUpsert).toHaveBeenCalledTimes(1);
    expect(txMocks.discountUpdate).toHaveBeenCalledTimes(1);
  });

  it('validates webhook hash before processing event', async () => {
    await expect(
      handleFlutterwaveWebhook({ event: 'charge.completed', data: { status: 'successful' } }, 'bad-hash'),
    ).rejects.toThrow('Webhook signature verification failed');
  });

  it('applies successful webhook payload to certificate records', async () => {
    const result = await handleFlutterwaveWebhook(
      {
        event: 'charge.completed',
        data: {
          status: 'successful',
          id: 12345,
          amount: 25,
          currency: 'USD',
          meta: {
            learnerId: 'learner-1',
            courseId: 'course-1',
            enrollmentId: 'enroll-1',
          },
        },
      },
      'hash-123',
    );

    expect(result).toEqual({ received: true, eventType: 'charge.completed' });
    expect(txMocks.certificateUpsert).toHaveBeenCalledTimes(1);
    expect(txMocks.transactionUpsert).toHaveBeenCalledTimes(1);
  });

  it('refunds locally and revokes verification state', async () => {
    mockPrisma.certificate.findUnique.mockResolvedValue({
      id: 'cert-1',
      learnerId: 'learner-1',
      transaction: {
        id: 'tx-1',
        providerTxId: 'flw_tx_1',
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      },
    });

    const updated = await refundCertificate('cert-1', 'learner-1');

    expect(txMocks.transactionUpdate).toHaveBeenCalledTimes(1);
    expect(txMocks.certificateUpdate).toHaveBeenCalledTimes(1);
    expect(updated).toMatchObject({ verified: false });
  });

  it('throws CertificateNotFoundError on refund ownership mismatch', async () => {
    mockPrisma.certificate.findUnique.mockResolvedValue({
      id: 'cert-1',
      learnerId: 'someone-else',
      transaction: {
        id: 'tx-1',
        providerTxId: 'flw_tx_1',
        createdAt: new Date(),
      },
    });

    await expect(refundCertificate('cert-1', 'learner-1')).rejects.toBeInstanceOf(CertificateNotFoundError);
  });
});
