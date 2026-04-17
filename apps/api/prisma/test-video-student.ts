/**
 * Video Course Test — DB + API
 * Run: npx tsx prisma/test-video-student.ts
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient({ log: ['warn', 'error'] });
const API = 'http://localhost:4000/api/v1';

async function apiFetch(path: string, opts: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${API}${path}`, { ...opts, signal: controller.signal });
    clearTimeout(timeout);
    return res;
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}

async function main() {
  console.log('\n🧪 VIDEO COURSE TEST\n' + '─'.repeat(50));

  // 1. Create test student
  const passwordHash = await bcrypt.hash('Student1234!', 10);
  const student = await prisma.user.upsert({
    where: { email: 'videostudent@test.com' },
    update: {},
    create: {
      email: 'videostudent@test.com',
      displayName: 'Video Tester',
      passwordHash,
      role: 'LEARNER',
      avatarUrl: 'https://api.dicebear.com/8.x/avataaars/svg?seed=videotester',
    },
  });
  await prisma.xPRecord.upsert({
    where: { userId: student.id },
    update: {},
    create: { userId: student.id, total: 0, level: 1 },
  });
  console.log(`✅ Student: ${student.email}`);

  // 2. Find video course
  const course = await prisma.course.findFirst({
    where: { published: true, lessons: { some: { contentUrl: { not: null } } } },
    include: { lessons: { orderBy: { order: 'asc' } } },
  });
  if (!course) { console.error('❌ No video courses found'); process.exit(1); }
  console.log(`✅ Course: "${course.title}" (${course.lessons.length} lessons)`);

  // 3. Check video URLs in DB
  console.log('\n📹 Video URLs in DB:');
  for (const lesson of course.lessons) {
    const videoId = lesson.contentUrl?.match(/embed\/([^?&]+)/)?.[1];
    console.log(`  ${videoId ? '✅' : '❌'} "${lesson.title}" → ${videoId ? `https://youtu.be/${videoId}` : 'NO URL'}`);
  }

  // 4. Login via API
  console.log('\n🔐 API Login...');
  let token = '';
  try {
    const res = await apiFetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'videostudent@test.com', password: 'Student1234!' }),
    });
    const data = await res.json() as any;
    token = data?.data?.accessToken ?? '';
    console.log(token ? `  ✅ Token: ${token.slice(0, 40)}...` : `  ❌ No token: ${JSON.stringify(data)}`);
  } catch (err) {
    console.log(`  ❌ Login error: ${err}`);
  }

  if (!token) { console.log('\n❌ Cannot continue without token'); process.exit(1); }
  const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 5. Enroll
  console.log('\n📚 Enrolling...');
  try {
    const res = await apiFetch(`/courses/${course.id}/enroll`, { method: 'POST', headers });
    const data = await res.json() as any;
    console.log(`  ${res.ok || res.status === 409 ? '✅' : '❌'} Status ${res.status}: ${data?.message ?? data?.error ?? 'ok'}`);
  } catch (err) { console.log(`  ❌ ${err}`); }

  // 6. Open each lesson
  console.log('\n▶️  Opening lessons:');
  for (const lesson of course.lessons) {
    try {
      const res = await apiFetch(`/lessons/${lesson.id}`, { headers });
      const data = await res.json() as any;
      const l = data?.data?.lesson;
      const hasUrl = !!l?.contentUrl;
      console.log(`  ${res.ok ? '✅' : '❌'} "${l?.title ?? lesson.title}" — contentUrl: ${hasUrl ? l.contentUrl.slice(0, 65) : '❌ MISSING'}`);
    } catch (err) { console.log(`  ❌ "${lesson.title}" — ${err}`); }
  }

  // 7. Mark complete
  console.log('\n✓  Completing lessons:');
  for (const lesson of course.lessons) {
    try {
      const res = await apiFetch(`/lessons/${lesson.id}/complete`, { method: 'POST', headers });
      const data = await res.json() as any;
      const pct = data?.data?.completionPercent ?? '?';
      console.log(`  ${res.ok || res.status === 409 ? '✅' : '❌'} "${lesson.title}" — progress: ${pct}%`);
    } catch (err) { console.log(`  ❌ "${lesson.title}" — ${err}`); }
  }

  // 8. Enrollment status
  console.log('\n🔄 Enrollment status:');
  try {
    const res = await apiFetch(`/courses/${course.id}/enrollment-status`, { headers });
    const data = await res.json() as any;
    const d = data?.data;
    console.log(`  enrolled: ${d?.enrolled}, nextLesson: ${d?.nextLessonId ?? 'none'}, progress: ${d?.completionPct ?? '?'}%`);
  } catch (err) { console.log(`  ❌ ${err}`); }

  // 9. Summary
  console.log('\n' + '─'.repeat(50));
  console.log('📊 RESULT — Login with these credentials to test in browser:');
  console.log(`  Email:    videostudent@test.com`);
  console.log(`  Password: Student1234!`);
  console.log(`  Course:   http://localhost:3000/courses/${course.id}`);
  console.log(`  Lesson 1: http://localhost:3000/learn/${course.lessons[0]?.id}`);
  console.log('─'.repeat(50) + '\n');
}

main().catch(console.error).finally(() => prisma.$disconnect());
