import { PrismaClient, Difficulty, Role } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

type VideoSeed = {
  videoId: string;
  title: string;
  duration: string;
  channel: string;
};

type CourseSeed = {
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  certificatePrice: number | null;
  language: string;
  tags: string[];
  searchTerms: [string, string, string, string];
  careerOutcomes: [string, string, string, string];
  coreSkills: [string, string, string, string];
  tools: [string, string, string, string];
  bestPractices: [string, string, string, string];
  introVideo: VideoSeed;
  fullVideo: VideoSeed;
};

type PathwaySeed = {
  slug: string;
  title: string;
  description: string;
  estimatedHours: number;
  courseTitles: string[];
};

type ExamQuestionSeed = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  order: number;
};

const BADGE_DEFINITIONS = [
  { name: 'First Steps', description: 'Complete your very first lesson.', iconUrl: '/badges/first-steps.svg', criteria: { type: 'lesson_complete', count: 1 } },
  { name: 'Course Graduate', description: 'Complete your first full course.', iconUrl: '/badges/course-graduate.svg', criteria: { type: 'course_complete', count: 1 } },
  { name: 'Triple Crown', description: 'Complete three courses.', iconUrl: '/badges/triple-crown.svg', criteria: { type: 'course_complete', count: 3 } },
  { name: 'Centurion', description: 'Complete 100 lessons.', iconUrl: '/badges/centurion.svg', criteria: { type: 'lesson_complete', count: 100 } },
  { name: 'Week Warrior', description: 'Maintain a 7-day learning streak.', iconUrl: '/badges/week-warrior.svg', criteria: { type: 'streak_days', count: 7 } },
  { name: 'Month Master', description: 'Maintain a 30-day learning streak.', iconUrl: '/badges/month-master.svg', criteria: { type: 'streak_days', count: 30 } },
  { name: 'XP Novice', description: 'Earn your first 100 XP.', iconUrl: '/badges/xp-novice.svg', criteria: { type: 'xp_total', threshold: 100 } },
  { name: 'XP Adept', description: 'Accumulate 500 XP.', iconUrl: '/badges/xp-adept.svg', criteria: { type: 'xp_total', threshold: 500 } },
  { name: 'XP Master', description: 'Accumulate 2000 XP.', iconUrl: '/badges/xp-master.svg', criteria: { type: 'xp_total', threshold: 2000 } },
  { name: 'Enrolled', description: 'Enroll in your first course.', iconUrl: '/badges/enrolled.svg', criteria: { type: 'first_enrollment' } },
  { name: 'Social Butterfly', description: 'Follow 10 other learners or instructors.', iconUrl: '/badges/social-butterfly.svg', criteria: { type: 'social_follow', count: 10 } },
  { name: 'Polyglot', description: 'Complete courses in three different languages.', iconUrl: '/badges/polyglot.svg', criteria: { type: 'course_complete_languages', count: 3 } },
] as const;

const TEST_USERS = {
  learner: {
    email: 'learner@example.com',
    password: 'Learner1234!',
    displayName: 'Alex Learner',
    role: Role.LEARNER,
    bio: 'Focused on practical career pathways and job-ready learning.',
    avatarUrl: 'https://api.dicebear.com/8.x/avataaars/svg?seed=learner',
  },
  instructor: {
    email: 'instructor@example.com',
    password: 'Instructor1234!',
    displayName: 'Career Pathways Instructor',
    role: Role.INSTRUCTOR,
    bio: 'Curates job-ready video courses across coding, AI, health, safety, business, and care work.',
    avatarUrl: 'https://api.dicebear.com/8.x/avataaars/svg?seed=instructor',
  },
} as const;

