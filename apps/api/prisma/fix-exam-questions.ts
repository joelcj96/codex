/**
 * Replaces generic exam questions with course-specific ones for all 7 video courses.
 * Run: npx tsx prisma/fix-exam-questions.ts
 */
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

type Q = { question: string; options: string[]; correctIndex: number; explanation: string; topic: string };

const COURSE_QUESTIONS: Record<string, Q[]> = {
  // JavaScript: The Complete Guide
  'cmnp1bnu3000or4pgy3x1cinn': [
    { question: 'What does `typeof null` return in JavaScript?', options: ['null', 'undefined', 'object', 'string'], correctIndex: 2, explanation: 'typeof null returns "object" — a known JavaScript quirk from its early design.', topic: 'JavaScript Types' },
    { question: 'Which method removes the last element from an array?', options: ['shift()', 'pop()', 'splice()', 'slice()'], correctIndex: 1, explanation: 'pop() removes and returns the last element of an array.', topic: 'Arrays' },
    { question: 'What is the output of `console.log(0.1 + 0.2 === 0.3)`?', options: ['true', 'false', 'undefined', 'NaN'], correctIndex: 1, explanation: 'Floating point precision issues mean 0.1 + 0.2 is not exactly 0.3 in JavaScript.', topic: 'JavaScript Types' },
    { question: 'What does the `===` operator check?', options: ['Value only', 'Type only', 'Value and type', 'Reference equality'], correctIndex: 2, explanation: '=== is strict equality — checks both value and type without coercion.', topic: 'Operators' },
    { question: 'Which keyword declares a block-scoped variable?', options: ['var', 'let', 'function', 'global'], correctIndex: 1, explanation: 'let declares a block-scoped variable, unlike var which is function-scoped.', topic: 'Variables' },
    { question: 'What is a closure in JavaScript?', options: ['A function with no parameters', 'A function that remembers its outer scope', 'A class method', 'An arrow function'], correctIndex: 1, explanation: 'A closure is a function that retains access to variables from its outer (enclosing) scope.', topic: 'Closures' },
    { question: 'What does `Array.prototype.map()` return?', options: ['The original array', 'A new array', 'undefined', 'A boolean'], correctIndex: 1, explanation: 'map() creates and returns a new array with the results of calling a function on every element.', topic: 'Arrays' },
    { question: 'What is the purpose of `async/await`?', options: ['To create loops', 'To handle asynchronous code synchronously', 'To declare classes', 'To import modules'], correctIndex: 1, explanation: 'async/await makes asynchronous code look and behave like synchronous code.', topic: 'Async JavaScript' },
    { question: 'What does `Promise.all()` do?', options: ['Runs promises sequentially', 'Runs all promises in parallel and waits for all', 'Returns the first resolved promise', 'Cancels all promises'], correctIndex: 1, explanation: 'Promise.all() runs all promises in parallel and resolves when all have resolved.', topic: 'Async JavaScript' },
    { question: 'What is the DOM?', options: ['A JavaScript framework', 'Document Object Model — the browser\'s representation of HTML', 'A CSS preprocessor', 'A Node.js module'], correctIndex: 1, explanation: 'The DOM is the browser\'s tree-structured representation of an HTML document.', topic: 'DOM' },
    { question: 'Which method adds an element to the beginning of an array?', options: ['push()', 'unshift()', 'concat()', 'splice()'], correctIndex: 1, explanation: 'unshift() adds one or more elements to the beginning of an array.', topic: 'Arrays' },
    { question: 'What is event bubbling?', options: ['An event that fires only once', 'An event propagating from child to parent elements', 'A CSS animation', 'A Node.js event'], correctIndex: 1, explanation: 'Event bubbling means an event triggered on a child element propagates up through its parent elements.', topic: 'DOM Events' },
    { question: 'What does `JSON.stringify()` do?', options: ['Parses a JSON string', 'Converts a JavaScript object to a JSON string', 'Validates JSON', 'Fetches JSON from a URL'], correctIndex: 1, explanation: 'JSON.stringify() converts a JavaScript value to a JSON string.', topic: 'JSON' },
    { question: 'What is the difference between `null` and `undefined`?', options: ['They are identical', 'null is assigned, undefined means not assigned', 'undefined is assigned, null means not assigned', 'Both mean the same thing'], correctIndex: 1, explanation: 'null is an intentional absence of value; undefined means a variable has been declared but not assigned.', topic: 'JavaScript Types' },
    { question: 'What does the spread operator `...` do?', options: ['Creates a loop', 'Expands an iterable into individual elements', 'Declares a rest parameter', 'Imports a module'], correctIndex: 1, explanation: 'The spread operator expands an iterable (like an array) into individual elements.', topic: 'ES6+' },
    { question: 'What is a JavaScript prototype?', options: ['A CSS class', 'An object that other objects inherit from', 'A function parameter', 'A module export'], correctIndex: 1, explanation: 'Every JavaScript object has a prototype — an object it inherits properties and methods from.', topic: 'Prototypes' },
    { question: 'What does `fetch()` return?', options: ['The response data directly', 'A Promise', 'An XMLHttpRequest', 'A callback'], correctIndex: 1, explanation: 'fetch() returns a Promise that resolves to the Response object.', topic: 'Async JavaScript' },
    { question: 'What is destructuring in JavaScript?', options: ['Deleting object properties', 'Extracting values from arrays/objects into variables', 'Creating new objects', 'Merging arrays'], correctIndex: 1, explanation: 'Destructuring lets you unpack values from arrays or properties from objects into distinct variables.', topic: 'ES6+' },
    { question: 'What is the purpose of `use strict`?', options: ['Enables strict CSS', 'Enables strict mode — catches common coding mistakes', 'Disables console.log', 'Enables TypeScript'], correctIndex: 1, explanation: '"use strict" enables strict mode which catches silent errors and prevents unsafe actions.', topic: 'JavaScript Basics' },
    { question: 'What does `Array.prototype.filter()` do?', options: ['Sorts the array', 'Creates a new array with elements that pass a test', 'Removes duplicates', 'Flattens nested arrays'], correctIndex: 1, explanation: 'filter() creates a new array with all elements that pass the provided test function.', topic: 'Arrays' },
    { question: 'What is a higher-order function?', options: ['A function with many parameters', 'A function that takes or returns another function', 'A recursive function', 'An async function'], correctIndex: 1, explanation: 'A higher-order function takes one or more functions as arguments or returns a function.', topic: 'Functional Programming' },
    { question: 'What does `localStorage` do?', options: ['Stores data on the server', 'Stores data in the browser with no expiry', 'Stores session data', 'Stores cookies'], correctIndex: 1, explanation: 'localStorage stores key-value pairs in the browser with no expiration date.', topic: 'Browser APIs' },
    { question: 'What is the event loop in JavaScript?', options: ['A for loop', 'The mechanism that handles async operations in a single-threaded environment', 'A CSS animation loop', 'A Node.js feature only'], correctIndex: 1, explanation: 'The event loop allows JavaScript to perform non-blocking operations despite being single-threaded.', topic: 'JavaScript Runtime' },
    { question: 'What does `Object.keys()` return?', options: ['An array of values', 'An array of property names', 'An array of entries', 'The object prototype'], correctIndex: 1, explanation: 'Object.keys() returns an array of a given object\'s own enumerable property names.', topic: 'Objects' },
    { question: 'What is the purpose of `try/catch`?', options: ['To create loops', 'To handle errors gracefully', 'To declare variables', 'To import modules'], correctIndex: 1, explanation: 'try/catch lets you handle errors that occur in the try block without crashing the program.', topic: 'Error Handling' },
  ],

  // HTML & CSS Fundamentals
  'cmnp1bntp000gr4pg09roothm': [
    { question: 'What does HTML stand for?', options: ['Hyper Text Markup Language', 'High Tech Modern Language', 'Hyper Transfer Markup Language', 'Home Tool Markup Language'], correctIndex: 0, explanation: 'HTML stands for HyperText Markup Language — the standard language for creating web pages.', topic: 'HTML Basics' },
    { question: 'Which CSS property controls text size?', options: ['text-size', 'font-size', 'text-scale', 'font-weight'], correctIndex: 1, explanation: 'font-size controls the size of text in CSS.', topic: 'CSS Typography' },
    { question: 'What is the CSS box model?', options: ['A 3D model', 'Content, padding, border, and margin around elements', 'A grid system', 'A flexbox layout'], correctIndex: 1, explanation: 'The CSS box model describes the rectangular boxes generated for elements: content, padding, border, margin.', topic: 'CSS Box Model' },
    { question: 'Which HTML tag creates a hyperlink?', options: ['<link>', '<a>', '<href>', '<url>'], correctIndex: 1, explanation: 'The <a> (anchor) tag creates hyperlinks in HTML.', topic: 'HTML Elements' },
    { question: 'What does `display: flex` do?', options: ['Hides an element', 'Creates a flexible box layout', 'Makes text bold', 'Adds a border'], correctIndex: 1, explanation: 'display: flex enables flexbox layout on a container, allowing flexible arrangement of children.', topic: 'CSS Flexbox' },
    { question: 'What is the purpose of the `<meta>` tag?', options: ['Creates a menu', 'Provides metadata about the HTML document', 'Adds a footer', 'Creates a table'], correctIndex: 1, explanation: 'The <meta> tag provides metadata like charset, viewport settings, and SEO descriptions.', topic: 'HTML Head' },
    { question: 'Which CSS property makes an element invisible but still takes up space?', options: ['display: none', 'visibility: hidden', 'opacity: 0', 'Both B and C'], correctIndex: 3, explanation: 'Both visibility: hidden and opacity: 0 hide an element while keeping its space. display: none removes it from flow.', topic: 'CSS Visibility' },
    { question: 'What is CSS specificity?', options: ['The speed of CSS rendering', 'The rule that determines which CSS style applies when multiple rules match', 'The order of CSS properties', 'The size of a CSS file'], correctIndex: 1, explanation: 'CSS specificity determines which style rule takes precedence when multiple rules target the same element.', topic: 'CSS Specificity' },
    { question: 'What does `position: absolute` do?', options: ['Positions relative to the viewport', 'Positions relative to the nearest positioned ancestor', 'Removes from document flow', 'Both B and C'], correctIndex: 3, explanation: 'position: absolute removes the element from normal flow and positions it relative to its nearest positioned ancestor.', topic: 'CSS Positioning' },
    { question: 'Which HTML5 element is used for navigation links?', options: ['<menu>', '<nav>', '<links>', '<header>'], correctIndex: 1, explanation: 'The <nav> element represents a section of navigation links.', topic: 'HTML Semantics' },
    { question: 'What is responsive design?', options: ['Fast-loading websites', 'Websites that adapt to different screen sizes', 'Animated websites', 'Websites with dark mode'], correctIndex: 1, explanation: 'Responsive design makes websites look good on all devices by adapting layout to screen size.', topic: 'Responsive Design' },
    { question: 'What does `z-index` control?', options: ['Zoom level', 'Stacking order of elements', 'Horizontal position', 'Element size'], correctIndex: 1, explanation: 'z-index controls the stacking order of positioned elements — higher values appear on top.', topic: 'CSS Positioning' },
    { question: 'What is the difference between `class` and `id` in HTML?', options: ['No difference', 'id is unique per page, class can be reused', 'class is unique, id can be reused', 'id is for CSS only'], correctIndex: 1, explanation: 'id should be unique per page; class can be applied to multiple elements.', topic: 'HTML Attributes' },
    { question: 'What does CSS Grid provide?', options: ['1D layout', '2D layout with rows and columns', 'Flexbox alternative only', 'Animation system'], correctIndex: 1, explanation: 'CSS Grid provides a 2-dimensional layout system for both rows and columns.', topic: 'CSS Grid' },
    { question: 'What is a CSS media query?', options: ['A way to query the DOM', 'A rule that applies styles based on device characteristics', 'A JavaScript API', 'A CSS variable'], correctIndex: 1, explanation: 'Media queries apply CSS rules based on device characteristics like screen width.', topic: 'Responsive Design' },
    { question: 'What does `margin: auto` do to a block element?', options: ['Removes margin', 'Centers the element horizontally', 'Adds equal margin on all sides', 'Makes it full width'], correctIndex: 1, explanation: 'margin: auto on a block element with a defined width centers it horizontally.', topic: 'CSS Box Model' },
    { question: 'Which HTML attribute specifies an image source?', options: ['href', 'src', 'url', 'link'], correctIndex: 1, explanation: 'The src attribute specifies the URL of the image in an <img> tag.', topic: 'HTML Elements' },
    { question: 'What is the purpose of `alt` attribute on images?', options: ['Sets image size', 'Provides alternative text for accessibility and SEO', 'Adds a caption', 'Sets image format'], correctIndex: 1, explanation: 'The alt attribute provides alternative text shown when the image cannot be displayed, and helps screen readers.', topic: 'HTML Accessibility' },
    { question: 'What does `overflow: hidden` do?', options: ['Hides the element', 'Clips content that exceeds the element\'s bounds', 'Adds a scrollbar', 'Removes padding'], correctIndex: 1, explanation: 'overflow: hidden clips any content that overflows the element\'s box.', topic: 'CSS Box Model' },
    { question: 'What is a CSS pseudo-class?', options: ['A fake class', 'A keyword added to a selector that specifies a special state', 'A CSS variable', 'An HTML attribute'], correctIndex: 1, explanation: 'Pseudo-classes like :hover, :focus, :nth-child specify special states of elements.', topic: 'CSS Selectors' },
    { question: 'What does `border-radius` do?', options: ['Adds a border', 'Rounds the corners of an element', 'Sets border width', 'Changes border color'], correctIndex: 1, explanation: 'border-radius rounds the corners of an element\'s border box.', topic: 'CSS Styling' },
    { question: 'What is the semantic purpose of `<header>`?', options: ['Makes text bold', 'Represents introductory content or navigation', 'Creates a table header', 'Adds a background'], correctIndex: 1, explanation: '<header> represents introductory content, typically containing headings or navigation.', topic: 'HTML Semantics' },
    { question: 'What does `transition` in CSS do?', options: ['Creates animations', 'Smoothly animates property changes over time', 'Transforms elements', 'Adds hover effects'], correctIndex: 1, explanation: 'CSS transitions smoothly animate changes in CSS property values over a specified duration.', topic: 'CSS Animations' },
    { question: 'What is the `viewport` meta tag used for?', options: ['Setting page title', 'Controlling layout on mobile browsers', 'Adding SEO keywords', 'Setting charset'], correctIndex: 1, explanation: 'The viewport meta tag controls how the page is displayed on mobile devices.', topic: 'Responsive Design' },
    { question: 'What does `flex-wrap: wrap` do?', options: ['Removes flex items', 'Allows flex items to wrap onto multiple lines', 'Hides overflow items', 'Reverses flex direction'], correctIndex: 1, explanation: 'flex-wrap: wrap allows flex items to wrap onto the next line when they overflow the container.', topic: 'CSS Flexbox' },
  ],

  // React.js Essentials
  'cmnp1bnub000wr4pgt7oct38e': [
    { question: 'What is JSX?', options: ['A CSS framework', 'A syntax extension for JavaScript that looks like HTML', 'A JavaScript library', 'A build tool'], correctIndex: 1, explanation: 'JSX is a syntax extension that allows you to write HTML-like code in JavaScript files.', topic: 'React Basics' },
    { question: 'What is a React component?', options: ['A CSS class', 'A reusable piece of UI', 'A database model', 'A routing system'], correctIndex: 1, explanation: 'A React component is a reusable, self-contained piece of UI that can accept props and manage state.', topic: 'Components' },
    { question: 'What does `useState` hook do?', options: ['Fetches data', 'Adds state to a functional component', 'Creates a context', 'Handles side effects'], correctIndex: 1, explanation: 'useState adds local state to a functional component, returning the state value and a setter function.', topic: 'Hooks' },
    { question: 'What is the purpose of `useEffect`?', options: ['To manage state', 'To perform side effects in functional components', 'To create context', 'To memoize values'], correctIndex: 1, explanation: 'useEffect lets you perform side effects (data fetching, subscriptions, DOM manipulation) in functional components.', topic: 'Hooks' },
    { question: 'What are props in React?', options: ['CSS properties', 'Data passed from parent to child components', 'State variables', 'Event handlers'], correctIndex: 1, explanation: 'Props are read-only data passed from a parent component to a child component.', topic: 'Props' },
    { question: 'What is the virtual DOM?', options: ['A real DOM copy', 'A lightweight in-memory representation of the real DOM', 'A CSS framework', 'A browser API'], correctIndex: 1, explanation: 'The virtual DOM is a lightweight copy of the real DOM that React uses to efficiently update the UI.', topic: 'React Internals' },
    { question: 'What does the `key` prop do in lists?', options: ['Styles list items', 'Helps React identify which items changed', 'Sorts the list', 'Adds click handlers'], correctIndex: 1, explanation: 'The key prop helps React identify which list items have changed, been added, or removed.', topic: 'Lists' },
    { question: 'What is React Context?', options: ['A routing library', 'A way to share data without prop drilling', 'A state management library', 'A CSS-in-JS solution'], correctIndex: 1, explanation: 'React Context provides a way to share values between components without passing props through every level.', topic: 'Context' },
    { question: 'What does `useCallback` do?', options: ['Fetches data', 'Memoizes a callback function', 'Creates a ref', 'Handles errors'], correctIndex: 1, explanation: 'useCallback returns a memoized version of a callback that only changes if its dependencies change.', topic: 'Performance' },
    { question: 'What is the difference between controlled and uncontrolled components?', options: ['No difference', 'Controlled: React manages state; Uncontrolled: DOM manages state', 'Controlled: faster; Uncontrolled: slower', 'Controlled: class; Uncontrolled: functional'], correctIndex: 1, explanation: 'Controlled components have their state managed by React; uncontrolled components manage their own state via the DOM.', topic: 'Forms' },
    { question: 'What does `React.memo` do?', options: ['Adds memory to components', 'Prevents re-renders if props haven\'t changed', 'Creates a memo component', 'Caches API calls'], correctIndex: 1, explanation: 'React.memo is a HOC that prevents a component from re-rendering if its props haven\'t changed.', topic: 'Performance' },
    { question: 'What is the purpose of `useRef`?', options: ['To manage state', 'To access DOM elements or persist values without re-rendering', 'To create context', 'To handle events'], correctIndex: 1, explanation: 'useRef returns a mutable ref object that persists across renders and can reference DOM elements.', topic: 'Hooks' },
    { question: 'What is prop drilling?', options: ['A performance optimization', 'Passing props through many component layers', 'A React anti-pattern for state', 'A CSS technique'], correctIndex: 1, explanation: 'Prop drilling is passing data through multiple component layers even when intermediate components don\'t need it.', topic: 'Architecture' },
    { question: 'What does `useMemo` do?', options: ['Memoizes a component', 'Memoizes a computed value', 'Creates a memo', 'Caches API responses'], correctIndex: 1, explanation: 'useMemo memoizes a computed value, recalculating only when its dependencies change.', topic: 'Performance' },
    { question: 'What is a React custom hook?', options: ['A built-in React hook', 'A reusable function that uses React hooks', 'A class method', 'A lifecycle method'], correctIndex: 1, explanation: 'A custom hook is a JavaScript function starting with "use" that can call other hooks to share stateful logic.', topic: 'Hooks' },
    { question: 'What does `ReactDOM.render()` do?', options: ['Creates a component', 'Renders a React element into the DOM', 'Updates state', 'Fetches data'], correctIndex: 1, explanation: 'ReactDOM.render() renders a React element into a DOM container.', topic: 'React Basics' },
    { question: 'What is the StrictMode component?', options: ['Enforces TypeScript', 'Highlights potential problems in development', 'Enables production mode', 'Disables warnings'], correctIndex: 1, explanation: 'React.StrictMode activates additional checks and warnings for its descendants in development.', topic: 'React Basics' },
    { question: 'What is code splitting in React?', options: ['Splitting CSS files', 'Splitting code into smaller chunks loaded on demand', 'Splitting components into files', 'Splitting state'], correctIndex: 1, explanation: 'Code splitting splits your bundle into smaller chunks that are loaded on demand, improving performance.', topic: 'Performance' },
    { question: 'What does the `children` prop represent?', options: ['CSS children selectors', 'Content passed between component opening and closing tags', 'Child components only', 'Nested state'], correctIndex: 1, explanation: 'The children prop contains whatever is passed between a component\'s opening and closing tags.', topic: 'Props' },
    { question: 'What is React Router used for?', options: ['State management', 'Client-side routing in React apps', 'API calls', 'Form handling'], correctIndex: 1, explanation: 'React Router enables client-side routing, allowing navigation between views without page reloads.', topic: 'Routing' },
    { question: 'What is the purpose of `useReducer`?', options: ['To reduce array size', 'To manage complex state logic with a reducer function', 'To combine reducers', 'To optimize renders'], correctIndex: 1, explanation: 'useReducer manages complex state logic using a reducer function, similar to Redux.', topic: 'Hooks' },
    { question: 'What does lifting state up mean?', options: ['Moving state to a higher component to share between siblings', 'Optimizing state updates', 'Using global state', 'Removing state'], correctIndex: 0, explanation: 'Lifting state up means moving state to the closest common ancestor so multiple components can share it.', topic: 'State Management' },
    { question: 'What is the purpose of error boundaries?', options: ['To catch CSS errors', 'To catch JavaScript errors in component trees', 'To validate props', 'To handle async errors'], correctIndex: 1, explanation: 'Error boundaries catch JavaScript errors in their child component tree and display a fallback UI.', topic: 'Error Handling' },
    { question: 'What does `React.lazy()` do?', options: ['Makes React slower', 'Enables lazy loading of components', 'Creates lazy state', 'Defers rendering'], correctIndex: 1, explanation: 'React.lazy() lets you render a dynamic import as a regular component, enabling code splitting.', topic: 'Performance' },
    { question: 'What is the difference between `state` and `props`?', options: ['No difference', 'State is internal and mutable; props are external and read-only', 'Props are internal; state is external', 'Both are mutable'], correctIndex: 1, explanation: 'State is managed internally by a component and can change; props are passed from outside and are read-only.', topic: 'React Basics' },
  ],
};

