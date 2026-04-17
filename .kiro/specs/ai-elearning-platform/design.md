# Design Document: AI E-Learning Platform

## Overview

The AI E-Learning Platform is a full-stack web application combining adaptive learning, professional networking, and real-time community features. It is built with a React/Next.js frontend, a Node.js/Express backend, PostgreSQL as the primary database, WebSockets for real-time communication, and the OpenAI API for AI-driven personalization.

The UI is designed to be visually unprecedented — a futuristic, immersive experience with 3D animations, glassmorphism panels, neon accent lighting, animated particle fields, and fluid motion design. The aesthetic draws from AI/tech culture: dark backgrounds with luminous cyan/violet/emerald accents, floating holographic cards, and depth-layered interfaces that feel alive.

### Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), React 18, TypeScript |
| 3D / Animation | Three.js, React Three Fiber, Framer Motion, GSAP |
| Styling | Tailwind CSS v3, CSS custom properties, CSS Houdini |
| Backend | Node.js 20, Express 5, TypeScript |
| Database | PostgreSQL 16, Prisma ORM |
| Real-time | Socket.IO (WebSocket) |
| Auth | JWT (access + refresh tokens), Passport.js (OAuth) |
| AI | OpenAI API (GPT-4o) |
| Payments | Flutterwave |
| Search | PostgreSQL full-text search (pg_trgm + tsvector) |
| Caching | Redis |
| File Storage | AWS S3 / Cloudflare R2 |

---

## Architecture

### High-Level Architecture

```mermaid
graph TB
    subgraph Client["Client (Next.js)"]
        UI[React UI + Three.js Canvas]
        WS_CLIENT[Socket.IO Client]
    end

    subgraph Gateway["API Gateway (Express)"]
        RATE[Rate Limiter]
        AUTH_MW[Auth Middleware]
        ROUTER[Route Router /api/v1/]
    end

    subgraph Services["Backend Services"]
        AUTH_SVC[Auth Service]
        COURSE_SVC[Course Service]
        PAYMENT_SVC[Payment Service]
        AI_SVC[AI Engine]
        GAMIFY_SVC[Gamification Engine]
        SOCIAL_SVC[Social Graph]
        SEARCH_SVC[Search Service]
        NOTIF_SVC[Notification Service]
        RT_SVC[Realtime Service]
    end

    subgraph Data["Data Layer"]
        PG[(PostgreSQL)]
        REDIS[(Redis)]
        S3[(Object Storage)]
    end

    subgraph External["External APIs"]
        OPENAI[OpenAI API]
        FLUTTERWAVE[Flutterwave]
        OAUTH[Google / GitHub OAuth]
    end

    UI --> Gateway
    WS_CLIENT --> RT_SVC
    Gateway --> Services
    Services --> Data
    AI_SVC --> OPENAI
    PAYMENT_SVC --> FLUTTERWAVE
    AUTH_SVC --> OAUTH
```

### Request Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant GW as API Gateway
    participant SVC as Service
    participant DB as PostgreSQL
    participant CACHE as Redis

    C->>GW: HTTP Request + JWT
    GW->>GW: Rate limit check
    GW->>GW: JWT verification
    GW->>SVC: Routed request
    SVC->>CACHE: Cache lookup
    alt Cache hit
        CACHE-->>SVC: Cached data
    else Cache miss
        SVC->>DB: Query
        DB-->>SVC: Result
        SVC->>CACHE: Store result
    end
    SVC-->>GW: Response
    GW-->>C: HTTP Response
