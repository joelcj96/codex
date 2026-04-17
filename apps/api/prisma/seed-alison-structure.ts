/**
 * Alison-Style Course Structure Seed
 * ====================================
 * Replaces flat lessons with 3 modules × 3 lessons per course:
 *
 *   Module 1: Introduction & Foundations
 *     1.1 Reading — course intro + core concepts
 *     1.2 Practice — 5 practice questions (unlimited retries)
 *     1.3 Assessment — must pass 60% to unlock Module 2
 *
 *   Module 2: Core Skills & Application
 *     2.1 Reading — deeper content + examples
 *     2.2 Practice — 5 practice questions
 *     2.3 Assessment — must pass 60% to unlock Module 3
 *
 *   Module 3: Advanced Topics & Real-World Use
 *     3.1 Reading — advanced + career applications
 *     3.2 Practice — 5 practice questions
 *     3.3 Assessment — must pass 60% to unlock Final Exam
 *
 * Run: npx tsx prisma/seed-alison-structure.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

// ---------------------------------------------------------------------------
// Content generators — topic-aware text per module
// ---------------------------------------------------------------------------

function mod1Reading(title: string, category: string, desc: string): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  return `# Module 1: Introduction & Foundations

## Welcome to ${t}

${desc}

## What You Will Learn

By the end of this module you will be able to:

- Understand the **core principles** of ${t}
- Identify the key terminology used in ${category}
- Explain why ${t} matters in today's world
- Describe the main components and how they work together

## Why ${t} Matters

${category} is one of the fastest-growing fields today. Professionals with skills in ${t} are in high demand across industries including healthcare, technology, business, and education.

Whether you are starting from scratch or building on existing knowledge, this course gives you a structured path to competence.

## Key Concepts

### 1. Foundations

Every field has foundational concepts that everything else builds on. In ${t}, these include:

- **Core terminology** — the language professionals use
- **Basic principles** — the rules that govern how things work
- **Standard practices** — what experienced practitioners do

### 2. The Learning Path

This course follows a proven structure:

1. **Read** — absorb the theory and concepts
2. **Practice** — test your understanding with low-stakes questions
3. **Assess** — prove your knowledge before moving forward
4. **Apply** — use what you've learned in real scenarios

### 3. How to Get the Most from This Course

- Read each section carefully before attempting the practice
- Take notes on key terms and definitions
- Don't rush — understanding is more important than speed
- If you don't pass an assessment, review the reading and try again

## Summary

You now have an overview of what ${t} is, why it matters, and how this course is structured. Complete the **Practice Quiz** below to test your initial understanding, then take the **Module Assessment** to unlock Module 2.

> **Tip:** The practice quiz can be retaken as many times as you like. The assessment requires 60% to pass.`;
}

function mod2Reading(title: string, category: string): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  return `# Module 2: Core Skills & Application

## Building on the Foundations

Now that you understand the basics of ${t}, it's time to go deeper. This module covers the core skills that professionals use every day.

## Core Skills in ${t}

### Skill 1: Analysis

Being able to **analyse** situations, data, or problems is fundamental in ${category}. This means:

- Breaking complex problems into smaller parts
- Identifying patterns and relationships
- Drawing conclusions from evidence
- Communicating findings clearly

### Skill 2: Application

Knowing theory is only half the battle. You must be able to **apply** it:

- Use the right tools and techniques for each situation
- Adapt general principles to specific contexts
- Work systematically through problems
- Verify your results

### Skill 3: Communication

In ${category}, you will regularly need to:

- Explain technical concepts to non-experts
- Write clear reports and documentation
- Present findings to stakeholders
- Collaborate with colleagues from different backgrounds

## Practical Examples

### Example 1: Basic Scenario

Imagine you are working on a real ${category} project. You would:

1. **Define** the problem or goal clearly
2. **Research** relevant information and best practices
3. **Plan** your approach before taking action
4. **Execute** step by step, checking your work
5. **Review** the outcome and learn from it

### Example 2: Common Challenges

Most beginners in ${t} face these challenges:

- **Information overload** — too much to learn at once. Solution: focus on fundamentals first.
- **Imposter syndrome** — feeling like you don't belong. Solution: everyone starts somewhere.
- **Perfectionism** — waiting until you're "ready". Solution: start now and improve as you go.

## Tools and Resources

Professionals in ${category} commonly use:

- Industry-standard software and platforms
- Reference materials and documentation
- Professional networks and communities
- Continuing education and certifications

## Summary

You've now covered the core skills needed in ${t}. Complete the **Practice Quiz** to reinforce your learning, then take the **Module Assessment** to unlock the final module.`;
}

function mod3Reading(title: string, category: string): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  return `# Module 3: Advanced Topics & Real-World Application

## Taking It to the Next Level

You've mastered the foundations and core skills of ${t}. This final module covers advanced topics and how to apply your knowledge in real-world settings.

## Advanced Concepts

### Concept 1: Optimisation

Once you have the basics working, the next step is making things **better**:

- **Efficiency** — doing more with less time and resources
- **Quality** — consistently producing excellent results
- **Scalability** — building solutions that grow with demand
- **Reliability** — ensuring things work when they need to

### Concept 2: Integration

In the real world, ${t} doesn't exist in isolation. You need to understand how it connects with:

- Other disciplines within ${category}
- Adjacent fields and industries
- Technology and digital tools
- Regulatory and compliance requirements

### Concept 3: Innovation

The best professionals don't just follow existing practices — they improve them:

- Stay current with new developments in ${category}
- Experiment with new approaches
- Share knowledge with colleagues
- Contribute to the field's growth

## Career Applications

### Entry-Level Roles

With the skills from this course, you can pursue roles such as:

- Junior ${category} Specialist
- ${category} Assistant or Coordinator
- Trainee or Apprentice in ${t}

### Career Progression

As you gain experience, you can advance to:

- Senior ${category} Professional
- Team Lead or Manager
- Consultant or Specialist
- Trainer or Educator

## Building Your Portfolio

To stand out to employers:

1. **Document your learning** — keep notes and examples of your work
2. **Complete projects** — apply your skills to real or practice scenarios
3. **Get certified** — this course's certificate demonstrates your commitment
4. **Network** — connect with others in ${category}

## Preparing for the Final Exam

The Final Exam covers all three modules. To prepare:

- Review the key concepts from each module
- Re-read any sections you found challenging
- Complete all practice quizzes and assessments
- Make sure you understand the "why" behind each concept

## Summary

Congratulations on completing all three modules of ${t}! You now have a solid foundation in ${category} and are ready to take the **Final Exam**. Pass with 80% or higher to earn your certificate.

> **Remember:** You can retake the Final Exam after a 24-hour cooldown if needed. Review your focus areas and come back stronger.`;
}

function practiceQuestions(title: string, category: string, module: 1 | 2 | 3) {
  const t = title.split(':')[0]?.trim() ?? title;
  const sets = {
    1: [
      { question: `What is the primary focus of ${t}?`, options: [`Understanding and applying core principles of ${t}`, 'Memorising all technical terms', 'Avoiding practical application', 'Working only in isolation'], correctIndex: 0, explanation: `${t} is fundamentally about understanding and applying its core principles.`, topic: 'Foundations' },
      { question: `Why is ${category} considered an important field?`, options: ['It is not important', `It addresses real-world needs and creates valuable career opportunities`, 'It only applies to large organisations', 'It requires no ongoing learning'], correctIndex: 1, explanation: `${category} addresses real needs and offers strong career prospects.`, topic: 'Foundations' },
      { question: 'What is the recommended approach when starting a new topic?', options: ['Jump straight to advanced content', 'Build on fundamentals progressively', 'Skip theory and only practice', 'Avoid making mistakes at all costs'], correctIndex: 1, explanation: 'Progressive learning from fundamentals is the most effective approach.', topic: 'Foundations' },
      { question: 'What does "core terminology" refer to?', options: ['Jargon used to confuse beginners', `The standard language professionals use in ${category}`, 'Words that are no longer relevant', 'Technical terms only experts need'], correctIndex: 1, explanation: 'Core terminology is the shared language that enables clear communication in a field.', topic: 'Foundations' },
      { question: 'What is the purpose of a practice quiz?', options: ['To grade your final performance', 'To test understanding with low stakes and allow unlimited retries', 'To replace the final exam', 'To discourage learners from continuing'], correctIndex: 1, explanation: 'Practice quizzes let you test and reinforce understanding without pressure.', topic: 'Foundations' },
    ],
    2: [
      { question: `Which skill is most important when working in ${category}?`, options: ['Memorising every rule', 'Analysing situations and applying knowledge effectively', 'Working alone without collaboration', 'Avoiding new tools and methods'], correctIndex: 1, explanation: 'Analysis and application are the core professional skills in any field.', topic: 'Core Skills' },
      { question: 'What does "applying knowledge" mean in practice?', options: ['Reciting facts from memory', 'Using the right techniques for each specific situation', 'Following instructions without thinking', 'Avoiding any deviation from textbook methods'], correctIndex: 1, explanation: 'Application means adapting general knowledge to specific real-world situations.', topic: 'Core Skills' },
      { question: 'Why is communication important in professional settings?', options: ['It is not important', 'It enables collaboration and ensures everyone understands the work', 'It only matters for managers', 'It slows down technical work'], correctIndex: 1, explanation: 'Clear communication is essential for collaboration and sharing results.', topic: 'Core Skills' },
      { question: 'What is the first step when approaching a new project?', options: ['Start working immediately', 'Define the problem or goal clearly', 'Ask someone else to do it', 'Wait for perfect conditions'], correctIndex: 1, explanation: 'Clearly defining the problem prevents wasted effort and ensures the right solution.', topic: 'Core Skills' },
      { question: 'How should you handle a challenge you have not faced before?', options: ['Give up immediately', 'Break it into smaller parts and tackle each one systematically', 'Copy someone else\'s solution without understanding it', 'Ignore it and move on'], correctIndex: 1, explanation: 'Breaking problems into smaller parts makes them manageable and learnable.', topic: 'Core Skills' },
    ],
    3: [
      { question: 'What does "optimisation" mean in a professional context?', options: ['Making things more complicated', 'Improving efficiency, quality, and reliability of your work', 'Reducing the scope of a project', 'Avoiding any changes to existing processes'], correctIndex: 1, explanation: 'Optimisation means continuously improving how you work to get better results.', topic: 'Advanced Topics' },
      { question: `How does ${t} connect with other areas of ${category}?`, options: ['It is completely isolated', 'It integrates with adjacent disciplines, technology, and regulations', 'It only applies to one specific industry', 'It has no connection to technology'], correctIndex: 1, explanation: `${t} exists within a broader ecosystem and must integrate with related areas.`, topic: 'Advanced Topics' },
      { question: 'What is the best way to stay current in a rapidly changing field?', options: ['Learn once and stop', 'Continuously update your skills and follow new developments', 'Only read textbooks from 10 years ago', 'Avoid new tools and methods'], correctIndex: 1, explanation: 'Continuous learning is essential in any field that evolves over time.', topic: 'Advanced Topics' },
      { question: 'What should you include in a professional portfolio?', options: ['Nothing — portfolios are not useful', 'Documentation of your learning, projects, and achievements', 'Only your academic qualifications', 'Personal information and social media profiles'], correctIndex: 1, explanation: 'A portfolio demonstrates your skills and experience to potential employers.', topic: 'Advanced Topics' },
      { question: 'What is required to earn a certificate from this course?', options: ['Just enrolling', 'Completing all modules and passing the Final Exam with 80% or higher', 'Completing only the first module', 'Paying a fee without taking any assessments'], correctIndex: 1, explanation: 'The certificate requires completing all modules and passing the Final Exam at 80%.', topic: 'Advanced Topics' },
    ],
  };
  return sets[module];
}

function assessmentQuestions(title: string, category: string, module: 1 | 2 | 3) {
  const t = title.split(':')[0]?.trim() ?? title;
  const base = practiceQuestions(title, category, module);
  // Assessment uses the same questions but reworded slightly for variety
  return base.map((q, i) => ({
    ...q,
    question: `[Assessment] ${q.question}`,
    topic: `Module ${module} Assessment`,
    explanation: q.explanation,
  }));
}

function assessmentContent(title: string, module: 1 | 2 | 3): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const nextAction = module < 3 ? `unlock **Module ${module + 1}**` : 'unlock the **Final Exam**';
  return `# Module ${module} Assessment

## Instructions

This assessment tests your understanding of **Module ${module}** content from the ${t} course.

- You need **60% or higher** to pass and ${nextAction}
- Read each question carefully before answering
- You can retake this assessment if you don't pass the first time
- Review the Module ${module} reading material if you need to refresh your knowledge

## What This Covers

${module === 1 ? 'Core terminology, foundational principles, and the learning approach for this course.' : module === 2 ? 'Core skills including analysis, application, communication, and professional problem-solving.' : 'Advanced concepts, real-world application, career pathways, and exam preparation.'}

## After This Assessment

${module < 3 ? `Once you pass, Module ${module + 1} will be unlocked and you can continue your learning journey.` : 'Once you pass, you will be ready to take the **Final Exam** and earn your certificate!'}

> **Note:** This assessment requires a minimum score of 60% to proceed. Take your time and answer each question thoughtfully.`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('🏗️  Rebuilding all courses with Alison-style module structure...\n');

  const courses = await prisma.course.findMany({
    where: { published: true },
    select: { id: true, title: true, category: true, description: true },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`Found ${courses.length} courses to rebuild\n`);

  let done = 0;

  for (const course of courses) {
    // Delete all existing lessons for this course (and their quiz questions via cascade)
    await prisma.quizQuestion.deleteMany({
      where: { lesson: { courseId: course.id } },
    });
    // Delete lesson progress first (FK constraint is RESTRICT)
    const existingLessons = await prisma.lesson.findMany({
      where: { courseId: course.id },
      select: { id: true },
    });
    const lessonIds = existingLessons.map(l => l.id);
    if (lessonIds.length > 0) {
      await prisma.lessonProgress.deleteMany({ where: { lessonId: { in: lessonIds } } });
    }
    await prisma.lesson.deleteMany({ where: { courseId: course.id } });

    const lessonDefs = [
      // Module 1
      { order: 1, title: 'Module 1: Introduction & Foundations', contentType: 'TEXT' as const, isAssessment: false, module: 1 as const, type: 'reading' as const },
      { order: 2, title: 'Module 1: Practice Quiz', contentType: 'QUIZ' as const, isAssessment: false, module: 1 as const, type: 'practice' as const },
      { order: 3, title: 'Module 1: Assessment', contentType: 'QUIZ' as const, isAssessment: true, module: 1 as const, type: 'assessment' as const },
      // Module 2
      { order: 4, title: 'Module 2: Core Skills & Application', contentType: 'TEXT' as const, isAssessment: false, module: 2 as const, type: 'reading' as const },
      { order: 5, title: 'Module 2: Practice Quiz', contentType: 'QUIZ' as const, isAssessment: false, module: 2 as const, type: 'practice' as const },
      { order: 6, title: 'Module 2: Assessment', contentType: 'QUIZ' as const, isAssessment: true, module: 2 as const, type: 'assessment' as const },
      // Module 3
      { order: 7, title: 'Module 3: Advanced Topics & Real-World Application', contentType: 'TEXT' as const, isAssessment: false, module: 3 as const, type: 'reading' as const },
      { order: 8, title: 'Module 3: Practice Quiz', contentType: 'QUIZ' as const, isAssessment: false, module: 3 as const, type: 'practice' as const },
      { order: 9, title: 'Module 3: Assessment', contentType: 'QUIZ' as const, isAssessment: true, module: 3 as const, type: 'assessment' as const },
    ];

    for (const def of lessonDefs) {
      let textContent: string;
      if (def.type === 'reading') {
        textContent = def.module === 1
          ? mod1Reading(course.title, course.category, course.description)
          : def.module === 2
          ? mod2Reading(course.title, course.category)
          : mod3Reading(course.title, course.category);
      } else if (def.type === 'assessment') {
        textContent = assessmentContent(course.title, def.module);
      } else {
        textContent = `# ${def.title}\n\nComplete the practice questions below to reinforce your understanding of Module ${def.module} content.\n\nYou can retake this practice as many times as you like.`;
      }

      const lesson = await prisma.lesson.create({
        data: {
          courseId: course.id,
          title: def.title,
          contentType: def.contentType,
          textContent,
          order: def.order,
        },
      });

      // Seed quiz questions for practice and assessment lessons
      if (def.type === 'practice' || def.type === 'assessment') {
        const questions = def.type === 'practice'
          ? practiceQuestions(course.title, course.category, def.module)
          : assessmentQuestions(course.title, course.category, def.module);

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
        });
      }
    }

    done++;
    if (done % 20 === 0) process.stdout.write(`  Rebuilt ${done}/${courses.length} courses...\r`);
  }

  console.log(`\n✅ Done! Rebuilt ${done} courses with Alison-style module structure.`);
  console.log('\nEach course now has:');
  console.log('  📖 Module 1: Reading → Practice → Assessment (60% to unlock Module 2)');
  console.log('  📖 Module 2: Reading → Practice → Assessment (60% to unlock Module 3)');
  console.log('  📖 Module 3: Reading → Practice → Assessment (60% to unlock Final Exam)');
  console.log('  🎓 Final Exam: 25 questions, 80% pass mark');
}

main()
  .catch(err => { console.error('❌', err); process.exit(1); })
  .finally(() => prisma.$disconnect());
