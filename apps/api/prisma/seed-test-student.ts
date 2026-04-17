/**
 * Test Student Seed
 * =================
 * Creates a fake student account, enrolls them in the first available course,
 * marks all lessons complete, submits a practice quiz, and sets up the exam
 * so the admin can grant a free certificate.
 *
 * Run: npx tsx prisma/seed-test-student.ts
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

async function main() {
  console.log('🎓 Creating test student...');

  // 1. Create (or find) the test student
  const passwordHash = await bcrypt.hash('Student1234!', 10);
  const student = await prisma.user.upsert({
    where: { email: 'student@test.com' },
    update: {},
    create: {
      email: 'student@test.com',
      displayName: 'Sam Student',
      passwordHash,
      role: 'LEARNER',
      bio: 'Eager learner testing the platform.',
      avatarUrl: 'https://api.dicebear.com/8.x/avataaars/svg?seed=samstudent',
    },
  });
  console.log(`✅ Student: ${student.email} (id: ${student.id})`);

  // Ensure XP record exists
  await prisma.xPRecord.upsert({
    where: { userId: student.id },
    update: {},
    create: { userId: student.id, total: 0, level: 1 },
  });

  // 2. Find the first published course that has lessons
  const course = await prisma.course.findFirst({
    where: { published: true },
    include: { lessons: { orderBy: { order: 'asc' }, take: 5 } },
    orderBy: { createdAt: 'asc' },
  });

  if (!course) {
    console.error('❌ No published courses found. Run seed-courses.ts first.');
    process.exit(1);
  }
  console.log(`📚 Course: "${course.title}" (${course.lessons.length} lessons)`);

  // 3. Enroll the student
  const enrollment = await prisma.enrollment.upsert({
    where: { learnerId_courseId: { learnerId: student.id, courseId: course.id } },
    update: {},
    create: {
      learnerId: student.id,
      courseId: course.id,
    },
  });
  console.log(`✅ Enrolled in course`);

  // 4. Mark all lessons as complete
  for (const lesson of course.lessons) {
    await prisma.lessonProgress.upsert({
      where: { learnerId_lessonId: { learnerId: student.id, lessonId: lesson.id } },
      update: { completedAt: new Date(), playbackPosition: 0 },
      create: {
        learnerId: student.id,
        lessonId: lesson.id,
        completedAt: new Date(),
        playbackPosition: 0,
      },
    });
  }
  console.log(`✅ Marked ${course.lessons.length} lessons complete`);

  // 5. Submit a practice quiz attempt (if quiz questions exist)
  const quizQuestions = await prisma.quizQuestion.findMany({
    where: { lessonId: course.lessons[0]?.id },
    take: 5,
  });

  if (quizQuestions.length > 0) {
    // Answer all correctly (use correctIndex)
    await prisma.quizAttempt.createMany({
      data: quizQuestions.map(q => ({
        learnerId: student.id,
        questionId: q.id,
        selectedIndex: q.correctIndex,
        isCorrect: true,
      })),
      skipDuplicates: true,
    });
    console.log(`✅ Submitted practice quiz (${quizQuestions.length} questions, all correct)`);
  } else {
    console.log(`⚠️  No quiz questions found for first lesson — skipping quiz`);
  }

  // 6. Submit a final exam attempt (if exam exists)
  const exam = await prisma.courseExam.findUnique({
    where: { courseId: course.id },
    include: { questions: { orderBy: { order: 'asc' } } },
  });

  if (exam && exam.questions.length > 0) {
    // Answer 8/10 correctly (80% — above 70% pass mark)
    const answers = exam.questions.map((q, i) =>
      i < 8 ? q.correctIndex : (q.correctIndex + 1) % (q.options as string[]).length
    );

    const correct = answers.filter((a, i) => a === exam.questions[i]!.correctIndex).length;
    const score = Math.round((correct / exam.questions.length) * 100);
    const passed = score >= exam.passMark;

    const prevAttempts = await prisma.examAttempt.count({
      where: { learnerId: student.id, examId: exam.id },
    });

    await prisma.examAttempt.create({
      data: {
        learnerId: student.id,
        examId: exam.id,
        score,
        passed,
        answers: answers as any,
        feedback: [] as any,
        attemptNum: prevAttempts + 1,
      },
    });
    console.log(`✅ Submitted final exam: score=${score}%, passed=${passed}`);
  } else {
    console.log(`⚠️  No final exam found for this course — skipping exam`);
  }

  // 7. Award some XP
  await prisma.xPRecord.update({
    where: { userId: student.id },
    data: { total: { increment: 350 } },
  });
  console.log(`✅ Awarded 350 XP`);

  console.log('\n🎉 Test student setup complete!');
  console.log('─────────────────────────────────────────');
  console.log(`  Email:    student@test.com`);
  console.log(`  Password: Student1234!`);
  console.log(`  Course:   "${course.title}"`);
  console.log(`  Course ID: ${course.id}`);
  console.log(`  Student ID: ${student.id}`);
  console.log('─────────────────────────────────────────');
  console.log('\n📋 To grant a free certificate as admin:');
  console.log(`  POST /api/v1/admin/certificates/${student.id}/${course.id}/grant-free`);
  console.log('  (Use admin token: joel@gmail.com / joelantita1996)\n');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