const CURATED_COURSES: CourseSeed[] = [
  {
    title: 'HTML & CSS Fundamentals',
    description: 'Build accessible, responsive web pages with semantic HTML, modern CSS, Flexbox, and Grid.',
    category: 'Coding',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['html', 'css', 'responsive', 'frontend', 'coding'],
    searchTerms: ['html', 'css', 'responsive design', 'frontend'],
    careerOutcomes: ['junior front-end developer', 'website content editor', 'web designer support', 'digital publishing assistant'],
    coreSkills: ['semantic HTML structure', 'CSS selectors and typography', 'Flexbox and Grid layouts', 'responsive page design'],
    tools: ['HTML5', 'CSS3', 'Flexbox', 'CSS Grid'],
    bestPractices: ['start with semantic markup', 'test layouts on mobile screens', 'use reusable utility classes', 'keep styles readable and consistent'],
    introVideo: { videoId: 'qz0aGYrrlhU', title: 'HTML Tutorial for Beginners: HTML Crash Course', duration: '1h 9m 34s', channel: 'Programming with Mosh' },
    fullVideo: { videoId: 'a_iQb1lnAEQ', title: 'Learn HTML & CSS – Full Course for Beginners', duration: '5h 21m 44s', channel: 'freeCodeCamp.org' },
  },
  {
    title: 'JavaScript for Beginners',
    description: 'Learn core JavaScript, DOM interaction, arrays, objects, events, and async browser workflows.',
    category: 'Coding',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['javascript', 'dom', 'browser', 'frontend', 'coding'],
    searchTerms: ['javascript', 'dom', 'browser scripting', 'web basics'],
    careerOutcomes: ['junior web developer', 'frontend support developer', 'QA automation trainee', 'technical support analyst'],
    coreSkills: ['JavaScript syntax and variables', 'DOM manipulation', 'arrays and objects', 'async browser requests'],
    tools: ['JavaScript', 'DOM API', 'Fetch API', 'browser developer tools'],
    bestPractices: ['break features into small functions', 'use strict equality checks', 'test code in the browser console', 'handle async failures clearly'],
    introVideo: { videoId: 'W6NZfCO5SIk', title: 'JavaScript Course for Beginners – Your First Step to Web Development', duration: '48m 17s', channel: 'Programming with Mosh' },
    fullVideo: { videoId: 'PkZNo7MFNFg', title: 'Learn JavaScript - Full Course for Beginners', duration: '3h 26m 43s', channel: 'freeCodeCamp.org' },
  },
  {
    title: 'React.js Essentials',
    description: 'Build interactive user interfaces with components, props, hooks, state management, and React app structure.',
    category: 'Coding',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: 20,
    language: 'en',
    tags: ['react', 'jsx', 'hooks', 'frontend', 'coding'],
    searchTerms: ['react', 'hooks', 'jsx', 'component-based ui'],
    careerOutcomes: ['react developer', 'front-end developer', 'product UI developer', 'javascript application developer'],
    coreSkills: ['component-based UI design', 'props and state management', 'React hooks', 'single-page application flow'],
    tools: ['React', 'JSX', 'useState', 'useEffect'],
    bestPractices: ['keep components focused and small', 'lift state only when needed', 'reuse UI patterns consistently', 'test loading and error states'],
    introVideo: { videoId: 'SqcY0GlETPk', title: 'React Tutorial for Beginners', duration: '1h 20m 4s', channel: 'Programming with Mosh' },
    fullVideo: { videoId: 'bMknfKXIFA8', title: 'React Course - Beginner\'s Tutorial for React JavaScript Library [2022]', duration: '11h 55m 28s', channel: 'freeCodeCamp.org' },
  },
  {
    title: 'Node.js Backend Development',
    description: 'Create backend services with Node.js, Express, routing, middleware, and data-driven API design.',
    category: 'Coding',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: 20,
    language: 'en',
    tags: ['nodejs', 'express', 'api', 'backend', 'coding'],
    searchTerms: ['node', 'express', 'backend api', 'server-side javascript'],
    careerOutcomes: ['backend developer', 'API developer', 'full-stack junior developer', 'platform support engineer'],
    coreSkills: ['Express route design', 'middleware flow', 'REST API structure', 'database-backed server logic'],
    tools: ['Node.js', 'Express', 'REST APIs', 'Prisma'],
    bestPractices: ['validate every request payload', 'separate routes from business logic', 'return clear HTTP errors', 'protect private routes with authentication'],
    introVideo: { videoId: 'TlB_eWDSMt4', title: 'Node.js Tutorial for Beginners: Learn Node in 1 Hour', duration: '1h 18m 16s', channel: 'Programming with Mosh' },
    fullVideo: { videoId: 'Oe421EPjeBE', title: 'Node.js and Express.js - Full Course', duration: '8h 16m 48s', channel: 'freeCodeCamp.org' },
  },
  {
    title: 'Generative AI Foundations',
    description: 'Understand generative AI, prompt design, common use cases, workflow patterns, and responsible AI basics.',
    category: 'AI',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['generative ai', 'prompt engineering', 'llm', 'ai tools', 'ai'],
    searchTerms: ['generative ai', 'prompt engineering', 'llm basics', 'ai tools'],
    careerOutcomes: ['AI operations assistant', 'prompt design specialist', 'AI workflow coordinator', 'digital productivity analyst'],
    coreSkills: ['prompt design basics', 'generative AI use cases', 'output evaluation', 'responsible AI decision-making'],
    tools: ['large language models', 'prompt templates', 'AI copilots', 'retrieval workflows'],
    bestPractices: ['define context before prompting', 'iterate prompts with examples', 'verify outputs before using them', 'avoid sharing sensitive data with public tools'],
    introVideo: { videoId: 'NRmAXDWJVnU', title: 'Generative AI Explained In 5 Minutes | What Is GenAI?', duration: '5m 2s', channel: 'Simplilearn' },
    fullVideo: { videoId: 'YFJ-WFw7VH0', title: 'Learn Generative AI Full Course Free | Gen AI Crash Course 2026', duration: '10h 57m 48s', channel: 'Intellipaat' },
  },
  {
    title: 'Machine Learning Fundamentals',
    description: 'Learn supervised learning, evaluation basics, datasets, features, and the workflow behind practical ML projects.',
    category: 'AI',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: 20,
    language: 'en',
    tags: ['machine learning', 'python', 'scikit-learn', 'models', 'ai'],
    searchTerms: ['machine learning', 'ml basics', 'python models', 'model evaluation'],
    careerOutcomes: ['junior data scientist', 'machine learning analyst', 'AI model support specialist', 'analytics engineer'],
    coreSkills: ['supervised learning concepts', 'dataset preparation', 'model evaluation', 'feature selection basics'],
    tools: ['Python', 'scikit-learn', 'Jupyter notebooks', 'training datasets'],
    bestPractices: ['separate training and test data', 'measure model performance objectively', 'watch for overfitting', 'document feature choices and assumptions'],
    introVideo: { videoId: 'ukzFI9rgwfU', title: 'Machine Learning | What Is Machine Learning? | Introduction To Machine Learning | 2026', duration: '7m 52s', channel: 'Simplilearn' },
    fullVideo: { videoId: 'i_LwzRVP7bg', title: 'Machine Learning for Everybody – Full Course', duration: '3h 53m 53s', channel: 'freeCodeCamp.org' },
  },
  {
    title: 'Business Communication & Workplace English',
    description: 'Improve professional communication for emails, meetings, customer interactions, and everyday business writing.',
    category: 'Business',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['business communication', 'workplace english', 'email writing', 'meetings', 'business'],
    searchTerms: ['business communication', 'workplace english', 'professional emails', 'meeting language'],
    careerOutcomes: ['office administrator', 'customer service coordinator', 'operations assistant', 'team support officer'],
    coreSkills: ['professional email writing', 'meeting communication', 'clear workplace vocabulary', 'presentation structure'],
    tools: ['email templates', 'meeting notes', 'presentation decks', 'business vocabulary lists'],
    bestPractices: ['match tone to the audience', 'keep messages concise and direct', 'end communications with clear actions', 'proofread before sending workplace messages'],
    introVideo: { videoId: '10YgTqd9M9Y', title: 'Introduction to Business Communication 2026 | Business Communication Tutorial', duration: '51m 24s', channel: 'Simplilearn' },
    fullVideo: { videoId: 'SQkLPyCh5T0', title: 'Business English: Master Communication Skills', duration: '3h 24m 44s', channel: 'LearningEnglishPRO' },
  },
  {
    title: 'Project Management Fundamentals',
    description: 'Plan work, manage timelines, coordinate stakeholders, and track risks with practical project management foundations.',
    category: 'Business',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: 20,
    language: 'en',
    tags: ['project management', 'planning', 'stakeholders', 'delivery', 'business'],
    searchTerms: ['project management', 'project planning', 'risk register', 'stakeholder management'],
    careerOutcomes: ['project coordinator', 'operations coordinator', 'delivery assistant', 'team lead'],
    coreSkills: ['project scoping', 'timeline planning', 'stakeholder communication', 'risk tracking'],
    tools: ['project charter', 'work breakdown structure', 'Gantt chart', 'sprint board'],
    bestPractices: ['define scope before starting delivery', 'surface risks early', 'keep stakeholder updates predictable', 'review milestones against real progress'],
    introVideo: { videoId: 'ZKOL-rZ79gs', title: 'Project Management Simplified: Learn The Fundamentals of PMI\'s Framework', duration: '48m 19s', channel: 'Deniz Sasal' },
    fullVideo: { videoId: 'uWPIsaYpY7U', title: 'Project Management Full Course In 8 Hours | Project Management Training', duration: '8h 6m 6s', channel: 'Simplilearn' },
  },
  {
    title: 'Workplace Health & Safety Essentials',
    description: 'Build core safety awareness for workplaces by learning hazards, controls, PPE, reporting, and safe routines.',
    category: 'Health & Safety',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['health and safety', 'hazard awareness', 'ppe', 'risk control', 'safety'],
    searchTerms: ['health and safety', 'hazard awareness', 'risk assessment', 'workplace safety'],
    careerOutcomes: ['site safety assistant', 'warehouse team member', 'care environment support worker', 'operations floor staff'],
    coreSkills: ['hazard identification', 'risk control basics', 'incident reporting', 'PPE awareness'],
    tools: ['risk assessment checklist', 'incident log', 'hazard register', 'PPE guide'],
    bestPractices: ['report hazards immediately', 'follow the hierarchy of controls', 'wear the right PPE for the task', 'review safety procedures before starting work'],
    introVideo: { videoId: 'SfUf2I8eEGs', title: 'Health and Safety Awareness in the Workplace', duration: '31m 22s', channel: 'FQM Limited' },
    fullVideo: { videoId: 'CrxR5uSRs6M', title: 'Health Safety & Environmental Management (HSE-M LEVEL1-3)PT 1', duration: '1h 0m 7s', channel: 'Exford Global Consult Limited' },
  },
  {
    title: 'First Aid & Emergency Response',
    description: 'Learn essential first-aid responses, CPR basics, scene safety, and how to act decisively in emergencies.',
    category: 'Health & Safety',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['first aid', 'emergency response', 'cpr', 'aed', 'safety'],
    searchTerms: ['first aid', 'cpr', 'aed', 'emergency response'],
    careerOutcomes: ['community support worker', 'school support staff', 'workplace first-aid contact', 'sports assistant'],
    coreSkills: ['scene assessment', 'CPR awareness', 'choking response', 'bleeding and injury support'],
    tools: ['first aid kit', 'AED', 'recovery position', 'emergency call process'],
    bestPractices: ['check for danger before helping', 'call emergency services early', 'follow first-aid steps in order', 'stay calm and communicate clearly'],
    introVideo: { videoId: 'xoXZCDH2bIU', title: 'CPR & AED Refresher Course with Nurse Eunice [Adult, Child, and Infant]', duration: '22m 11s', channel: 'Florida Training Academy' },
    fullVideo: { videoId: 'f2_oj5toBlI', title: 'Basic First Aid Training UK (Updated 2023)', duration: '1h 10m 8s', channel: 'First Aid Guru' },
  },
  {
    title: 'NDIS Support Worker Foundations',
    description: 'Learn Australian participant rights, safeguarding, documentation, and professional support-worker responsibilities in disability care.',
    category: 'NDIS Care',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: 20,
    language: 'en',
    tags: ['ndis', 'support worker', 'disability support', 'safeguarding', 'care'],
    searchTerms: ['ndis', 'support worker', 'disability support', 'support coordination'],
    careerOutcomes: ['NDIS support worker', 'disability support assistant', 'support coordination assistant', 'community care worker'],
    coreSkills: ['participant rights and choice', 'safeguarding awareness', 'support documentation', 'goal-based client support'],
    tools: ['support plans', 'progress notes', 'safeguards framework', 'participant goals'],
    bestPractices: ['respect participant choice and control', 'document services clearly', 'escalate safety concerns promptly', 'follow current NDIS practice standards and provider policies'],
    introVideo: { videoId: 'cwECFlpDKZo', title: 'NDIS Quality and Safeguards Framework', duration: '1h 6m 12s', channel: 'DARU' },
    fullVideo: { videoId: '0LaGn3BahlE', title: 'DDD Support Coordination Orientation Training Day 2 part 1', duration: '1h 41m 9s', channel: 'TheNJDHS' },
  },
  {
    title: 'Personal Care Assistant Essentials',
    description: 'Prepare for personal-care and caregiving work with hygiene support, client communication, observation, and care routines that must always be matched to care plans and provider training.',
    category: 'NDIS Care',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['personal care', 'caregiver', 'pca', 'client support', 'care'],
    searchTerms: ['personal care', 'caregiver', 'pca', 'home care worker'],
    careerOutcomes: ['personal care assistant', 'caregiver', 'home care worker', 'aged care support worker'],
    coreSkills: ['personal hygiene assistance', 'care routine support', 'client observation and reporting', 'respectful communication'],
    tools: ['care plan', 'PPE', 'mobility aid', 'shift handover notes'],
    bestPractices: ['preserve dignity during care tasks', 'follow infection control steps', 'observe and report changes early', 'follow care plans, provider policies, and current manual-handling guidance'],
    introVideo: { videoId: 'qaxyCzYvCzQ', title: 'PCA Training', duration: '1h 2m 59s', channel: 'Civility Home Care' },
    fullVideo: { videoId: 'x53B_Z2Z574', title: 'All CNA Skills | Step-by-Step CNA Skills Review with Nurse Eunice', duration: '2h 49m 54s', channel: 'Florida Training Academy' },
  },
];