```

### Service Decomposition

Each service is an independently deployable Express Router module:

| Service | Responsibility |
|---|---|
| Auth_Service | Registration, login, JWT lifecycle, OAuth, RBAC |
| Course_Service | CRUD for courses and lessons, file uploads |
| Payment_Service | Hosted checkout, enrollment creation, refunds |
| AI_Engine | OpenAI integration, recommendations, adaptive quizzes |
| Gamification_Engine | XP, badges, streaks, leaderboard |
| Social_Graph | Follow/unfollow, feed generation, posts, reactions |
| Search_Service | Full-text search, filters, personalized discovery |
| Notification_Service | In-app notifications, queue management |
| Realtime_Service | Socket.IO server, channel messaging, presence |

---

## Components and Interfaces

### Frontend Component Tree

```
App (Next.js App Router)
├── layout.tsx              — Root layout with ThreeJS background canvas
├── (auth)/
│   ├── login/page.tsx      — Glassmorphic login with particle field
│   └── register/page.tsx
├── (dashboard)/
│   ├── layout.tsx          — Sidebar nav + notification panel
│   ├── home/page.tsx       — AI feed + 3D course cards
│   ├── courses/
│   │   ├── page.tsx        — Search + filter + holographic grid
│   │   └── [id]/page.tsx   — Course detail + enrollment
│   ├── learn/[lessonId]/page.tsx  — Immersive lesson player
│   ├── profile/[userId]/page.tsx  — XP orb, badge wall, social graph
│   └── community/[channelId]/page.tsx — Real-time chat
└── (instructor)/
    ├── studio/page.tsx     — Course builder
    └── analytics/page.tsx  — Revenue + engagement metrics
```

### Key UI Components

#### `<NeuralBackground />`
A persistent Three.js canvas rendered behind all pages. Displays an animated neural network of floating nodes and connecting edges that react to mouse movement. Uses `@react-three/fiber` and `@react-three/drei`.

#### `<GlassCard />`
Reusable glassmorphism card component:
- `backdrop-filter: blur(20px)`
- Semi-transparent background with neon border glow
- Hover: 3D tilt effect via CSS `perspective` + JS mouse tracking
- Framer Motion entrance animations

#### `<CourseCard3D />`
Three.js mesh card for course display. Renders a floating plane with course thumbnail as texture, animated rotation on hover, and particle burst on click.

#### `<XPOrb />`
Animated Three.js sphere on the profile page representing the learner's XP level. Color shifts from blue → violet → gold as level increases. Emits particle trails.

#### `<LessonPlayer />`
Full-screen immersive lesson viewer:
- Video: custom controls with neon progress bar
- Resume from last position
- Floating AI assistant panel (collapsible)
- Progress checkpoint auto-save every 30 seconds

#### `<ChatPanel />`
Real-time Socket.IO chat with:
- Animated message entrance (slide + fade)
- Emoji reaction picker
- Typing indicators
- Message history virtualization (react-window)

### Backend REST API Interface

All routes prefixed with `/api/v1/`.

#### Auth Routes
```
POST   /api/v1/auth/register
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh
POST   /api/v1/auth/logout
POST   /api/v1/auth/password-reset/request
POST   /api/v1/auth/password-reset/confirm
GET    /api/v1/auth/oauth/:provider          (Google, GitHub)
```

#### Course Routes
```
GET    /api/v1/courses                       (search + filter)
POST   /api/v1/courses                       (instructor only)
GET    /api/v1/courses/:id
PUT    /api/v1/courses/:id                   (instructor only)
DELETE /api/v1/courses/:id                   (instructor only)
POST   /api/v1/courses/:id/lessons           (instructor only)
PUT    /api/v1/courses/:id/lessons/reorder   (instructor only)
POST   /api/v1/courses/:id/enroll            (free — creates enrollment immediately, no payment)
```

#### Certificate Routes
```
POST   /api/v1/certificates/:courseId/purchase   (initiate hosted checkout for verified certificate)
GET    /api/v1/certificates/:id/download         (download certificate PDF)
```

#### Learning Routes
```
GET    /api/v1/lessons/:id
POST   /api/v1/lessons/:id/progress          (checkpoint save)
POST   /api/v1/lessons/:id/complete
GET    /api/v1/lessons/:id/quiz              (AI-generated)
POST   /api/v1/lessons/:id/quiz/submit
```

#### Social Routes
```
POST   /api/v1/users/:id/follow
DELETE /api/v1/users/:id/follow
GET    /api/v1/feed
POST   /api/v1/posts
POST   /api/v1/posts/:id/comments
POST   /api/v1/posts/:id/reactions
```

#### Gamification Routes
```
GET    /api/v1/leaderboard/weekly
GET    /api/v1/users/:id/badges
GET    /api/v1/users/:id/xp
```

#### Notification Routes
```
GET    /api/v1/notifications
PATCH  /api/v1/notifications/:id/read
PATCH  /api/v1/notifications/read-all
```

### WebSocket Events

```
// Client → Server
socket.emit('channel:join',    { channelId })
socket.emit('channel:leave',   { channelId })
socket.emit('channel:message', { channelId, content })
socket.emit('typing:start',    { channelId })
socket.emit('typing:stop',     { channelId })

