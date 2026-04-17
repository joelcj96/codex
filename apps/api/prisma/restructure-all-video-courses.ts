import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const courses = await p.course.findMany({
  where: { published: true, lessons: { some: { contentUrl: { not: null } } } },
  include: {
    lessons: { orderBy: { order: 'asc' } }
  }
});

console.log(`Processing ${courses.length} courses...\n`);

for (const course of courses) {
  const videoLessons = course.lessons.filter(l => l.contentUrl);
  const nonVideoLessons = course.lessons.filter(l => !l.contentUrl);

  // Skip if already restructured (exactly 2 lessons named Introduction + Full Course)
  if (course.lessons.length === 2 &&
      course.lessons[0]?.title === 'Introduction' &&
      course.lessons[1]?.title === 'Full Course') {
    console.log(`✅ "${course.title}" — already restructured`);
    continue;
  }

  // Pick best intro video (first one) and best full course video (last distinct one)
  const introUrl = videoLessons[0]?.contentUrl ?? null;
  // Try to find a different video for full course, otherwise use a different one from the list
  const distinctUrls = [...new Set(videoLessons.map(l => l.contentUrl))];
  const fullCourseUrl = distinctUrls.length > 1 ? distinctUrls[1]! : (distinctUrls[0] ?? introUrl);

  // Delete ALL existing lessons
  await p.lesson.deleteMany({ where: { courseId: course.id } });

  // Create exactly 2 lessons
  await p.lesson.create({
    data: {
      courseId: course.id,
      title: 'Introduction',
      order: 1,
      contentType: 'TEXT',
      contentUrl: introUrl,
      textContent: null,
    }
  });

  await p.lesson.create({
    data: {
      courseId: course.id,
      title: 'Full Course',
      order: 2,
      contentType: 'TEXT',
      contentUrl: fullCourseUrl,
      textContent: null,
    }
  });

  console.log(`✅ "${course.title}"`);
  console.log(`   Intro:       ${introUrl?.slice(32, 75)}`);
  console.log(`   Full Course: ${fullCourseUrl?.slice(32, 75)}`);
}

console.log('\n✅ All courses restructured to Introduction + Full Course');
await p.$disconnect();