const PATHWAYS: PathwaySeed[] = [
  {
    slug: 'coding-job-starter',
    title: 'Coding Job Starter',
    description: 'Start with browser fundamentals, then move into React and backend APIs. Search for html, javascript, react, and node.',
    estimatedHours: 48,
    courseTitles: [
      'HTML & CSS Fundamentals',
      'JavaScript for Beginners',
      'React.js Essentials',
      'Node.js Backend Development',
    ],
  },
  {
    slug: 'ai-practical-foundations',
    title: 'AI Practical Foundations',
    description: 'Learn generative AI workflows first, then build a solid machine-learning base. Search for generative ai, prompt engineering, and machine learning.',
    estimatedHours: 28,
    courseTitles: ['Generative AI Foundations', 'Machine Learning Fundamentals'],
  },
  {
    slug: 'business-operations-track',
    title: 'Business Operations Track',
    description: 'Improve communication first, then plan and deliver work like a coordinator. Search for business communication and project management.',
    estimatedHours: 18,
    courseTitles: ['Business Communication & Workplace English', 'Project Management Fundamentals'],
  },
  {
    slug: 'health-and-safety-readiness',
    title: 'Health & Safety Readiness',
    description: 'Build workplace safety awareness and practical emergency-response confidence. Search for health and safety, first aid, cpr, and emergency response.',
    estimatedHours: 10,
    courseTitles: ['Workplace Health & Safety Essentials', 'First Aid & Emergency Response'],
  },
  {
    slug: 'ndis-care-support-track',
    title: 'NDIS Care Support Track',
    description: 'Focus on disability support, participant safety, and personal care skills. Search for ndis, support worker, caregiver, and personal care.',
    estimatedHours: 16,
    courseTitles: ['NDIS Support Worker Foundations', 'Personal Care Assistant Essentials'],
  },
];

