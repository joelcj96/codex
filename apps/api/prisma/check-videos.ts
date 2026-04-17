import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const withVideo = await p.course.count({
  where: { published: true, lessons: { some: { contentUrl: { not: null } } } }
});
const total = await p.course.count({ where: { published: true } });
console.log(`Courses with video: ${withVideo} / Total published: ${total}`);

const sample = await p.lesson.findMany({
  where: { contentUrl: { not: null } },
  take: 5,
  select: { courseId: true, contentUrl: true, title: true }
});
console.log('Sample:', JSON.stringify(sample, null, 2));
await p.$disconnect();
