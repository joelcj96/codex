import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const BASE = 'http://localhost:4000/api/v1';

async function req(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json };
}

(async () => {
  console.log('\n=== Course Creation Flow Test ===\n');

  // 1. Create an instructor user
  const email = `instructor-test-${Date.now()}@example.com`;
  const password = 'TestInstructor123!';
  const hash = await bcrypt.hash(password, 12);

  const instructor = await prisma.user.upsert({
    where: { email },
    update: { passwordHash: hash, role: 'INSTRUCTOR' },
    create: { email, passwordHash: hash, displayName: 'Test Instructor', role: 'INSTRUCTOR' },
    select: { id: true, email: true, role: true },
  });
  console.log('✓ Instructor created:', instructor.id);

  // 2. Login
  const login = await req('POST', '/auth/login', { email, password });
  if (login.status !== 200) {
    console.error('✗ Login failed:', login.status, JSON.stringify(login.body));
    process.exit(1);
  }
  const token = login.body?.data?.accessToken as string;
  console.log('✓ Login OK, role:', login.body?.data?.user?.role);

  // 3. Create course (Step 1 of wizard)
  const createCourse = await req('POST', '/courses', {
    title: 'Test Course: React Fundamentals',
    description: 'A comprehensive course covering React from the ground up.',
    category: 'Web Development',
    difficulty: 'BEGINNER',
    certificatePrice: 29,
    language: 'en',
    tags: ['react', 'typescript', 'frontend'],
  }, token);
  console.log(`\n[POST /courses] → ${createCourse.status}`);
  if (createCourse.status !== 201) {
    console.error('✗ Course creation failed:', JSON.stringify(createCourse.body, null, 2));
    process.exit(1);
  }
  const courseId = createCourse.body?.data?.course?.id as string;
  console.log('✓ Course created:', courseId);

  // 4. Add a TEXT lesson (Step 2 of wizard)
  const addLessonText = await req('POST', `/courses/${courseId}/lessons`, {
    title: 'Introduction to React',
    contentType: 'TEXT',
    textContent: '# React Intro\n\nReact is a JavaScript library for building user interfaces.',
  }, token);
  console.log(`\n[POST /courses/${courseId}/lessons] TEXT → ${addLessonText.status}`);
  if (addLessonText.status !== 201) {
    console.error('✗ Add lesson failed:', JSON.stringify(addLessonText.body, null, 2));
  } else {
    const lessonId = addLessonText.body?.data?.lesson?.id;
    console.log('✓ Text lesson created:', lessonId);
  }

  // 5. Add a second lesson
  const addLesson2 = await req('POST', `/courses/${courseId}/lessons`, {
    title: 'Components and Props',
    contentType: 'TEXT',
    textContent: '# Components\n\nComponents are the building blocks of React applications.',
  }, token);
  console.log(`[POST /courses/${courseId}/lessons] TEXT #2 → ${addLesson2.status}`);
  if (addLesson2.status !== 201) {
    console.error('✗ Add lesson 2 failed:', JSON.stringify(addLesson2.body, null, 2));
  } else {
    console.log('✓ Text lesson 2 created:', addLesson2.body?.data?.lesson?.id);
  }

  // 6. Get course to check lessons
  const getCourse = await req('GET', `/courses/${courseId}`, undefined, token);
  console.log(`\n[GET /courses/${courseId}] → ${getCourse.status}`);
  const lessons = getCourse.body?.data?.course?.lessons ?? getCourse.body?.data?.lessons ?? [];
  console.log(`✓ Course has ${lessons.length} lesson(s)`);

  // 7. Reorder lessons (Step 3 of wizard)
  if (lessons.length >= 2) {
    const reorder = await req('PUT', `/courses/${courseId}/lessons/reorder`, {
      lessons: lessons.map((l: any, i: number) => ({ lessonId: l.id, order: lessons.length - i })),
    }, token);
    console.log(`\n[PUT /courses/${courseId}/lessons/reorder] → ${reorder.status}`);
    if (reorder.status !== 200) {
      console.error('✗ Reorder failed:', JSON.stringify(reorder.body, null, 2));
    } else {
      console.log('✓ Lessons reordered');
    }
  }

  // 8. Publish course (Step 4 of wizard)
  const publish = await req('POST', `/courses/${courseId}/publish`, {}, token);
  console.log(`\n[POST /courses/${courseId}/publish] → ${publish.status}`);
  if (publish.status !== 200) {
    console.error('✗ Publish failed:', JSON.stringify(publish.body, null, 2));
  } else {
    console.log('✓ Course published!');
    console.log('  published:', publish.body?.data?.course?.published);
  }

  // 9. Search for the course (public)
  const search = await req('GET', '/courses?q=React+Fundamentals');
  console.log(`\n[GET /courses?q=React+Fundamentals] → ${search.status}`);
  const found = (search.body?.data?.courses ?? []).find((c: any) => c.id === courseId);
  if (found) {
    console.log('✓ Course appears in search results:', found.title);
  } else {
    console.log('⚠ Course not yet in search results (may need full-text index refresh)');
    console.log('  Total results:', search.body?.data?.total);
  }

  // 10. Enroll as a different user (learner)
  const learnerEmail = `learner-test-${Date.now()}@example.com`;
  const learnerReg = await req('POST', '/auth/register', {
    email: learnerEmail, password: 'TestLearner123!', displayName: 'Test Learner', role: 'LEARNER'
  });
  const learnerToken = learnerReg.body?.data?.accessToken as string;
  console.log(`\n[POST /auth/register learner] → ${learnerReg.status}`);

  const enroll = await req('POST', `/enrollments/${courseId}`, {}, learnerToken);
  console.log(`[POST /enrollments/${courseId}] → ${enroll.status}`);
  if (enroll.status === 201 || enroll.status === 200) {
    console.log('✓ Learner enrolled');
  } else {
    console.error('✗ Enrollment failed:', JSON.stringify(enroll.body, null, 2));
  }

  console.log('\n=== Test Complete ===\n');
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error('FATAL:', e.message);
  await prisma.$disconnect();
  process.exit(1);
});