function toEmbedUrl(videoId: string): string {
  return `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`;
}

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

function buildLessonNotes(course: CourseSeed, type: 'intro' | 'full'): string {
  const video = type === 'intro' ? course.introVideo : course.fullVideo;
  const label = type === 'intro' ? 'Course Introduction' : 'Full Video Course';
  const guidance = type === 'intro'
    ? 'Watch this first to understand the role, the core topics, and what to search for in the app before you dive into the longer lesson.'
    : 'Use this long-form video as your main study session. Pause often, take notes, and then use the final exam to check whether the course content has stuck.';

  const complianceNotes = course.category === 'NDIS Care'
    ? [
        '',
        'Australian care note:',
        course.title === 'NDIS Support Worker Foundations'
          ? '- Pair this lesson with current NDIS Practice Standards, provider induction, incident reporting rules, and participant-specific support plans before applying it at work.'
          : '- Treat these care routines as transferable foundations only. Always confirm tasks against participant care plans, employer induction, infection-control policy, and manual-handling training before practice.',
        '- Never perform medication support, transfers, restrictive-practice tasks, or other regulated duties without current workplace authorisation and local training.',
      ]
    : [];

  return [
    `${label}: ${course.title}`,
    '',
    guidance,
    '',
    'What this course focuses on:',
    ...course.coreSkills.map((item) => `- ${item}`),
    '',
    'Search terms to use in Codex:',
    ...course.searchTerms.map((item) => `- ${item}`),
    '',
    'Career directions linked to this course:',
    ...course.careerOutcomes.map((item) => `- ${item}`),
    ...complianceNotes,
    '',
    `Video source: ${video.title} (${video.duration}) — ${video.channel}`,
  ].join('\n');
}

