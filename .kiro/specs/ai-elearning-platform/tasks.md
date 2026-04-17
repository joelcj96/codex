# Implementation Plan: AI E-Learning Platform

## Overview

Incremental implementation of the full-stack AI e-learning platform. Each task builds on the previous, starting with project scaffolding and ending with all services wired together. The stack is Next.js 14 (App Router) + TypeScript on the frontend, Node.js/Express + TypeScript on the backend, PostgreSQL via Prisma, Redis, Socket.IO, and OpenAI API.

## Tasks

- [x] 1. Project scaffolding and shared configuration
  - Initialize monorepo structure: `apps/web` (Next.js 14), `apps/api` (Express), `packages/shared` (types/utils)
  - Configure TypeScript, ESLint, Prettier across all workspaces
  - Set up Vitest + fast-check in both `apps/api` and `apps/web`
  - Create `.env.example` with all required environment variable keys (no secrets hardcoded)
  - Configure `vitest.config.ts` with `fc.configureGlobal({ numRuns: 100 })` and 80% coverage threshold
  - _Requirements: 11.6_

- [x] 2. Database schema and Prisma setup
  - Write the full Prisma schema (`schema.prisma`) matching all models in the design: User, Course, Lesson, Enrollment, Transaction, LessonProgress, XPRecord, Badge, UserBadge, Follow, Post, Comment, Reaction, Channel, Message, Notification, FailedLogin
  - Add `pg_trgm` extension and `tsvector` search vector column on Course
  - Configure Prisma connection pool (min 5, max 50)
  - Write and run initial migration
  - Seed script for Badge definitions and test users
  - _Requirements: 11.4, 2.1, 3.1_

- [x] 3. Express API gateway foundation
  - Bootstrap Express 5 app with TypeScript in `apps/api`
  - Mount global middleware: CORS, helmet, JSON body parser, correlation ID injection (`x-correlation-id` header)
  - Implement global error handler that logs with correlation ID and returns `{ error, correlationId }` on HTTP 500
  - Implement rate limiter middleware: 100 req/min per authenticated user, 20 req/min per unauthenticated IP (Redis-backed)
  - Register all route modules under `/api/v1/` prefix
  - _Requirements: 11.1, 11.3, 11.5_

  - [ ]* 3.1 Write property test for API route versioning (Property 42)
    - **Property 42: API Route Versioning**
    - **Validates: Requirements 11.1**

  - [ ]* 3.2 Write property test for rate limiting enforcement (Property 43)
    - **Property 43: Rate Limiting Enforcement**
    - **Validates: Requirements 11.3**

  - [ ]* 3.3 Write property test for unhandled error correlation ID (Property 44)
    - **Property 44: Unhandled Error Correlation ID**
    - **Validates: Requirements 11.5**

- [x] 4. Auth Service — registration, login, JWT lifecycle
  - Implement `POST /api/v1/auth/register`: validate email + password (≥8 chars), hash with bcrypt cost 12, create User, return access token (15 min) + refresh token (7 days)
  - Implement `POST /api/v1/auth/login`: verify credentials, rotate refresh token, return tokens
  - Implement `POST /api/v1/auth/refresh`: validate refresh token from Redis, issue new access token, invalidate old refresh token
  - Implement `POST /api/v1/auth/logout`: delete refresh token from Redis
  - Store refresh tokens in Redis with key `session:refresh:{token}` → userId, TTL 7 days
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.9_

  - [ ]* 4.1 Write property test for token issuance on successful auth (Property 1)
    - **Property 1: Token Issuance on Successful Auth**
    - **Validates: Requirements 1.2, 1.3**

  - [ ]* 4.2 Write property test for refresh token round trip (Property 2)
    - **Property 2: Refresh Token Round Trip**
    - **Validates: Requirements 1.4**

  - [ ]* 4.3 Write property test for password hash security (Property 4)
    - **Property 4: Password Hash Security**
    - **Validates: Requirements 1.8**

  - [ ]* 4.4 Write property test for logout invalidates refresh token (Property 5)
    - **Property 5: Logout Invalidates Refresh Token**
    - **Validates: Requirements 1.9**

