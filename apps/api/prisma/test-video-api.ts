/**
 * Video API Test — no bcrypt, pure API calls
 * Run: npx tsx prisma/test-video-api.ts
 */

const API = 'http://localhost:4000/api/v1';

async function post(path: string, body: object, token?: string) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() as any };
}

async function get(path: string, token?: string) {
  const res = await fetch(`${API}${path}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  return { status: res.status, data: await res.json() as any };
}

async function main() {
  console.log('\n🧪 VIDEO API TEST\n' + '─'.repeat(50));

  // 1. Register test student (or login if exists)
  console.log('1. Registering test student...');
  let token = '';
  const reg = await post('/auth/register', {
    email: 'videostudent@test.com',
    password: 'Student1234!',
    displayName: 'Video Tester',
  });
  if (reg.status === 201) {
    token = reg.data?.data?.accessToken ?? '';
    console.log(`   ✅ Registered. Token: ${token.slice(0, 40)}...`);
  } else if (reg.status === 409 || reg.status === 422) {
    // Already exists — login
    const login = await post('/auth/login', { email: 'videostudent@test.com', password: 'Student1234!' });
    token = login.data?.data?.accessToken ?? '';
    console.log(`   ✅ Logged in. Token: ${token.slice(0, 40)}...`);
  } else {
    console.log(`   ❌ Register failed: ${JSON.stringify(reg.data)}`);
    process.exit(1);
  }

  if (!token) { console.log('❌ No token'); process.exit(1); }

  // 2. Get courses with videos
  console.log('\n2. Fetching video courses...');
  const coursesRes = await get('/courses?hasVideo=true&limit=5');
  const courses: any[] = coursesRes.data?.data?.courses ?? [];
  console.log(`   Found ${courses.length} courses with videos`);
  if (courses.length === 0) { console.log('   ❌ No video courses returned'); process.exit(1); }

  const course = courses[0];
  console.log(`   Using: "${course.title}" (${course.id})`);

  // 3. Get course detail
  console.log('\n3. Getting course detail...');
  const courseDetail = await get(`/courses/${course.id}`);
  const lessons: any[] = courseDetail.data?.data?.course?.lessons ?? [];
  console.log(`   Lessons: ${lessons.length}`);
  lessons.forEach((l: any) => console.log(`   - "${l.title}" | type=${l.contentType} | url=${l.contentUrl ? l.contentUrl.slice(0, 60) : '❌ none'}`));

  // 4. Enroll
  console.log('\n4. Enrolling...');
  const enroll = await post(`/courses/${course.id}/enroll`, {}, token);
  console.log(`   ${enroll.status === 200 || enroll.status === 201 || enroll.status === 409 ? '✅' : '❌'} Status ${enroll.status}`);

  // 5. Open first lesson
  if (lessons.length === 0) { console.log('❌ No lessons'); process.exit(1); }
  const firstLesson = lessons[0];
  console.log(`\n5. Opening lesson "${firstLesson.title}"...`);
  const lessonRes = await get(`/lessons/${firstLesson.id}`, token);
  const lessonData = lessonRes.data?.data?.lesson;
  console.log(`   Status: ${lessonRes.status}`);
  console.log(`   contentType: ${lessonData?.contentType}`);
  console.log(`   contentUrl: ${lessonData?.contentUrl ?? '❌ MISSING'}`);
  console.log(`   progress: ${lessonRes.data?.data?.progress?.status ?? 'none'}`);

  // 6. Mark first lesson complete
  console.log(`\n6. Completing lesson "${firstLesson.title}"...`);
  const complete = await post(`/lessons/${firstLesson.id}/complete`, {}, token);
  console.log(`   Status: ${complete.status}`);
  console.log(`   completionPercent: ${complete.data?.data?.completionPercent ?? '?'}%`);

  // 7. Open second lesson
  if (lessons.length > 1) {
    const secondLesson = lessons[1];
    console.log(`\n7. Opening lesson "${secondLesson.title}"...`);
    const l2 = await get(`/lessons/${secondLesson.id}`, token);
    const l2data = l2.data?.data?.lesson;
    console.log(`   contentUrl: ${l2data?.contentUrl ?? '❌ MISSING'}`);
    const c2 = await post(`/lessons/${secondLesson.id}/complete`, {}, token);
    console.log(`   Completed: ${c2.status} — progress: ${c2.data?.data?.completionPercent ?? '?'}%`);
  }

  // 8. Enrollment status
  console.log('\n8. Enrollment status...');
  const status = await get(`/courses/${course.id}/enrollment-status`, token);
  const s = status.data?.data;
  console.log(`   enrolled: ${s?.enrolled}, nextLesson: ${s?.nextLessonId ?? 'none (all done)'}, progress: ${s?.completionPct ?? '?'}%`);

  // Summary
  console.log('\n' + '─'.repeat(50));
  console.log('✅ TEST COMPLETE');
  console.log(`   Login: videostudent@test.com / Student1234!`);
  console.log(`   Course page: http://localhost:3000/courses/${course.id}`);
  console.log(`   Lesson 1:    http://localhost:3000/learn/${firstLesson.id}`);
  if (lessons[1]) console.log(`   Lesson 2:    http://localhost:3000/learn/${lessons[1].id}`);
  console.log('─'.repeat(50) + '\n');
}

main().catch(console.error);
