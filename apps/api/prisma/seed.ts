/**
 * Database Seed Script
 * ====================
 * Populates the database with:
 *   1. All Badge definitions (achievement catalogue)
 *   2. Two test users — one Learner and one Instructor
 *   3. 20+ real free courses across different career paths
 *   4. 3-5 Lessons per course with actual text content
 *   5. XPRecord stubs for both test users
 *
 * Run with:
 *   pnpm --filter @elearning/api prisma db seed
 *
 * The script is idempotent — running it multiple times will not create
 * duplicate records because it uses upsert / findFirst throughout.
 */

import { PrismaClient, Difficulty, ContentType, Role } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

// ---------------------------------------------------------------------------
// Badge definitions
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Test users
// ---------------------------------------------------------------------------
const TEST_LEARNER = {
  email: 'learner@example.com',
  password: 'Learner1234!',
  displayName: 'Alex Learner',
  role: Role.LEARNER,
  bio: 'Passionate about web development and machine learning.',
  avatarUrl: 'https://api.dicebear.com/8.x/avataaars/svg?seed=learner',
};

const TEST_INSTRUCTOR = {
  email: 'instructor@example.com',
  password: 'Instructor1234!',
  displayName: 'Jordan Instructor',
  role: Role.INSTRUCTOR,
  bio: 'Full-stack engineer with 10 years of experience. Loves teaching.',
  avatarUrl: 'https://api.dicebear.com/8.x/avataaars/svg?seed=instructor',
};

// ---------------------------------------------------------------------------
// Course definitions — 20+ real free courses across career paths
// ---------------------------------------------------------------------------

interface LessonDef {
  title: string;
  order: number;
  textContent: string;
}

interface CourseDef {
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  certificatePrice: number | null;
  language: string;
  tags: string[];
  lessons: LessonDef[];
}

