'use client';

/**
 * Employer Jobs — /employer/jobs
 *
 * Allows employers to view, create, and manage job postings.
 * Integrates with GET/POST /api/v1/jobs endpoints.
 */

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface Job {
  id: string;
  employerId: string;
  title: string;
  description: string;
  location?: string;
  type: string;
  salaryRange?: string;
  isActive?: boolean;
  skills?: string[];
  createdAt: string;
}

export default function EmployerJobsPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form state for new job posting
  const [form, setForm] = useState({
    title: '',
    description: '',
    location: '',
    type: 'REMOTE',
    salaryRange: '',
    skills: '',
  });

  // Fetch existing job postings on mount
  useEffect(() => {
    api.get<any>('/jobs?limit=20')
      .then(r => setJobs(r.data?.jobs ?? r.data?.data?.jobs ?? []))
      .catch(() => setJobs([]))
      .finally(() => setLoading(false));
  }, []);

  // Handle new job form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        title: form.title,
        description: form.description,
        location: form.location,
        type: form.type,
        salaryRange: form.salaryRange || undefined,
        skills: form.skills
          ? form.skills.split('\n').map(s => s.trim()).filter(Boolean)
          : ['General'],
      };

      if (editingJobId) {
        const res = await api.put<any>(`/jobs/${editingJobId}`, payload);
        const updated = res.data?.job ?? res.data?.data?.job ?? res.data;
        setJobs(prev => prev.map((job) => (job.id === editingJobId ? updated : job)));
      } else {
        const res = await api.post<any>('/jobs', payload);
        setJobs(prev => [res.data?.job ?? res.data?.data?.job ?? res.data, ...prev]);
      }

      setShowForm(false);
      setEditingJobId(null);
      setForm({ title: '', description: '', location: '', type: 'REMOTE', salaryRange: '', skills: '' });
    } catch (err: any) {
      setError(err?.message ?? (editingJobId ? 'Failed to update job' : 'Failed to post job'));
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (job: Job) => {
    setError(null);
    setEditingJobId(job.id);
    setShowForm(true);
    setForm({
      title: job.title ?? '',
      description: job.description ?? '',
      location: job.location ?? '',
      type: job.type ?? 'REMOTE',
      salaryRange: job.salaryRange ?? '',
      skills: (job.skills ?? []).join('\n'),
    });
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingJobId(null);
    setError(null);
    setForm({ title: '', description: '', location: '', type: 'REMOTE', salaryRange: '', skills: '' });
  };

  const handleDelete = async (jobId: string) => {
    const confirmed = window.confirm('Delete this job posting? This will remove it from active listings.');
    if (!confirmed) return;

    setDeletingJobId(jobId);
    setError(null);
    try {
      await api.del(`/jobs/${jobId}`);
      setJobs((prev) => prev.filter((job) => job.id !== jobId));
    } catch (err: any) {
      setError(err?.message ?? 'Failed to delete job');
    } finally {
      setDeletingJobId(null);
    }
  };

  const managedJobs = jobs.filter((job) => job.employerId === user?.sub);

  const cardStyle: React.CSSProperties = {
    borderRadius: 16,
    padding: 20,
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.07)',
    marginBottom: 12,
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    borderRadius: 10,
    padding: '10px 14px',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)',
    color: '#fff',
    fontSize: 14,
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32 }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Job Postings</h1>
          <p style={{ color: 'rgba(255,255,255,0.4)' }}>Create and manage your open positions</p>
        </div>
        <button
          onClick={() => {
            if (showForm) {
              cancelForm();
            } else {
              setShowForm(true);
            }
          }}
          style={{
            background: 'linear-gradient(135deg,#f59e0b,#ef4444)',
            color: '#000',
            padding: '10px 20px',
            borderRadius: 10,
            fontSize: 14,
            fontWeight: 700,
            border: 'none',
            cursor: 'pointer',
          }}
        >
          {showForm ? 'Cancel' : '+ Post a Job'}
        </button>
      </div>

      {/* New job form */}
      {showForm && (
        <div style={{ ...cardStyle, border: '1px solid rgba(245,158,11,0.2)', marginBottom: 24 }}>
          <h2 style={{ color: '#f59e0b', fontSize: 18, fontWeight: 700, marginBottom: 20 }}>
            {editingJobId ? 'Edit Job Posting' : 'New Job Posting'}
          </h2>
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div>
                <label style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, display: 'block', marginBottom: 6 }}>Job Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Senior React Developer"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, display: 'block', marginBottom: 6 }}>Location *</label>
                <input
                  required
                  value={form.location}
                  onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                  placeholder="e.g. Remote / Nairobi, Kenya"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div>
                <label style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, display: 'block', marginBottom: 6 }}>Job Type</label>
                <select
                  value={form.type}
                  onChange={e => setForm(f => ({ ...f, type: e.target.value }))}
                  style={{ ...inputStyle }}
                >
                  <option value="REMOTE">Remote</option>
                  <option value="ONSITE">On-site</option>
                  <option value="HYBRID">Hybrid</option>
                  <option value="FULL_TIME">Full-time</option>
                  <option value="PART_TIME">Part-time</option>
                  <option value="CONTRACT">Contract</option>
                  <option value="INTERNSHIP">Internship</option>
                  <option value="FREELANCE">Freelance</option>
                </select>
              </div>
              <div>
                <label style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, display: 'block', marginBottom: 6 }}>Salary Range (optional)</label>
                <input
                  value={form.salaryRange}
                  onChange={e => setForm(f => ({ ...f, salaryRange: e.target.value }))}
                  placeholder="e.g. $80k–$120k / year"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, display: 'block', marginBottom: 6 }}>Description *</label>
              <textarea
                required
                rows={4}
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder="Describe the role, responsibilities, and what you're looking for..."
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, display: 'block', marginBottom: 6 }}>Required Skills (one per line) *</label>
              <textarea
                rows={3}
                value={form.skills}
                onChange={e => setForm(f => ({ ...f, skills: e.target.value }))}
                placeholder="React&#10;TypeScript&#10;Node.js"
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>

            {error && (
              <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10, padding: '10px 14px', color: '#f87171', fontSize: 13, marginBottom: 16 }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              style={{
                background: submitting ? 'rgba(245,158,11,0.4)' : 'linear-gradient(135deg,#f59e0b,#ef4444)',
                color: '#000',
                padding: '12px 32px',
                borderRadius: 10,
                fontSize: 14,
                fontWeight: 700,
                border: 'none',
                cursor: submitting ? 'not-allowed' : 'pointer',
                opacity: submitting ? 0.7 : 1,
              }}
            >
              {submitting ? (editingJobId ? 'Saving...' : 'Posting...') : (editingJobId ? 'Save Changes' : 'Post Job')}
            </button>
          </form>
        </div>
      )}

      {/* Job list */}
      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading jobs...</p>
      ) : managedJobs.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 48 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}></div>
          <p style={{ color: 'rgba(255,255,255,0.4)', marginBottom: 8 }}>No job postings yet</p>
          <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 13 }}>Click "Post a Job" to attract top talent from our learner community</p>
        </div>
      ) : (
        managedJobs.map((job) => (
          <div key={job.id} style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{job.title}</h3>
                <div style={{ display: 'flex', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}> {job.location}</span>
                  <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}> {job.type?.replace('_', ' ')}</span>
                  {job.salaryRange && <span style={{ color: '#10b981', fontSize: 13 }}> {job.salaryRange}</span>}
                </div>
                <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, lineHeight: 1.5 }}>
                  {job.description?.slice(0, 150)}{job.description?.length > 150 ? '...' : ''}
                </p>
              </div>
              <div style={{ marginLeft: 16, flexShrink: 0 }}>
                <span style={{
                  fontSize: 11,
                  padding: '4px 12px',
                  borderRadius: 999,
                  background: job.isActive !== false ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.05)',
                  color: job.isActive !== false ? '#10b981' : 'rgba(255,255,255,0.3)',
                  border: `1px solid ${job.isActive !== false ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.08)'}`,
                }}>
                  {job.isActive !== false ? 'OPEN' : 'CLOSED'}
                </span>
              </div>
            </div>
            <div style={{ marginTop: 14, display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => startEdit(job)}
                style={{
                  background: 'rgba(245,158,11,0.15)',
                  color: '#f59e0b',
                  border: '1px solid rgba(245,158,11,0.35)',
                  borderRadius: 8,
                  padding: '7px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(job.id)}
                disabled={deletingJobId === job.id}
                style={{
                  background: 'rgba(239,68,68,0.12)',
                  color: '#f87171',
                  border: '1px solid rgba(239,68,68,0.3)',
                  borderRadius: 8,
                  padding: '7px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: deletingJobId === job.id ? 'not-allowed' : 'pointer',
                  opacity: deletingJobId === job.id ? 0.7 : 1,
                }}
              >
                {deletingJobId === job.id ? 'Deleting...' : 'Delete'}
              </button>
            </div>
            <div style={{ marginTop: 12, color: 'rgba(255,255,255,0.25)', fontSize: 12 }}>
              Posted {new Date(job.createdAt).toLocaleDateString()}
            </div>
          </div>
        ))
      )}
    </div>
  );
}