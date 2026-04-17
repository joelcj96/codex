import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['error'] });

type VideoCheckResult = {
  courseTitle: string;
  lessonTitle: string;
  url: string;
  ok: boolean;
  title?: string;
  error?: string;
};

function toWatchUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);

    if (url.hostname.includes('youtu.be')) {
      const videoId = url.pathname.replace(/^\//, '').trim();
      return videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
    }

    if (url.hostname.includes('youtube.com')) {
      if (url.pathname.startsWith('/embed/')) {
        const videoId = url.pathname.split('/')[2]?.trim();
        return videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
      }

      const videoId = url.searchParams.get('v')?.trim();
      return videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
    }

    return null;
  } catch {
    return null;
  }
}

async function verifyVideo(
  courseTitle: string,
  lessonTitle: string,
  url: string,
): Promise<VideoCheckResult> {
  const watchUrl = toWatchUrl(url);

  if (!watchUrl) {
    return {
      courseTitle,
      lessonTitle,
      url,
      ok: false,
      error: 'Not a valid YouTube URL',
    };
  }

  try {
    const response = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
    );

    if (!response.ok) {
      return {
        courseTitle,
        lessonTitle,
        url: watchUrl,
        ok: false,
        error: `HTTP ${response.status}`,
      };
    }

    const payload = (await response.json()) as { title?: string };

    return {
      courseTitle,
      lessonTitle,
      url: watchUrl,
      ok: true,
      title: payload.title,
    };
  } catch (error) {
    return {
      courseTitle,
      lessonTitle,
      url: watchUrl,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function main(): Promise<void> {
  const courses = await prisma.course.findMany({
    where: { published: true },
    orderBy: { title: 'asc' },
    select: {
      title: true,
      lessons: {
        where: { contentType: 'VIDEO' },
        orderBy: { order: 'asc' },
        select: {
          title: true,
          contentUrl: true,
        },
      },
    },
  });

  const checks: VideoCheckResult[] = [];

  for (const course of courses) {
    if (course.lessons.length < 2) {
      checks.push({
        courseTitle: course.title,
        lessonTitle: 'Catalog validation',
        url: '',
        ok: false,
        error: `Expected at least 2 video lessons, found ${course.lessons.length}`,
      });
      continue;
    }

    for (const lesson of course.lessons) {
      if (!lesson.contentUrl) {
        checks.push({
          courseTitle: course.title,
          lessonTitle: lesson.title,
          url: '',
          ok: false,
          error: 'Missing contentUrl',
        });
        continue;
      }

      checks.push(await verifyVideo(course.title, lesson.title, lesson.contentUrl));
    }
  }

  const failures = checks.filter((check) => !check.ok);

  for (const check of checks) {
    const prefix = check.ok ? 'OK ' : 'FAIL';
    const detail = check.ok ? check.title ?? 'reachable' : check.error ?? 'unknown error';
    console.log(`${prefix} | ${check.courseTitle} | ${check.lessonTitle} | ${detail}`);
  }

  console.log(`\nChecked ${checks.length} video entries across ${courses.length} published courses.`);

  if (failures.length > 0) {
    console.error(`Detected ${failures.length} invalid or missing course video entries.`);
    process.exit(1);
  }
}

main()
  .catch((error) => {
    console.error('Video verification failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });