/**
 * Flutterwave Bundle Payment Tests
 * ===============================
 * Unit tests for bundle purchase + verification flow.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockPrisma,
  enrollmentCreateManyMock,
} = vi.hoisted(() => {
  const enrollmentCreateManyMock = vi.fn(async () => ({ count: 2 }));

  const mockPrisma = {
    bundle: {
      findUnique: vi.fn(async (): Promise<any> => ({
        id: 'bundle-1',
        name: 'Fullstack Pack',
        description: 'Frontend + Backend',
        price: 39.99,
        isActive: true,
        courseIds: ['course-1', 'course-2'],
      })),
    },
    course: {
      findMany: vi.fn(async (): Promise<any> => ([
        { id: 'course-1' },
        { id: 'course-2' },
      ])),
    },
    enrollment: {
      createMany: enrollmentCreateManyMock,
    },
  };

  return { mockPrisma, enrollmentCreateManyMock };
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
  purchaseBundle,
  verifyBundlePayment,
  BundleNotFoundError,
} from '../services/bundle.service.js';

function mockFetchJson(body: unknown, ok = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok,
      json: async () => body,
    })) as unknown as typeof fetch,
  );
}

describe('Bundle Service — Flutterwave', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['FLUTTERWAVE_SECRET_KEY'] = 'flw_test_123';
    process.env['NEXT_PUBLIC_APP_URL'] = 'http://localhost:3000';

    mockPrisma.bundle.findUnique.mockResolvedValue({
      id: 'bundle-1',
      name: 'Fullstack Pack',
      description: 'Frontend + Backend',
      price: 39.99,
      isActive: true,
      courseIds: ['course-1', 'course-2'],
    });

    mockPrisma.course.findMany.mockResolvedValue([{ id: 'course-1' }, { id: 'course-2' }]);
    enrollmentCreateManyMock.mockResolvedValue({ count: 2 });
  });

  it('creates hosted Flutterwave checkout for bundle purchase', async () => {
    mockFetchJson({ status: 'success', data: { link: 'https://checkout.flutterwave.com/pay/bundle' } }, true);

    const result = await purchaseBundle('learner-1', 'bundle-1', 'ada@example.com');

    expect(result.sessionUrl).toContain('flutterwave.com');

    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(String(requestInit.body)) as Record<string, any>;

    expect(payload['currency']).toBe('USD');
    expect(payload['payment_options']).toBe('card,banktransfer,ussd,mobilemoney');
    expect(payload['meta']).toMatchObject({
      learnerId: 'learner-1',
      bundleId: 'bundle-1',
      type: 'bundle',
    });
  });

  it('throws BundleNotFoundError for inactive or missing bundle', async () => {
    mockPrisma.bundle.findUnique.mockResolvedValue(null);
    await expect(purchaseBundle('learner-1', 'missing', 'ada@example.com')).rejects.toBeInstanceOf(BundleNotFoundError);

    mockPrisma.bundle.findUnique.mockResolvedValue({
      id: 'bundle-1',
      name: 'Fullstack Pack',
      description: 'Frontend + Backend',
      price: 39.99,
      isActive: false,
      courseIds: ['course-1', 'course-2'],
    });
    await expect(purchaseBundle('learner-1', 'bundle-1', 'ada@example.com')).rejects.toBeInstanceOf(BundleNotFoundError);
  });

  it('verifies payment and enrolls learner in bundle courses', async () => {
    mockFetchJson(
      {
        status: 'success',
        data: {
          status: 'successful',
          meta: {
            learnerId: 'learner-1',
            bundleId: 'bundle-1',
            type: 'bundle',
          },
        },
      },
      true,
    );

    await verifyBundlePayment('learner-1', 'bundle-1', 'tx_bundle_1');

    expect(mockPrisma.course.findMany).toHaveBeenCalledTimes(1);
    expect(enrollmentCreateManyMock).toHaveBeenCalledWith({
      data: [
        { learnerId: 'learner-1', courseId: 'course-1' },
        { learnerId: 'learner-1', courseId: 'course-2' },
      ],
      skipDuplicates: true,
    });
  });

  it('rejects payment verification for mismatched metadata', async () => {
    mockFetchJson(
      {
        status: 'success',
        data: {
          status: 'successful',
          meta: {
            learnerId: 'another-user',
            bundleId: 'bundle-1',
            type: 'bundle',
          },
        },
      },
      true,
    );

    await expect(verifyBundlePayment('learner-1', 'bundle-1', 'tx_bundle_1')).rejects.toThrow(
      'Verified payment does not belong to this learner or bundle',
    );
  });
});