- [x] 5. Auth Service — account lockout, password reset, OAuth, RBAC
  - Implement failed-login counter: increment FailedLogin record on 401, lock account for 15 min after 5 failures within 10 min, return HTTP 423 with `unlocksAt`
  - Implement `POST /api/v1/auth/password-reset/request` and `/confirm`: generate token stored in Redis (`reset:token:{token}` → userId, TTL 30 min), send email
  - Implement `GET /api/v1/auth/oauth/:provider` via Passport.js (Google, GitHub)
  - Implement RBAC middleware: `requireRole(...roles)` guard applied to all protected routes
  - _Requirements: 1.1, 1.5, 1.6, 1.7, 1.10_

  - [ ]* 5.1 Write property test for failed login counter increment (Property 3)
    - **Property 3: Failed Login Counter Increment**
    - **Validates: Requirements 1.5**

  - [ ]* 5.2 Write property test for RBAC enforcement (Property 6)
    - **Property 6: RBAC Enforcement**
    - **Validates: Requirements 1.10**

- [x] 6. Checkpoint — Auth layer complete
  - Ensure all auth tests pass, ask the user if questions arise.

- [x] 7. Course Service — CRUD and file uploads
  - Implement `POST /api/v1/courses`: validate title, description, category, difficulty, price (0–50), create Course record (unpublished)
  - Implement `GET /api/v1/courses/:id`, `PUT /api/v1/courses/:id`, `DELETE /api/v1/courses/:id` (instructor-only mutations)
  - Implement `POST /api/v1/courses/:id/lessons`: accept video/audio/text/quiz content, upload file to S3/R2 (max 500 MB), return lesson ID within 5 s
  - Implement `PUT /api/v1/courses/:id/lessons/reorder`: update lesson `order` fields without touching LessonProgress
  - On course delete: soft-delete course, retain Enrollment and LessonProgress records
  - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_

  - [ ]* 7.1 Write property test for course price validation (Property 7)
    - **Property 7: Course Price Validation**
    - **Validates: Requirements 2.4**

  - [ ]* 7.2 Write property test for enrollment preservation on course modification (Property 8)
    - **Property 8: Enrollment Preservation on Course Modification**
    - **Validates: Requirements 2.3, 2.8**

  - [ ]* 7.3 Write property test for lesson reorder preserves progress (Property 9)
    - **Property 9: Lesson Reorder Preserves Progress**
    - **Validates: Requirements 2.7**

- [x] 8. Search Service — full-text search and filters
  - Implement `GET /api/v1/courses` with full-text search using `pg_trgm` + `tsvector` on title, description, category, instructor name, tags
  - Add filter support: category, difficulty, price range, average rating, language
  - Implement pagination: max 20 results per page
  - Cache search results in Redis (`search:cache:{queryHash}`, TTL 5 min)
  - On course publish, update `searchVector` column within 60 s
  - _Requirements: 3.1, 3.2, 3.3, 3.5, 2.2_

  - [ ]* 8.1 Write property test for search filter correctness (Property 10)
    - **Property 10: Search Filter Correctness**
    - **Validates: Requirements 3.3**

  - [ ]* 8.2 Write property test for search pagination limit (Property 11)
    - **Property 11: Search Pagination Limit**
    - **Validates: Requirements 3.5**

- [x] 9. Payment Service — enrollment and hosted provider integration
  - Implement `POST /api/v1/courses/:id/enroll`: free courses → create Enrollment immediately; paid courses → create hosted checkout session, return redirect URL
  - Implement provider webhook handler: on successful checkout → create Enrollment + Transaction within 10 s; on payment failure → return error, no Enrollment
  - Implement `POST /api/v1/enrollments/:id/refund`: validate 30-day window, process provider refund workflow, set Transaction status to REFUNDED, revoke Enrollment
  - Store Transaction with amount, currency, timestamp, providerTxId — never store card numbers or CVV
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [ ]* 9.1 Write property test for free course enrollment round trip (Property 12)
    - **Property 12: Free Course Enrollment Round Trip**
    - **Validates: Requirements 4.1**

  - [ ]* 9.2 Write property test for paid enrollment on successful payment (Property 13)
    - **Property 13: Paid Enrollment on Successful Payment**
    - **Validates: Requirements 4.3**

  - [ ]* 9.3 Write property test for no enrollment on failed payment (Property 14)
    - **Property 14: No Enrollment on Failed Payment**
    - **Validates: Requirements 4.4**

  - [ ]* 9.4 Write property test for transaction receipt completeness (Property 15)
    - **Property 15: Transaction Receipt Completeness**
    - **Validates: Requirements 4.5**

  - [ ]* 9.5 Write property test for refund revokes access (Property 16)
    - **Property 16: Refund Revokes Access**
    - **Validates: Requirements 4.6**

  - [ ]* 9.6 Write property test for no raw card data stored (Property 17)
    - **Property 17: No Raw Card Data Stored**
    - **Validates: Requirements 4.7**

