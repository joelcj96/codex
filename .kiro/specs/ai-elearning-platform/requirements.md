# Requirements Document

## Introduction

An AI-powered e-learning platform combining adaptive learning (Duolingo-style), professional networking (LinkedIn-style), and community communication (Discord-style). The platform supports course creation, consumption, real-time social interaction, AI-driven personalization, gamification, and certificate-based payment processing. All courses are free to enroll in and study. Payment only applies when a learner wants to download a verified certificate of completion after finishing a course (certificate fee: $10–$50). The frontend is built with React/Next.js, the backend with Node.js/Express, PostgreSQL as the primary database, WebSockets for real-time features, and OpenAI API for AI capabilities.

## Glossary

- **Platform**: The AI-powered e-learning system described in this document
- **Learner**: A registered user who enrolls in and consumes courses
- **Instructor**: A registered user who creates and publishes courses
- **Course**: A structured collection of lessons with optional assessments. All courses are free to enroll in and study.
- **Certificate**: A verifiable credential issued to a Learner upon completing a Course and paying the certificate fee ($10–$50). A free unverified PDF certificate is generated automatically on completion; a paid verified certificate is available for purchase at the `certificatePrice`.
- **Certificate_Price**: The fee set by an Instructor for a verified certificate on their course, in the range $10–$50. If null, no paid verified certificate is offered for that course.
- **Lesson**: A single unit of learning content within a Course
- **Enrollment**: The association between a Learner and a Course granting access to its content. All enrollments are free — no payment is required to access course content.
- **AI_Engine**: The Platform component that interfaces with the OpenAI API to generate personalized recommendations and adaptive content
- **Auth_Service**: The Platform component responsible for user registration, login, session management, and authorization
- **Payment_Service**: The Platform component that processes certificate purchases via a third-party payment provider (Flutterwave). Payment is only required when a Learner requests a verified certificate after completing a course.
- **Realtime_Service**: The Platform component that manages WebSocket connections for chat and notifications
- **Notification_Service**: The Platform component that delivers in-app and push notifications to users
- **Gamification_Engine**: The Platform component that tracks XP, badges, streaks, and leaderboard rankings
- **Social_Graph**: The Platform component that manages follower/following relationships and activity feeds
- **Search_Service**: The Platform component that indexes and queries courses, users, and content
- **API_Gateway**: The Node.js/Express layer that routes requests to appropriate backend services
- **XP**: Experience points awarded to Learners for completing lessons, assessments, and social interactions
- **Streak**: A consecutive-day learning activity counter tracked per Learner
- **Badge**: A visual achievement awarded to a Learner upon meeting defined criteria
- **Channel**: A named real-time chat room within a community or course context
- **Feed**: A chronological or ranked list of social activity items shown to a Learner


## Requirements

### Requirement 1: User Authentication and Authorization

**User Story:** As a visitor, I want to register and log in securely, so that I can access personalized platform features.

#### Acceptance Criteria

1. THE Auth_Service SHALL support registration via email/password and OAuth 2.0 providers (Google, GitHub).
2. WHEN a user submits a registration form with a valid email and password of at least 8 characters, THE Auth_Service SHALL create a new user account and return a signed JWT access token with a 15-minute expiry and a refresh token with a 7-day expiry.
3. WHEN a user submits valid login credentials, THE Auth_Service SHALL return a new JWT access token and rotate the refresh token.
4. WHEN a JWT access token expires, THE Auth_Service SHALL accept a valid refresh token and issue a new access token without requiring re-login.
5. IF a login attempt is made with invalid credentials, THEN THE Auth_Service SHALL return an HTTP 401 response and increment a failed-attempt counter for that account.
6. WHEN a single account accumulates 5 consecutive failed login attempts within 10 minutes, THE Auth_Service SHALL lock the account for 15 minutes and notify the registered email address.
7. WHEN a user requests a password reset, THE Auth_Service SHALL send a time-limited reset link valid for 30 minutes to the registered email address.
8. THE Auth_Service SHALL hash all stored passwords using bcrypt with a minimum cost factor of 12.
9. WHEN a user logs out, THE Auth_Service SHALL invalidate the associated refresh token immediately.
10. THE Auth_Service SHALL enforce role-based access control distinguishing Learner, Instructor, and Admin roles on every protected API route.

