'use client';

/**
 * Instructor My Courses — /instructor/courses
 * Lists all courses created by the authenticated instructor.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';

interface Course {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  published: boolean;
  certificatePrice: number | null;
  enrollmentCount: number;
  lessonCount: number;
  createdAt: string;
}

interface InstructorCoursesResponse {
  data?: {
    courses?: Course[];
  };
}

export default function InstructorCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<InstructorCoursesResponse>('/courses/mine')
      .then((r) => setCourses(r.data?.courses ?? []))
      .catch(() => setCourses([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32 }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>📚 My Courses</h1>
          <p style={{ color: 'rgba(255,255,255,0.4)' }}>Manage and track your courses</p>
        </div>
        <Link href="/instructor/studio" style={{ background: 'linear-gradient(135deg,#8b5cf6,#00f5ff)', color: '#000', padding: '10px 20px', borderRadius: 10, fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
          + Create Course
        </Link>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 16, marginBottom: 32 }}>
        {[
          { label: 'Total Courses', value: courses.length, color: '#8b5cf6' },
          { label: 'Published', value: courses.filter(c => c.published).length, color: '#10b981' },
          { label: 'Drafts', value: courses.filter(c => !c.published).length, color: '#f59e0b' },
          { label: 'Total Enrollments', value: courses.reduce((s, c) => s + (c.enrollmentCount ?? 0), 0), color: '#00f5ff' },
        ].map(stat => (
          <div key={stat.label} style={{ borderRadius: 16, padding: 20, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: stat.color }}>{stat.value}</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', marginTop: 4 }}>{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Course list */}
      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading courses...</p>
      ) : courses.length === 0 ? (
        <div style={{ borderRadius: 16, padding: 48, textAlign: 'center', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🎓</div>
          <p style={{ color: 'rgba(255,255,255,0.4)', marginBottom: 20 }}>No courses yet. Use the Course Studio to create your first course.</p>
          <Link href="/instructor/studio" style={{ background: 'linear-gradient(135deg,#8b5cf6,#00f5ff)', color: '#000', padding: '10px 24px', borderRadius: 10, fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>
            Open Course Studio
          </Link>
        </div>
      ) : (
        courses.map(course => (
          <div key={course.id} style={{ borderRadius: 16, padding: 20, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, margin: 0 }}>{course.title}</h3>
                <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: course.published ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)', color: course.published ? '#10b981' : '#f59e0b' }}>
                  {course.published ? 'Published' : 'Draft'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 16, marginBottom: 8, flexWrap: 'wrap' }}>
                <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>📂 {course.category}</span>
                <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>⚡ {course.difficulty}</span>
                <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>👥 {course.enrollmentCount ?? 0} enrolled</span>
                {course.certificatePrice && <span style={{ color: '#10b981', fontSize: 13 }}>🏆 Cert: ${course.certificatePrice}</span>}
              </div>
              <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 13, lineHeight: 1.5, margin: 0 }}>
                {course.description?.slice(0, 120)}{(course.description?.length ?? 0) > 120 ? '...' : ''}
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
              <Link href={`/courses/${course.id}`} style={{ fontSize: 12, padding: '6px 14px', borderRadius: 8, background: 'rgba(139,92,246,0.15)', color: '#8b5cf6', border: '1px solid rgba(139,92,246,0.3)', textDecoration: 'none', textAlign: 'center' }}>View</Link>
              <Link href="/instructor/analytics" style={{ fontSize: 12, padding: '6px 14px', borderRadius: 8, background: 'rgba(0,245,255,0.08)', color: '#00f5ff', border: '1px solid rgba(0,245,255,0.2)', textDecoration: 'none', textAlign: 'center' }}>Analytics</Link>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
