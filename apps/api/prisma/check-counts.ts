import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const lessons = await p.lesson.count();
const courses = await p.course.count({ where: { published: true } });
const exams = await p.courseExam.count();
const q80 = await p.courseExam.count({ where: { passMark: 80 } });
console.log(`Lessons: ${lessons} | Courses: ${courses} | Exams: ${exams} | 80% exams: ${q80}`);
await p.$disconnect();
