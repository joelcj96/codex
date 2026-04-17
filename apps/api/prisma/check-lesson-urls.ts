import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const count = await p.lesson.count({ where: { contentUrl: { not: null } } });
const sample = await p.lesson.findMany({
  where: { contentUrl: { not: null } },
  take: 10,
  select: { courseId: true, title: true, contentUrl: true }
});
console.log('Total lessons with contentUrl:', count);
sample.forEach(l => console.log(`  [${l.courseId.slice(-8)}] "${l.title}" → ${l.contentUrl?.slice(0, 60)}`));
await p.$disconnect();