const COURSES: CourseDef[] = [
  // ── Web Development ──────────────────────────────────────────────────────
  {
    title: 'HTML & CSS Fundamentals',
    description: 'Build your first websites from scratch. Learn HTML structure, CSS styling, flexbox, grid, and responsive design. Based on freeCodeCamp curriculum.',
    category: 'Web Development',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['html', 'css', 'web', 'frontend', 'responsive'],
    lessons: [
      {
        title: 'Introduction to HTML',
        order: 1,
        textContent: `# Introduction to HTML\n\nHTML (HyperText Markup Language) is the backbone of every webpage. It defines the structure and content of a page using **elements** wrapped in tags.\n\n## Your First HTML Page\n\n\`\`\`html\n<!DOCTYPE html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <title>My First Page</title>\n  </head>\n  <body>\n    <h1>Hello, World!</h1>\n    <p>This is my first webpage.</p>\n  </body>\n</html>\n\`\`\`\n\n## Key Concepts\n- **Tags**: \`<tagname>content</tagname>\`\n- **Attributes**: Extra info inside the opening tag, e.g. \`<a href="https://example.com">\`\n- **Nesting**: Elements can contain other elements\n\nPractice: Create a page with a heading, two paragraphs, and a list of your hobbies.`,
      },
      {
        title: 'CSS Styling Basics',
        order: 2,
        textContent: `# CSS Styling Basics\n\nCSS (Cascading Style Sheets) controls how HTML elements look. You can change colors, fonts, spacing, and layout.\n\n## Selectors and Properties\n\n\`\`\`css\n/* Select all h1 elements */\nh1 {\n  color: #00f5ff;\n  font-size: 2rem;\n  font-family: 'Space Grotesk', sans-serif;\n}\n\n/* Select by class */\n.card {\n  background: rgba(255, 255, 255, 0.05);\n  border-radius: 12px;\n  padding: 1.5rem;\n}\n\`\`\`\n\n## The Box Model\nEvery element is a box with: **content → padding → border → margin**\n\n\`\`\`css\n.box {\n  width: 200px;\n  padding: 16px;\n  border: 2px solid #8b5cf6;\n  margin: 8px;\n}\n\`\`\`\n\nPractice: Style your HTML page from Lesson 1 with colors and fonts.`,
      },
      {
        title: 'Flexbox and Grid Layout',
        order: 3,
        textContent: `# Flexbox and Grid Layout\n\nModern CSS layout is powered by **Flexbox** (1D) and **Grid** (2D).\n\n## Flexbox\n\n\`\`\`css\n.nav {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 1rem;\n}\n\`\`\`\n\n## CSS Grid\n\n\`\`\`css\n.course-grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));\n  gap: 1.5rem;\n}\n\`\`\`\n\n## Responsive Design with Media Queries\n\n\`\`\`css\n@media (max-width: 768px) {\n  .nav {\n    flex-direction: column;\n  }\n}\n\`\`\`\n\nPractice: Build a responsive card grid that shows 3 columns on desktop and 1 on mobile.`,
      },
    ],
  },
  {
    title: 'JavaScript: The Complete Guide',
    description: 'Master JavaScript from variables to async/await. Covers ES6+, DOM manipulation, fetch API, and modern patterns. Based on MDN Web Docs curriculum.',
    category: 'Web Development',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['javascript', 'es6', 'dom', 'async', 'frontend'],
    lessons: [
      {
        title: 'Variables, Types, and Functions',
        order: 1,
        textContent: `# Variables, Types, and Functions\n\nJavaScript is the programming language of the web. Let's start with the fundamentals.\n\n## Variables\n\n\`\`\`js\n// Modern JS uses let and const (not var)\nconst name = 'NeuralLearn'; // cannot be reassigned\nlet score = 0;              // can be reassigned\n\`\`\`\n\n## Data Types\n- **String**: \`'hello'\`\n- **Number**: \`42\`, \`3.14\`\n- **Boolean**: \`true\`, \`false\`\n- **Array**: \`[1, 2, 3]\`\n- **Object**: \`{ key: 'value' }\`\n\n## Functions\n\n\`\`\`js\n// Arrow function (ES6+)\nconst greet = (name) => {\n  return \`Hello, \${name}!\`;\n};\n\nconsole.log(greet('Alex')); // Hello, Alex!\n\`\`\`\n\nPractice: Write a function that takes an array of numbers and returns their sum.`,
      },
      {
        title: 'DOM Manipulation',
        order: 2,
        textContent: `# DOM Manipulation\n\nThe DOM (Document Object Model) is a tree of HTML elements that JavaScript can read and modify.\n\n## Selecting Elements\n\n\`\`\`js\nconst heading = document.querySelector('h1');\nconst buttons = document.querySelectorAll('.btn');\n\`\`\`\n\n## Modifying Elements\n\n\`\`\`js\nheading.textContent = 'Welcome to NeuralLearn!';\nheading.style.color = '#00f5ff';\n\n// Add a class\nheading.classList.add('active');\n\`\`\`\n\n## Event Listeners\n\n\`\`\`js\nconst btn = document.querySelector('#enroll-btn');\nbtn.addEventListener('click', () => {\n  console.log('Enrolled!');\n  btn.textContent = 'Enrolled ✓';\n});\n\`\`\`\n\nPractice: Build a to-do list where you can add and remove items.`,
      },
      {
        title: 'Async JavaScript: Promises and Fetch',
        order: 3,
        textContent: `# Async JavaScript: Promises and Fetch\n\nModern web apps fetch data from APIs. JavaScript handles this asynchronously.\n\n## Promises\n\n\`\`\`js\nconst fetchUser = () => {\n  return new Promise((resolve, reject) => {\n    setTimeout(() => resolve({ name: 'Alex', xp: 500 }), 1000);\n  });\n};\n\`\`\`\n\n## Async/Await (cleaner syntax)\n\n\`\`\`js\nasync function loadCourses() {\n  try {\n    const response = await fetch('https://api.neurallearn.com/courses');\n    const data = await response.json();\n    console.log(data);\n  } catch (error) {\n    console.error('Failed to load courses:', error);\n  }\n}\n\`\`\`\n\nPractice: Fetch data from a public API (e.g. JSONPlaceholder) and display it on a page.`,
      },
    ],
  },
  {
    title: 'React.js Essentials',
    description: 'Master React 18 components, hooks, state management, and routing. Based on Meta open curriculum and official React docs.',
    category: 'Web Development',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: null,
    language: 'en',
    tags: ['react', 'hooks', 'jsx', 'state', 'frontend'],
    lessons: [
      {
        title: 'Components and JSX',
        order: 1,
        textContent: `# Components and JSX\n\nReact apps are built from **components** — reusable pieces of UI.\n\n## Your First Component\n\n\`\`\`tsx\ninterface CourseCardProps {\n  title: string;\n  instructor: string;\n  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';\n}\n\nfunction CourseCard({ title, instructor, difficulty }: CourseCardProps) {\n  return (\n    <div className="card">\n      <h3>{title}</h3>\n      <p>by {instructor}</p>\n      <span className={\`badge badge-\${difficulty.toLowerCase()}\`}>\n        {difficulty}\n      </span>\n    </div>\n  );\n}\n\`\`\`\n\n## JSX Rules\n- Return a single root element (or use \`<></>\` fragment)\n- Use \`className\` instead of \`class\`\n- JavaScript expressions go in \`{}\`\n\nPractice: Build a \`UserProfile\` component that shows a name, avatar, and XP level.`,
      },
      {
        title: 'useState and useEffect Hooks',
        order: 2,
        textContent: `# useState and useEffect Hooks\n\nHooks let you add state and side effects to function components.\n\n## useState\n\n\`\`\`tsx\nimport { useState } from 'react';\n\nfunction Counter() {\n  const [count, setCount] = useState(0);\n\n  return (\n    <div>\n      <p>Count: {count}</p>\n      <button onClick={() => setCount(count + 1)}>+1</button>\n    </div>\n  );\n}\n\`\`\`\n\n## useEffect\n\n\`\`\`tsx\nimport { useState, useEffect } from 'react';\n\nfunction CourseList() {\n  const [courses, setCourses] = useState([]);\n\n  useEffect(() => {\n    // Runs after the component mounts\n    fetch('/api/courses')\n      .then(r => r.json())\n      .then(data => setCourses(data));\n  }, []); // empty array = run once on mount\n\n  return <ul>{courses.map(c => <li key={c.id}>{c.title}</li>)}</ul>;\n}\n\`\`\`\n\nPractice: Build a search component that filters a list of courses as you type.`,
      },
      {
        title: 'React Router and Navigation',
        order: 3,
        textContent: `# React Router and Navigation\n\nReact Router enables client-side navigation without full page reloads.\n\n## Setup\n\n\`\`\`tsx\nimport { BrowserRouter, Routes, Route, Link } from 'react-router-dom';\n\nfunction App() {\n  return (\n    <BrowserRouter>\n      <nav>\n        <Link to="/">Home</Link>\n        <Link to="/courses">Courses</Link>\n      </nav>\n      <Routes>\n        <Route path="/" element={<HomePage />} />\n        <Route path="/courses" element={<CoursesPage />} />\n        <Route path="/courses/:id" element={<CourseDetailPage />} />\n      </Routes>\n    </BrowserRouter>\n  );\n}\n\`\`\`\n\n## Dynamic Routes\n\n\`\`\`tsx\nimport { useParams } from 'react-router-dom';\n\nfunction CourseDetailPage() {\n  const { id } = useParams();\n  // fetch course by id...\n  return <div>Course {id}</div>;\n}\n\`\`\`\n\nPractice: Build a multi-page app with a home page, courses list, and course detail page.`,
      },
    ],
  },
  {
    title: 'Node.js Backend Development',
    description: 'Build REST APIs with Node.js and Express. Learn routing, middleware, authentication, and database integration. Based on The Odin Project curriculum.',
    category: 'Web Development',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: null,
    language: 'en',
    tags: ['nodejs', 'express', 'api', 'backend', 'rest'],
    lessons: [
      {
        title: 'Node.js and Express Basics',
        order: 1,
        textContent: `# Node.js and Express Basics\n\nNode.js lets you run JavaScript on the server. Express is the most popular web framework for Node.\n\n## Your First Express Server\n\n\`\`\`js\nconst express = require('express');\nconst app = express();\n\napp.use(express.json()); // parse JSON bodies\n\n// GET /api/courses\napp.get('/api/courses', (req, res) => {\n  res.json([\n    { id: 1, title: 'React Essentials' },\n    { id: 2, title: 'Node.js Backend' },\n  ]);\n});\n\napp.listen(4000, () => {\n  console.log('Server running on http://localhost:4000');\n});\n\`\`\`\n\n## HTTP Methods\n- **GET** — retrieve data\n- **POST** — create data\n- **PUT/PATCH** — update data\n- **DELETE** — remove data\n\nPractice: Build a simple CRUD API for a to-do list.`,
      },
      {
        title: 'Middleware and Authentication',
        order: 2,
        textContent: `# Middleware and Authentication\n\nMiddleware functions run between the request and response. They're used for logging, auth, validation, and more.\n\n## Custom Middleware\n\n\`\`\`js\n// Logger middleware\nconst logger = (req, res, next) => {\n  console.log(\`\${req.method} \${req.path}\`);\n  next(); // pass to next middleware\n};\n\napp.use(logger);\n\`\`\`\n\n## JWT Authentication\n\n\`\`\`js\nconst jwt = require('jsonwebtoken');\n\n// Protect a route\nconst authenticate = (req, res, next) => {\n  const token = req.headers.authorization?.split(' ')[1];\n  if (!token) return res.status(401).json({ error: 'Unauthorized' });\n\n  try {\n    req.user = jwt.verify(token, process.env.JWT_SECRET);\n    next();\n  } catch {\n    res.status(401).json({ error: 'Invalid token' });\n  }\n};\n\napp.get('/api/me', authenticate, (req, res) => {\n  res.json(req.user);\n});\n\`\`\`\n\nPractice: Add JWT authentication to your CRUD API.`,
      },
      {
        title: 'Database Integration with Prisma',
        order: 3,
        textContent: `# Database Integration with Prisma\n\nPrisma is a modern ORM that makes database queries type-safe and easy.\n\n## Schema Definition\n\n\`\`\`prisma\nmodel Course {\n  id          String   @id @default(cuid())\n  title       String\n  description String\n  createdAt   DateTime @default(now())\n}\n\`\`\`\n\n## CRUD Operations\n\n\`\`\`ts\nimport { PrismaClient } from '@prisma/client';\nconst prisma = new PrismaClient();\n\n// Create\nconst course = await prisma.course.create({\n  data: { title: 'React Essentials', description: '...' },\n});\n\n// Read\nconst courses = await prisma.course.findMany({\n  where: { published: true },\n  orderBy: { createdAt: 'desc' },\n});\n\n// Update\nawait prisma.course.update({\n  where: { id: course.id },\n  data: { title: 'Updated Title' },\n});\n\`\`\`\n\nPractice: Connect your Express API to a PostgreSQL database using Prisma.`,
      },
    ],
  },
  {
    title: 'Full-Stack Web Development',
    description: 'Build complete web applications from frontend to backend. Covers React, Node.js, PostgreSQL, deployment, and CI/CD. Based on freeCodeCamp curriculum.',
    category: 'Web Development',
    difficulty: Difficulty.ADVANCED,
    certificatePrice: 19.99,
    language: 'en',
    tags: ['fullstack', 'react', 'nodejs', 'postgresql', 'deployment'],
    lessons: [
      {
        title: 'Full-Stack Architecture Overview',
        order: 1,
        textContent: `# Full-Stack Architecture Overview\n\nA full-stack application has three main layers:\n\n1. **Frontend** — React/Next.js (what users see)\n2. **Backend** — Node.js/Express (business logic, API)\n3. **Database** — PostgreSQL (persistent data storage)\n\n## Monorepo Structure\n\n\`\`\`\nmy-app/\n├── apps/\n│   ├── web/          # Next.js frontend\n│   └── api/          # Express backend\n├── packages/\n│   └── shared/       # Shared types and utilities\n└── package.json      # Root workspace config\n\`\`\`\n\n## Data Flow\n\n\`\`\`\nUser → React UI → fetch('/api/courses') → Express Router\n  → Controller → Service → Prisma → PostgreSQL\n  → JSON response → React state → UI update\n\`\`\`\n\nPractice: Sketch the architecture for a simple blog application.`,
      },
      {
        title: 'Authentication and Authorization',
        order: 2,
        textContent: `# Authentication and Authorization\n\n## Authentication vs Authorization\n- **Authentication**: Who are you? (login)\n- **Authorization**: What can you do? (permissions)\n\n## JWT Flow\n\n\`\`\`\n1. User submits email + password\n2. Server verifies credentials\n3. Server issues JWT access token (15min) + refresh token (7d)\n4. Client stores access token in memory\n5. Client sends token in Authorization header\n6. Server validates token on each request\n\`\`\`\n\n## RBAC (Role-Based Access Control)\n\n\`\`\`ts\nconst authorize = (...roles: Role[]) => {\n  return (req: Request, res: Response, next: NextFunction) => {\n    if (!roles.includes(req.user.role)) {\n      return res.status(403).json({ error: 'Forbidden' });\n    }\n    next();\n  };\n};\n\n// Only instructors and admins can create courses\nrouter.post('/courses', authenticate, authorize('INSTRUCTOR', 'ADMIN'), createCourse);\n\`\`\`\n\nPractice: Implement a complete auth system with registration, login, and protected routes.`,
      },
      {
        title: 'Deployment and CI/CD',
        order: 3,
        textContent: `# Deployment and CI/CD\n\n## Deploying to Production\n\n### Frontend (Vercel)\n\`\`\`bash\nnpm install -g vercel\nvercel --prod\n\`\`\`\n\n### Backend (Railway / Render)\n\`\`\`dockerfile\nFROM node:20-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --only=production\nCOPY . .\nEXPOSE 4000\nCMD ["node", "dist/index.js"]\n\`\`\`\n\n## GitHub Actions CI/CD\n\n\`\`\`yaml\nname: Deploy\non:\n  push:\n    branches: [main]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - run: npm test\n  deploy:\n    needs: test\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm run deploy\n\`\`\`\n\nPractice: Deploy your full-stack app to Vercel + Railway with automated CI/CD.`,
      },
    ],
  },
];

