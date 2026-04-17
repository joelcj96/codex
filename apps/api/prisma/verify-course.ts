import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const course = await p.course.findFirst({
  where: { published: true, lessons: { some: { contentUrl: { not: null } } } },
  include: {
    lessons: { orderBy: { order: 'asc' }, select: { id: true, title: true, order: true, contentUrl: true, contentType: true } }
  }
});

if (!course) { console.log('❌ No course with videos found'); process.exit(1); }

console.log(`✅ Course: "${course.title}"`);
console.log(`   ID: ${course.id}`);
console.log(`   Published: ${course.published}`);
console.log(`   Lessons:`);
course.lessons.forEach(l => {
  console.log(`   [${l.order}] "${l.title}" | type=${l.contentType} | url=${l.contentUrl ? l.contentUrl.slice(0, 70) : 'null'}`);
});

const total = await p.course.count({ where: { published: true, lessons: { some: { contentUrl: { not: null } } } } });
console.log(`\nTotal courses with videos: ${total}`);
await p.$disconnect();
