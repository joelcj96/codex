import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
  courseExam: {
    findUnique: vi.fn(),
  },
  enrollment: {
    findUnique: vi.fn(),
  },
  lesson: {
    count: vi.fn(),
  },
  lessonProgress: {
    count: vi.fn(),
  },
  examAttempt: {
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
  },
  certificate: {
    upsert: vi.fn(),
  },
}));

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

vi.mock('../middleware/authenticate.js', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.user = { sub: 'learner-1', role: 'LEARNER' };
    next();
  },
}));

vi.mock('../lib/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import quizRouter from '../routes/quiz.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/quiz', quizRouter);
  return app;
}

describe('quiz exam access gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockPrisma.courseExam.findUnique.mockImplementation(async ({ include }: { include?: unknown }) => {
      if (include) {
        return {
          id: 'exam-1',
          title: 'NDIS Support Worker Foundations Final Exam',
          passMark: 80,
          questions: [
            {
              id: 'question-1',
              question: 'Which skill is directly taught in NDIS Support Worker Foundations?',
              options: ['participant rights and choice', 'JavaScript syntax', 'React hooks', 'CSS Grid'],
              order: 1,
              topic: 'Course Skills',
            },
          ],
        };
      }

      return {
        id: 'exam-1',
        passMark: 80,
      };
    });

    mockPrisma.enrollment.findUnique.mockResolvedValue({ id: 'enrollment-1' });
    mockPrisma.lesson.count.mockResolvedValue(2);
    mockPrisma.lessonProgress.count.mockResolvedValue(1);
    mockPrisma.examAttempt.findMany.mockResolvedValue([]);
    mockPrisma.examAttempt.count.mockResolvedValue(0);
  });

  it('reports the exam as locked until all lessons are complete', async () => {
    const response = await request(createApp()).get('/quiz/course/course-1/exam/status');

    expect(response.status).toBe(200);
    expect(response.body.data.eligible).toBe(false);
    expect(response.body.data.completedLessons).toBe(1);
    expect(response.body.data.remainingLessons).toBe(1);
    expect(response.body.data.lockedReason).toContain('Complete 1 more lesson');
  });

  it('blocks starting the final exam before the course is complete', async () => {
    const response = await request(createApp()).get('/quiz/course/course-1/exam');

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('Exam locked');
    expect(response.body.message).toContain('Complete 1 more lesson');
  });

  it('allows the final exam once all lessons are complete', async () => {
    mockPrisma.lessonProgress.count.mockResolvedValue(2);

    const response = await request(createApp()).get('/quiz/course/course-1/exam');

    expect(response.status).toBe(200);
    expect(response.body.data.examId).toBe('exam-1');
    expect(response.body.data.total).toBe(1);
  });
});