// ── Data Science & AI courses ────────────────────────────────────────────────
const DATA_SCIENCE_COURSES: CourseDef[] = [
  {
    title: 'Python for Data Science',
    description: 'Learn Python fundamentals and apply them to real data problems. Covers NumPy, Pandas, and data visualization. Based on Kaggle Learn curriculum.',
    category: 'Data Science',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['python', 'data-science', 'pandas', 'numpy', 'kaggle'],
    lessons: [
      {
        title: 'Python Basics for Data Science',
        order: 1,
        textContent: `# Python Basics for Data Science\n\nPython is the #1 language for data science. Let's start with the essentials.\n\n## Variables and Data Types\n\n\`\`\`python\n# Numbers\nage = 25\nprice = 19.99\n\n# Strings\nname = "NeuralLearn"\n\n# Lists (like arrays)\nscores = [85, 92, 78, 95, 88]\n\n# Dictionaries (like objects)\nstudent = {\n    "name": "Alex",\n    "score": 92,\n    "passed": True\n}\n\`\`\`\n\n## List Comprehensions\n\n\`\`\`python\n# Get all scores above 90\nhigh_scores = [s for s in scores if s > 90]\nprint(high_scores)  # [92, 95]\n\`\`\`\n\n## Functions\n\n\`\`\`python\ndef calculate_average(numbers):\n    return sum(numbers) / len(numbers)\n\nprint(calculate_average(scores))  # 87.6\n\`\`\`\n\nPractice: Write a function that takes a list of student scores and returns a grade (A/B/C/D/F).`,
      },
      {
        title: 'Data Analysis with Pandas',
        order: 2,
        textContent: `# Data Analysis with Pandas\n\nPandas is the most popular Python library for data manipulation and analysis.\n\n## Loading Data\n\n\`\`\`python\nimport pandas as pd\n\n# Load a CSV file\ndf = pd.read_csv('students.csv')\n\n# View first 5 rows\nprint(df.head())\n\n# Basic info\nprint(df.info())\nprint(df.describe())\n\`\`\`\n\n## Filtering and Selecting\n\n\`\`\`python\n# Select a column\nnames = df['name']\n\n# Filter rows\npassed = df[df['score'] >= 60]\n\n# Multiple conditions\ntop_students = df[(df['score'] >= 90) & (df['attendance'] > 0.8)]\n\`\`\`\n\n## Aggregations\n\n\`\`\`python\n# Group by category and calculate mean\navg_by_category = df.groupby('category')['score'].mean()\nprint(avg_by_category)\n\`\`\`\n\nPractice: Load a dataset from Kaggle and find the top 10 entries by a numeric column.`,
      },
      {
        title: 'Data Visualization with Matplotlib',
        order: 3,
        textContent: `# Data Visualization with Matplotlib\n\nVisualization helps you understand patterns in data that are hard to see in raw numbers.\n\n## Basic Plots\n\n\`\`\`python\nimport matplotlib.pyplot as plt\nimport pandas as pd\n\ndf = pd.read_csv('scores.csv')\n\n# Line chart\nplt.figure(figsize=(10, 6))\nplt.plot(df['date'], df['score'], color='#00f5ff', linewidth=2)\nplt.title('Student Scores Over Time')\nplt.xlabel('Date')\nplt.ylabel('Score')\nplt.show()\n\n# Bar chart\ndf.groupby('category')['score'].mean().plot(kind='bar', color='#8b5cf6')\nplt.title('Average Score by Category')\nplt.show()\n\`\`\`\n\n## Histograms\n\n\`\`\`python\nplt.hist(df['score'], bins=20, color='#10b981', edgecolor='white')\nplt.title('Score Distribution')\nplt.show()\n\`\`\`\n\nPractice: Create a dashboard with 4 different charts showing insights from a dataset.`,
      },
    ],
  },
  {
    title: 'Machine Learning Fundamentals',
    description: 'Understand core ML algorithms and build your first models. Covers supervised learning, model evaluation, and scikit-learn. Based on Google ML Crash Course.',
    category: 'Data Science',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: null,
    language: 'en',
    tags: ['machine-learning', 'scikit-learn', 'python', 'ai', 'models'],
    lessons: [
      {
        title: 'What is Machine Learning?',
        order: 1,
        textContent: `# What is Machine Learning?\n\nMachine Learning is a subset of AI where systems learn from data to make predictions or decisions without being explicitly programmed.\n\n## Types of ML\n\n### Supervised Learning\nThe model learns from labeled examples.\n- **Classification**: Predict a category (spam/not spam)\n- **Regression**: Predict a number (house price)\n\n### Unsupervised Learning\nThe model finds patterns in unlabeled data.\n- **Clustering**: Group similar items (customer segments)\n\n## The ML Workflow\n\n\`\`\`\n1. Collect data\n2. Clean and preprocess data\n3. Split into train/test sets\n4. Choose and train a model\n5. Evaluate performance\n6. Tune hyperparameters\n7. Deploy to production\n\`\`\`\n\n## Key Terms\n- **Feature**: Input variable (e.g. age, income)\n- **Label**: Output variable (e.g. churn: yes/no)\n- **Model**: The learned function mapping features → labels\n- **Overfitting**: Model memorizes training data, fails on new data\n\nPractice: Identify 3 real-world problems that could be solved with ML.`,
      },
      {
        title: 'Linear Regression',
        order: 2,
        textContent: `# Linear Regression\n\nLinear regression predicts a continuous value by fitting a line through data points.\n\n## The Math\n\n\`\`\`\ny = mx + b\n\nWhere:\n  y = predicted value\n  x = input feature\n  m = slope (weight)\n  b = intercept (bias)\n\`\`\`\n\n## With scikit-learn\n\n\`\`\`python\nfrom sklearn.linear_model import LinearRegression\nfrom sklearn.model_selection import train_test_split\nfrom sklearn.metrics import mean_squared_error\nimport numpy as np\n\n# Prepare data\nX = df[['study_hours', 'attendance']]\ny = df['exam_score']\n\n# Split data\nX_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2)\n\n# Train model\nmodel = LinearRegression()\nmodel.fit(X_train, y_train)\n\n# Evaluate\npredictions = model.predict(X_test)\nrmse = np.sqrt(mean_squared_error(y_test, predictions))\nprint(f'RMSE: {rmse:.2f}')\n\`\`\`\n\nPractice: Build a model to predict house prices from square footage and number of bedrooms.`,
      },
      {
        title: 'Classification with Decision Trees',
        order: 3,
        textContent: `# Classification with Decision Trees\n\nDecision trees split data based on feature values to make predictions.\n\n## How It Works\n\n\`\`\`\nIs study_hours > 5?\n├── Yes → Is attendance > 80%?\n│         ├── Yes → PASS (confidence: 92%)\n│         └── No  → FAIL (confidence: 71%)\n└── No  → FAIL (confidence: 85%)\n\`\`\`\n\n## With scikit-learn\n\n\`\`\`python\nfrom sklearn.tree import DecisionTreeClassifier\nfrom sklearn.metrics import accuracy_score, classification_report\n\n# Train\nclf = DecisionTreeClassifier(max_depth=5, random_state=42)\nclf.fit(X_train, y_train)\n\n# Evaluate\ny_pred = clf.predict(X_test)\nprint(f'Accuracy: {accuracy_score(y_test, y_pred):.2%}')\nprint(classification_report(y_test, y_pred))\n\`\`\`\n\n## Random Forest (Ensemble)\n\n\`\`\`python\nfrom sklearn.ensemble import RandomForestClassifier\n\n# Random Forest = many decision trees voting together\nrf = RandomForestClassifier(n_estimators=100, random_state=42)\nrf.fit(X_train, y_train)\n\`\`\`\n\nPractice: Build a classifier to predict whether a customer will churn.`,
      },
    ],
  },
  {
    title: 'Deep Learning with TensorFlow',
    description: 'Build neural networks for image recognition, NLP, and more. Covers TensorFlow 2.x, Keras, CNNs, and transfer learning. Based on TensorFlow tutorials.',
    category: 'Data Science',
    difficulty: Difficulty.ADVANCED,
    certificatePrice: 19.99,
    language: 'en',
    tags: ['deep-learning', 'tensorflow', 'keras', 'neural-networks', 'ai'],
    lessons: [
      {
        title: 'Neural Networks from Scratch',
        order: 1,
        textContent: `# Neural Networks from Scratch\n\nNeural networks are inspired by the human brain. They consist of layers of interconnected nodes (neurons).\n\n## Architecture\n\n\`\`\`\nInput Layer → Hidden Layers → Output Layer\n[features]  → [learned repr] → [prediction]\n\`\`\`\n\n## Building with Keras\n\n\`\`\`python\nimport tensorflow as tf\nfrom tensorflow import keras\n\n# Sequential model\nmodel = keras.Sequential([\n    keras.layers.Dense(128, activation='relu', input_shape=(10,)),\n    keras.layers.Dropout(0.3),\n    keras.layers.Dense(64, activation='relu'),\n    keras.layers.Dense(1, activation='sigmoid')  # binary classification\n])\n\nmodel.compile(\n    optimizer='adam',\n    loss='binary_crossentropy',\n    metrics=['accuracy']\n)\n\nmodel.summary()\n\`\`\`\n\n## Training\n\n\`\`\`python\nhistory = model.fit(\n    X_train, y_train,\n    epochs=50,\n    batch_size=32,\n    validation_split=0.2,\n    callbacks=[keras.callbacks.EarlyStopping(patience=5)]\n)\n\`\`\`\n\nPractice: Build a neural network to classify handwritten digits (MNIST dataset).`,
      },
      {
        title: 'Convolutional Neural Networks (CNNs)',
        order: 2,
        textContent: `# Convolutional Neural Networks (CNNs)\n\nCNNs are specialized for image data. They learn spatial features like edges, textures, and shapes.\n\n## CNN Architecture\n\n\`\`\`python\nmodel = keras.Sequential([\n    # Convolutional layers extract features\n    keras.layers.Conv2D(32, (3, 3), activation='relu', input_shape=(224, 224, 3)),\n    keras.layers.MaxPooling2D(2, 2),\n    keras.layers.Conv2D(64, (3, 3), activation='relu'),\n    keras.layers.MaxPooling2D(2, 2),\n    keras.layers.Conv2D(128, (3, 3), activation='relu'),\n    keras.layers.MaxPooling2D(2, 2),\n\n    # Flatten and classify\n    keras.layers.Flatten(),\n    keras.layers.Dense(512, activation='relu'),\n    keras.layers.Dropout(0.5),\n    keras.layers.Dense(10, activation='softmax')  # 10 classes\n])\n\`\`\`\n\n## Transfer Learning\n\n\`\`\`python\n# Use a pre-trained model (trained on ImageNet)\nbase_model = keras.applications.MobileNetV2(\n    input_shape=(224, 224, 3),\n    include_top=False,\n    weights='imagenet'\n)\nbase_model.trainable = False  # freeze base layers\n\n# Add custom classification head\nmodel = keras.Sequential([\n    base_model,\n    keras.layers.GlobalAveragePooling2D(),\n    keras.layers.Dense(5, activation='softmax')  # 5 custom classes\n])\n\`\`\`\n\nPractice: Build an image classifier for 5 categories using transfer learning.`,
      },
      {
        title: 'Natural Language Processing with TensorFlow',
        order: 3,
        textContent: `# Natural Language Processing with TensorFlow\n\nNLP enables machines to understand and generate human language.\n\n## Text Preprocessing\n\n\`\`\`python\nfrom tensorflow.keras.preprocessing.text import Tokenizer\nfrom tensorflow.keras.preprocessing.sequence import pad_sequences\n\ntexts = ["I love machine learning", "Deep learning is amazing"]\n\ntokenizer = Tokenizer(num_words=10000, oov_token='<OOV>')\ntokenizer.fit_on_texts(texts)\n\nsequences = tokenizer.texts_to_sequences(texts)\npadded = pad_sequences(sequences, maxlen=50, padding='post')\n\`\`\`\n\n## Sentiment Analysis Model\n\n\`\`\`python\nmodel = keras.Sequential([\n    keras.layers.Embedding(10000, 64, input_length=50),\n    keras.layers.Bidirectional(keras.layers.LSTM(64)),\n    keras.layers.Dense(64, activation='relu'),\n    keras.layers.Dense(1, activation='sigmoid')\n])\n\nmodel.compile(optimizer='adam', loss='binary_crossentropy', metrics=['accuracy'])\n\`\`\`\n\nPractice: Build a sentiment classifier for movie reviews (positive/negative).`,
      },
    ],
  },
  {
    title: 'SQL for Data Analysis',
    description: 'Master SQL queries for data analysis. Covers SELECT, JOINs, aggregations, window functions, and CTEs. Based on Mode Analytics SQL tutorial.',
    category: 'Data Science',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['sql', 'database', 'data-analysis', 'postgresql', 'queries'],
    lessons: [
      {
        title: 'SQL Fundamentals',
        order: 1,
        textContent: `# SQL Fundamentals\n\nSQL (Structured Query Language) is the standard language for querying relational databases.\n\n## Basic SELECT\n\n\`\`\`sql\n-- Get all courses\nSELECT * FROM courses;\n\n-- Get specific columns\nSELECT title, category, difficulty\nFROM courses\nWHERE published = true\nORDER BY created_at DESC\nLIMIT 10;\n\`\`\`\n\n## Filtering with WHERE\n\n\`\`\`sql\n-- Multiple conditions\nSELECT title, instructor_id\nFROM courses\nWHERE category = 'Web Development'\n  AND difficulty = 'BEGINNER'\n  AND published = true;\n\n-- Pattern matching\nSELECT * FROM users\nWHERE email LIKE '%@gmail.com';\n\`\`\`\n\n## Aggregations\n\n\`\`\`sql\n-- Count enrollments per course\nSELECT\n  c.title,\n  COUNT(e.id) AS enrollment_count\nFROM courses c\nLEFT JOIN enrollments e ON e.course_id = c.id\nGROUP BY c.id, c.title\nORDER BY enrollment_count DESC;\n\`\`\`\n\nPractice: Write queries to find the top 5 most enrolled courses.`,
      },
      {
        title: 'JOINs and Relationships',
        order: 2,
        textContent: `# JOINs and Relationships\n\nJOINs combine rows from multiple tables based on related columns.\n\n## Types of JOINs\n\n\`\`\`sql\n-- INNER JOIN: only matching rows\nSELECT u.display_name, c.title\nFROM enrollments e\nINNER JOIN users u ON u.id = e.learner_id\nINNER JOIN courses c ON c.id = e.course_id;\n\n-- LEFT JOIN: all rows from left table\nSELECT c.title, COUNT(e.id) AS enrollments\nFROM courses c\nLEFT JOIN enrollments e ON e.course_id = c.id\nGROUP BY c.id, c.title;\n\`\`\`\n\n## Subqueries\n\n\`\`\`sql\n-- Find courses with above-average enrollments\nSELECT title\nFROM courses\nWHERE id IN (\n  SELECT course_id\n  FROM enrollments\n  GROUP BY course_id\n  HAVING COUNT(*) > (\n    SELECT AVG(cnt) FROM (\n      SELECT COUNT(*) AS cnt FROM enrollments GROUP BY course_id\n    ) sub\n  )\n);\n\`\`\`\n\nPractice: Write a query to find learners who have completed more than 3 courses.`,
      },
      {
        title: 'Window Functions and CTEs',
        order: 3,
        textContent: `# Window Functions and CTEs\n\nAdvanced SQL features for complex analytics.\n\n## Window Functions\n\n\`\`\`sql\n-- Rank learners by XP\nSELECT\n  u.display_name,\n  x.total AS xp,\n  RANK() OVER (ORDER BY x.total DESC) AS rank,\n  DENSE_RANK() OVER (ORDER BY x.total DESC) AS dense_rank\nFROM xp_records x\nJOIN users u ON u.id = x.user_id;\n\n-- Running total of enrollments over time\nSELECT\n  DATE_TRUNC('day', enrolled_at) AS day,\n  COUNT(*) AS daily_enrollments,\n  SUM(COUNT(*)) OVER (ORDER BY DATE_TRUNC('day', enrolled_at)) AS cumulative\nFROM enrollments\nGROUP BY 1\nORDER BY 1;\n\`\`\`\n\n## CTEs (Common Table Expressions)\n\n\`\`\`sql\nWITH active_learners AS (\n  SELECT learner_id\n  FROM enrollments\n  WHERE enrolled_at > NOW() - INTERVAL '30 days'\n  GROUP BY learner_id\n  HAVING COUNT(*) >= 2\n)\nSELECT u.display_name, x.total AS xp\nFROM active_learners al\nJOIN users u ON u.id = al.learner_id\nJOIN xp_records x ON x.user_id = al.learner_id\nORDER BY x.total DESC;\n\`\`\`\n\nPractice: Write a CTE-based query to find the monthly retention rate.`,
      },
    ],
  },
];

