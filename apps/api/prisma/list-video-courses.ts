import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const courses = await p.course.findMany({
  where: { published: true, lessons: { some: { contentUrl: { not: null } } } },
  include: {
    lessons: { where: { contentUrl: { not: null } }, select: { id: true, title: true, contentUrl: true } }
  }
});

console.log(`Courses with videos: ${courses.length}`);
courses.forEach(c => {
  console.log(`\n"${c.title}" (${c.id})`);
  c.lessons.forEach(l => console.log(`  - "${l.title}" | ${l.contentUrl?.slice(0, 60)}`));
});
await p.$disconnect();