// Server → Client
socket.on('channel:message',   { message, sender, timestamp })
socket.on('channel:typing',    { userId, channelId })
socket.on('notification:new',  { notification })
socket.on('leaderboard:update',{ leaderboard })
```

---

## Data Models

### PostgreSQL Schema (Prisma)

```prisma
model User {
  id            String    @id @default(cuid())
  email         String    @unique
  passwordHash  String?
  oauthProvider String?
  oauthId       String?
  role          Role      @default(LEARNER)
  displayName   String
  avatarUrl     String?
  bio           String?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  // Relations
  coursesCreated  Course[]      @relation("InstructorCourses")
  enrollments     Enrollment[]
  xpRecord        XPRecord?
  badges          UserBadge[]
  following       Follow[]      @relation("Follower")
  followers       Follow[]      @relation("Following")
  posts           Post[]
  notifications   Notification[]
  lessonProgress  LessonProgress[]
  failedLogins    FailedLogin?
  // Certificates earned by this learner (free unverified + paid verified)
  certificates    Certificate[]
}

enum Role { LEARNER INSTRUCTOR ADMIN }

model Course {
  id           String     @id @default(cuid())
  instructorId String
  title        String
  description  String
  category     String
  difficulty   Difficulty
  // All courses are FREE to enroll in — no course price.
  // certificatePrice is the fee a learner pays for a VERIFIED certificate ($10–$50).
  // If null, no paid verified certificate is offered for this course.
  certificatePrice Decimal? @db.Decimal(5,2)
  language     String     @default("en")
  tags         String[]
  published    Boolean    @default(false)
  searchVector Unsupported("tsvector")?
  createdAt    DateTime   @default(now())
  updatedAt    DateTime   @updatedAt

  instructor   User         @relation("InstructorCourses", fields: [instructorId], references: [id])
  lessons      Lesson[]
  enrollments  Enrollment[]
  channel      Channel?
  // Certificates issued for this course (free unverified + paid verified)
  certificates Certificate[]
}

enum Difficulty { BEGINNER INTERMEDIATE ADVANCED }

model Lesson {
  id           String       @id @default(cuid())
  courseId     String
  title        String
  contentType  ContentType
  contentUrl   String?
  textContent  String?
  order        Int
  createdAt    DateTime     @default(now())

  course       Course         @relation(fields: [courseId], references: [id])
  progress     LessonProgress[]
}

enum ContentType { VIDEO AUDIO TEXT QUIZ }

model Enrollment {
  id          String    @id @default(cuid())
  learnerId   String
  courseId    String
  enrolledAt  DateTime  @default(now())
  completedAt DateTime?

  learner     User      @relation(fields: [learnerId], references: [id])
  course      Course    @relation(fields: [courseId], references: [id])
  // Certificate issued for this enrollment (one per enrollment, once course is complete)
  certificate Certificate?

  @@unique([learnerId, courseId])
}