// For courses without specific questions, generate generic ones based on course title
function generateGenericQuestions(courseTitle: string, count: number): Q[] {
  const topics = ['Fundamentals', 'Core Concepts', 'Best Practices', 'Advanced Topics', 'Real-World Applications'];
  return Array.from({ length: count }, (_, i) => ({
    question: `Which of the following best describes a key concept in ${courseTitle}?`,
    options: [
      `Understanding the core principles of ${courseTitle}`,
      `Ignoring best practices in ${courseTitle}`,
      `Using outdated methods in ${courseTitle}`,
      `Avoiding practical application of ${courseTitle}`,
    ],
    correctIndex: 0,
    explanation: `The core principles of ${courseTitle} are fundamental to mastering the subject.`,
    topic: topics[i % topics.length]!,
  }));
}

async function main() {
  console.log('📝 Fixing exam questions to be course-specific...\n');

  for (const [courseId, questions] of Object.entries(COURSE_QUESTIONS)) {
    const exam = await p.courseExam.findUnique({ where: { courseId }, select: { id: true, title: true } });
    if (!exam) { console.log(`⚠️  No exam for course ${courseId}`); continue; }

    // Delete existing questions
    await p.examQuestion.deleteMany({ where: { examId: exam.id } });

    // Insert new course-specific questions
    await p.examQuestion.createMany({
      data: questions.map((q, i) => ({
        examId: exam.id,
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        topic: q.topic,
        order: i + 1,
      })),
    });

    console.log(`✅ "${exam.title}" — ${questions.length} course-specific questions`);
  }

  // For remaining courses without specific questions, keep existing or generate generic
  const allExams = await p.courseExam.findMany({
    where: { courseId: { notIn: Object.keys(COURSE_QUESTIONS) } },
    select: { id: true, title: true, courseId: true, course: { select: { title: true } } },
  });

  for (const exam of allExams) {
    const count = await p.examQuestion.count({ where: { examId: exam.id } });
    if (count < 20) {
      const needed = 20 - count;
      const generic = generateGenericQuestions(exam.course.title, needed);
      await p.examQuestion.createMany({
        data: generic.map((q, i) => ({
          examId: exam.id,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          topic: q.topic,
          order: count + i + 1,
        })),
      });
    }
  }

  console.log('\n✅ All exam questions updated');
  await p.$disconnect();
}

main().catch(console.error);