function buildExamQuestions(course: CourseSeed, catalog: CourseSeed[]): ExamQuestionSeed[] {
  const skillPool = catalog.flatMap((item) => item.coreSkills);
  const toolPool = catalog.flatMap((item) => item.tools);
  const practicePool = catalog.flatMap((item) => item.bestPractices);
  const searchPool = catalog.flatMap((item) => item.searchTerms);
  const careerPool = catalog.flatMap((item) => item.careerOutcomes);

  return [
    buildQuestion(
      `Which skill is directly taught in ${course.title}?`,
      course.coreSkills[0],
      skillPool,
      `${course.coreSkills[0]} is one of the direct skills learners are expected to practice in ${course.title}.`,
      'Course Skills',
      1,
    ),
    buildQuestion(
      `A learner reviewing ${course.title} should expect to study which topic?`,
      course.coreSkills[1],
      skillPool,
      `${course.coreSkills[1]} is explicitly part of the course focus for ${course.title}.`,
      'Course Skills',
      2,
    ),
    buildQuestion(
      `Which idea belongs in the final exam for ${course.title}?`,
      course.coreSkills[2],
      skillPool,
      `${course.coreSkills[2]} is central enough to belong in the course-aligned final exam.`,
      'Course Skills',
      3,
    ),
    buildQuestion(
      `Which capability would best fit the learning outcomes for ${course.title}?`,
      course.coreSkills[3],
      skillPool,
      `${course.coreSkills[3]} is one of the core abilities the course is built around.`,
      'Course Skills',
      4,
    ),
    buildQuestion(
      `Which tool or framework is explicitly used in ${course.title}?`,
      course.tools[0],
      toolPool,
      `${course.tools[0]} is named as a key tool within ${course.title}.`,
      'Tools And Workflow',
      5,
    ),
    buildQuestion(
      `Which item is part of the working toolkit for ${course.title}?`,
      course.tools[1],
      toolPool,
      `${course.tools[1]} appears in the learning toolkit for this course.`,
      'Tools And Workflow',
      6,
    ),
    buildQuestion(
      `A student completing ${course.title} should become familiar with which tool or asset?`,
      course.tools[2],
      toolPool,
      `${course.tools[2]} supports the practical workflow for ${course.title}.`,
      'Tools And Workflow',
      7,
    ),
    buildQuestion(
      `Which option best matches the working environment of ${course.title}?`,
      course.tools[3],
      toolPool,
      `${course.tools[3]} is part of the toolset or process used in ${course.title}.`,
      'Tools And Workflow',
      8,
    ),
    buildQuestion(
      `What is the best study habit for a learner taking ${course.title}?`,
      course.bestPractices[0],
      practicePool,
      `${course.bestPractices[0]} matches the way learners should approach this course in practice.`,
      'Best Practices',
      9,
    ),
    buildQuestion(
      `Which behaviour best reflects the standards of ${course.title}?`,
      course.bestPractices[1],
      practicePool,
      `${course.bestPractices[1]} is aligned with the standards and habits taught by this course.`,
      'Best Practices',
      10,
    ),
    buildQuestion(
      `Which approach should a student apply while working through ${course.title}?`,
      course.bestPractices[2],
      practicePool,
      `${course.bestPractices[2]} helps learners study and apply the course material correctly.`,
      'Best Practices',
      11,
    ),
    buildQuestion(
      `Which action best fits the professional expectations of ${course.title}?`,
      course.bestPractices[3],
      practicePool,
      `${course.bestPractices[3]} reflects the kind of disciplined behaviour the course is preparing learners for.`,
      'Best Practices',
      12,
    ),
    buildQuestion(
      `Which search term is the strongest fit for finding ${course.title} inside the app?`,
      course.searchTerms[0],
      searchPool,
      `${course.searchTerms[0]} is one of the search phrases students should use to find this course.`,
      'Search Keywords',
      13,
    ),
    buildQuestion(
      `If a learner wants ${course.title}, which keyword should they try first?`,
      course.searchTerms[1],
      searchPool,
      `${course.searchTerms[1]} is directly tied to the course focus and is a valid app search keyword.`,
      'Search Keywords',
      14,
    ),
    buildQuestion(
      `Which search phrase would help surface ${course.title} in the catalog?`,
      course.searchTerms[2],
      searchPool,
      `${course.searchTerms[2]} is intentionally included so students know what to search for.`,
      'Search Keywords',
      15,
    ),
    buildQuestion(
      `A student exploring ${course.category} options should search which phrase to find ${course.title}?`,
      course.searchTerms[3],
      searchPool,
      `${course.searchTerms[3]} is one of the guided search phrases connected to this course.`,
      'Search Keywords',
      16,
    ),
    buildQuestion(
      `Which role is a realistic next step after completing ${course.title}?`,
      course.careerOutcomes[0],
      careerPool,
      `${course.careerOutcomes[0]} is one of the career directions connected to ${course.title}.`,
      'Career Outcomes',
      17,
    ),
    buildQuestion(
      `Which job path best aligns with the skills from ${course.title}?`,
      course.careerOutcomes[1],
      careerPool,
      `${course.careerOutcomes[1]} is a career outcome that matches the course content.`,
      'Career Outcomes',
      18,
    ),
    buildQuestion(
      `Which learner goal fits the workplace value of ${course.title}?`,
      course.careerOutcomes[2],
      careerPool,
      `${course.careerOutcomes[2]} is an example of the kind of role this course helps prepare for.`,
      'Career Outcomes',
      19,
    ),
    buildQuestion(
      `Which role would most likely use the skills taught in ${course.title}?`,
      course.careerOutcomes[3],
      careerPool,
      `${course.careerOutcomes[3]} is an aligned outcome because the course teaches the supporting skills for that work.`,
      'Career Outcomes',
      20,
    ),
  ];
}