// Certificate issued to a learner upon completing a course.
// verified=false → free unverified PDF (auto-generated on completion)
// verified=true  → paid verified certificate (issued after successful payment)
model Certificate {
  id           String    @id @default(cuid())
  learnerId    String
  courseId     String
  enrollmentId String    @unique  // must have completed the course
  // true = paid verified cert; false = free unverified PDF
  verified     Boolean   @default(false)
  issuedAt     DateTime  @default(now())
  // Payment receipt — only present for verified (paid) certificates
  transaction  Transaction?

  learner      User       @relation(fields: [learnerId], references: [id])
  course       Course     @relation(fields: [courseId], references: [id])
  enrollment   Enrollment @relation(fields: [enrollmentId], references: [id])

  @@unique([learnerId, courseId])
}

// Transaction records a certificate purchase payment via a provider.
// Raw card numbers and CVV values are NEVER stored here (Req 4.7).
model Transaction {
  id             String    @id @default(cuid())
  // References the Certificate being purchased (not the enrollment directly)
  certificateId  String    @unique
  amount         Decimal   @db.Decimal(7,2)
  currency       String    @default("USD")
  providerTxId   String    @unique
  status         TxStatus
  createdAt      DateTime  @default(now())
  refundedAt     DateTime?

  certificate    Certificate @relation(fields: [certificateId], references: [id])
}

enum TxStatus { PENDING COMPLETED REFUNDED FAILED }

model LessonProgress {
  id              String    @id @default(cuid())
  learnerId       String
  lessonId        String
  status          ProgressStatus @default(IN_PROGRESS)
  playbackPosition Int?     // seconds
  startedAt       DateTime  @default(now())
  completedAt     DateTime?
  lastCheckpoint  DateTime  @default(now())

  learner         User      @relation(fields: [learnerId], references: [id])
  lesson          Lesson    @relation(fields: [lessonId], references: [id])

  @@unique([learnerId, lessonId])
}

enum ProgressStatus { IN_PROGRESS COMPLETED }

model XPRecord {
  id       String @id @default(cuid())
  userId   String @unique
  total    Int    @default(0)
  level    Int    @default(1)
  streak   Int    @default(0)
  lastActivityDate DateTime?

  user     User   @relation(fields: [userId], references: [id])
}

model Badge {
  id          String      @id @default(cuid())
  name        String      @unique
  description String
  iconUrl     String
  criteria    Json

  awards      UserBadge[]
}

model UserBadge {
  id        String   @id @default(cuid())
  userId    String
  badgeId   String
  awardedAt DateTime @default(now())

  user      User     @relation(fields: [userId], references: [id])
  badge     Badge    @relation(fields: [badgeId], references: [id])

  @@unique([userId, badgeId])
}

model Follow {
  followerId  String
  followingId String
  createdAt   DateTime @default(now())

  follower    User @relation("Follower",  fields: [followerId],  references: [id])
  following   User @relation("Following", fields: [followingId], references: [id])

  @@id([followerId, followingId])
}

model Post {
  id         String    @id @default(cuid())
  authorId   String
  content    String
  imageUrl   String?
  createdAt  DateTime  @default(now())

  author     User      @relation(fields: [authorId], references: [id])
  comments   Comment[]
  reactions  Reaction[]
}

model Comment {
  id        String   @id @default(cuid())
  postId    String
  authorId  String
  content   String
  createdAt DateTime @default(now())

  post      Post     @relation(fields: [postId], references: [id])
}

model Reaction {
  postId    String
  userId    String
  emoji     String
  createdAt DateTime @default(now())

  post      Post     @relation(fields: [postId], references: [id])

  @@id([postId, userId])
}

model Channel {
  id        String    @id @default(cuid())
  courseId  String?   @unique
  name      String
  createdAt DateTime  @default(now())

  course    Course?   @relation(fields: [courseId], references: [id])
  messages  Message[]
}

model Message {
  id        String   @id @default(cuid())
  channelId String
  senderId  String
  content   String
  createdAt DateTime @default(now())

  channel   Channel  @relation(fields: [channelId], references: [id])
}