- [x] 10. Checkpoint — Course, Search, Payment layers complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Learning Experience — progress tracking and lesson player backend
  - Implement `GET /api/v1/lessons/:id`: return lesson content + last LessonProgress for the requesting learner (including `playbackPosition`)
  - Implement `POST /api/v1/lessons/:id/progress`: upsert LessonProgress with `playbackPosition` and `lastCheckpoint` timestamp (auto-save every 30 s from client)
  - Implement `POST /api/v1/lessons/:id/complete`: set status COMPLETED, update course completion %, trigger XP award (+10) via Gamification_Engine
  - On all lessons in a course completed: mark course complete, award completion Badge, generate certificate record
  - Implement `GET /api/v1/users/:id/profile`: return completion %, total XP, streak, earned badges
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [ ]* 11.1 Write property test for lesson open creates progress record (Property 18)
    - **Property 18: Lesson Open Creates Progress Record**
    - **Validates: Requirements 5.1**

  - [ ]* 11.2 Write property test for lesson completion triggers XP and percentage update (Property 19)
    - **Property 19: Lesson Completion Triggers XP and Percentage Update**
    - **Validates: Requirements 5.2**

  - [ ]* 11.3 Write property test for video resume round trip (Property 20)
    - **Property 20: Video Resume Round Trip**
    - **Validates: Requirements 5.3**

  - [ ]* 11.4 Write property test for course completion awards badge and certificate (Property 21)
    - **Property 21: Course Completion Awards Badge and Certificate**
    - **Validates: Requirements 5.4**

  - [ ]* 11.5 Write property test for profile dashboard data completeness (Property 22)
    - **Property 22: Profile Dashboard Data Completeness**
    - **Validates: Requirements 5.5**

  - [ ]* 11.6 Write property test for progress checkpoint preservation (Property 23)
    - **Property 23: Progress Checkpoint Preservation**
    - **Validates: Requirements 5.6**

- [x] 12. AI Engine — recommendations, adaptive quizzes, content moderation
  - Implement `GET /api/v1/ai/recommendations`: query OpenAI GPT-4o with learner skill profile + history, return ranked list of ≤10 courses; cache in Redis (`ai:recommendations:{userId}`, TTL 30 min)
  - Implement `GET /api/v1/lessons/:id/quiz`: generate adaptive quiz questions via OpenAI calibrated to learner skill level; run moderation check before returning
  - Implement `POST /api/v1/lessons/:id/quiz/submit`: score submission, detect two consecutive sub-60% scores on same topic → surface supplementary lessons
  - Implement AI content assistance endpoint for instructors: generate lesson summaries + suggested quiz questions for review
  - All OpenAI responses MUST pass content moderation before being returned to any learner
  - Trigger recommendation recalculation within 30 s of lesson/assessment completion
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

  - [ ]* 12.1 Write property test for recommendation list size invariant (Property 24)
    - **Property 24: Recommendation List Size Invariant**
    - **Validates: Requirements 6.2**

  - [ ]* 12.2 Write property test for AI content moderation pipeline (Property 25)
    - **Property 25: AI Content Moderation Pipeline**
    - **Validates: Requirements 6.6**

- [x] 13. Gamification Engine — XP, levels, badges, streaks, leaderboard
  - Implement XP award service: lesson complete → +10 XP, first-attempt assessment pass → +25 XP, daily streak → +5 XP, course complete → +100 XP; update XPRecord
  - Implement level-up logic: on XP threshold crossing, increment level, emit LEVEL_UP notification
  - Implement badge award service: evaluate badge criteria on relevant events, award exactly once (idempotent upsert on UserBadge)
  - Implement streak tracking: increment streak on daily lesson completion; reset to 0 at midnight UTC if no lesson completed
  - Implement `GET /api/v1/leaderboard/weekly`: sorted set in Redis (`leaderboard:weekly`, TTL 60 min), return descending order by weekly XP
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [ ]* 13.1 Write property test for XP award amounts (Property 26)
    - **Property 26: XP Award Amounts**
    - **Validates: Requirements 7.1**

  - [ ]* 13.2 Write property test for level-up on XP threshold crossing (Property 27)
    - **Property 27: Level-Up on XP Threshold Crossing**
    - **Validates: Requirements 7.2**

  - [ ]* 13.3 Write property test for leaderboard ordering invariant (Property 28)
    - **Property 28: Leaderboard Ordering Invariant**
    - **Validates: Requirements 7.3**

  - [ ]* 13.4 Write property test for badge idempotence (Property 29)
    - **Property 29: Badge Idempotence**
    - **Validates: Requirements 7.4**

  - [ ]* 13.5 Write property test for streak increment for consecutive days (Property 30)
    - **Property 30: Streak Increment for Consecutive Days**
    - **Validates: Requirements 7.5**

