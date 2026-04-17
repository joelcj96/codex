'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import Link from 'next/link';

export default function EmployerDashboardPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<any>('/jobs?limit=5').then(r => setJobs(r.data?.jobs ?? r.data?.data?.jobs ?? [])).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Employer Dashboard</h1>
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Manage your job postings and find top talent</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 16, marginBottom: 32 }}>
        {[{ label: 'Active Jobs', value: jobs.length, icon: '', color: '#f59e0b' }, { label: 'Applications', value: 0, icon: '', color: '#8b5cf6' }, { label: 'Hired', value: 0, icon: '', color: '#10b981' }].map(s => (
          <div key={s.label} style={{ borderRadius: 16, padding: 20, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>{s.icon}</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)' }}>{s.label}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 700 }}>Recent Job Postings</h2>
        <Link href="/employer/jobs" style={{ color: '#f59e0b', fontSize: 14, textDecoration: 'none' }}>View all</Link>
      </div>
      {loading ? <p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading...</p> : jobs.length === 0 ? (
        <div style={{ borderRadius: 16, padding: 40, textAlign: 'center', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <p style={{ color: 'rgba(255,255,255,0.4)', marginBottom: 16 }}>No job postings yet</p>
          <Link href="/employer/jobs" style={{ background: 'linear-gradient(135deg,#f59e0b,#ef4444)', color: '#000', padding: '10px 24px', borderRadius: 10, fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>Post a Job</Link>
        </div>
      ) : jobs.map((j: any) => (
        <div key={j.id} style={{ borderRadius: 12, padding: 16, marginBottom: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ color: '#fff', fontWeight: 600 }}>{j.title}</div>
            <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>{j.location}  {j.type}</div>
          </div>
          <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}>{j.status ?? 'OPEN'}</span>
        </div>
      ))}
    </div>
  );
}