---

### Requirement 2: Course Management

**User Story:** As an Instructor, I want to create, publish, and manage courses, so that Learners can discover and enroll in my content.

#### Acceptance Criteria

1. THE API_Gateway SHALL allow an authenticated Instructor to create a Course with a title, description, category, difficulty level (beginner/intermediate/advanced), an optional `certificatePrice` ($10.00–$50.00), and at least one Lesson. All courses are free to enroll in — the `certificatePrice` is the fee learners pay only for a verified certificate after completing the course.
2. WHEN an Instructor publishes a Course, THE API_Gateway SHALL make the Course discoverable via Search_Service within 60 seconds.
3. WHEN an Instructor updates a published Course's content, THE API_Gateway SHALL preserve existing Enrollments and apply content changes to all enrolled Learners.
4. IF an Instructor attempts to set a `certificatePrice` outside the range $10.00–$50.00 (or to a non-null value below $10.00), THEN THE API_Gateway SHALL return an HTTP 422 response with a descriptive validation error. A null `certificatePrice` is valid and means no paid verified certificate is offered.
5. THE API_Gateway SHALL allow an Instructor to upload video, audio, text, and quiz-type Lesson content with individual file sizes up to 500 MB.
6. WHEN a Lesson upload completes, THE API_Gateway SHALL return a confirmation with the Lesson's unique identifier within 5 seconds of upload completion.
7. THE API_Gateway SHALL allow an Instructor to reorder Lessons within a Course without affecting Learner progress data.
8. WHEN an Instructor deletes a Course, THE API_Gateway SHALL retain Enrollment records and previously completed Lesson progress for all enrolled Learners.

---

### Requirement 3: Course Discovery and Search

**User Story:** As a Learner, I want to search and filter courses, so that I can find content relevant to my goals.

#### Acceptance Criteria

1. THE Search_Service SHALL index Course title, description, category, instructor name, and tags for full-text search.
2. WHEN a Learner submits a search query of at least 2 characters, THE Search_Service SHALL return ranked results within 500ms.
3. THE Search_Service SHALL support filtering results by category, difficulty level, price range, average rating, and language.
4. WHEN a Learner has no search query, THE Search_Service SHALL return a default discovery feed ranked by AI_Engine personalization score.
5. THE Search_Service SHALL support pagination returning a maximum of 20 results per page.

---

### Requirement 4: Enrollment and Payment

**User Story:** As a Learner, I want to enroll in courses for free and optionally purchase a verified certificate after completing a course, so that I can access all course content without a paywall and earn a credentialed proof of completion.

#### Acceptance Criteria

1. WHEN a Learner enrolls in any Course, THE Payment_Service SHALL create an Enrollment record immediately without requiring payment. All courses are free to enroll in and access.
2. WHEN a Learner who has completed a Course requests a verified certificate, THE Payment_Service SHALL redirect the Learner to a PCI-compliant third-party payment provider checkout flow for the `certificatePrice` set by the Instructor.
3. WHEN a payment provider confirms a successful certificate purchase, THE Payment_Service SHALL create a Certificate record with `verified=true` and make the verified certificate available for download within 10 seconds of confirmation.
4. IF a certificate payment transaction fails or is declined, THEN THE Payment_Service SHALL return a user-facing error message and SHALL NOT create a verified Certificate record.
5. THE Payment_Service SHALL store a transaction receipt including amount, currency, timestamp, and provider transaction ID for every completed certificate purchase.
6. WHEN a Learner requests a refund within 30 days of a certificate purchase, THE Payment_Service SHALL initiate a refund via the payment provider and revoke the verified status of the Certificate upon confirmed refund.
7. THE Payment_Service SHALL never store raw card numbers or CVV values.

