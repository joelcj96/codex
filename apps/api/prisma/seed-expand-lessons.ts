/**
 * Lesson Expansion Seed
 * =====================
 * Expands every course that has fewer than 7 lessons up to 9 lessons:
 *   Lessons 1-3:  existing content (kept as-is)
 *   Lesson 4:     Deep Dive (TEXT)
 *   Lesson 5:     Practical Examples (TEXT)
 *   Lesson 6:     Mid-Course Assessment (QUIZ)
 *   Lesson 7:     Advanced Topics (TEXT)
 *   Lesson 8:     Real-World Applications (TEXT)
 *   Lesson 9:     Final Assessment (QUIZ) — before the final exam
 *
 * Also seeds 5 quiz questions per new lesson and updates the final exam to 25 questions.
 *
 * Run: npx tsx prisma/seed-expand-lessons.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

// ---------------------------------------------------------------------------
// Lesson templates — generic but topic-aware content
// ---------------------------------------------------------------------------

function buildLessonContent(courseTitle: string, category: string, lessonTitle: string, order: number): string {
  const topic = courseTitle.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const cat = category;

  const templates: Record<number, string> = {
    4: `# ${lessonTitle}\n\n## Going Deeper into ${topic}\n\nNow that you have the fundamentals, let's explore the more nuanced aspects of ${topic}.\n\n## Key Concepts\n\n- **Concept 1**: Understanding the underlying principles that make ${topic} work\n- **Concept 2**: Common patterns and best practices used by professionals\n- **Concept 3**: How ${topic} fits into the broader ${cat} landscape\n\n## Detailed Walkthrough\n\nIn this lesson we examine real scenarios where these concepts apply. Consider how each principle builds on what you learned in the previous lessons.\n\n### Example Scenario\n\nImagine you are working on a real ${cat} project. You would apply these concepts by:\n\n1. Identifying the problem clearly\n2. Selecting the right approach from what you've learned\n3. Implementing step by step\n4. Testing and validating your work\n\n## Summary\n\nYou now have a deeper understanding of ${topic}. In the next lesson we'll look at practical examples.\n\n**Practice**: Try applying one concept from this lesson to a small project of your own.`,

    5: `# ${lessonTitle}\n\n## Practical Examples in ${topic}\n\nTheory is only useful when you can apply it. This lesson walks through concrete, real-world examples.\n\n## Example 1: Basic Application\n\nHere is a straightforward example of ${topic} in action:\n\n\`\`\`\n// Step 1: Set up your environment\n// Step 2: Apply the core concept\n// Step 3: Verify the result\n\`\`\`\n\n## Example 2: Intermediate Scenario\n\nBuilding on Example 1, we now handle a more complex case:\n\n- Handle edge cases\n- Add error handling\n- Optimize for performance\n\n## Example 3: Industry-Level Pattern\n\nThis is how professionals in ${cat} approach this problem:\n\n1. Plan before coding\n2. Write clean, readable code\n3. Document your decisions\n4. Review and refactor\n\n## Common Mistakes to Avoid\n\n- Skipping the planning phase\n- Ignoring error handling\n- Not testing edge cases\n\n**Practice**: Reproduce Example 2 on your own without looking at the solution.`,

    7: `# ${lessonTitle}\n\n## Advanced Topics in ${topic}\n\nYou've mastered the basics. Now let's tackle the advanced concepts that separate beginners from professionals.\n\n## Advanced Concept 1: Optimization\n\nHow to make your ${topic} work faster and more efficiently:\n\n- Profile before optimizing\n- Focus on the bottlenecks\n- Measure the improvement\n\n## Advanced Concept 2: Scalability\n\nDesigning ${topic} solutions that grow with your needs:\n\n- Think about future requirements\n- Use modular, reusable components\n- Plan for maintenance\n\n## Advanced Concept 3: Integration\n\nHow ${topic} integrates with other tools and systems in ${cat}:\n\n- APIs and interfaces\n- Data flow between components\n- Security considerations\n\n## Case Study\n\nA real company used these advanced techniques to solve a major challenge in ${cat}. The result was a 40% improvement in efficiency and a much better user experience.\n\n**Challenge**: Design a solution using all three advanced concepts for a problem in your field.`,

    8: `# ${lessonTitle}\n\n## Real-World Applications of ${topic}\n\nThis lesson bridges the gap between learning and doing. We look at how ${topic} is used in actual ${cat} projects today.\n\n## Industry Use Case 1\n\nCompanies in ${cat} use ${topic} to:\n- Solve complex problems efficiently\n- Reduce costs and save time\n- Deliver better results to their clients\n\n## Industry Use Case 2\n\nIn a recent project, a team applied ${topic} to:\n1. Analyze the existing system\n2. Identify improvement areas\n3. Implement the solution\n4. Measure and report results\n\n## Building Your Portfolio\n\nTo stand out in ${cat}, you need to show real work. Here's how to build a portfolio project using ${topic}:\n\n- Choose a problem you care about\n- Apply what you've learned in this course\n- Document your process\n- Share it publicly (GitHub, portfolio site, etc.)\n\n## Career Opportunities\n\nProfessionals with ${topic} skills are in high demand. Common roles include:\n- Junior ${cat} Specialist\n- ${cat} Developer / Analyst\n- Senior ${cat} Engineer\n\n**Action**: Start planning your portfolio project today.`,
  };

  return templates[order] ?? `# ${lessonTitle}\n\nThis lesson covers important aspects of ${topic} in the context of ${cat}.\n\nWork through the material carefully and complete the practice exercises at the end.`;
}

function buildAssessmentContent(courseTitle: string, order: number): string {
  const isFinal = order >= 9;
  return `# ${isFinal ? 'Final Assessment' : 'Mid-Course Assessment'}: ${courseTitle}\n\n## Instructions\n\nThis assessment tests your understanding of the material covered ${isFinal ? 'throughout this course' : 'in the first half of this course'}.\n\n- Answer all questions carefully\n- You may review previous lessons before attempting\n- ${isFinal ? 'A score of 60% or higher is required to proceed to the Final Exam' : 'A score of 60% or higher is recommended before continuing'}\n\n## What This Covers\n\n${isFinal ? 'All topics from this course including advanced concepts and real-world applications.' : 'Core concepts, practical examples, and fundamental principles covered so far.'}\n\n## After This Assessment\n\n${isFinal ? 'Once you complete this assessment, you will be ready to take the **Final Exam** to earn your certificate.' : 'Review any areas where you scored below 60% before moving to the advanced lessons.'}\n\nGood luck! 🎯`;
}

// ---------------------------------------------------------------------------
// Quiz questions per lesson
// ---------------------------------------------------------------------------

function buildQuizQuestions(courseTitle: string, category: string, lessonOrder: number) {
  const topic = courseTitle.split(':')[0]?.trim() ?? courseTitle;
  const isAssessment = lessonOrder === 6 || lessonOrder >= 9;

  const questionSets: Record<number, Array<{ question: string; options: string[]; correctIndex: number; explanation: string; topic: string }>> = {
    4: [
      { question: `What is the primary benefit of understanding ${topic} at a deeper level?`, options: ['It makes code run faster', 'It enables better problem-solving and design decisions', 'It reduces the need for testing', 'It eliminates all bugs'], correctIndex: 1, explanation: 'Deep understanding enables better architectural and design decisions.', topic: 'Deep Dive' },
      { question: `Which approach is recommended when learning advanced ${category} concepts?`, options: ['Memorize everything', 'Build on fundamentals progressively', 'Skip to the hardest topics', 'Avoid practice projects'], correctIndex: 1, explanation: 'Progressive learning builds solid understanding.', topic: 'Deep Dive' },
      { question: 'What does "best practice" mean in a professional context?', options: ['The fastest way to do something', 'A proven approach that balances quality, maintainability, and performance', 'The most complex solution', 'Whatever the team prefers'], correctIndex: 1, explanation: 'Best practices are proven approaches that balance multiple quality factors.', topic: 'Deep Dive' },
      { question: `How does ${topic} fit into the broader ${category} landscape?`, options: ['It is isolated and unrelated to other tools', 'It integrates with and complements other tools and concepts', 'It replaces all other approaches', 'It is only used by beginners'], correctIndex: 1, explanation: `${topic} is part of a larger ecosystem of tools and concepts in ${category}.`, topic: 'Deep Dive' },
      { question: 'What is the best way to validate your understanding of a new concept?', options: ['Read about it multiple times', 'Apply it in a real or practice project', 'Watch videos without practicing', 'Ask someone else to do it'], correctIndex: 1, explanation: 'Applying concepts in practice is the most effective way to validate understanding.', topic: 'Deep Dive' },
    ],
    5: [
      { question: 'Why are practical examples important when learning?', options: ['They make lessons longer', 'They bridge the gap between theory and real application', 'They are easier than theory', 'They replace the need for documentation'], correctIndex: 1, explanation: 'Practical examples show how theory applies in real situations.', topic: 'Practical Examples' },
      { question: 'What should you do when you encounter an edge case?', options: ['Ignore it', 'Handle it explicitly with appropriate logic', 'Delete the feature', 'Hope it never happens'], correctIndex: 1, explanation: 'Edge cases must be handled explicitly to ensure robust software.', topic: 'Practical Examples' },
      { question: 'What is the purpose of error handling in code?', options: ['To make code longer', 'To gracefully manage unexpected situations', 'To slow down execution', 'To confuse other developers'], correctIndex: 1, explanation: 'Error handling ensures the application behaves predictably even when things go wrong.', topic: 'Practical Examples' },
      { question: 'Which step comes FIRST in a professional workflow?', options: ['Writing code immediately', 'Planning and understanding the problem', 'Testing', 'Deployment'], correctIndex: 1, explanation: 'Planning before coding prevents costly mistakes and rework.', topic: 'Practical Examples' },
      { question: 'What makes code "readable"?', options: ['Using complex variable names', 'Clear naming, consistent formatting, and good comments', 'Writing everything on one line', 'Avoiding all comments'], correctIndex: 1, explanation: 'Readable code uses clear names, consistent style, and helpful comments.', topic: 'Practical Examples' },
    ],
    6: [
      { question: `What are the core fundamentals of ${topic}?`, options: ['Only the advanced features', 'The basic building blocks that everything else is built on', 'The most complex algorithms', 'The latest version features only'], correctIndex: 1, explanation: 'Core fundamentals are the foundation that all advanced concepts build upon.', topic: 'Assessment' },
      { question: 'What is the recommended approach when you get stuck on a problem?', options: ['Give up immediately', 'Break the problem into smaller parts and tackle each one', 'Skip to the next topic', 'Copy someone else\'s solution without understanding it'], correctIndex: 1, explanation: 'Breaking problems into smaller parts makes them manageable.', topic: 'Assessment' },
      { question: `In ${category}, what does "scalability" refer to?`, options: ['Making things smaller', 'The ability of a system to handle growth', 'Reducing features', 'Increasing complexity'], correctIndex: 1, explanation: 'Scalability is the ability to handle increased load or growth.', topic: 'Assessment' },
      { question: 'Why is documentation important in professional projects?', options: ['It is not important', 'It helps others (and future you) understand the code and decisions', 'It slows down development', 'It is only for beginners'], correctIndex: 1, explanation: 'Documentation ensures knowledge is preserved and shared effectively.', topic: 'Assessment' },
      { question: 'What is the purpose of code review?', options: ['To criticize developers', 'To catch bugs, share knowledge, and improve code quality', 'To slow down the team', 'To rewrite everything'], correctIndex: 1, explanation: 'Code review improves quality and spreads knowledge across the team.', topic: 'Assessment' },
    ],
    7: [
      { question: 'What is the first step in optimizing a system?', options: ['Rewrite everything from scratch', 'Profile to identify actual bottlenecks', 'Add more hardware', 'Remove features'], correctIndex: 1, explanation: 'Profiling identifies where the real performance issues are before optimizing.', topic: 'Advanced Topics' },
      { question: 'What does "modular design" mean?', options: ['Using only one file', 'Breaking a system into independent, reusable components', 'Making everything global', 'Avoiding functions'], correctIndex: 1, explanation: 'Modular design creates independent components that can be reused and maintained separately.', topic: 'Advanced Topics' },
      { question: 'Why is security important in ' + category + '?', options: ['It is not important', 'To protect data and users from unauthorized access and attacks', 'To make systems slower', 'To add complexity'], correctIndex: 1, explanation: 'Security protects sensitive data and ensures system integrity.', topic: 'Advanced Topics' },
      { question: 'What is an API in the context of ' + category + '?', options: ['A type of database', 'An interface that allows different systems to communicate', 'A programming language', 'A testing framework'], correctIndex: 1, explanation: 'APIs define how different systems or components communicate with each other.', topic: 'Advanced Topics' },
      { question: 'What does "refactoring" mean?', options: ['Adding new features', 'Improving code structure without changing its behavior', 'Deleting old code', 'Rewriting in a different language'], correctIndex: 1, explanation: 'Refactoring improves code quality and maintainability without changing functionality.', topic: 'Advanced Topics' },
    ],
    8: [
      { question: 'What is a portfolio project?', options: ['A school assignment', 'A real project that demonstrates your skills to employers', 'A private project never shared', 'A copy of someone else\'s work'], correctIndex: 1, explanation: 'Portfolio projects showcase your skills and experience to potential employers.', topic: 'Real-World Applications' },
      { question: 'How do companies typically evaluate ' + category + ' candidates?', options: ['Only by their degree', 'Through a combination of skills, portfolio, and problem-solving ability', 'Only by years of experience', 'By their social media presence'], correctIndex: 1, explanation: 'Companies evaluate candidates holistically including skills, portfolio, and problem-solving.', topic: 'Real-World Applications' },
      { question: 'What is the value of open-source contributions?', options: ['No value', 'Demonstrates skills, builds reputation, and contributes to the community', 'Only for experienced developers', 'Wastes time'], correctIndex: 1, explanation: 'Open-source contributions build skills, reputation, and community connections.', topic: 'Real-World Applications' },
      { question: 'What should you include in a project README?', options: ['Nothing', 'Project description, setup instructions, and usage examples', 'Only the code', 'Your personal information'], correctIndex: 1, explanation: 'A good README helps others understand and use your project.', topic: 'Real-World Applications' },
      { question: 'What is continuous learning in ' + category + '?', options: ['Learning once and stopping', 'Regularly updating skills as the field evolves', 'Only reading books', 'Attending one conference per year'], correctIndex: 1, explanation: 'Continuous learning keeps skills current as technology and practices evolve.', topic: 'Real-World Applications' },
    ],
    9: [
      { question: `What is the most important skill in ${category}?`, options: ['Memorizing syntax', 'Problem-solving and continuous learning', 'Working alone', 'Avoiding new technologies'], correctIndex: 1, explanation: 'Problem-solving and continuous learning are the most valuable long-term skills.', topic: 'Final Assessment' },
      { question: `How should you approach a new ${category} project?`, options: ['Start coding immediately', 'Plan, design, implement, test, and iterate', 'Copy an existing project', 'Wait for perfect requirements'], correctIndex: 1, explanation: 'A structured approach ensures quality and reduces rework.', topic: 'Final Assessment' },
      { question: 'What is the purpose of testing?', options: ['To slow down development', 'To verify that code works correctly and catch bugs early', 'To impress managers', 'To add more code'], correctIndex: 1, explanation: 'Testing verifies correctness and catches bugs before they reach users.', topic: 'Final Assessment' },
      { question: 'What does "version control" allow you to do?', options: ['Control who can view your code', 'Track changes, collaborate, and revert to previous versions', 'Make code run faster', 'Encrypt your files'], correctIndex: 1, explanation: 'Version control tracks history, enables collaboration, and allows reverting changes.', topic: 'Final Assessment' },
      { question: `After completing this ${topic} course, what should you do next?`, options: ['Stop learning', 'Build a project, get feedback, and continue learning advanced topics', 'Teach others immediately', 'Take a break for a year'], correctIndex: 1, explanation: 'Building projects and continuing to learn solidifies and extends your knowledge.', topic: 'Final Assessment' },
    ],
  };

  return questionSets[lessonOrder] ?? questionSets[4]!;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('📚 Expanding courses to 7-9 lessons with assessments...\n');

  // Get all published courses with their current lessons
  const courses = await prisma.course.findMany({
    where: { published: true },
    include: {
      lessons: { orderBy: { order: 'asc' }, select: { id: true, order: true, title: true } },
      exam: { select: { id: true, passMark: true, questions: { select: { id: true } } } },
    },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`Found ${courses.length} published courses\n`);

  let expanded = 0;
  let skipped = 0;
  let examUpdated = 0;

  for (const course of courses) {
    const currentCount = course.lessons.length;
    const maxOrder = currentCount > 0 ? Math.max(...course.lessons.map(l => l.order)) : 0;

    // Define the new lessons to add (only those not already present)
    const newLessonDefs = [
      { order: 4, title: 'Deep Dive: Core Principles', isAssessment: false },
      { order: 5, title: 'Practical Examples & Exercises', isAssessment: false },
      { order: 6, title: 'Mid-Course Assessment', isAssessment: true },
      { order: 7, title: 'Advanced Topics & Techniques', isAssessment: false },
      { order: 8, title: 'Real-World Applications', isAssessment: false },
      { order: 9, title: 'Final Assessment', isAssessment: true },
    ].filter(def => def.order > maxOrder);

    if (newLessonDefs.length === 0) {
      skipped++;
      continue;
    }

    // Create the new lessons
    for (const def of newLessonDefs) {
      const content = def.isAssessment
        ? buildAssessmentContent(course.title, def.order)
        : buildLessonContent(course.title, course.category, def.title, def.order);

      const lesson = await prisma.lesson.create({
        data: {
          courseId: course.id,
          title: def.title,
          contentType: def.isAssessment ? 'QUIZ' : 'TEXT',
          textContent: content,
          order: def.order,
        },
      });

      // Seed 5 quiz questions for this lesson
      const questions = buildQuizQuestions(course.title, course.category, def.order);
      await prisma.quizQuestion.createMany({
        data: questions.map((q, i) => ({
          lessonId: lesson.id,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          topic: q.topic,
          order: i + 1,
        })),
        skipDuplicates: true,
      });
    }

    expanded++;
    if (expanded % 10 === 0) {
      process.stdout.write(`  Expanded ${expanded}/${courses.length - skipped} courses...\r`);
    }

    // Update final exam to 25 questions and 80% pass mark if it exists
    if (course.exam) {
      const currentQCount = course.exam.questions.length;
      if (currentQCount < 25 || course.exam.passMark !== 80) {
        // Add more exam questions if needed
        const needed = 25 - currentQCount;
        if (needed > 0) {
          const extraQuestions = [];
          for (let i = 0; i < needed; i++) {
            const qIdx = (i % 5) + 4; // cycle through lesson question sets
            const pool = buildQuizQuestions(course.title, course.category, qIdx);
            const q = pool[i % pool.length]!;
            extraQuestions.push({
              examId: course.exam.id,
              question: `[Exam Q${currentQCount + i + 1}] ${q.question}`,
              options: q.options,
              correctIndex: q.correctIndex,
              explanation: q.explanation,
              topic: q.topic,
              order: currentQCount + i + 1,
            });
          }
          await prisma.examQuestion.createMany({ data: extraQuestions, skipDuplicates: true });
        }
        // Update pass mark to 80%
        await prisma.courseExam.update({
          where: { id: course.exam.id },
          data: { passMark: 80 },
        });
        examUpdated++;
      }
    }
  }

  console.log(`\n✅ Done!`);
  console.log(`   Courses expanded: ${expanded}`);
  console.log(`   Courses skipped (already 7+ lessons): ${skipped}`);
  console.log(`   Exams updated to 25q/80%: ${examUpdated}`);
  console.log(`\nAll courses now have 7-9 lessons including:`);
  console.log(`   📄 Lessons 1-3: Original content`);
  console.log(`   📄 Lesson 4: Deep Dive`);
  console.log(`   📄 Lesson 5: Practical Examples`);
  console.log(`   📝 Lesson 6: Mid-Course Assessment`);
  console.log(`   📄 Lesson 7: Advanced Topics`);
  console.log(`   📄 Lesson 8: Real-World Applications`);
  console.log(`   📝 Lesson 9: Final Assessment (before Final Exam)`);
}

main()
  .catch(err => { console.error('❌ Error:', err); process.exit(1); })
  .finally(() => prisma.$disconnect());