- [x] 14. Checkpoint — Learning, AI, Gamification layers complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Social Graph — follow/unfollow, feed, posts, reactions
  - Implement `POST /api/v1/users/:id/follow` and `DELETE /api/v1/users/:id/follow`: create/delete Follow record, emit NEW_FOLLOWER notification within 5 s
  - Implement `GET /api/v1/feed`: return posts from followed users ordered by `createdAt` DESC; make new posts visible in followers' feeds within 10 s
  - Implement `POST /api/v1/posts`: create Post with optional image upload (max 5 MB); `POST /api/v1/posts/:id/comments`; `POST /api/v1/posts/:id/reactions`
  - Implement course-specific Channel creation for instructors (`POST /api/v1/channels`), access-gated to enrolled learners
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_

  - [ ]* 15.1 Write property test for follow/unfollow round trip (Property 31)
    - **Property 31: Follow/Unfollow Round Trip**
    - **Validates: Requirements 8.1**

  - [ ]* 15.2 Write property test for feed chronological ordering (Property 32)
    - **Property 32: Feed Chronological Ordering**
    - **Validates: Requirements 8.3**

  - [ ]* 15.3 Write property test for post visibility to followers (Property 33)
    - **Property 33: Post Visibility to Followers**
    - **Validates: Requirements 8.4**

  - [ ]* 15.4 Write property test for comment and reaction association (Property 34)
    - **Property 34: Comment and Reaction Association**
    - **Validates: Requirements 8.6**

  - [ ]* 15.5 Write property test for channel access control (Property 35)
    - **Property 35: Channel Access Control**
    - **Validates: Requirements 8.7**

- [x] 16. Realtime Service — Socket.IO server, chat, notifications
  - Bootstrap Socket.IO server with JWT auth middleware on connection handshake (disconnect with code 4001 on auth failure)
  - Implement channel events: `channel:join`, `channel:leave`, `channel:message` (persist to Message table, broadcast to all connected members within 200 ms)
  - Implement typing indicators: `typing:start` / `typing:stop` broadcast
  - Implement `notification:new` push: emit to user's socket on notification creation; queue in Notification table for offline delivery
  - Implement client-side reconnection with exponential backoff, max 5 attempts
  - Implement `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`, `PATCH /api/v1/notifications/read-all`
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

  - [ ]* 16.1 Write property test for message delivery to all channel members (Property 36)
    - **Property 36: Message Delivery to All Channel Members**
    - **Validates: Requirements 9.2**

  - [ ]* 16.2 Write property test for message persistence round trip (Property 37)
    - **Property 37: Message Persistence Round Trip**
    - **Validates: Requirements 9.3**

  - [ ]* 16.3 Write property test for offline notification delivery (Property 38)
    - **Property 38: Offline Notification Delivery**
    - **Validates: Requirements 9.4**

  - [ ]* 16.4 Write property test for notification read status update (Property 39)
    - **Property 39: Notification Read Status Update**
    - **Validates: Requirements 9.6**

  - [ ]* 16.5 Write property test for reconnection backoff invariant (Property 40)
    - **Property 40: Reconnection Backoff Invariant**
    - **Validates: Requirements 9.7**

