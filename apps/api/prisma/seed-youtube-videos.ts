/**
 * YouTube Video Seed
 * ==================
 * Finds relevant YouTube videos for each reading lesson and updates
 * contentType to VIDEO with the YouTube embed URL.
 *
 * Keeps textContent as a reading companion shown below the video.
 * Only updates TEXT lessons (not QUIZ/Assessment lessons).
 *
 * Run: npx tsx prisma/seed-youtube-videos.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

const YOUTUBE_API_KEY = process.env['YOUTUBE_API_KEY'] ?? '';
const DELAY_MS = 200; // 200ms between requests to avoid rate limiting

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Build a search query from lesson title + course title + category
function buildSearchQuery(lessonTitle: string, courseTitle: string, category: string): string {
  // Clean up lesson title (remove "1.1", "Module 1:" prefixes)
  const cleanLesson = lessonTitle
    .replace(/^\d+\.\d+\s+/, '')
    .replace(/^Module \d+:\s+/, '')
    .trim();

  // Build targeted query
  const courseName = courseTitle.split(':')[0]?.trim() ?? courseTitle;
  return `${courseName} ${cleanLesson} tutorial educational`;
}

// Search YouTube for a video and return the embed URL
async function findYouTubeVideo(query: string): Promise<string | null> {
  try {
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&videoDuration=long&videoEmbeddable=true&safeSearch=strict&relevanceLanguage=en&regionCode=US&maxResults=5&key=${YOUTUBE_API_KEY}`;

    const res = await fetch(url);
    if (!res.ok) {
      const err = await res.text();
      console.error(`YouTube API error: ${res.status} ${err.slice(0, 100)}`);
      return null;
    }

    const data = await res.json() as {
      items?: Array<{
        id: { videoId: string };
        snippet: { title: string; channelTitle: string; description: string };
      }>;
    };

    if (!data.items || data.items.length === 0) return null;

    // Pick the first result
    const video = data.items[0];
    if (!video?.id?.videoId) return null;

    return `https://www.youtube.com/embed/${video.id.videoId}?rel=0&modestbranding=1`;
  } catch (err) {
    console.error('YouTube fetch error:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function main() {
  if (!YOUTUBE_API_KEY) {
    console.error('❌ YOUTUBE_API_KEY not set in environment');
    process.exit(1);
  }

  console.log('🎬 Fetching YouTube videos for all reading lessons...\n');

  // Get all TEXT lessons (reading lessons only, not QUIZ/Assessment)
  const lessons = await prisma.lesson.findMany({
    where: {
      contentType: 'TEXT',
      // Only reading lessons (not assessments)
      title: { not: { contains: 'Assessment' } },
    },
    include: {
      course: { select: { title: true, category: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`Found ${lessons.length} reading lessons to update\n`);

  let updated = 0;
  let failed = 0;
  let quota = 0;

  for (const lesson of lessons) {
    // Stop if we're approaching quota (each search = 100 units, daily limit = 10,000)
    if (quota >= 90) {
      console.log(`\n⚠️  Approaching daily quota limit (${quota * 100} units used). Stopping.`);
      console.log(`   Run again tomorrow to continue from lesson ${updated + 1}.`);
      break;
    }

    const query = buildSearchQuery(lesson.title, lesson.course.title, lesson.course.category);

    await sleep(DELAY_MS);
    const embedUrl = await findYouTubeVideo(query);
    quota++;

    if (embedUrl) {
      await prisma.lesson.update({
        where: { id: lesson.id },
        data: {
          contentType: 'VIDEO',
          contentUrl: embedUrl,
          // Keep textContent as reading companion
        },
      });
      updated++;
    } else {
      failed++;
    }

    if ((updated + failed) % 50 === 0) {
      process.stdout.write(`  Progress: ${updated + failed}/${lessons.length} (${updated} updated, ${failed} no video found)\r`);
    }
  }

  console.log(`\n\n✅ Done!`);
  console.log(`   Updated: ${updated} lessons → VIDEO`);
  console.log(`   No video found: ${failed} lessons (kept as TEXT)`);
  console.log(`   YouTube API units used: ~${quota * 100}`);
  console.log(`\nStudents will now see YouTube videos + reading text for each lesson.`);
}

main()
  .catch(err => { console.error('❌', err); process.exit(1); })
  .finally(() => prisma.$disconnect());