---

### Requirement 5: Learning Experience and Progress Tracking

**User Story:** As a Learner, I want to consume lessons and track my progress, so that I can complete courses and measure my learning.

#### Acceptance Criteria

1. WHEN a Learner opens a Lesson, THE Platform SHALL record the start timestamp and mark the Lesson as in-progress.
2. WHEN a Learner completes a Lesson, THE Platform SHALL mark the Lesson as complete, update the Course completion percentage, and award XP via the Gamification_Engine.
3. THE Platform SHALL resume video Lessons from the last recorded playback position when a Learner reopens a Lesson.
4. WHEN a Learner completes all Lessons in a Course, THE Platform SHALL mark the Course as complete, award a completion Badge, and automatically generate a free unverified certificate (PDF) for the Learner. If the Course has a `certificatePrice` set, a paid verified certificate SHALL also be available for purchase at that price.
5. THE Platform SHALL display a Learner's Course completion percentage, total XP, active Streak, and earned Badges on the Learner's profile dashboard.
6. IF a Learner's session is interrupted mid-Lesson, THEN THE Platform SHALL preserve progress up to the last recorded checkpoint without data loss.

---

### Requirement 6: AI-Powered Personalization

**User Story:** As a Learner, I want the platform to adapt to my learning style and pace, so that I receive relevant content and recommendations.

#### Acceptance Criteria

1. WHEN a Learner completes a Lesson or assessment, THE AI_Engine SHALL update the Learner's skill profile and recalculate course recommendations within 30 seconds.
2. THE AI_Engine SHALL generate a ranked list of up to 10 recommended Courses for each Learner based on completed content, stated goals, and interaction history.
3. WHEN a Learner struggles with a concept (defined as scoring below 60% on two consecutive assessments of the same topic), THE AI_Engine SHALL surface supplementary Lessons or resources for that topic.
4. THE AI_Engine SHALL generate adaptive quiz questions for a Lesson using the OpenAI API, calibrated to the Learner's current skill level for that topic.
5. WHERE an Instructor enables AI content assistance, THE AI_Engine SHALL generate lesson summaries and suggested quiz questions for Instructor review before publication.
6. THE AI_Engine SHALL NOT expose raw OpenAI API responses directly to Learners; all AI-generated content SHALL pass through a content moderation check before display.

---

### Requirement 7: Gamification

**User Story:** As a Learner, I want to earn rewards and compete with peers, so that I stay motivated to learn consistently.

#### Acceptance Criteria

1. THE Gamification_Engine SHALL award XP for the following actions: completing a Lesson (10 XP), passing an assessment on the first attempt (25 XP), maintaining a daily Streak (5 XP per day), and completing a Course (100 XP).
2. WHEN a Learner's XP total crosses a defined level threshold, THE Gamification_Engine SHALL promote the Learner to the next level and notify the Learner via Notification_Service.
3. THE Gamification_Engine SHALL maintain a weekly leaderboard ranking Learners by XP earned within the current calendar week, refreshed every 60 minutes.
4. WHEN a Learner meets the criteria for a Badge, THE Gamification_Engine SHALL award the Badge exactly once and notify the Learner via Notification_Service.
5. WHEN a Learner completes at least one Lesson on each of N consecutive calendar days, THE Gamification_Engine SHALL increment the Learner's Streak by 1 for each qualifying day.
6. IF a Learner does not complete any Lesson on a calendar day, THEN THE Gamification_Engine SHALL reset the Learner's Streak to 0 at midnight UTC.

---

### Requirement 8: Social Networking and Community

**User Story:** As a Learner, I want to connect with peers and instructors, so that I can collaborate and share my learning journey.

