import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

type CuratedCourse = {
  title: string;
  searchTerms: [string, string, string, string];
  careerOutcomes: [string, string, string, string];
  coreSkills: [string, string, string, string];
  tools: [string, string, string, string];
  bestPractices: [string, string, string, string];
};

type ExamQuestionSeed = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  order: number;
};

const CURATED_COURSES: CuratedCourse[] = [
  {
    title: 'HTML & CSS Fundamentals',
    searchTerms: ['html', 'css', 'responsive design', 'frontend'],
    careerOutcomes: ['junior front-end developer', 'website content editor', 'web designer support', 'digital publishing assistant'],
    coreSkills: ['semantic HTML structure', 'CSS selectors and typography', 'Flexbox and Grid layouts', 'responsive page design'],
    tools: ['HTML5', 'CSS3', 'Flexbox', 'CSS Grid'],
    bestPractices: ['start with semantic markup', 'test layouts on mobile screens', 'use reusable utility classes', 'keep styles readable and consistent'],
  },
  {
    title: 'JavaScript for Beginners',
    searchTerms: ['javascript', 'dom', 'browser scripting', 'web basics'],
    careerOutcomes: ['junior web developer', 'frontend support developer', 'QA automation trainee', 'technical support analyst'],
    coreSkills: ['JavaScript syntax and variables', 'DOM manipulation', 'arrays and objects', 'async browser requests'],
    tools: ['JavaScript', 'DOM API', 'Fetch API', 'browser developer tools'],
    bestPractices: ['break features into small functions', 'use strict equality checks', 'test code in the browser console', 'handle async failures clearly'],
  },
  {
    title: 'React.js Essentials',
    searchTerms: ['react', 'hooks', 'jsx', 'component-based ui'],
    careerOutcomes: ['react developer', 'front-end developer', 'product UI developer', 'javascript application developer'],
    coreSkills: ['component-based UI design', 'props and state management', 'React hooks', 'single-page application flow'],
    tools: ['React', 'JSX', 'useState', 'useEffect'],
    bestPractices: ['keep components focused and small', 'lift state only when needed', 'reuse UI patterns consistently', 'test loading and error states'],
  },
  {
    title: 'Node.js Backend Development',
    searchTerms: ['node', 'express', 'backend api', 'server-side javascript'],
    careerOutcomes: ['backend developer', 'API developer', 'full-stack junior developer', 'platform support engineer'],
    coreSkills: ['Express route design', 'middleware flow', 'REST API structure', 'database-backed server logic'],
    tools: ['Node.js', 'Express', 'REST APIs', 'Prisma'],
    bestPractices: ['validate every request payload', 'separate routes from business logic', 'return clear HTTP errors', 'protect private routes with authentication'],
  },
  {
    title: 'Generative AI Foundations',
    searchTerms: ['generative ai', 'prompt engineering', 'llm basics', 'ai tools'],
    careerOutcomes: ['AI operations assistant', 'prompt design specialist', 'AI workflow coordinator', 'digital productivity analyst'],
    coreSkills: ['prompt design basics', 'generative AI use cases', 'output evaluation', 'responsible AI decision-making'],
    tools: ['large language models', 'prompt templates', 'AI copilots', 'retrieval workflows'],
    bestPractices: ['define context before prompting', 'iterate prompts with examples', 'verify outputs before using them', 'avoid sharing sensitive data with public tools'],
  },
  {
    title: 'Machine Learning Fundamentals',
    searchTerms: ['machine learning', 'ml basics', 'python models', 'model evaluation'],
    careerOutcomes: ['junior data scientist', 'machine learning analyst', 'AI model support specialist', 'analytics engineer'],
    coreSkills: ['supervised learning concepts', 'dataset preparation', 'model evaluation', 'feature selection basics'],
    tools: ['Python', 'scikit-learn', 'Jupyter notebooks', 'training datasets'],
    bestPractices: ['separate training and test data', 'measure model performance objectively', 'watch for overfitting', 'document feature choices and assumptions'],
  },
  {
    title: 'Business Communication & Workplace English',
    searchTerms: ['business communication', 'workplace english', 'professional emails', 'meeting language'],
    careerOutcomes: ['office administrator', 'customer service coordinator', 'operations assistant', 'team support officer'],
    coreSkills: ['professional email writing', 'meeting communication', 'clear workplace vocabulary', 'presentation structure'],
    tools: ['email templates', 'meeting notes', 'presentation decks', 'business vocabulary lists'],
    bestPractices: ['match tone to the audience', 'keep messages concise and direct', 'end communications with clear actions', 'proofread before sending workplace messages'],
  },
  {
    title: 'Project Management Fundamentals',
    searchTerms: ['project management', 'project planning', 'risk register', 'stakeholder management'],
    careerOutcomes: ['project coordinator', 'operations coordinator', 'delivery assistant', 'team lead'],
    coreSkills: ['project scoping', 'timeline planning', 'stakeholder communication', 'risk tracking'],
    tools: ['project charter', 'work breakdown structure', 'Gantt chart', 'sprint board'],
    bestPractices: ['define scope before starting delivery', 'surface risks early', 'keep stakeholder updates predictable', 'review milestones against real progress'],
  },
  {
    title: 'Workplace Health & Safety Essentials',
    searchTerms: ['health and safety', 'hazard awareness', 'risk assessment', 'workplace safety'],
    careerOutcomes: ['site safety assistant', 'warehouse team member', 'care environment support worker', 'operations floor staff'],
    coreSkills: ['hazard identification', 'risk control basics', 'incident reporting', 'PPE awareness'],
    tools: ['risk assessment checklist', 'incident log', 'hazard register', 'PPE guide'],
    bestPractices: ['report hazards immediately', 'follow the hierarchy of controls', 'wear the right PPE for the task', 'review safety procedures before starting work'],
  },
  {
    title: 'First Aid & Emergency Response',
    searchTerms: ['first aid', 'cpr', 'aed', 'emergency response'],
    careerOutcomes: ['community support worker', 'school support staff', 'workplace first-aid contact', 'sports assistant'],
    coreSkills: ['scene assessment', 'CPR awareness', 'choking response', 'bleeding and injury support'],
    tools: ['first aid kit', 'AED', 'recovery position', 'emergency call process'],
    bestPractices: ['check for danger before helping', 'call emergency services early', 'follow first-aid steps in order', 'stay calm and communicate clearly'],
  },
  {
    title: 'NDIS Support Worker Foundations',
    searchTerms: ['ndis', 'support worker', 'disability support', 'support coordination'],
    careerOutcomes: ['NDIS support worker', 'disability support assistant', 'support coordination assistant', 'community care worker'],
    coreSkills: ['participant rights and choice', 'safeguarding awareness', 'support documentation', 'goal-based client support'],
    tools: ['support plans', 'progress notes', 'safeguards framework', 'participant goals'],
    bestPractices: ['respect participant choice and control', 'document services clearly', 'escalate safety concerns promptly', 'follow current NDIS practice standards and provider policies'],
  },
  {
    title: 'Personal Care Assistant Essentials',
    searchTerms: ['personal care', 'caregiver', 'pca', 'home care worker'],
    careerOutcomes: ['personal care assistant', 'caregiver', 'home care worker', 'aged care support worker'],
    coreSkills: ['personal hygiene assistance', 'care routine support', 'client observation and reporting', 'respectful communication'],
    tools: ['care plan', 'PPE', 'mobility aid', 'shift handover notes'],
    bestPractices: ['preserve dignity during care tasks', 'follow infection control steps', 'observe and report changes early', 'follow care plans, provider policies, and current manual-handling guidance'],
  },
];