// ── Mobile, Cybersecurity, Business, Design, Languages courses ───────────────
const MORE_COURSES: CourseDef[] = [
  {
    title: 'React Native Basics',
    description: 'Build cross-platform mobile apps with React Native and Expo. Covers navigation, native APIs, and publishing. Based on Expo documentation.',
    category: 'Mobile Development',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: null,
    language: 'en',
    tags: ['react-native', 'mobile', 'expo', 'ios', 'android'],
    lessons: [
      { title: 'Setting Up React Native with Expo', order: 1, textContent: `# Setting Up React Native with Expo\n\nExpo is the easiest way to start building React Native apps.\n\n## Installation\n\n\`\`\`bash\nnpx create-expo-app MyApp\ncd MyApp\nnpx expo start\n\`\`\`\n\n## Your First Screen\n\n\`\`\`tsx\nimport { View, Text, StyleSheet } from 'react-native';\n\nexport default function HomeScreen() {\n  return (\n    <View style={styles.container}>\n      <Text style={styles.title}>Welcome to NeuralLearn Mobile!</Text>\n    </View>\n  );\n}\n\nconst styles = StyleSheet.create({\n  container: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#050510' },\n  title: { fontSize: 24, color: '#00f5ff', fontWeight: 'bold' },\n});\n\`\`\`\n\nPractice: Create a mobile app with a home screen and a profile screen.` },
      { title: 'Navigation with React Navigation', order: 2, textContent: `# Navigation with React Navigation\n\n\`\`\`bash\nnpm install @react-navigation/native @react-navigation/stack\n\`\`\`\n\n## Stack Navigator\n\n\`\`\`tsx\nimport { NavigationContainer } from '@react-navigation/native';\nimport { createStackNavigator } from '@react-navigation/stack';\n\nconst Stack = createStackNavigator();\n\nexport default function App() {\n  return (\n    <NavigationContainer>\n      <Stack.Navigator>\n        <Stack.Screen name="Home" component={HomeScreen} />\n        <Stack.Screen name="CourseDetail" component={CourseDetailScreen} />\n      </Stack.Navigator>\n    </NavigationContainer>\n  );\n}\n\`\`\`\n\nPractice: Build a course browsing app with list and detail screens.` },
      { title: 'Fetching Data and State Management', order: 3, textContent: `# Fetching Data and State Management\n\n\`\`\`tsx\nimport { useState, useEffect } from 'react';\nimport { FlatList, ActivityIndicator } from 'react-native';\n\nfunction CourseList() {\n  const [courses, setCourses] = useState([]);\n  const [loading, setLoading] = useState(true);\n\n  useEffect(() => {\n    fetch('https://api.neurallearn.com/courses')\n      .then(r => r.json())\n      .then(data => { setCourses(data); setLoading(false); });\n  }, []);\n\n  if (loading) return <ActivityIndicator color="#00f5ff" />;\n\n  return (\n    <FlatList\n      data={courses}\n      keyExtractor={item => item.id}\n      renderItem={({ item }) => <CourseCard course={item} />}\n    />\n  );\n}\n\`\`\`\n\nPractice: Build a mobile app that fetches and displays courses from an API.` },
    ],
  },
  {
    title: 'Flutter & Dart Fundamentals',
    description: 'Build beautiful cross-platform apps with Flutter and Dart. Covers widgets, state management, and Material Design. Based on Flutter official docs.',
    category: 'Mobile Development',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['flutter', 'dart', 'mobile', 'cross-platform', 'material-design'],
    lessons: [
      { title: 'Dart Language Basics', order: 1, textContent: `# Dart Language Basics\n\nDart is a strongly-typed language optimized for building UIs.\n\n\`\`\`dart\n// Variables\nString name = 'NeuralLearn';\nint score = 100;\ndouble price = 19.99;\nbool isPremium = false;\n\n// Functions\nString greet(String name) {\n  return 'Hello, \$name!';\n}\n\n// Arrow functions\nint add(int a, int b) => a + b;\n\n// Null safety\nString? maybeNull = null;\nString definitelyNotNull = maybeNull ?? 'default';\n\`\`\`\n\nPractice: Write a Dart function that calculates compound interest.` },
      { title: 'Flutter Widgets', order: 2, textContent: `# Flutter Widgets\n\nEverything in Flutter is a widget — buttons, text, layouts, even the app itself.\n\n\`\`\`dart\nimport 'package:flutter/material.dart';\n\nclass CourseCard extends StatelessWidget {\n  final String title;\n  final String instructor;\n\n  const CourseCard({required this.title, required this.instructor});\n\n  @override\n  Widget build(BuildContext context) {\n    return Card(\n      color: Color(0xFF0A0A1A),\n      child: Padding(\n        padding: EdgeInsets.all(16),\n        child: Column(\n          crossAxisAlignment: CrossAxisAlignment.start,\n          children: [\n            Text(title, style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),\n            SizedBox(height: 8),\n            Text('by \$instructor', style: TextStyle(color: Colors.white54)),\n          ],\n        ),\n      ),\n    );\n  }\n}\n\`\`\`\n\nPractice: Build a course listing screen with Flutter.` },
      { title: 'State Management with Provider', order: 3, textContent: `# State Management with Provider\n\n\`\`\`dart\nimport 'package:provider/provider.dart';\n\n// State class\nclass CourseProvider extends ChangeNotifier {\n  List<Course> _courses = [];\n  bool _loading = false;\n\n  List<Course> get courses => _courses;\n  bool get loading => _loading;\n\n  Future<void> fetchCourses() async {\n    _loading = true;\n    notifyListeners();\n    _courses = await CourseService.getAll();\n    _loading = false;\n    notifyListeners();\n  }\n}\n\n// In your widget\nfinal provider = Provider.of<CourseProvider>(context);\nif (provider.loading) return CircularProgressIndicator();\nreturn ListView(children: provider.courses.map((c) => CourseCard(title: c.title, instructor: c.instructor)).toList());\n\`\`\`\n\nPractice: Add a favorites feature using Provider state management.` },
    ],
  },
  {
    title: 'Introduction to Cybersecurity',
    description: 'Explore the fundamentals of network security, threat modeling, and ethical hacking. Based on Cisco NetAcad curriculum.',
    category: 'Cybersecurity',
    difficulty: Difficulty.BEGINNER,
    certificatePrice: null,
    language: 'en',
    tags: ['cybersecurity', 'networking', 'security', 'ethical-hacking', 'cisco'],
    lessons: [
      { title: 'Cybersecurity Fundamentals', order: 1, textContent: `# Cybersecurity Fundamentals\n\nCybersecurity protects systems, networks, and data from digital attacks.\n\n## The CIA Triad\n- **Confidentiality**: Only authorized users can access data\n- **Integrity**: Data is accurate and hasn't been tampered with\n- **Availability**: Systems are accessible when needed\n\n## Common Threats\n- **Phishing**: Fake emails/sites to steal credentials\n- **Malware**: Viruses, ransomware, spyware\n- **SQL Injection**: Malicious SQL in form inputs\n- **XSS**: Injecting scripts into web pages\n- **DDoS**: Overwhelming a server with traffic\n\n## Defense in Depth\nUse multiple layers of security:\n1. Firewall\n2. Intrusion Detection System (IDS)\n3. Encryption\n4. Multi-Factor Authentication (MFA)\n5. Regular security audits\n\nPractice: Identify 5 security vulnerabilities in a sample web application.` },
      { title: 'Network Security Basics', order: 2, textContent: `# Network Security Basics\n\n## OSI Model (Security Perspective)\n\n\`\`\`\nLayer 7 - Application  → HTTPS, TLS, OAuth\nLayer 4 - Transport    → TCP/UDP, port filtering\nLayer 3 - Network      → IP, firewalls, VPN\nLayer 2 - Data Link    → MAC filtering, VLANs\nLayer 1 - Physical     → Physical access control\n\`\`\`\n\n## Common Ports to Know\n- 22: SSH\n- 80: HTTP\n- 443: HTTPS\n- 3306: MySQL\n- 5432: PostgreSQL\n\n## Encryption\n\n\`\`\`\nSymmetric: Same key for encrypt/decrypt (AES-256)\nAsymmetric: Public key encrypts, private key decrypts (RSA)\nHashing: One-way transformation (bcrypt, SHA-256)\n\`\`\`\n\nPractice: Set up a basic firewall rule to block all traffic except ports 80 and 443.` },
      { title: 'Web Application Security (OWASP Top 10)', order: 3, textContent: `# Web Application Security (OWASP Top 10)\n\nThe OWASP Top 10 lists the most critical web security risks.\n\n## #1: Injection (SQL Injection)\n\n\`\`\`sql\n-- Vulnerable query\nSELECT * FROM users WHERE email = '\${userInput}';\n-- Attack: ' OR '1'='1\n\n-- Safe: use parameterized queries\nSELECT * FROM users WHERE email = $1;\n\`\`\`\n\n## #2: Broken Authentication\n- Use bcrypt for password hashing (cost ≥ 12)\n- Implement account lockout after failed attempts\n- Use MFA for sensitive operations\n\n## #3: XSS (Cross-Site Scripting)\n\n\`\`\`js\n// Vulnerable\ndocument.innerHTML = userInput;\n\n// Safe: escape HTML\ndocument.textContent = userInput;\n// Or use a library like DOMPurify\n\`\`\`\n\n## #7: Security Misconfiguration\n- Never expose stack traces in production\n- Remove default credentials\n- Keep dependencies updated\n\nPractice: Audit a sample app for OWASP Top 10 vulnerabilities.` },
    ],
  },
  {
    title: 'Ethical Hacking Basics',
    description: 'Learn penetration testing methodology, reconnaissance, and vulnerability assessment. Based on TryHackMe curriculum.',
    category: 'Cybersecurity',
    difficulty: Difficulty.INTERMEDIATE,
    certificatePrice: null,
    language: 'en',
    tags: ['ethical-hacking', 'penetration-testing', 'security', 'kali-linux', 'tryhackme'],
    lessons: [
      { title: 'Penetration Testing Methodology', order: 1, textContent: `# Penetration Testing Methodology\n\nEthical hacking follows a structured process to find vulnerabilities before attackers do.\n\n## The Pentest Phases\n\n1. **Reconnaissance** — Gather information about the target\n2. **Scanning** — Identify open ports and services\n3. **Exploitation** — Attempt to exploit vulnerabilities\n4. **Post-Exploitation** — Assess impact and pivot\n5. **Reporting** — Document findings and recommendations\n\n## Legal and Ethical Requirements\n- Always get written permission before testing\n- Stay within the defined scope\n- Report all findings, even minor ones\n- Never access data you don't need to\n\n## Tools Overview\n- **Nmap**: Network scanning\n- **Burp Suite**: Web app testing\n- **Metasploit**: Exploitation framework\n- **Wireshark**: Network traffic analysis\n\nPractice: Set up a legal lab environment using TryHackMe or HackTheBox.` },
      { title: 'Reconnaissance and OSINT', order: 2, textContent: `# Reconnaissance and OSINT\n\nOSINT (Open Source Intelligence) uses publicly available information to learn about a target.\n\n## Passive Reconnaissance\nNo direct contact with the target:\n\n\`\`\`bash\n# DNS lookup\nnslookup example.com\ndig example.com ANY\n\n# WHOIS information\nwhois example.com\n\n# Google dorking\nsite:example.com filetype:pdf\ninurl:admin site:example.com\n\`\`\`\n\n## Active Reconnaissance\nDirect interaction with the target:\n\n\`\`\`bash\n# Nmap port scan\nnmap -sV -sC -p- 192.168.1.1\n\n# Service version detection\nnmap -sV --version-intensity 5 192.168.1.1\n\`\`\`\n\n## Subdomain Enumeration\n\`\`\`bash\nsubfinder -d example.com\namass enum -d example.com\n\`\`\`\n\nPractice: Perform OSINT on a company (with permission) and document your findings.` },
      { title: 'Web Application Exploitation', order: 3, textContent: `# Web Application Exploitation\n\n## SQL Injection Testing\n\n\`\`\`bash\n# Manual testing\ncurl "https://target.com/users?id=1'"  # Look for SQL errors\n\n# Automated with sqlmap\nsqlmap -u "https://target.com/users?id=1" --dbs\n\`\`\`\n\n## XSS Testing\n\n\`\`\`html\n<!-- Test payloads -->\n<script>alert('XSS')</script>\n<img src=x onerror=alert('XSS')>\n\"><script>alert('XSS')</script>\n\`\`\`\n\n## Burp Suite Workflow\n1. Configure browser proxy (127.0.0.1:8080)\n2. Browse the target application\n3. Intercept and modify requests\n4. Use Scanner to find vulnerabilities\n5. Use Repeater to test manually\n\n## Reporting Template\n\`\`\`\nVulnerability: SQL Injection\nSeverity: Critical (CVSS 9.8)\nLocation: /api/users?id=\nImpact: Full database access\nRemediation: Use parameterized queries\nProof of Concept: [screenshot]\n\`\`\`\n\nPractice: Complete a CTF challenge on TryHackMe.` },
    ],
  },
];