- [x] 17. Checkpoint — Social and Realtime layers complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 18. Frontend foundation — Next.js app shell and design system
  - Bootstrap `apps/web` with Next.js 14 App Router, TypeScript, Tailwind CSS v3
  - Install and configure Three.js, React Three Fiber (`@react-three/fiber`), `@react-three/drei`, Framer Motion, GSAP
  - Implement `<NeuralBackground />`: persistent Three.js canvas in root `layout.tsx` with animated neural network nodes/edges reacting to mouse movement
  - Implement `<GlassCard />`: glassmorphism card with `backdrop-filter: blur(20px)`, neon border glow, 3D tilt on hover via CSS perspective + mouse tracking, Framer Motion entrance
  - Define global CSS custom properties: dark background, cyan/violet/emerald neon accent palette
  - _Requirements: 10.1, 10.3_

- [x] 19. Frontend — Auth pages
  - Implement `/login` and `/register` pages with glassmorphic forms on top of `<NeuralBackground />`
  - Wire to `POST /api/v1/auth/login` and `/register`; store access token in memory, refresh token in httpOnly cookie
  - Implement token refresh interceptor in API client (auto-refresh on 401)
  - Implement dark/light mode toggle persisted to `localStorage`
  - _Requirements: 1.1, 1.2, 1.3, 10.3_

  - [ ]* 19.1 Write property test for theme preference persistence (Property 41)
    - **Property 41: Theme Preference Persistence**
    - **Validates: Requirements 10.3**

- [x] 20. Frontend — Course discovery and search UI
  - Implement `/courses` page: search input, filter sidebar (category, difficulty, price, language), holographic course card grid
  - Implement `<CourseCard3D />`: Three.js floating plane mesh with course thumbnail texture, animated rotation on hover, particle burst on click
  - Implement loading skeleton for data fetches exceeding 200 ms
  - Wire to `GET /api/v1/courses` with debounced search + filter params
  - Implement `/courses/[id]` course detail page with enrollment CTA
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 10.6_

- [x] 21. Frontend — Lesson player and progress UI
  - Implement `/learn/[lessonId]` full-screen immersive lesson player
  - Custom video controls with neon progress bar; resume from `playbackPosition` on load
  - Auto-save progress checkpoint every 30 s via `POST /api/v1/lessons/:id/progress`
  - Floating collapsible AI assistant panel (calls quiz/recommendation endpoints)
  - Display course completion percentage, XP, streak, badges on `/profile/[userId]`
  - Implement `<XPOrb />`: Three.js animated sphere with color shift blue→violet→gold by level, particle trails
  - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6_

- [x] 22. Frontend — Dashboard, feed, and community UI
  - Implement `/home` dashboard: AI-personalized feed + 3D course recommendation cards
  - Implement social feed with post creation (text + image), comments, emoji reactions
  - Implement `/community/[channelId]` real-time chat panel using `<ChatPanel />`: Socket.IO client, animated message entrance, typing indicators, emoji picker, virtualized message history (`react-window`)
  - Implement notification panel in dashboard layout: real-time push via Socket.IO, mark-as-read
  - _Requirements: 8.3, 8.4, 8.5, 8.6, 9.1, 9.2, 9.4, 9.5_

- [x] 23. Frontend — Instructor studio and analytics
  - Implement `/instructor/studio` course builder: multi-step form for course metadata, lesson upload (drag-and-drop), lesson reorder (drag handle), AI content assistance panel
  - Implement `/instructor/analytics` page: revenue metrics, enrollment counts, engagement stats fetched from API
  - _Requirements: 2.1, 2.5, 2.6, 2.7, 6.5_

- [x] 24. Frontend — Responsive layout, accessibility, and performance
  - Audit all pages for mobile-first responsive layout (320px–2560px)
  - Add keyboard navigation and ARIA attributes to all interactive elements
  - Implement client-side route transitions completing within 300 ms (Next.js `<Link>` + Framer Motion page transitions)
  - Add loading skeletons/progress indicators for all data fetches >200 ms
  - _Requirements: 10.1, 10.2, 10.4, 10.5, 10.6_

- [x] 25. Integration wiring — connect all services end-to-end
  - Wire Gamification_Engine calls into lesson completion, assessment submission, and daily streak cron job
  - Wire Notification_Service calls into follow events, badge awards, level-ups, and AI recommendations
  - Wire AI_Engine recommendation refresh trigger into lesson/assessment completion handlers
  - Wire Search_Service `searchVector` update into course publish handler
  - Ensure all Socket.IO notification pushes are connected to Notification_Service creation events
  - _Requirements: 6.1, 7.2, 7.4, 8.2, 9.4, 11.2_