function unique(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function chooseDistractors(pool: string[], correct: string, count: number, offset: number): string[] {
  const choices = unique(pool).filter((value) => value !== correct);
  if (choices.length === 0) {
    return Array.from({ length: count }, (_, index) => `${correct} ${index + 1}`);
  }

  const picked: string[] = [];
  let pointer = offset % choices.length;

  while (picked.length < count) {
    const candidate = choices[pointer % choices.length]!;
    if (!picked.includes(candidate)) {
      picked.push(candidate);
    }
    pointer += 1;
  }

  return picked;
}

function buildOptions(correct: string, distractors: string[], correctIndex: number): string[] {
  const options = Array.from({ length: 4 }, () => '');
  options[correctIndex] = correct;

  let distractorIndex = 0;
  for (let index = 0; index < options.length; index += 1) {
    if (options[index]) {
      continue;
    }
    options[index] = distractors[distractorIndex] ?? correct;
    distractorIndex += 1;
  }

  return options;
}

function buildQuestion(
  prompt: string,
  correct: string,
  distractorPool: string[],
  explanation: string,
  topic: string,
  order: number,
): ExamQuestionSeed {
  const correctIndex = order % 4;
  const distractors = chooseDistractors(distractorPool, correct, 3, order * 3);

  return {
    question: prompt,
    options: buildOptions(correct, distractors, correctIndex),
    correctIndex,
    explanation,
    topic,
    order,
  };
}

function buildExamQuestions(course: CuratedCourse, catalog: CuratedCourse[]): ExamQuestionSeed[] {
  const skillPool = catalog.flatMap((item) => item.coreSkills);
  const toolPool = catalog.flatMap((item) => item.tools);
  const practicePool = catalog.flatMap((item) => item.bestPractices);
  const searchPool = catalog.flatMap((item) => item.searchTerms);
  const careerPool = catalog.flatMap((item) => item.careerOutcomes);

  return [
    buildQuestion(`Which skill is directly taught in ${course.title}?`, course.coreSkills[0], skillPool, `${course.coreSkills[0]} is one of the direct skills learners are expected to practice in ${course.title}.`, 'Course Skills', 1),
    buildQuestion(`A learner reviewing ${course.title} should expect to study which topic?`, course.coreSkills[1], skillPool, `${course.coreSkills[1]} is explicitly part of the course focus for ${course.title}.`, 'Course Skills', 2),
    buildQuestion(`Which idea belongs in the final exam for ${course.title}?`, course.coreSkills[2], skillPool, `${course.coreSkills[2]} is central enough to belong in the course-aligned final exam.`, 'Course Skills', 3),
    buildQuestion(`Which capability would best fit the learning outcomes for ${course.title}?`, course.coreSkills[3], skillPool, `${course.coreSkills[3]} is one of the core abilities the course is built around.`, 'Course Skills', 4),
    buildQuestion(`Which tool or framework is explicitly used in ${course.title}?`, course.tools[0], toolPool, `${course.tools[0]} is named as a key tool within ${course.title}.`, 'Tools And Workflow', 5),
    buildQuestion(`Which item is part of the working toolkit for ${course.title}?`, course.tools[1], toolPool, `${course.tools[1]} appears in the learning toolkit for this course.`, 'Tools And Workflow', 6),
    buildQuestion(`A student completing ${course.title} should become familiar with which tool or asset?`, course.tools[2], toolPool, `${course.tools[2]} supports the practical workflow for ${course.title}.`, 'Tools And Workflow', 7),
    buildQuestion(`Which option best matches the working environment of ${course.title}?`, course.tools[3], toolPool, `${course.tools[3]} is part of the toolset or process used in ${course.title}.`, 'Tools And Workflow', 8),
    buildQuestion(`What is the best study habit for a learner taking ${course.title}?`, course.bestPractices[0], practicePool, `${course.bestPractices[0]} matches the way learners should approach this course in practice.`, 'Best Practices', 9),
    buildQuestion(`Which behaviour best reflects the standards of ${course.title}?`, course.bestPractices[1], practicePool, `${course.bestPractices[1]} is aligned with the standards and habits taught by this course.`, 'Best Practices', 10),
    buildQuestion(`Which approach should a student apply while working through ${course.title}?`, course.bestPractices[2], practicePool, `${course.bestPractices[2]} helps learners study and apply the course material correctly.`, 'Best Practices', 11),
    buildQuestion(`Which action best fits the professional expectations of ${course.title}?`, course.bestPractices[3], practicePool, `${course.bestPractices[3]} reflects the kind of disciplined behaviour the course is preparing learners for.`, 'Best Practices', 12),
    buildQuestion(`Which search term is the strongest fit for finding ${course.title} inside the app?`, course.searchTerms[0], searchPool, `${course.searchTerms[0]} is one of the search phrases students should use to find this course.`, 'Search Keywords', 13),
    buildQuestion(`If a learner wants ${course.title}, which keyword should they try first?`, course.searchTerms[1], searchPool, `${course.searchTerms[1]} is directly tied to the course focus and is a valid app search keyword.`, 'Search Keywords', 14),
    buildQuestion(`Which search phrase would help surface ${course.title} in the catalog?`, course.searchTerms[2], searchPool, `${course.searchTerms[2]} is intentionally included so students know what to search for.`, 'Search Keywords', 15),
    buildQuestion(`A student exploring options related to ${course.title} should search which phrase?`, course.searchTerms[3], searchPool, `${course.searchTerms[3]} is one of the guided search phrases connected to this course.`, 'Search Keywords', 16),
    buildQuestion(`Which role is a realistic next step after completing ${course.title}?`, course.careerOutcomes[0], careerPool, `${course.careerOutcomes[0]} is one of the career directions connected to ${course.title}.`, 'Career Outcomes', 17),
    buildQuestion(`Which job path best aligns with the skills from ${course.title}?`, course.careerOutcomes[1], careerPool, `${course.careerOutcomes[1]} is a career outcome that matches the course content.`, 'Career Outcomes', 18),
    buildQuestion(`Which learner goal fits the workplace value of ${course.title}?`, course.careerOutcomes[2], careerPool, `${course.careerOutcomes[2]} is an example of the kind of role this course helps prepare for.`, 'Career Outcomes', 19),
    buildQuestion(`Which role would most likely use the skills taught in ${course.title}?`, course.careerOutcomes[3], careerPool, `${course.careerOutcomes[3]} is an aligned outcome because the course teaches the supporting skills for that work.`, 'Career Outcomes', 20),
  ];
}

async function repairCourseExam(courseSeed: CuratedCourse, catalog: CuratedCourse[]) {
  const course = await prisma.course.findFirst({
    where: { title: courseSeed.title },
    select: {
      id: true,
      exam: { select: { id: true } },
    },
  });

  if (!course) {
    console.log(`- Skipped ${courseSeed.title}: course not found`);
    return false;
  }

  const examId = course.exam?.id ?? (
    await prisma.courseExam.create({
      data: {
        courseId: course.id,
        title: `${courseSeed.title} Final Exam`,
        passMark: 80,
      },
      select: { id: true },
    })
  ).id;

  const questions = buildExamQuestions(courseSeed, catalog);

  await prisma.$transaction([
    prisma.examAttempt.deleteMany({ where: { examId, passed: false } }),
    prisma.examQuestion.deleteMany({ where: { examId } }),
    prisma.courseExam.update({
      where: { id: examId },
      data: {
        title: `${courseSeed.title} Final Exam`,
        passMark: 80,
      },
    }),
    prisma.examQuestion.createMany({
      data: questions.map((question) => ({
        examId,
        question: question.question,
        options: question.options,
        correctIndex: question.correctIndex,
        explanation: question.explanation,
        topic: question.topic,
        order: question.order,
      })),
    }),
  ]);

  console.log(`- Repaired ${courseSeed.title}: ${questions.length} course-aligned questions`);
  return true;
}

async function main() {
  console.log('Repairing curated course final exams...\n');

  let repaired = 0;
  for (const course of CURATED_COURSES) {
    if (await repairCourseExam(course, CURATED_COURSES)) {
      repaired += 1;
    }
  }

  console.log(`\nDone. Repaired ${repaired} curated course exams.`);
  console.log('Failed exam attempts were cleared so learners are not stuck behind stale cooldowns.');
}

main()
  .catch((err) => {
    console.error('Exam repair failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });