import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

// Find the one course with videos
const course = await p.course.findFirst({
  where: { published: true, lessons: { some: { contentUrl: { not: null } } } },
  include: {
    lessons: { orderBy: { order: 'asc' }, select: { id: true, title: true, order: true, contentUrl: true, contentType: true } }
  }
});

if (!course) { console.log('No course with videos found'); process.exit(1); }

console.log(`Course: "${course.title}" (${course.id})`);
console.log(`Lessons (${course.lessons.length}):`);
course.lessons.forEach(l => console.log(`  [${l.order}] ${l.title} | ${l.contentUrl ? '✅ ' + l.contentUrl.slice(0, 60) : '❌ no video'}`));

// Keep only the first 2 lessons with videos, delete the rest
const videoLessons = course.lessons.filter(l => l.contentUrl);
const nonVideoLessons = course.lessons.filter(l => !l.contentUrl);

console.log(`\nVideo lessons: ${videoLessons.length}, Non-video: ${nonVideoLessons.length}`);

// Delete all non-video lessons
if (nonVideoLessons.length > 0) {
  await p.lesson.deleteMany({ where: { id: { in: nonVideoLessons.map(l => l.id) } } });
  console.log(`Deleted ${nonVideoLessons.length} non-video lessons`);
}

// Rename the first video lesson to "Introduction" and second to "Full Course"
// If more than 2 video lessons, keep only first 2 and delete the rest
if (videoLessons.length > 2) {
  const toDelete = videoLessons.slice(2);
  await p.lesson.deleteMany({ where: { id: { in: toDelete.map(l => l.id) } } });
  console.log(`Deleted ${toDelete.length} extra video lessons`);
}

const remaining = videoLessons.slice(0, 2);
if (remaining[0]) {
  await p.lesson.update({
    where: { id: remaining[0].id },
    data: { title: 'Introduction', order: 1, contentType: 'TEXT' }
  });
  console.log(`Renamed lesson 1 to "Introduction"`);
}
if (remaining[1]) {
  await p.lesson.update({
    where: { id: remaining[1].id },
    data: { title: 'Full Course', order: 2, contentType: 'TEXT' }
  });
  console.log(`Renamed lesson 2 to "Full Course"`);
}

// If only 1 video lesson, duplicate it as "Full Course"
if (remaining.length === 1 && remaining[0]) {
  await p.lesson.create({
    data: {
      courseId: course.id,
      title: 'Full Course',
      order: 2,
      contentType: 'TEXT',
      contentUrl: remaining[0].contentUrl,
      textContent: null,
      durationMinutes: null,
    }
  });
  console.log(`Created "Full Course" lesson (duplicate of intro for now)`);
}

console.log('\n✅ Done! Course now has Introduction + Full Course lessons.');
await p.$disconnect();