#### Acceptance Criteria

1. THE Social_Graph SHALL allow a Learner to follow or unfollow any other user, creating a directed relationship.
2. WHEN a user is followed, THE Notification_Service SHALL deliver a notification to the followed user within 5 seconds.
3. THE Social_Graph SHALL generate a Feed for each Learner containing activity from followed users, including course completions, Badge awards, and posts, ordered by recency.
4. THE Platform SHALL allow users to create text posts with optional image attachments (up to 5 MB per image) visible to their followers.
5. WHEN a user publishes a post, THE Social_Graph SHALL make the post visible in followers' Feeds within 10 seconds.
6. THE Platform SHALL allow users to comment on and react to posts using a defined set of emoji reactions.
7. THE Platform SHALL allow Instructors to create course-specific community Channels accessible only to enrolled Learners.

---

### Requirement 9: Real-Time Chat and Notifications

**User Story:** As a Learner, I want to chat with peers and receive instant notifications, so that I can engage with the community in real time.

#### Acceptance Criteria

1. THE Realtime_Service SHALL maintain persistent WebSocket connections for authenticated users.
2. WHEN a user sends a message to a Channel, THE Realtime_Service SHALL deliver the message to all connected Channel members within 200ms under normal network conditions.
3. THE Realtime_Service SHALL persist all Channel messages to the database so that users who reconnect can retrieve message history for the last 30 days.
4. WHEN a user is offline, THE Notification_Service SHALL queue undelivered notifications and deliver them upon the user's next connection.
5. THE Notification_Service SHALL support notification types including: new follower, course enrollment, Badge award, new message, and AI recommendation.
6. WHEN a user marks a notification as read, THE Notification_Service SHALL update the read status within 1 second.
7. IF a WebSocket connection drops, THEN THE Realtime_Service SHALL attempt automatic reconnection with exponential backoff up to a maximum of 5 retry attempts.

---

### Requirement 10: Mobile-First Responsive UI

**User Story:** As a user, I want a clean, responsive interface that works well on mobile and desktop, so that I can learn from any device.

#### Acceptance Criteria

1. THE Platform SHALL render all pages with a mobile-first responsive layout supporting viewport widths from 320px to 2560px.
2. THE Platform SHALL achieve a Lighthouse performance score of at least 80 on mobile for all primary user-facing pages.
3. THE Platform SHALL support dark mode and light mode, persisting the user's preference in local storage.
4. WHEN a user navigates between pages, THE Platform SHALL complete client-side route transitions within 300ms on a standard broadband connection.
5. THE Platform SHALL meet WCAG 2.1 Level AA contrast and keyboard navigation requirements on all interactive elements.
6. THE Platform SHALL display a loading skeleton or progress indicator for any data fetch operation exceeding 200ms.

---

### Requirement 11: Scalable Backend Architecture

**User Story:** As a platform operator, I want a modular and scalable backend, so that the system can handle growth without architectural rewrites.

#### Acceptance Criteria

1. THE API_Gateway SHALL expose a versioned REST API with all routes prefixed by `/api/v1/`.
2. THE Platform SHALL use a modular service architecture where Auth_Service, Payment_Service, Realtime_Service, Notification_Service, Gamification_Engine, Social_Graph, Search_Service, and AI_Engine are independently deployable modules.
3. THE API_Gateway SHALL enforce rate limiting of 100 requests per minute per authenticated user and 20 requests per minute per unauthenticated IP address.
4. THE Platform SHALL use database connection pooling with a minimum pool size of 5 and a maximum pool size of 50 connections to PostgreSQL.
5. WHEN any service returns an unhandled error, THE API_Gateway SHALL log the error with a correlation ID and return an HTTP 500 response with the correlation ID to the client.
6. THE Platform SHALL store all environment-specific configuration (API keys, database credentials, secrets) in environment variables and SHALL NOT hard-code secrets in source code.