- [x] 26. Final checkpoint — full platform integration
  - Ensure all unit, property, and integration tests pass
  - Verify 80% line coverage threshold is met
  - Ask the user if questions arise before considering this phase complete.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests use `fast-check` with `numRuns: 100` minimum
- Unit tests use Vitest + React Testing Library
- All secrets must live in environment variables — never hardcoded
- This is Phase 1 of a larger platform; keep all service boundaries clean and independently deployable for future phases

---

## Phase 2 Tasks — Extended Platform Features

*These tasks extend the platform with the additional features requested. They build on the Phase 1 foundation and should be executed after Task 26.*

- [ ] 27. User profile enrichment — interests, goals, and onboarding
  - Add `interests` (string array) and `learningGoals` (string array) fields to the User model via migration
  - Implement `PUT /api/v1/users/me/profile`: update bio, avatar, interests, and learning goals
  - Implement onboarding flow: after registration, prompt user to select interests and set a learning goal
  - Wire interests into AI_Engine recommendation scoring (users with matching interests get higher-ranked courses)
  - Implement `GET /api/v1/users/:id/profile`: public profile with name, photo, bio, interests, XP, badges, enrolled courses
  - Frontend: `/profile/[userId]` public profile page with XP orb, badge wall, activity timeline

- [x] 28. Direct messaging (DMs)
  - Add `DirectMessage` model: id, senderId, recipientId, content, read, createdAt
  - Implement `POST /api/v1/messages`: send a DM to another user
  - Implement `GET /api/v1/messages/:userId`: fetch conversation thread with a specific user (paginated)
  - Implement `PATCH /api/v1/messages/:id/read`: mark message as read
  - Wire Socket.IO: emit `dm:new` event to recipient's socket on send; queue for offline delivery
  - Frontend: DM inbox panel in dashboard layout, conversation view with real-time updates

- [x] 29. Online/offline presence system
  - Track user presence in Redis: key `presence:{userId}` → "online" | "away", TTL 30 s (heartbeat-refreshed)
  - Emit `presence:update` Socket.IO event to followers when a user comes online or goes offline
  - Implement `GET /api/v1/users/presence?ids=...`: batch presence lookup for a list of user IDs
  - Frontend: green/grey presence dot on user avatars throughout the UI (profile, DMs, leaderboard)

- [x] 30. Suggested connections
  - Implement `GET /api/v1/users/suggestions`: return up to 10 suggested users to follow
  - Suggestion algorithm: users with overlapping interests, users enrolled in the same courses, users with similar XP level — ranked by overlap score
  - Cache suggestions in Redis (`suggestions:{userId}`, TTL 1 hour)
  - Frontend: "People you may know" section on the home dashboard

- [x] 31. Study rooms (multi-user collaborative sessions)
  - Add `StudyRoom` model: id, name, hostId, courseId (optional), maxParticipants, isActive, createdAt
  - Add `StudyRoomParticipant` model: roomId, userId, joinedAt
  - Implement `POST /api/v1/study-rooms`: create a study room (any authenticated user)
  - Implement `POST /api/v1/study-rooms/:id/join` and `/leave`: join/leave a room
  - Implement `GET /api/v1/study-rooms`: list active rooms (filterable by course)
  - Wire Socket.IO: `room:join`, `room:leave`, `room:message` events; broadcast participant list updates
  - Frontend: `/study-rooms` page with active room cards; `/study-rooms/[id]` room view with participant list and chat

- [x] 32. Payment enhancements — discount codes and course bundles
  - Add `DiscountCode` model: id, code (unique), discountPercent, maxUses, usedCount, expiresAt, createdAt
  - Add `Bundle` model: id, title, description, price, courseIds (array), createdAt
  - Implement `POST /api/v1/certificates/:courseId/purchase`: accept optional `discountCode` param, validate and apply discount before hosted checkout
  - Implement `POST /api/v1/bundles/:id/purchase`: purchase a bundle of courses at reduced price
  - Implement `GET /api/v1/bundles`: list available bundles
  - Admin endpoints: `POST /api/v1/admin/discount-codes`, `POST /api/v1/admin/bundles`
  - Frontend: discount code input on certificate checkout page; bundle cards on course discovery page

