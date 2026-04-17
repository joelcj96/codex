/**
 * User-related shared types.
 * Used by both the API (Prisma models) and the frontend (API responses).
 */

/** User roles enforced by RBAC middleware (Req 1.10) */
export type Role = 'LEARNER' | 'INSTRUCTOR' | 'ADMIN';

/** Public-facing user profile returned by the API */
export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  role: Role;
  createdAt: string; // ISO 8601
}

/** Learner dashboard data (Req 5.5) */
export interface LearnerDashboard {
  userId: string;
  completionPercentage: number; // 0–100
  totalXP: number;
  level: number;
  streak: number;
  badges: BadgeSummary[];
}

/** Minimal badge info for display */
export interface BadgeSummary {
  id: string;
  name: string;
  iconUrl: string;
  awardedAt: string; // ISO 8601
}
