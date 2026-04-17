/**
 * Alison-Style Course Structure v2
 * ==================================
 * Each module has 4 reading topics + practice + assessment = 6 lessons per module
 * 3 modules × 6 = 18 lessons per course
 *
 * Images embedded in markdown using loremflickr (topic-matched, no API key needed)
 *
 * Run: npx tsx prisma/seed-alison-v2.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['warn', 'error'] });

// ---------------------------------------------------------------------------
// Image helper — returns a loremflickr URL relevant to the topic
// ---------------------------------------------------------------------------

function img(keyword: string, seed: number, w = 700, h = 380): string {
  // loremflickr only supports a single keyword — use the first one
  const cleanKeyword = keyword.split(',')[0]?.trim() ?? 'education';
  const lock = (seed * 137 + 42) % 9000 + 1000;
  return `![${cleanKeyword}](https://loremflickr.com/${w}/${h}/${encodeURIComponent(cleanKeyword)}?lock=${lock})`;
}

function categoryKeyword(category: string): string {
  const map: Record<string, string> = {
    'Web Development': 'computer,coding',
    'Mobile Development': 'smartphone,app',
    'Data Science': 'data,chart',
    'Machine Learning': 'robot,computer',
    'DevOps': 'server,network',
    'Cybersecurity': 'lock,security',
    'Business': 'office,meeting',
    'Finance': 'money,bank',
    'Marketing': 'advertising,social',
    'Medicine': 'doctor,hospital',
    'Healthcare': 'nurse,clinic',
    'Nursing': 'nurse,hospital',
    'Health & Safety': 'safety,helmet',
    'Construction': 'construction,crane',
    'Engineering': 'engineer,factory',
    'Fitness': 'gym,exercise',
    'Sports': 'sport,stadium',
    'Photography': 'camera,photo',
    'Music': 'guitar,concert',
    'Cooking': 'kitchen,chef',
    'Law': 'court,lawyer',
    'Education': 'classroom,teacher',
    'Personal Care': 'salon,beauty',
    'Agriculture': 'farm,tractor',
    'Blockchain': 'computer,network',
    'Game Development': 'gaming,computer',
    'UI/UX Design': 'design,computer',
    'Graphic Design': 'art,design',
  };
  return map[category] ?? 'education,classroom';
}

// ---------------------------------------------------------------------------
// Content generators — 4 reading topics per module with images
// ---------------------------------------------------------------------------

function mod1_1(title: string, category: string, desc: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 1.1 Introduction & Overview

${img(kw, seed)}

## Welcome to ${t}

${desc}

## What Is ${t}?

**${t}** is a field within ${category} that focuses on developing knowledge, skills, and competencies that are valued by employers and society. Whether you are a complete beginner or looking to formalise existing knowledge, this course provides a clear, structured path.

${img(`${kw},learning`, seed + 1)}

## Who Is This Course For?

This course is designed for:

- **Beginners** who want to enter the field of ${category}
- **Professionals** looking to upskill or change careers
- **Students** who want to supplement their formal education
- **Anyone** with a curiosity about ${t}

No prior experience is required. All you need is a willingness to learn and the commitment to complete each module.

## Course Structure

This course is divided into **3 modules**, each building on the previous:

| Module | Topic | Focus |
|--------|-------|-------|
| Module 1 | Foundations | Core concepts and terminology |
| Module 2 | Core Skills | Practical application and tools |
| Module 3 | Advanced Topics | Industry standards and career paths |

Each module contains **reading lessons**, a **practice quiz**, and a **module assessment** that you must pass to progress.

> **Important:** You must score at least **60%** on each module assessment to unlock the next module. The Final Exam requires **80%** to earn your certificate.`;
}

function mod1_2(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 1.2 Key Concepts & Terminology

${img(kw, seed + 2)}

## Understanding the Language of ${t}

Every professional field has its own vocabulary. Learning the key terms used in ${t} is the first step to becoming competent. When you understand the language, you can read professional materials, communicate with colleagues, and understand instructions more easily.

## Core Terms You Need to Know

### Fundamentals

- **${t}**: The systematic study and application of principles related to ${category}
- **Best Practice**: A method or technique that has consistently shown superior results
- **Standard**: An agreed-upon level of quality or performance
- **Competency**: The ability to do something successfully and efficiently

${img(`${kw},professional`, seed + 3)}

### Process Terms

- **Assessment**: The process of evaluating knowledge, skills, or performance
- **Outcome**: The result or effect of an action or process
- **Framework**: A structured set of guidelines or principles
- **Protocol**: A set of rules or procedures to be followed

### Professional Terms

- **Stakeholder**: Anyone who has an interest in or is affected by a project or decision
- **Compliance**: Following rules, regulations, or standards
- **Documentation**: Written records of processes, decisions, or outcomes
- **Continuous Improvement**: The ongoing effort to improve products, services, or processes

## Why Terminology Matters

Using the correct terminology:

1. **Builds credibility** — professionals take you seriously
2. **Prevents misunderstandings** — everyone knows what you mean
3. **Enables learning** — you can read and understand professional resources
4. **Supports communication** — you can explain ideas clearly

> **Tip:** As you work through this course, keep a personal glossary of new terms. Writing definitions in your own words helps you remember them.`;
}

function mod1_3(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 1.3 How ${t} Works

${img(`${kw},process`, seed + 4)}

## The Core Process

Understanding how ${t} works in practice is essential before you can apply it. Most activities in ${category} follow a similar pattern, regardless of the specific task.

## The Basic Cycle

### Step 1: Identify

Before doing anything, you need to clearly identify:

- What the goal or problem is
- Who is involved or affected
- What resources are available
- What constraints exist (time, budget, regulations)

${img(`${kw},teamwork`, seed + 5)}

### Step 2: Plan

Good planning prevents poor performance. A solid plan includes:

- **Objectives**: What you want to achieve
- **Timeline**: When each step will happen
- **Resources**: What you need (people, tools, materials)
- **Risk assessment**: What could go wrong and how to prevent it

### Step 3: Execute

This is where the actual work happens. Key principles during execution:

- Follow the plan, but be flexible when circumstances change
- Document what you do as you go
- Communicate regularly with stakeholders
- Monitor progress against your objectives

### Step 4: Review

After completing a task or project:

- Compare outcomes to objectives
- Identify what worked well
- Identify what could be improved
- Document lessons learned for next time

## Common Mistakes to Avoid

| Mistake | Why It Happens | How to Avoid It |
|---------|---------------|-----------------|
| Skipping planning | Eagerness to start | Always plan before acting |
| Poor documentation | Time pressure | Build documentation into your process |
| Ignoring feedback | Defensiveness | Treat feedback as valuable information |
| Not reviewing | Moving on too quickly | Schedule review time into every project |

> **Remember:** The best professionals are not those who never make mistakes — they are those who learn from them and continuously improve.`;
}

function mod1_4(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 1.4 Common Applications & Real-World Use

${img(`${kw},workplace`, seed + 6)}

## Where Is ${t} Used?

${t} is applied across a wide range of industries and settings. Understanding where and how it is used helps you see the relevance of what you are learning and identify opportunities for your own career.

## Industry Applications

### In Business & Commerce

Organisations use ${t} to:

- Improve operational efficiency
- Reduce costs and waste
- Enhance customer satisfaction
- Meet regulatory requirements

${img(`${kw},industry`, seed + 7)}

### In Public Services

Government and non-profit organisations apply ${t} to:

- Deliver better services to citizens
- Manage public resources responsibly
- Ensure compliance with legislation
- Improve outcomes for communities

### In Healthcare & Social Services

${t} plays a critical role in:

- Patient safety and quality of care
- Staff training and development
- Risk management
- Service improvement

### In Technology & Innovation

Technology companies use ${t} to:

- Develop better products and services
- Manage complex projects
- Ensure security and reliability
- Scale operations efficiently

## Case Study: A Day in the Life

Imagine a professional working in ${category}. On a typical day, they might:

1. **Morning**: Review priorities and plan the day's tasks
2. **Mid-morning**: Work on a key project, applying ${t} principles
3. **Afternoon**: Collaborate with colleagues and stakeholders
4. **End of day**: Document progress and prepare for tomorrow

This structured approach — planning, executing, collaborating, and documenting — is the foundation of professional practice in ${category}.

## Your Next Steps

Now that you understand the foundations of ${t}, you are ready to:

- Complete the **Module 1 Practice Quiz** to test your understanding
- Pass the **Module 1 Assessment** to unlock Module 2
- Begin applying these concepts as you progress through the course

> **Motivation:** Every expert was once a beginner. The fact that you are here, learning, means you are already on the right path.`;
}

function mod2_1(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 2.1 Core Skills for ${t}

${img(`${kw},skills`, seed + 8)}

## Building Professional Competence

Welcome to Module 2. You have already mastered the foundations — now it is time to develop the core skills that professionals in ${category} use every day.

## The Essential Skill Set

### Analytical Thinking

The ability to break down complex problems and identify solutions is fundamental in ${t}:

- **Observation**: Noticing details that others might miss
- **Pattern recognition**: Identifying trends and connections
- **Critical evaluation**: Assessing information objectively
- **Problem-solving**: Finding effective solutions

${img(`${kw},analysis`, seed + 9)}

### Technical Proficiency

Depending on your specific area of ${category}, technical skills may include:

- Using industry-standard tools and software
- Following established procedures and protocols
- Applying technical knowledge to practical situations
- Staying current with new developments

### Communication Skills

In any professional role, you need to:

- **Write clearly**: Reports, emails, documentation
- **Speak confidently**: Presentations, meetings, client interactions
- **Listen actively**: Understanding others' needs and concerns
- **Present data**: Turning information into insights

### Organisational Skills

Effective professionals in ${category} are organised:

- Prioritise tasks by importance and urgency
- Manage time efficiently
- Keep accurate records
- Meet deadlines consistently

## Developing Your Skills

Skills are not innate — they are developed through practice. The most effective way to build skills is:

1. **Learn the theory** (what you are doing in this course)
2. **Observe experts** (watch how experienced professionals work)
3. **Practice deliberately** (apply skills in controlled settings)
4. **Get feedback** (ask for honest assessment of your performance)
5. **Reflect and adjust** (identify what to improve and do it)

> **Key insight:** The difference between a beginner and an expert is not talent — it is the number of hours of deliberate practice.`;
}

function mod2_2(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 2.2 Tools & Techniques

${img(`${kw},tools`, seed + 10)}

## The Professional Toolkit

Every field has its tools — the instruments, methods, and frameworks that professionals use to get work done effectively. In ${t}, these tools help you work more efficiently, produce better results, and maintain professional standards.

## Categories of Tools

### Planning & Organisation Tools

- **Project management software**: Track tasks, deadlines, and progress
- **Calendars and scheduling tools**: Manage time effectively
- **Checklists and templates**: Ensure consistency and completeness
- **Mind mapping tools**: Organise ideas and plan projects visually

${img(`${kw},technology`, seed + 11)}

### Analysis & Research Tools

- **Data collection methods**: Surveys, interviews, observations
- **Analysis frameworks**: Structured approaches to evaluating information
- **Research databases**: Access to professional knowledge and evidence
- **Reporting tools**: Present findings clearly and professionally

### Communication Tools

- **Professional writing**: Emails, reports, proposals
- **Presentation software**: Visual communication of ideas
- **Collaboration platforms**: Working effectively with teams
- **Documentation systems**: Recording and sharing knowledge

## Choosing the Right Tool

Not every tool is right for every situation. When selecting a tool or technique, consider:

| Factor | Questions to Ask |
|--------|-----------------|
| Purpose | What am I trying to achieve? |
| Audience | Who will use or see the output? |
| Resources | What time and budget do I have? |
| Standards | Are there required formats or methods? |

## Practical Application

The best way to learn tools is to use them. As you progress through this course:

- Try applying the frameworks and methods described
- Experiment with different approaches
- Reflect on what works best for you
- Build a personal toolkit of go-to methods

> **Professional tip:** Master a few tools well rather than knowing many tools superficially. Depth of skill is more valuable than breadth.`;
}

function mod2_3(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 2.3 Step-by-Step Professional Process

${img(`${kw},process`, seed + 12)}

## A Systematic Approach to ${t}

Professionals in ${category} do not work randomly — they follow systematic processes that ensure quality, consistency, and accountability. This lesson walks you through a professional process you can apply immediately.

## The Professional Process Framework

### Phase 1: Preparation

Before starting any task or project:

**Define the scope**
- What exactly needs to be done?
- What is included and what is excluded?
- Who is responsible for what?

**Gather information**
- What do you already know?
- What do you need to find out?
- Who are the key stakeholders?

${img(`${kw},planning`, seed + 13)}

**Assess risks**
- What could go wrong?
- How likely is each risk?
- What would the impact be?
- How can you mitigate each risk?

### Phase 2: Implementation

During the work itself:

**Follow the plan** — but adapt when necessary. A plan is a guide, not a rigid script.

**Monitor progress** — regularly check whether you are on track:
- Are you meeting milestones?
- Are resources being used as planned?
- Are stakeholders satisfied?

**Document as you go** — do not leave documentation until the end. Record:
- Decisions made and why
- Problems encountered and how they were resolved
- Changes to the original plan

### Phase 3: Completion & Review

When the work is done:

1. **Verify outcomes** — did you achieve what you set out to do?
2. **Get sign-off** — confirm with stakeholders that the work meets requirements
3. **Document lessons learned** — what would you do differently next time?
4. **Archive records** — store documentation for future reference

## Quality Assurance

Quality is not an accident — it is the result of deliberate effort. Build quality checks into every phase:

- Review your work before submitting it
- Ask a colleague to check important documents
- Compare your output against the original requirements
- Use checklists to ensure nothing is missed

> **Professional standard:** Always ask yourself: "Would I be comfortable if my manager or client could see exactly what I am doing and why?" If yes, proceed. If not, reconsider.`;
}

function mod2_4(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 2.4 Real-World Examples & Case Studies

${img(`${kw},success`, seed + 14)}

## Learning from Real Situations

Theory becomes meaningful when you see it applied in real situations. This lesson presents examples and case studies that illustrate how the concepts from Module 2 work in practice.

## Example 1: Problem-Solving in Action

**Situation**: A team in a ${category} organisation notices that a key process is taking twice as long as it should.

**How they applied ${t} skills**:

1. **Identified the problem**: Mapped the current process and identified bottlenecks
2. **Analysed the causes**: Interviewed team members and reviewed data
3. **Developed solutions**: Brainstormed options and evaluated each one
4. **Implemented changes**: Piloted the new approach with a small group first
5. **Measured results**: Tracked time and quality metrics after implementation

**Outcome**: Process time reduced by 40%, with improved quality and higher team satisfaction.

${img(`${kw},teamwork`, seed + 15)}

## Example 2: Communication Challenge

**Situation**: A professional needs to present complex ${t} information to a non-expert audience.

**Approach**:

- Identified what the audience needed to know (not everything — just what was relevant to them)
- Translated technical language into plain English
- Used visuals to illustrate key points
- Prepared for likely questions
- Followed up with a written summary

**Lesson**: Effective communication is about the audience, not the speaker. Always ask: "What does this person need to understand, and how can I help them understand it?"

## Example 3: Managing a Difficult Situation

**Situation**: A project in ${category} encounters an unexpected problem that threatens the deadline.

**Response**:

1. **Stay calm** — panic makes things worse
2. **Assess the situation** — understand exactly what has happened
3. **Communicate immediately** — inform stakeholders early, not late
4. **Develop options** — identify at least two or three possible responses
5. **Decide and act** — choose the best option and implement it quickly
6. **Learn from it** — document what happened and how it was resolved

**Key takeaway**: How you handle problems is often more important than whether problems occur. Everyone faces challenges — professionals handle them systematically.

## Applying These Lessons

As you complete Module 2, think about:

- A situation in your own life or work where these skills would have helped
- How you would approach a similar situation differently now
- What specific skills you want to develop further

> **Reflection exercise:** Think of a challenge you have faced recently. How could the skills from this module have helped you handle it more effectively?`;
}

function mod3_1(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 3.1 Advanced Concepts in ${t}

${img(`${kw},advanced`, seed + 16)}

## Taking Your Knowledge Further

Welcome to Module 3 — the final module before your exam. You have built a solid foundation and developed core skills. Now it is time to explore the advanced concepts that distinguish competent practitioners from true experts.

## Advanced Principle 1: Systems Thinking

Experts in ${category} do not just see individual tasks — they see the whole system:

- How different parts of an organisation or process interact
- How a change in one area affects other areas
- How to design solutions that work at scale
- How to anticipate unintended consequences

${img(`${kw},strategy`, seed + 17)}

**Practical application**: Before making any significant change, ask: "What else will this affect? Who else needs to know? What could go wrong downstream?"

## Advanced Principle 2: Evidence-Based Practice

The best professionals in ${category} base their decisions on evidence, not just intuition:

- **Collect data**: Measure what matters
- **Analyse objectively**: Look for patterns and insights
- **Apply findings**: Use evidence to inform decisions
- **Evaluate outcomes**: Check whether the evidence-based approach worked

## Advanced Principle 3: Continuous Improvement

Excellence is not a destination — it is a journey. Advanced practitioners:

- Regularly review their own performance
- Seek feedback from colleagues and clients
- Stay current with new research and developments
- Experiment with new approaches
- Share knowledge with others

## Advanced Principle 4: Ethical Practice

As you advance in ${category}, ethical considerations become increasingly important:

| Ethical Principle | What It Means in Practice |
|------------------|--------------------------|
| Integrity | Do what you say you will do |
| Transparency | Be open about your methods and limitations |
| Accountability | Take responsibility for your actions and outcomes |
| Respect | Treat all stakeholders with dignity |
| Confidentiality | Protect sensitive information |

> **Advanced insight:** Technical skill without ethical practice is dangerous. The most respected professionals in ${category} are known not just for what they can do, but for how they do it.`;
}

function mod3_2(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 3.2 Industry Standards & Professional Practice

${img(`${kw},professional`, seed + 18)}

## Why Standards Matter

Professional standards exist to protect the public, ensure quality, and maintain trust in ${category}. Understanding and following these standards is not optional for serious professionals — it is a fundamental requirement.

## Types of Standards

### Regulatory Standards

These are legally required and enforced by government or regulatory bodies:

- Minimum qualifications for practitioners
- Required procedures and documentation
- Health and safety requirements
- Data protection and privacy rules

${img(`${kw},compliance`, seed + 19)}

### Professional Standards

Set by professional associations and bodies in ${category}:

- Codes of conduct and ethics
- Continuing professional development requirements
- Peer review and quality assurance processes
- Professional certification and accreditation

### Organisational Standards

Set by individual employers or organisations:

- Internal policies and procedures
- Quality management systems
- Performance standards and KPIs
- Brand and communication standards

## Staying Compliant

Compliance is not just about avoiding penalties — it is about doing the right thing. To stay compliant:

1. **Know the standards** that apply to your role and organisation
2. **Keep up to date** as standards change over time
3. **Document your compliance** — if it is not recorded, it did not happen
4. **Report concerns** — if you see non-compliance, raise it appropriately
5. **Seek guidance** when you are unsure

## Professional Development

Maintaining professional standards requires ongoing learning:

- **Formal qualifications**: Degrees, diplomas, professional certifications
- **Short courses**: Like this one — targeted skill development
- **Conferences and events**: Networking and learning from peers
- **Reading and research**: Staying current with developments in ${category}
- **Mentoring**: Learning from experienced practitioners

> **Career advice:** Employers in ${category} value professionals who take their own development seriously. Completing this course and earning your certificate demonstrates that commitment.`;
}

function mod3_3(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 3.3 Career Pathways in ${category}

${img(`${kw},career`, seed + 20)}

## Your Career in ${category}

Completing this course opens doors to a range of career opportunities in ${category}. This lesson maps out the typical career pathways and what you need to progress.

## Entry-Level Opportunities

With the knowledge from this course, you can pursue:

- **Junior ${category} roles**: Entry-level positions where you apply foundational skills under supervision
- **Trainee or apprentice positions**: Structured programmes that combine work and learning
- **Volunteer or internship roles**: Build experience while contributing to organisations
- **Freelance or self-employed work**: Apply your skills independently

${img(`${kw},opportunity`, seed + 21)}

## Career Progression

As you gain experience and qualifications, you can advance to:

### Mid-Level Roles (2-5 years experience)
- Independent practitioner
- Team member with specialist responsibilities
- Project lead or coordinator

### Senior Roles (5+ years experience)
- Senior specialist or consultant
- Team leader or manager
- Trainer or educator

### Leadership Roles (10+ years experience)
- Department head or director
- Strategic advisor
- Industry expert or thought leader

## What Employers Look For

Beyond technical skills, employers in ${category} value:

| Quality | Why It Matters |
|---------|---------------|
| Reliability | Can be trusted to deliver on commitments |
| Communication | Can work effectively with diverse stakeholders |
| Problem-solving | Can handle unexpected challenges |
| Continuous learning | Keeps skills current and relevant |
| Professionalism | Represents the organisation well |

## Building Your Career

Practical steps to advance your career in ${category}:

1. **Complete this course** and earn your certificate
2. **Build a portfolio** of work that demonstrates your skills
3. **Network** with professionals in ${category}
4. **Seek mentors** who can guide your development
5. **Apply for roles** that stretch your abilities
6. **Continue learning** — never stop developing

> **Encouragement:** Every successful professional in ${category} started exactly where you are now. The journey of a thousand miles begins with a single step — and you have already taken it.`;
}

function mod3_4(title: string, category: string, seed: number): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const kw = categoryKeyword(category);
  return `# 3.4 Final Exam Preparation

${img(`${kw},study`, seed + 22)}

## Getting Ready for Your Final Exam

You are almost there. This final reading lesson prepares you for the Final Exam, which covers all three modules of the ${t} course.

## What the Final Exam Covers

The exam tests your knowledge across all three modules:

### Module 1: Foundations
- Key terminology and concepts
- How ${t} works in practice
- Common applications and real-world use

### Module 2: Core Skills
- Professional skills and competencies
- Tools and techniques
- Step-by-step professional processes
- Real-world examples

### Module 3: Advanced Topics
- Advanced principles and concepts
- Industry standards and compliance
- Career pathways and professional development

${img(`${kw},exam`, seed + 23)}

## Exam Format

- **25 questions** — multiple choice
- **Pass mark: 80%** — you need to answer at least 20 questions correctly
- **Time**: Take as long as you need
- **Retakes**: If you do not pass, you can retake after a 24-hour cooldown
- **Certificate**: Awarded automatically when you pass

## Revision Strategy

### Quick Review Method

For each module, ask yourself:

1. What are the 3-5 most important concepts?
2. What are the key terms and their definitions?
3. What are the main steps in the professional process?
4. What are the common mistakes to avoid?

### Focus Areas

Pay particular attention to:

- **Definitions** — make sure you know what key terms mean
- **Processes** — understand the steps in professional workflows
- **Applications** — know where and how ${t} is used in practice
- **Standards** — understand why professional standards matter

## Final Tips

1. **Review your notes** from each module before taking the exam
2. **Re-read any sections** you found challenging
3. **Complete the practice quizzes** if you have not already
4. **Get a good night's sleep** before attempting the exam
5. **Read each question carefully** — do not rush

## You Are Ready

You have worked through all three modules, completed practice quizzes, and passed three module assessments. You have the knowledge to pass this exam.

> **Final encouragement:** Believe in yourself. You have put in the work. Now go show what you know. Good luck! 🎓`;
}

// ---------------------------------------------------------------------------
// Quiz questions (same as before, reused)
// ---------------------------------------------------------------------------

function practiceQ(title: string, category: string, module: 1 | 2 | 3) {
  const t = title.split(':')[0]?.trim() ?? title;
  const sets = {
    1: [
      { question: `What is the primary purpose of studying ${t}?`, options: [`To develop knowledge and skills valued in ${category}`, 'To memorise all technical terms', 'To avoid practical work', 'To work in isolation'], correctIndex: 0, explanation: `${t} develops knowledge and skills that are professionally valued.`, topic: 'Module 1 Foundations' },
      { question: 'What does "best practice" mean?', options: ['The most expensive approach', 'A method that has consistently shown superior results', 'The fastest way to complete a task', 'Whatever the manager prefers'], correctIndex: 1, explanation: 'Best practice refers to methods proven to produce superior results.', topic: 'Module 1 Foundations' },
      { question: 'What is the first step in any professional process?', options: ['Start working immediately', 'Identify the goal and scope clearly', 'Document the outcome', 'Assign blame for problems'], correctIndex: 1, explanation: 'Clearly identifying the goal and scope prevents wasted effort.', topic: 'Module 1 Foundations' },
      { question: `Where is ${t} commonly applied?`, options: ['Only in large corporations', 'Across business, public services, healthcare, and technology', 'Only in academic settings', 'Only in developing countries'], correctIndex: 1, explanation: `${t} is applied across many industries and settings.`, topic: 'Module 1 Foundations' },
      { question: 'What score do you need on module assessments to progress?', options: ['50%', '60%', '70%', '80%'], correctIndex: 1, explanation: 'Module assessments require 60% to unlock the next module.', topic: 'Module 1 Foundations' },
    ],
    2: [
      { question: 'Which skill involves breaking down complex problems?', options: ['Memorisation', 'Analytical thinking', 'Avoidance', 'Delegation'], correctIndex: 1, explanation: 'Analytical thinking involves breaking down problems to find solutions.', topic: 'Module 2 Core Skills' },
      { question: 'What is the purpose of documentation in professional work?', options: ['To waste time', 'To record decisions, processes, and outcomes for future reference', 'To impress managers', 'To slow down projects'], correctIndex: 1, explanation: 'Documentation creates a record that supports accountability and learning.', topic: 'Module 2 Core Skills' },
      { question: 'When should you communicate a problem to stakeholders?', options: ['Never', 'Only after it is solved', 'Early, as soon as you are aware of it', 'Only if asked'], correctIndex: 2, explanation: 'Early communication allows stakeholders to respond and support resolution.', topic: 'Module 2 Core Skills' },
      { question: 'What does "quality assurance" involve?', options: ['Checking work only at the end', 'Building quality checks into every phase of work', 'Delegating quality to someone else', 'Ignoring minor errors'], correctIndex: 1, explanation: 'Quality assurance means checking quality throughout the process, not just at the end.', topic: 'Module 2 Core Skills' },
      { question: 'What is the most effective way to develop professional skills?', options: ['Reading about them once', 'Deliberate practice with feedback and reflection', 'Watching others without trying yourself', 'Waiting until you feel ready'], correctIndex: 1, explanation: 'Deliberate practice with feedback is the most effective skill development method.', topic: 'Module 2 Core Skills' },
    ],
    3: [
      { question: 'What is "systems thinking"?', options: ['Using computer systems', 'Understanding how different parts of a system interact and affect each other', 'Thinking about one task at a time', 'Avoiding complexity'], correctIndex: 1, explanation: 'Systems thinking means seeing the whole picture and understanding interactions.', topic: 'Module 3 Advanced' },
      { question: 'What does evidence-based practice mean?', options: ['Basing decisions on intuition alone', 'Using data and evidence to inform decisions', 'Following tradition without question', 'Avoiding research'], correctIndex: 1, explanation: 'Evidence-based practice uses data and research to make better decisions.', topic: 'Module 3 Advanced' },
      { question: 'Why do professional standards exist?', options: ['To create bureaucracy', 'To protect the public, ensure quality, and maintain trust', 'To limit career opportunities', 'To benefit only large organisations'], correctIndex: 1, explanation: 'Professional standards protect the public and ensure consistent quality.', topic: 'Module 3 Advanced' },
      { question: 'What score is required to pass the Final Exam?', options: ['60%', '70%', '80%', '90%'], correctIndex: 2, explanation: 'The Final Exam requires 80% to earn your certificate.', topic: 'Module 3 Advanced' },
      { question: 'What is the best way to prepare for the Final Exam?', options: ['Skip the reading and guess', 'Review all three modules, focus on key concepts, and complete practice quizzes', 'Only study Module 3', 'Take the exam without any preparation'], correctIndex: 1, explanation: 'Thorough review of all modules and practice quizzes is the best exam preparation.', topic: 'Module 3 Advanced' },
    ],
  };
  return sets[module];
}

function assessmentContent(title: string, module: 1 | 2 | 3): string {
  const t = title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const next = module < 3 ? `unlock **Module ${module + 1}**` : 'unlock the **Final Exam**';
  const topics = module === 1
    ? 'Introduction & Overview, Key Concepts, How It Works, and Common Applications'
    : module === 2
    ? 'Core Skills, Tools & Techniques, Professional Process, and Real-World Examples'
    : 'Advanced Concepts, Industry Standards, Career Pathways, and Exam Preparation';
  return `# Module ${module} Assessment

## Instructions

This assessment tests your understanding of all **Module ${module}** reading topics from the ${t} course.

**Topics covered:** ${topics}

- You need **60% or higher** to pass and ${next}
- Read each question carefully before answering
- You can retake this assessment if you do not pass
- Review the Module ${module} reading lessons if you need to refresh your knowledge

## After This Assessment

${module < 3 ? `Once you pass, **Module ${module + 1}** will be unlocked and you can continue your learning journey.` : 'Once you pass, you will be ready to take the **Final Exam** and earn your certificate! 🎓'}

> Take your time. Answer each question thoughtfully. You have prepared well — trust your knowledge.`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('🏗️  Rebuilding all courses with Alison v2 structure (4 readings + practice + assessment per module)...\n');

  const courses = await prisma.course.findMany({
    where: { published: true },
    select: { id: true, title: true, category: true, description: true },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`Found ${courses.length} courses to rebuild\n`);

  let done = 0;

  for (const course of courses) {
    const seed = course.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);

    // Delete existing lessons (quiz questions first, then progress, then lessons)
    await prisma.quizQuestion.deleteMany({ where: { lesson: { courseId: course.id } } });
    const existing = await prisma.lesson.findMany({ where: { courseId: course.id }, select: { id: true } });
    if (existing.length > 0) {
      await prisma.lessonProgress.deleteMany({ where: { lessonId: { in: existing.map(l => l.id) } } });
    }
    await prisma.lesson.deleteMany({ where: { courseId: course.id } });

    // Define all 18 lessons
    const lessonDefs = [
      // Module 1 (orders 1-6)
      { order: 1, title: '1.1 Introduction & Overview', type: 'reading', module: 1, content: mod1_1(course.title, course.category, course.description, seed) },
      { order: 2, title: '1.2 Key Concepts & Terminology', type: 'reading', module: 1, content: mod1_2(course.title, course.category, seed) },
      { order: 3, title: '1.3 How It Works', type: 'reading', module: 1, content: mod1_3(course.title, course.category, seed) },
      { order: 4, title: '1.4 Common Applications', type: 'reading', module: 1, content: mod1_4(course.title, course.category, seed) },
      { order: 5, title: 'Module 1: Practice Quiz', type: 'practice', module: 1, content: `# Module 1 Practice Quiz\n\nTest your understanding of Module 1 topics. You can retake this as many times as you like.\n\n**Topics:** Introduction, Key Concepts, How It Works, Common Applications` },
      { order: 6, title: 'Module 1: Assessment', type: 'assessment', module: 1, content: assessmentContent(course.title, 1) },
      // Module 2 (orders 7-12)
      { order: 7, title: '2.1 Core Skills', type: 'reading', module: 2, content: mod2_1(course.title, course.category, seed) },
      { order: 8, title: '2.2 Tools & Techniques', type: 'reading', module: 2, content: mod2_2(course.title, course.category, seed) },
      { order: 9, title: '2.3 Step-by-Step Process', type: 'reading', module: 2, content: mod2_3(course.title, course.category, seed) },
      { order: 10, title: '2.4 Real-World Examples', type: 'reading', module: 2, content: mod2_4(course.title, course.category, seed) },
      { order: 11, title: 'Module 2: Practice Quiz', type: 'practice', module: 2, content: `# Module 2 Practice Quiz\n\nTest your understanding of Module 2 topics. You can retake this as many times as you like.\n\n**Topics:** Core Skills, Tools & Techniques, Professional Process, Real-World Examples` },
      { order: 12, title: 'Module 2: Assessment', type: 'assessment', module: 2, content: assessmentContent(course.title, 2) },
      // Module 3 (orders 13-18)
      { order: 13, title: '3.1 Advanced Concepts', type: 'reading', module: 3, content: mod3_1(course.title, course.category, seed) },
      { order: 14, title: '3.2 Industry Standards', type: 'reading', module: 3, content: mod3_2(course.title, course.category, seed) },
      { order: 15, title: '3.3 Career Pathways', type: 'reading', module: 3, content: mod3_3(course.title, course.category, seed) },
      { order: 16, title: '3.4 Exam Preparation', type: 'reading', module: 3, content: mod3_4(course.title, course.category, seed) },
      { order: 17, title: 'Module 3: Practice Quiz', type: 'practice', module: 3, content: `# Module 3 Practice Quiz\n\nTest your understanding of Module 3 topics. You can retake this as many times as you like.\n\n**Topics:** Advanced Concepts, Industry Standards, Career Pathways, Exam Preparation` },
      { order: 18, title: 'Module 3: Assessment', type: 'assessment', module: 3, content: assessmentContent(course.title, 3) },
    ];

    for (const def of lessonDefs) {
      const contentType = def.type === 'reading' ? 'TEXT' : 'QUIZ';
      const lesson = await prisma.lesson.create({
        data: {
          courseId: course.id,
          title: def.title,
          contentType,
          textContent: def.content,
          order: def.order,
        },
      });

      if (def.type === 'practice' || def.type === 'assessment') {
        const questions = practiceQ(course.title, course.category, def.module as 1 | 2 | 3);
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

  console.log(`\n✅ Done! Rebuilt ${done} courses with 18 lessons each.`);
  console.log('\nStructure per course:');
  console.log('  Module 1: 1.1 Intro → 1.2 Concepts → 1.3 How It Works → 1.4 Applications → Practice → Assessment');
  console.log('  Module 2: 2.1 Skills → 2.2 Tools → 2.3 Process → 2.4 Examples → Practice → Assessment');
  console.log('  Module 3: 3.1 Advanced → 3.2 Standards → 3.3 Careers → 3.4 Exam Prep → Practice → Assessment');
  console.log('  🎓 Final Exam: 25 questions, 80% pass mark');
}

main()
  .catch(err => { console.error('❌', err); process.exit(1); })
  .finally(() => prisma.$disconnect());