model Notification {
  id        String           @id @default(cuid())
  userId    String
  type      NotificationType
  payload   Json
  read      Boolean          @default(false)
  createdAt DateTime         @default(now())

  user      User             @relation(fields: [userId], references: [id])
}

enum NotificationType {
  NEW_FOLLOWER
  COURSE_ENROLLMENT
  BADGE_AWARD
  NEW_MESSAGE
  AI_RECOMMENDATION
  LEVEL_UP
}

model FailedLogin {
  userId      String   @id
  count       Int      @default(0)
  lockedUntil DateTime?
  updatedAt   DateTime @updatedAt

  user        User     @relation(fields: [userId], references: [id])
}
```

### Redis Key Patterns

| Key | Value | TTL |
|---|---|---|
| `session:refresh:{token}` | userId | 7 days |
| `rate:auth:{ip}` | request count | 1 min |
| `rate:api:{userId}` | request count | 1 min |
| `leaderboard:weekly` | sorted set (userId → XP) | 60 min |
| `search:cache:{queryHash}` | JSON results | 5 min |
| `ai:recommendations:{userId}` | JSON course list | 30 min |
| `reset:token:{token}` | userId | 30 min |


---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Token Issuance on Successful Auth

*For any* valid registration or login request, the Auth_Service should return a JWT access token with exactly a 15-minute expiry and a refresh token with exactly a 7-day expiry.

**Validates: Requirements 1.2, 1.3**

---

### Property 2: Refresh Token Round Trip

*For any* valid refresh token, calling the refresh endpoint should produce a new, valid access token and the original refresh token should no longer be accepted.

**Validates: Requirements 1.4**

---

### Property 3: Failed Login Counter Increment

*For any* account and any invalid credential submission, the failed-login counter for that account should increment by exactly 1 and the response should be HTTP 401.

**Validates: Requirements 1.5**

---

### Property 4: Password Hash Security

*For any* password stored by the Auth_Service, the stored value should be a valid bcrypt hash with a cost factor of at least 12, and the raw password should never appear in the database.

**Validates: Requirements 1.8**

---

### Property 5: Logout Invalidates Refresh Token

*For any* authenticated session, after the user logs out, the associated refresh token should be rejected by the refresh endpoint.

**Validates: Requirements 1.9**

---

### Property 6: RBAC Enforcement

*For any* protected API route and any user role, access should be granted if and only if the role has permission for that route — Learner, Instructor, and Admin roles should each have distinct access boundaries.

**Validates: Requirements 1.10**

---

### Property 7: Certificate Price Validation

*For any* `certificatePrice` value outside the range [$10.00, $50.00] (and non-null), the API should return HTTP 422 with a validation error and no course should be created. A null `certificatePrice` is valid.

**Validates: Requirements 2.4**

---

### Property 8: Enrollment Preservation on Course Modification

*For any* course with existing enrollments, updating or deleting the course should leave all enrollment records and learner progress data intact.

**Validates: Requirements 2.3, 2.8**

---

### Property 9: Lesson Reorder Preserves Progress

*For any* course with learner progress records, reordering lessons should not modify any learner's progress data.

**Validates: Requirements 2.7**

---

### Property 10: Search Filter Correctness

*For any* search query with one or more active filters (category, difficulty, price range, rating, language), every result in the response should satisfy all applied filter criteria.

**Validates: Requirements 3.3**

---

### Property 11: Search Pagination Limit

*For any* search query and any page number, the number of results returned should never exceed 20.

**Validates: Requirements 3.5**

---

### Property 12: Free Course Enrollment

*For any* course and any authenticated learner, enrolling should create an enrollment record immediately with no associated transaction record — all course enrollments are free.

**Validates: Requirements 4.1**

---

### Property 13: Certificate Purchase on Successful Payment

*For any* successful payment webhook from the provider for a certificate purchase, a Certificate record should be created with `verified=true` granting the learner a verified certificate for the completed course.

**Validates: Requirements 4.3**

---

### Property 14: No Certificate on Failed Payment

*For any* failed or declined certificate payment event, no verified Certificate record should be created for the learner and course pair.

**Validates: Requirements 4.4**

---

### Property 15: Transaction Receipt Completeness

*For any* completed purchase transaction, the stored receipt should contain amount, currency, timestamp, and provider transaction ID — none of these fields should be null.

**Validates: Requirements 4.5**

---

### Property 16: Certificate Refund Revokes Verified Status

*For any* confirmed refund of a certificate purchase, the Certificate's `verified` field should be set to false and the transaction status should be updated to REFUNDED.

**Validates: Requirements 4.6**

---

### Property 17: No Raw Card Data Stored

*For any* transaction record in the database, the record should contain no field holding a raw card number or CVV value.

**Validates: Requirements 4.7**

---

### Property 18: Lesson Open Creates Progress Record

*For any* learner opening any lesson, a LessonProgress record with status IN_PROGRESS and a start timestamp should be created or updated.

**Validates: Requirements 5.1**

---

### Property 19: Lesson Completion Triggers XP and Percentage Update

*For any* learner completing a lesson, the lesson status should be COMPLETED, the course completion percentage should increase, and the learner's XP total should increase by 10.

**Validates: Requirements 5.2**

---

### Property 20: Video Resume Round Trip

*For any* lesson with a saved playback position, reopening the lesson should return the last recorded playback position.

**Validates: Requirements 5.3**

---

### Property 21: Course Completion Awards Badge and Certificate

*For any* learner who completes all lessons in a course, the course should be marked complete, a completion badge should be awarded, and a certificate record should be generated.

**Validates: Requirements 5.4**

---

### Property 22: Profile Dashboard Data Completeness

*For any* learner, the profile endpoint should return completion percentage, total XP, active streak, and earned badges — none of these fields should be absent.

**Validates: Requirements 5.5**

---

### Property 23: Progress Checkpoint Preservation

*For any* lesson progress record with a saved checkpoint, simulating a session interruption and re-fetching the progress should return the same checkpoint data.

**Validates: Requirements 5.6**

---

### Property 24: Recommendation List Size Invariant

*For any* learner, the AI recommendation endpoint should return at most 10 courses.

**Validates: Requirements 6.2**

---

### Property 25: AI Content Moderation Pipeline

*For any* AI-generated content destined for a learner, the content should pass through the moderation check before being included in the response — raw OpenAI API responses should never be directly returned.

**Validates: Requirements 6.6**

---

### Property 26: XP Award Amounts

*For any* XP-awarding action, the correct amount should be awarded: lesson completion → 10 XP, first-attempt assessment pass → 25 XP, daily streak → 5 XP, course completion → 100 XP.

**Validates: Requirements 7.1**

---

### Property 27: Level-Up on XP Threshold Crossing

*For any* XP addition that causes the learner's total to cross a level threshold, the learner's level should increment by exactly 1 and a LEVEL_UP notification should be created.

**Validates: Requirements 7.2**

---

### Property 28: Leaderboard Ordering Invariant

*For any* leaderboard snapshot, entries should be sorted in strictly descending order of weekly XP earned.

**Validates: Requirements 7.3**

---

### Property 29: Badge Idempotence

*For any* learner who meets badge criteria multiple times, the badge should be awarded exactly once — duplicate badge records for the same user and badge should not exist.

**Validates: Requirements 7.4**

---

### Property 30: Streak Increment for Consecutive Days

*For any* learner who completes at least one lesson on each of N consecutive calendar days, the streak value should equal N.

**Validates: Requirements 7.5**

---

### Property 31: Follow/Unfollow Round Trip

*For any* pair of users, following then unfollowing should result in no follow relationship existing between them.

**Validates: Requirements 8.1**

---

### Property 32: Feed Chronological Ordering

*For any* learner's feed, all feed items should be from users the learner follows and should be ordered in descending chronological order (most recent first).

**Validates: Requirements 8.3**

---

### Property 33: Post Visibility to Followers

*For any* post created by a user, the post should appear in the feeds of all users who follow the author and should not appear in the feeds of users who do not follow the author.

**Validates: Requirements 8.4**

---

### Property 34: Comment and Reaction Association

*For any* comment or reaction created on a post, the comment/reaction should be retrievable via the post's endpoint and associated with the correct post ID.

**Validates: Requirements 8.6**

---

### Property 35: Channel Access Control

*For any* course-specific channel, only learners enrolled in the associated course should be able to read or send messages in that channel.

**Validates: Requirements 8.7**

---

### Property 36: Message Delivery to All Channel Members

*For any* message sent to a channel, all currently connected members of that channel should receive the message.

**Validates: Requirements 9.2**

---

### Property 37: Message Persistence Round Trip

*For any* message sent to a channel, the message should be retrievable from the message history endpoint after being sent.

**Validates: Requirements 9.3**

---

### Property 38: Offline Notification Delivery

*For any* notification created while a user is offline, the notification should be present in the user's notification list when they reconnect.

**Validates: Requirements 9.4**

---

### Property 39: Notification Read Status Update

*For any* notification, marking it as read should result in the notification's read field being true when subsequently fetched.

**Validates: Requirements 9.6**

---

### Property 40: Reconnection Backoff Invariant

*For any* sequence of reconnection attempts after a WebSocket drop, the delay between attempts should follow exponential backoff and the total number of attempts should not exceed 5.

**Validates: Requirements 9.7**

---

### Property 41: Theme Preference Persistence

*For any* theme preference (dark or light) set by a user, the preference should be stored in local storage and retrieved correctly on subsequent page loads.

**Validates: Requirements 10.3**

---

### Property 42: API Route Versioning

*For any* API route exposed by the gateway, the path should begin with `/api/v1/`.

**Validates: Requirements 11.1**

---

### Property 43: Rate Limiting Enforcement

*For any* authenticated user exceeding 100 requests per minute, or any unauthenticated IP exceeding 20 requests per minute, subsequent requests should receive HTTP 429 responses.

**Validates: Requirements 11.3**

---

### Property 44: Unhandled Error Correlation ID

*For any* request that triggers an unhandled service error, the response should be HTTP 500 and the response body should contain a correlation ID that matches the server log entry.

**Validates: Requirements 11.5**

---

## Error Handling

### Auth Errors

| Scenario | HTTP Status | Response |
|---|---|---|
| Invalid credentials | 401 | `{ error: "Invalid credentials" }` |
| Account locked | 423 | `{ error: "Account locked", unlocksAt: ISO8601 }` |
| Expired access token | 401 | `{ error: "Token expired" }` |
| Invalid refresh token | 401 | `{ error: "Invalid refresh token" }` |
| Insufficient role | 403 | `{ error: "Forbidden" }` |

### Validation Errors

| Scenario | HTTP Status | Response |
|---|---|---|
| Certificate price out of range | 422 | `{ error: "Certificate price must be between 10 and 50", field: "certificatePrice" }` |
| Missing required fields | 422 | `{ error: "Validation failed", fields: [...] }` |
| File too large | 413 | `{ error: "File exceeds 500MB limit" }` |

### Payment Errors

| Scenario | HTTP Status | Response |
|---|---|---|
| Payment declined | 402 | `{ error: "Payment declined", message: provider_message }` |
| Refund window expired | 400 | `{ error: "Refund window of 30 days has passed" }` |
| Already enrolled | 409 | `{ error: "Already enrolled in this course" }` |

### System Errors

All unhandled errors are caught by a global Express error handler:

```typescript
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  const correlationId = req.headers['x-correlation-id'] || generateId();
  logger.error({ correlationId, error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error', correlationId });
});
```

### WebSocket Errors

- Connection auth failure: socket disconnected with code 4001
- Channel access denied: emit `error` event with `{ code: 'FORBIDDEN' }`
- Reconnection exhausted: emit `reconnect_failed` event to client

---

## Testing Strategy

### Dual Testing Approach

Both unit tests and property-based tests are required. They are complementary:

- Unit tests catch concrete bugs with specific inputs and verify integration points
- Property-based tests verify universal correctness across the full input space

### Property-Based Testing

**Library**: `fast-check` (TypeScript/JavaScript)

Each correctness property defined above must be implemented as a single property-based test using `fast-check`. Tests must run a minimum of 100 iterations.

Tag format for each test:
```
// Feature: ai-elearning-platform, Property N: <property_text>
```

Example:
```typescript
import fc from 'fast-check';

