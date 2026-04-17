/**
 * Clears contentUrl from all lessons EXCEPT the 7 restructured video courses.
 * This fixes the hasVideo filter returning wrong courses.
 */
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

// The 7 courses we intentionally restructured with videos
const VIDEO_COURSE_IDS = [
  'cmnp1bnu3000or4pgy3x1cinn', // JavaScript: The Complete Guide
  'cmnp1bntp000gr4pg09roothm', // HTML & CSS Fundamentals
  'cmnp1bnuj0014r4pgu5cyx7ps', // Node.js Backend Development
  'cmnp1bnup001cr4pgkv8vesog', // Full-Stack Web Development
  'cmnp1bnub000wr4pgt7oct38e', // React.js Essentials
  'cmnp1bnvd0020r4pg5chkq0so', // Deep Learning with TensorFlow
  'cmnp1bnv4001sr4pgpdpzxn6o', // Machine Learning Fundamentals
];

// Clear contentUrl from all lessons NOT in our video courses
const result = await p.lesson.updateMany({
  where: {
    courseId: { notIn: VIDEO_COURSE_IDS },
    contentUrl: { not: null },
  },
  data: { contentUrl: null },
});

console.log(`Cleared contentUrl from ${result.count} spurious lessons`);

// Verify
const remaining = await p.lesson.count({ where: { contentUrl: { not: null } } });
console.log(`Lessons with contentUrl remaining: ${remaining} (should be 14)`);

await p.$disconnect();