async function seedBadges(): Promise<void> {
  for (const definition of BADGE_DEFINITIONS) {
    await prisma.badge.upsert({
      where: { name: definition.name },
      update: {
        description: definition.description,
        iconUrl: definition.iconUrl,
        criteria: definition.criteria,
      },
      create: {
        name: definition.name,
        description: definition.description,
        iconUrl: definition.iconUrl,
        criteria: definition.criteria,
      },
    });
  }
}

async function ensureUser(user: typeof TEST_USERS.learner | typeof TEST_USERS.instructor) {
  const passwordHash = await bcrypt.hash(user.password, 10);

  return prisma.user.upsert({
    where: { email: user.email },
    update: {
      displayName: user.displayName,
      passwordHash,
      role: user.role,
      bio: user.bio,
      avatarUrl: user.avatarUrl,
    },
    create: {
      email: user.email,
      displayName: user.displayName,
      passwordHash,
      role: user.role,
      bio: user.bio,
      avatarUrl: user.avatarUrl,
    },
  });
}

async function seedUsers() {
  const learner = await ensureUser(TEST_USERS.learner);
  const instructor = await ensureUser(TEST_USERS.instructor);

  await prisma.xPRecord.upsert({
    where: { userId: learner.id },
    update: {},
    create: { userId: learner.id, total: 0, level: 1 },
  });

  await prisma.xPRecord.upsert({
    where: { userId: instructor.id },
    update: {},
    create: { userId: instructor.id, total: 0, level: 1 },
  });

  return { learner, instructor };
}