//  All courses combined 
const ALL_COURSES = [...COURSES, ...DATA_SCIENCE_COURSES, ...MORE_COURSES];

// ── Main seed function ──
async function main() {
  console.log('Starting database seed...');

  // 1. Upsert badges
  for (const badge of BADGE_DEFINITIONS) {
    await prisma.badge.upsert({
      where: { name: badge.name },
      update: {},
      create: {
        name: badge.name,
        description: badge.description,
        iconUrl: badge.iconUrl,
        criteria: badge.criteria as object,
      },
    });
  }
  console.log('Seeded ' + BADGE_DEFINITIONS.length + ' badges');

  // 2. Upsert test users
  const learnerHash = await bcrypt.hash(TEST_LEARNER.password, 10);
  const learner = await prisma.user.upsert({
    where: { email: TEST_LEARNER.email },
    update: {},
    create: {
      email: TEST_LEARNER.email,
      passwordHash: learnerHash,
      displayName: TEST_LEARNER.displayName,
      role: TEST_LEARNER.role,
      bio: TEST_LEARNER.bio,
      avatarUrl: TEST_LEARNER.avatarUrl,
    },
  });

  const instructorHash = await bcrypt.hash(TEST_INSTRUCTOR.password, 10);
  const instructor = await prisma.user.upsert({
    where: { email: TEST_INSTRUCTOR.email },
    update: {},
    create: {
      email: TEST_INSTRUCTOR.email,
      passwordHash: instructorHash,
      displayName: TEST_INSTRUCTOR.displayName,
      role: TEST_INSTRUCTOR.role,
      bio: TEST_INSTRUCTOR.bio,
      avatarUrl: TEST_INSTRUCTOR.avatarUrl,
    },
  });
  console.log('Seeded test users');

  // 3. Upsert admin user
  const adminHash = await bcrypt.hash('joellantita1996', 10);
  await prisma.user.upsert({
    where: { email: 'joel@gmail.com' },
    update: {},
    create: {
      email: 'joel@gmail.com',
      passwordHash: adminHash,
      displayName: 'Joel Admin',
      role: Role.ADMIN,
      bio: 'Platform administrator',
    },
  });
  console.log('Seeded admin user');

  // 4. Seed courses with lessons
  let courseCount = 0;
  let lessonCount = 0;

  for (const courseDef of ALL_COURSES) {
    const existing = await prisma.course.findFirst({
      where: { title: courseDef.title },
    });

    if (existing) {
      courseCount++;
      continue; // skip if already exists
    }

    const course = await prisma.course.create({
      data: {
        title: courseDef.title,
        description: courseDef.description,
        category: courseDef.category,
        difficulty: courseDef.difficulty,
        certificatePrice: courseDef.certificatePrice,
        language: courseDef.language,
        tags: courseDef.tags,
        instructorId: instructor.id,
        published: true,
      },
    });

    // Create lessons for this course
    for (const lessonDef of courseDef.lessons) {
      await prisma.lesson.create({
        data: {
          courseId: course.id,
          title: lessonDef.title,
          order: lessonDef.order,
          contentType: ContentType.TEXT,
          textContent: lessonDef.textContent,
        },
      });
      lessonCount++;
    }

    courseCount++;
  }

  console.log('Seeded ' + courseCount + ' courses with ' + lessonCount + ' lessons');

  // 5. Upsert XP records for test users
  await prisma.xPRecord.upsert({
    where: { userId: learner.id },
    update: {},
    create: { userId: learner.id, total: 0, level: 1, streak: 0 },
  });
  await prisma.xPRecord.upsert({
    where: { userId: instructor.id },
    update: {},
    create: { userId: instructor.id, total: 500, level: 3, streak: 5 },
  });

  console.log('Seed complete!');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