- [x] 33. Multi-language support (English, French, Swahili)
  - Add `locale` field to User model (default "en", values: "en" | "fr" | "sw")
  - Implement `PUT /api/v1/users/me/locale`: update user's preferred language
  - Frontend: integrate `next-intl` for i18n; create translation files for EN, FR, SW covering all UI strings
  - Implement language switcher component in the nav bar; persist preference to user profile and localStorage
  - Add `language` filter to course search (already in schema) so users can find courses in their language
  - Design translation files to be extensible — adding a new language requires only a new JSON file

- [x] 34. Learning pathways (career tracks)
  - Add `Pathway` model: id, title, description, slug, milestones (JSON array of courseId + order), estimatedHours, createdAt
  - Add `PathwayEnrollment` model: id, learnerId, pathwayId, currentMilestone, completedAt
  - Implement `GET /api/v1/pathways`: list all pathways (e.g. "Become a Web Developer", "Start Freelancing")
  - Implement `GET /api/v1/pathways/:id`: pathway detail with milestone courses and progress for authenticated learner
  - Implement `POST /api/v1/pathways/:id/enroll`: enroll in a pathway
  - On course completion: check if it's a milestone in any enrolled pathway; update PathwayEnrollment.currentMilestone
  - On pathway completion: award a pathway-level certificate and special badge
  - Frontend: `/pathways` page with career track cards; `/pathways/[id]` detail with milestone progress timeline

- [x] 35. Project-based learning and portfolio
  - Add `Project` model: id, courseId, title, description, submissionUrl, learnerId, status (SUBMITTED | REVIEWED), aiScore, peerScore, createdAt
  - Add `PeerReview` model: id, projectId, reviewerId, rating, feedback, createdAt
  - Implement `POST /api/v1/courses/:id/projects`: submit a project for a course
  - Implement `GET /api/v1/users/:id/portfolio`: public portfolio of a user's submitted projects
  - Implement `POST /api/v1/projects/:id/review`: peer review a project (enrolled learners only)
  - Implement AI feedback: on project submission, call OpenAI to generate structured feedback; store as `aiScore` + `aiFeedback`
  - Frontend: project submission form in lesson player; `/portfolio/[userId]` public portfolio page with project cards

- [x] 36. Talent marketplace and job board
  - Add `JobPosting` model: id, employerId, title, description, skills (array), salaryRange, location, type (REMOTE | ONSITE | HYBRID), createdAt
  - Add `JobApplication` model: id, jobId, applicantId, coverLetter, status (PENDING | REVIEWED | ACCEPTED | REJECTED), createdAt
  - Implement `POST /api/v1/jobs`: create a job posting (EMPLOYER role or ADMIN)
  - Implement `GET /api/v1/jobs`: list job postings with filters (skills, location, type)
  - Implement `POST /api/v1/jobs/:id/apply`: apply to a job (learners with portfolio)
  - Implement `GET /api/v1/talent`: browse learner profiles by skills/interests (public profiles only)
  - Implement employer ↔ applicant messaging via the DM system (Task 28)
  - Frontend: `/jobs` job board page; `/talent` talent directory; application flow with portfolio link

- [x] 37. Admin panel
  - Implement admin-only routes (require ADMIN role via `requireRole('ADMIN')`):
    - `GET /api/v1/admin/users`: list all users with filters (role, status, search)
    - `PATCH /api/v1/admin/users/:id`: update user role or ban/unban
    - `GET /api/v1/admin/courses`: list all courses with publish status and enrollment counts
    - `DELETE /api/v1/admin/courses/:id`: hard-delete a course (admin override)
    - `GET /api/v1/admin/analytics`: revenue totals, active users (DAU/MAU), top courses, certificate sales
    - `GET /api/v1/admin/payments`: paginated transaction history with filters
  - Frontend: `/admin` dashboard with sidebar navigation; user management table; revenue charts (recharts); course moderation queue

- [x] 38. Voice/video integration for study rooms (optional advanced)
  - Integrate WebRTC via a signaling server (or use a managed service like Daily.co / Livekit)
  - Add `POST /api/v1/study-rooms/:id/token`: generate a room access token for the video provider
  - Socket.IO signaling: `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate` events
  - Frontend: video grid in study room view with mute/camera toggle controls
  - Fallback gracefully to text-only chat if WebRTC is unavailable

- [x] 39. Final Phase 2 checkpoint
  - Ensure all Phase 2 tests pass
  - Verify 80% coverage threshold is maintained
  - Review API surface for consistency and versioning
  - Update `.env.example` with any new environment variables added in Phase 2