async function upsertCourse(instructorId: string, course: CourseSeed) {
  const existing = await prisma.course.findFirst({
    where: { title: course.title },
    select: { id: true },
  });

  const data = {
    instructorId,
    title: course.title,
    description: course.description,
    category: course.category,
    difficulty: course.difficulty,
    certificatePrice: course.certificatePrice,
    language: course.language,
    tags: unique([...course.tags, ...course.searchTerms]),
    published: true,
  };

  if (existing) {
    return prisma.course.update({
      where: { id: existing.id },
      data,
      select: { id: true, title: true },
    });
  }

  return prisma.course.create({
    data,
    select: { id: true, title: true },
  });
}

async function resetCourseContent(courseId: string): Promise<void> {
  const lessonIds = (await prisma.lesson.findMany({
    where: { courseId },
    select: { id: true },
  })).map((lesson) => lesson.id);

  if (lessonIds.length > 0) {
    const questionIds = (await prisma.quizQuestion.findMany({
      where: { lessonId: { in: lessonIds } },
      select: { id: true },
    })).map((question) => question.id);

    if (questionIds.length > 0) {
      await prisma.quizAttempt.deleteMany({ where: { questionId: { in: questionIds } } });
      await prisma.quizQuestion.deleteMany({ where: { id: { in: questionIds } } });
    }

    await prisma.lessonProgress.deleteMany({ where: { lessonId: { in: lessonIds } } });
    await prisma.lesson.deleteMany({ where: { id: { in: lessonIds } } });
  }

  const exam = await prisma.courseExam.findUnique({
    where: { courseId },
    select: { id: true },
  });

  if (exam) {
    await prisma.examAttempt.deleteMany({ where: { examId: exam.id } });
    await prisma.examQuestion.deleteMany({ where: { examId: exam.id } });
    await prisma.courseExam.delete({ where: { id: exam.id } });
  }

  const certificateIds = (await prisma.certificate.findMany({
    where: { courseId },
    select: { id: true },
  })).map((certificate) => certificate.id);

  if (certificateIds.length > 0) {
    await prisma.transaction.deleteMany({ where: { certificateId: { in: certificateIds } } });
    await prisma.certificate.deleteMany({ where: { id: { in: certificateIds } } });
  }

  await prisma.enrollment.updateMany({
    where: { courseId },
    data: { completedAt: null },
  });

  await prisma.courseReview.deleteMany({ where: { courseId } });
}

