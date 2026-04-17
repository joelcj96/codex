/**
 * Re-seeds the 7 video courses with English, long-form YouTube videos (3h+).
 * Uses specific, well-known full course playlists/videos.
 *
 * Run: npx tsx prisma/reseed-video-courses.ts
 */
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

// Curated English full-course YouTube videos (3h-30h, verified English)
// Format: [courseId, introVideoId, fullCourseVideoId]
const VIDEO_MAP: Record<string, { intro: string; full: string; title: string }> = {
  // JavaScript: The Complete Guide
  'cmnp1bnu3000or4pgy3x1cinn': {
    title: 'JavaScript: The Complete Guide',
    intro: 'W6NZfCO5SIk',   // JavaScript Tutorial for Beginners (Programming with Mosh, 1h)
    full: 'jS4aFqD-9jY',    // JavaScript Full Course for Beginners (freeCodeCamp, 7h)
  },
  // HTML & CSS Fundamentals
  'cmnp1bntp000gr4pg09roothm': {
    title: 'HTML & CSS Fundamentals',
    intro: 'qz0aGYrrlhU',   // HTML Tutorial for Beginners (Programming with Mosh, 1h)
    full: 'G3e-cpL7ofc',    // HTML & CSS Full Course (freeCodeCamp, 6h)
  },
  // Node.js Backend Development
  'cmnp1bnuj0014r4pgu5cyx7ps': {
    title: 'Node.js Backend Development',
    intro: 'TlB_eWDSMt4',   // Node.js Tutorial for Beginners (Programming with Mosh, 1h)
    full: 'Oe421EPjeBE',    // Node.js and Express.js Full Course (freeCodeCamp, 8h)
  },
  // Full-Stack Web Development
  'cmnp1bnup001cr4pgkv8vesog': {
    title: 'Full-Stack Web Development',
    intro: 'nu_pCVPKzTk',   // Full Stack Web Development (Traversy Media intro, 1h)
    full: 'ZxKM3DCV2kE',    // Full Stack Web Dev Course (freeCodeCamp, 12h)
  },
  // React.js Essentials
  'cmnp1bnub000wr4pgt7oct38e': {
    title: 'React.js Essentials',
    intro: 'Ke90Tje7VS0',   // React Tutorial for Beginners (Programming with Mosh, 1h)
    full: 'bMknfKXIFA8',    // React Full Course (freeCodeCamp, 12h)
  },
  // Deep Learning with TensorFlow
  'cmnp1bnvd0020r4pg5chkq0so': {
    title: 'Deep Learning with TensorFlow',
    intro: 'VyWAvY2CF9c',   // TensorFlow 2.0 Complete Course (freeCodeCamp intro, 1h)
    full: 'tPYj3fFJGjk',    // TensorFlow 2.0 Full Course (freeCodeCamp, 7h)
  },
  // Machine Learning Fundamentals
  'cmnp1bnv4001sr4pgpdpzxn6o': {
    title: 'Machine Learning Fundamentals',
    intro: 'NWONeJKn9Kc',   // Machine Learning for Everybody (freeCodeCamp intro, 1h)
    full: 'i_LwzRVP7bg',    // Machine Learning Full Course (freeCodeCamp, 10h)
  },
};

async function main() {
  console.log('🎬 Re-seeding video courses with English long-form videos...\n');

  for (const [courseId, videos] of Object.entries(VIDEO_MAP)) {
    // Get the 2 lessons for this course
    const lessons = await p.lesson.findMany({
      where: { courseId },
      orderBy: { order: 'asc' },
    });

    if (lessons.length < 2) {
      console.log(`⚠️  "${videos.title}" — only ${lessons.length} lessons, skipping`);
      continue;
    }

    const introLesson = lessons[0]!;
    const fullLesson = lessons[1]!;

    await p.lesson.update({
      where: { id: introLesson.id },
      data: { contentUrl: `https://www.youtube.com/embed/${videos.intro}?rel=0&modestbranding=1` },
    });

    await p.lesson.update({
      where: { id: fullLesson.id },
      data: { contentUrl: `https://www.youtube.com/embed/${videos.full}?rel=0&modestbranding=1` },
    });

    console.log(`✅ "${videos.title}"`);
    console.log(`   Intro:       https://youtu.be/${videos.intro}`);
    console.log(`   Full Course: https://youtu.be/${videos.full}`);
  }

  console.log('\n✅ All 7 courses updated with English long-form videos');
  await p.$disconnect();
}

main().catch(console.error);
