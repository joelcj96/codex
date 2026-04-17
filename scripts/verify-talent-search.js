const { PrismaClient } = require('@prisma/client');

(async () => {
  const prisma = new PrismaClient();
  const rand = Math.floor(Math.random() * 1_000_000_000);

  const learnerEmail = `search-learner-${rand}@example.com`;
  const employerEmail = `search-employer-${rand}@example.com`;
  const instructorEmail = `search-instructor-${rand}@example.com`;

  const learner = await prisma.user.create({
    data: {
      email: learnerEmail,
      displayName: 'Search Name Alpha',
      passwordHash: 'x',
      role: 'LEARNER',
      city: 'Nairobi',
      country: 'Kenya',
      interests: ['React', 'Node'],
    },
  });

  const employer = await prisma.user.create({
    data: {
      email: employerEmail,
      displayName: 'Search Employer',
      passwordHash: 'x',
      role: 'EMPLOYER',
    },
  });

  const instructor = await prisma.user.create({
    data: {
      email: instructorEmail,
      displayName: 'Search Instructor',
      passwordHash: 'x',
      role: 'INSTRUCTOR',
    },
  });

  const course = await prisma.course.create({
    data: {
      instructorId: instructor.id,
      title: 'CourseSearchAlpha',
      description: 'Searchable course title',
      category: 'Web',
      difficulty: 'BEGINNER',
      language: 'en',
      tags: ['search'],
      published: true,
    },
  });

  await prisma.enrollment.create({
    data: {
      learnerId: learner.id,
      courseId: course.id,
      completedAt: new Date(),
    },
  });

  console.log(`LEARNER_ID=${learner.id}`);
  console.log(`EMPLOYER_EMAIL=${employerEmail}`);
  console.log(`COURSE_TITLE=${course.title}`);

  await prisma.$disconnect();
})().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
