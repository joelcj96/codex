/**
 * Quiz & Exam Router
 * ==================
 * Practice quizzes per lesson + final course exams.
 *
 *   GET  /api/v1/quiz/lesson/:lessonId          — get quiz questions for a lesson
 *   POST /api/v1/quiz/lesson/:lessonId/submit   — submit answers, get feedback
 *   GET  /api/v1/quiz/course/:courseId/exam     — get final exam
 *   POST /api/v1/quiz/course/:courseId/exam/submit — submit exam, get result
 *   GET  /api/v1/quiz/course/:courseId/exam/status — check cooldown / attempts
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

const quizRouter = Router();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildFeedback(
  questions: Array<{ id: string; correctIndex: number; explanation: string; topic: string }>,
  answers: number[],
) {
  const topicMap = new Map<string, { wrong: number; explanations: string[] }>();

  const detailed = questions.map((q, i) => {
    const selected = answers[i] ?? -1;
    const correct = selected === q.correctIndex;
    if (!correct) {
      const entry = topicMap.get(q.topic) ?? { wrong: 0, explanations: [] };
      entry.wrong++;
      entry.explanations.push(q.explanation);
      topicMap.set(q.topic, entry);
    }
    return { questionId: q.id, selectedIndex: selected, isCorrect: correct, explanation: q.explanation };
  });

  const focusAreas = Array.from(topicMap.entries()).map(([topic, data]) => ({
    topic,
    wrongCount: data.wrong,
    message: `You got ${data.wrong} question${data.wrong > 1 ? 's' : ''} wrong on "${topic}". Focus on: ${data.explanations.join(' | ')}`,
  }));

  const score = Math.round((detailed.filter(d => d.isCorrect).length / questions.length) * 100);
  return { detailed, focusAreas, score };
}

// ---------------------------------------------------------------------------
// GET /quiz/lesson/:lessonId — get practice quiz questions
// ---------------------------------------------------------------------------
quizRouter.get(
  '/lesson/:lessonId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { lessonId } = req.params as { lessonId: string };
      const questions = await prisma.quizQuestion.findMany({
        where: { lessonId },
        orderBy: { order: 'asc' },
        select: { id: true, question: true, options: true, order: true, topic: true },
      });
      res.status(200).json({ data: { questions, total: questions.length } });
    } catch (err) { next(err); }
  },
);

// ---------------------------------------------------------------------------
// POST /quiz/lesson/:lessonId/submit — submit practice quiz answers
// ---------------------------------------------------------------------------
quizRouter.post(
  '/lesson/:lessonId/submit',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { lessonId } = req.params as { lessonId: string };
      const learnerId = req.user!.sub;
      const answers: number[] = req.body.answers ?? [];

      const questions = await prisma.quizQuestion.findMany({
        where: { lessonId },
        orderBy: { order: 'asc' },
        select: { id: true, correctIndex: true, explanation: true, topic: true },
      });

      if (questions.length === 0) {
        res.status(404).json({ error: 'No quiz questions found for this lesson' });
        return;
      }

      const { detailed, focusAreas, score } = buildFeedback(questions, answers);

      // Save attempts
      await prisma.quizAttempt.createMany({
        data: detailed.map(d => ({
          learnerId,
          questionId: d.questionId,
          selectedIndex: d.selectedIndex,
          isCorrect: d.isCorrect,
        })),
      });

      const passed = score >= 60;

      logger.info('Quiz submitted', { learnerId, lessonId, score, passed });

      res.status(200).json({
        data: {
          score,
          passed,
          total: questions.length,
          correct: detailed.filter(d => d.isCorrect).length,
          detailed,
          focusAreas,
          message: passed
            ? `Great job! You scored ${score}%. Keep going!`
            : `You scored ${score}%. Review the focus areas below and try again.`,
        },
      });
    } catch (err) { next(err); }
  },
);

// ---------------------------------------------------------------------------
// GET /quiz/course/:courseId/exam — get final exam questions
// ---------------------------------------------------------------------------
quizRouter.get(
  '/course/:courseId/exam',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { courseId } = req.params as { courseId: string };
      const learnerId = req.user!.sub;

      // Check cooldown — 24h after a failed attempt
      const lastFail = await prisma.examAttempt.findFirst({
        where: { learnerId, exam: { courseId }, passed: false },
        orderBy: { createdAt: 'desc' },
      });

      if (lastFail) {
        const cooldownEnd = new Date(lastFail.createdAt.getTime() + 24 * 60 * 60 * 1000);
        if (new Date() < cooldownEnd) {
          const minutesLeft = Math.ceil((cooldownEnd.getTime() - Date.now()) / 60000);
          res.status(429).json({
            error: 'Cooldown active',
            minutesLeft,
            message: `You can retake the exam in ${minutesLeft} minutes.`,
          });
          return;
        }
      }

      const exam = await prisma.courseExam.findUnique({
        where: { courseId },
        include: {
          questions: {
            orderBy: { order: 'asc' },
            select: { id: true, question: true, options: true, order: true, topic: true },
          },
        },
      });

      if (!exam) {
        res.status(404).json({ error: 'No final exam found for this course' });
        return;
      }

      const questions = exam.questions.slice(0, 20);

      // Count attempts
      const attemptCount = await prisma.examAttempt.count({
        where: { learnerId, examId: exam.id },
      });

      res.status(200).json({
        data: {
          examId: exam.id,
          title: exam.title,
          passMark: exam.passMark,
          questions,
          total: questions.length,
          attemptNumber: attemptCount + 1,
        },
      });
    } catch (err) { next(err); }
  },
);

// ---------------------------------------------------------------------------
// POST /quiz/course/:courseId/exam/submit — submit final exam
// ---------------------------------------------------------------------------
quizRouter.post(
  '/course/:courseId/exam/submit',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { courseId } = req.params as { courseId: string };
      const learnerId = req.user!.sub;
      const answers: number[] = req.body.answers ?? [];

      const exam = await prisma.courseExam.findUnique({
        where: { courseId },
        include: {
          questions: {
            orderBy: { order: 'asc' },
            select: { id: true, correctIndex: true, explanation: true, topic: true },
          },
        },
      });

      if (!exam) {
        res.status(404).json({ error: 'No final exam found for this course' });
        return;
      }

      const questions = exam.questions.slice(0, 20);
      const { detailed, focusAreas, score } = buildFeedback(questions, answers);
      const passed = score >= exam.passMark;

      // Count previous attempts
      const prevAttempts = await prisma.examAttempt.count({
        where: { learnerId, examId: exam.id },
      });

      const attempt = await prisma.examAttempt.create({
        data: {
          learnerId,
          examId: exam.id,
          score,
          passed,
          answers: detailed as any,
          feedback: focusAreas as any,
          attemptNum: prevAttempts + 1,
        },
      });

      // If passed, auto-issue certificate (if not already issued)
      if (passed) {
        const enrollment = await prisma.enrollment.findUnique({
          where: { learnerId_courseId: { learnerId, courseId } },
        });
        if (enrollment) {
          await prisma.certificate.upsert({
            where: { learnerId_courseId: { learnerId, courseId } },
            create: { learnerId, courseId, enrollmentId: enrollment.id, verified: false },
            update: {},
          });
        }
      }

      logger.info('Exam submitted', { learnerId, courseId, score, passed, attempt: attempt.attemptNum });

      res.status(200).json({
        data: {
          score,
          passed,
          passMark: exam.passMark,
          total: questions.length,
          correct: detailed.filter(d => d.isCorrect).length,
          attemptNum: attempt.attemptNum,
          detailed,
          focusAreas,
          message: passed
            ? `Congratulations! You passed with ${score}%. Your completion certificate is ready — visit My Certificates to view it.`
            : `You scored ${score}% — you need ${exam.passMark}% to pass. Review the focus areas and try again in 24 hours.`,
          cooldownHours: passed ? 0 : 24,
        },
      });
    } catch (err) { next(err); }
  },
);

// ---------------------------------------------------------------------------
// GET /quiz/course/:courseId/exam/status — check exam status
// ---------------------------------------------------------------------------
quizRouter.get(
  '/course/:courseId/exam/status',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { courseId } = req.params as { courseId: string };
      const learnerId = req.user!.sub;

      const exam = await prisma.courseExam.findUnique({ where: { courseId }, select: { id: true, passMark: true } });
      if (!exam) { res.status(200).json({ data: { hasExam: false } }); return; }

      const attempts = await prisma.examAttempt.findMany({
        where: { learnerId, examId: exam.id },
        orderBy: { createdAt: 'desc' },
      });

      const passed = attempts.some(a => a.passed);
      const lastAttempt = attempts[0];
      let cooldownMinutes = 0;

      if (lastAttempt && !lastAttempt.passed) {
        const cooldownEnd = new Date(lastAttempt.createdAt.getTime() + 24 * 60 * 60 * 1000);
        if (new Date() < cooldownEnd) {
          cooldownMinutes = Math.ceil((cooldownEnd.getTime() - Date.now()) / 60000);
        }
      }

      res.status(200).json({
        data: {
          hasExam: true,
          passed,
          totalAttempts: attempts.length,
          bestScore: attempts.length > 0 ? Math.max(...attempts.map(a => a.score)) : null,
          cooldownMinutes,
          canRetake: !passed && cooldownMinutes === 0,
          passMark: exam.passMark,
        },
      });
    } catch (err) { next(err); }
  },
);

export default quizRouter;