async function rebuildCourse(courseId: string, course: CourseSeed, catalog: CourseSeed[]): Promise<void> {
  await resetCourseContent(courseId);

  await prisma.lesson.create({
    data: {
      courseId,
      title: 'Course Introduction',
      contentType: 'VIDEO',
      contentUrl: toEmbedUrl(course.introVideo.videoId),
      textContent: buildLessonNotes(course, 'intro'),
      order: 1,
    },
  });

  await prisma.lesson.create({
    data: {
      courseId,
      title: 'Full Video Course',
      contentType: 'VIDEO',
      contentUrl: toEmbedUrl(course.fullVideo.videoId),
      textContent: buildLessonNotes(course, 'full'),
      order: 2,
    },
  });

  const exam = await prisma.courseExam.create({
    data: {
      courseId,
      title: `${course.title} Final Exam`,
      passMark: 80,
    },
  });

  const questions = buildExamQuestions(course, catalog);
  await prisma.examQuestion.createMany({
    data: questions.map((question) => ({
      examId: exam.id,
      question: question.question,
      options: question.options,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      topic: question.topic,
      order: question.order,
    })),
  });
}

async function seedPathways(courseIdsByTitle: Map<string, string>): Promise<void> {
  await prisma.pathwayEnrollment.deleteMany();
  await prisma.pathway.deleteMany();

  for (const pathway of PATHWAYS) {
    const milestones = pathway.courseTitles.map((title, index) => {
      const courseId = courseIdsByTitle.get(title);
      if (!courseId) {
        throw new Error(`Cannot create pathway ${pathway.slug} because ${title} was not seeded.`);
      }

      return {
        courseId,
        order: index + 1,
        title,
      };
    });

    await prisma.pathway.create({
      data: {
        slug: pathway.slug,
        title: pathway.title,
        description: pathway.description,
        estimatedHours: pathway.estimatedHours,
        milestones,
      },
    });
  }
}

async function main() {
  console.log('Rebuilding the course catalog for focused career pathways...\n');

  await seedBadges();
  const { instructor } = await seedUsers();

  const courseIdsByTitle = new Map<string, string>();

  for (const course of CURATED_COURSES) {
    const record = await upsertCourse(instructor.id, course);
    await rebuildCourse(record.id, course, CURATED_COURSES);
    courseIdsByTitle.set(course.title, record.id);
    console.log(`Seeded ${course.title} (${course.category})`);
  }

  const curatedTitles = CURATED_COURSES.map((course) => course.title);
  const hidden = await prisma.course.updateMany({
    where: { title: { notIn: curatedTitles } },
    data: { published: false },
  });

  await seedPathways(courseIdsByTitle);

  console.log(`\nPublished curated courses: ${CURATED_COURSES.length}`);
  console.log(`Hidden legacy courses: ${hidden.count}`);
  console.log(`Seeded pathways: ${PATHWAYS.length}`);
  console.log('Catalog categories: Coding, AI, Business, Health & Safety, NDIS Care');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());