// Feature: ai-elearning-platform, Property 11: search pagination limit
it('never returns more than 20 results per page', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.string({ minLength: 2 }),
      fc.integer({ min: 1, max: 100 }),
      async (query, page) => {
        const results = await searchService.search({ query, page });
        return results.items.length <= 20;
      }
    ),
    { numRuns: 100 }
  );
});
```

Key property tests to implement (mapped to properties above):

| Property | Test Description | Pattern |
|---|---|---|
| P1 | Token expiry on auth | Invariant |
| P2 | Refresh token round trip | Round Trip |
| P3 | Failed login counter | Invariant |
| P4 | Bcrypt cost factor | Invariant |
| P5 | Logout invalidates token | Round Trip |
| P6 | RBAC enforcement | Invariant |
| P7 | Certificate price validation | Error Condition |
| P8 | Enrollment preservation | Invariant |
| P10 | Filter correctness | Metamorphic |
| P11 | Pagination limit | Invariant |
| P12 | Free enrollment (all courses) | Round Trip |
| P14 | No certificate on failed payment | Error Condition |
| P15 | Receipt completeness | Invariant |
| P17 | No raw card data | Invariant |
| P19 | Lesson completion XP | Invariant |
| P24 | Recommendation size | Invariant |
| P26 | XP award amounts | Invariant |
| P28 | Leaderboard ordering | Invariant |
| P29 | Badge idempotence | Idempotence |
| P30 | Streak counting | Invariant |
| P31 | Follow/unfollow round trip | Round Trip |
| P32 | Feed ordering | Invariant |
| P33 | Post visibility | Invariant |
| P35 | Channel access control | Invariant |
| P37 | Message persistence | Round Trip |
| P42 | Route versioning | Invariant |
| P43 | Rate limiting | Error Condition |
| P44 | Correlation ID on error | Invariant |

### Unit Testing

**Framework**: Vitest + React Testing Library (frontend), Vitest (backend)

Unit tests should focus on:
- Specific examples demonstrating correct behavior (e.g., exact XP values for each action type)
- Integration points between services (e.g., payment webhook → enrollment creation)
- Edge cases: account lockout at exactly 5 failures, streak reset at midnight UTC, refund at day 30 boundary
- Error conditions: invalid JWT format, malformed request bodies

Avoid writing unit tests that duplicate what property tests already cover broadly.

### Frontend Testing

- Component tests with React Testing Library for key UI components
- Snapshot tests for `<GlassCard />`, `<XPOrb />`, `<CourseCard3D />` render output
- Three.js canvas interactions tested with mock WebGL context
- Socket.IO client behavior tested with `socket.io-mock`

### Integration Testing

- End-to-end auth flow: register → login → refresh → logout
- Full enrollment flow: search → enroll (free) → complete lesson → XP awarded
- Payment flow: initiate checkout → webhook → enrollment created
- Real-time: connect → join channel → send message → receive message

### Test Configuration

```typescript
// vitest.config.ts
export default {
  test: {
    environment: 'node',
    coverage: { provider: 'v8', threshold: { lines: 80 } },
    // fast-check default numRuns override
    globals: true,
  }
}
```

```typescript
// fast-check global config
fc.configureGlobal({ numRuns: 100 });
```
