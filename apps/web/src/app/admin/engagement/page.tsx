'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { getAccessToken } from '@/lib/api';
import GlassCard from '@/components/GlassCard';
import LoadingSkeleton from '@/components/LoadingSkeleton';

interface EngagementAnalytics {
  windowDays: number;
  referrals: {
    applied: number;
    converted: number;
    conversionRate: number;
  };
  sprints: {
    activeRooms: number;
    checkIns: number;
    completed: number;
  };
  comeback: {
    promptsSent: number;
  };
  abuse: {
    referralFingerprintBlocks: number;
    referralUserLimitBlocks: number;
  };
  alerts: Array<{
    id: string;
    severity: 'high' | 'medium';
    message: string;
  }>;
}

export default function AdminEngagementPage() {
  const [analytics, setAnalytics] = useState<EngagementAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingCsv, setDownloadingCsv] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await api.get<{ data: { engagement: EngagementAnalytics } }>('/admin/engagement-analytics');
        if (!cancelled) {
          setAnalytics(res.data.engagement);
        }
      } catch {
        if (!cancelled) {
          setError('Could not load engagement analytics.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function downloadCsv() {
    if (downloadingCsv) return;
    setDownloadingCsv(true);
    try {
      const base = (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) || 'http://localhost:4000/api/v1';
      const token = getAccessToken();
      const res = await fetch(`${base}/admin/engagement-analytics.csv`, {
        credentials: 'include',
        headers: {
          'Content-Type': 'text/csv',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        throw new Error('Failed to export CSV');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'engagement-analytics.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError('CSV export failed. Please try again.');
    } finally {
      setDownloadingCsv(false);
    }
  }

  if (loading) {
    return (
      <div>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 14 }}>Engagement Analytics</h1>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12 }}>
          <LoadingSkeleton className="h-28 rounded-2xl" />
          <LoadingSkeleton className="h-28 rounded-2xl" />
          <LoadingSkeleton className="h-28 rounded-2xl" />
          <LoadingSkeleton className="h-28 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 14 }}>Engagement Analytics</h1>
        <div style={{ borderRadius: 12, border: '1px solid rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.1)', color: '#fca5a5', padding: 12, fontSize: 13 }}>
          {error ?? 'Could not load analytics.'}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 6 }}>Engagement Analytics</h1>
        <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13 }}>
          Retention funnel overview for the last {analytics.windowDays} days.
        </p>
        <button
          type="button"
          onClick={() => void downloadCsv()}
          disabled={downloadingCsv}
          style={{ marginTop: 8, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.03)', color: '#fff', fontSize: 12, padding: '7px 10px', cursor: 'pointer', opacity: downloadingCsv ? 0.6 : 1 }}
        >
          {downloadingCsv ? 'Exporting...' : 'Export CSV'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12 }}>
        <Metric title="Referral Applied" value={analytics.referrals.applied.toString()} subtitle="Users who entered a code" />
        <Metric title="Referral Converted" value={analytics.referrals.converted.toString()} subtitle="Completed first lesson" />
        <Metric title="Conversion Rate" value={`${analytics.referrals.conversionRate}%`} subtitle="Invite funnel efficiency" />
        <Metric title="Comeback Prompts" value={analytics.comeback.promptsSent.toString()} subtitle="Scheduler nudges sent" />
        <Metric title="Fingerprint Blocks" value={analytics.abuse.referralFingerprintBlocks.toString()} subtitle="Referral abuse protections" />
        <Metric title="User Limit Blocks" value={analytics.abuse.referralUserLimitBlocks.toString()} subtitle="Daily attempt protections" />
      </div>

      <GlassCard className="p-5">
        <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 700, marginBottom: 10 }}>Threshold Alerts</h2>
        {analytics.alerts.length === 0 ? (
          <p style={{ color: 'rgba(34,197,94,0.85)', fontSize: 13 }}>No active threshold alerts.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {analytics.alerts.map((alert) => (
              <div key={alert.id} style={{ borderRadius: 10, border: `1px solid ${alert.severity === 'high' ? 'rgba(239,68,68,0.4)' : 'rgba(251,191,36,0.4)'}`, background: alert.severity === 'high' ? 'rgba(239,68,68,0.1)' : 'rgba(251,191,36,0.1)', padding: 10 }}>
                <p style={{ color: alert.severity === 'high' ? '#fca5a5' : '#fde68a', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{alert.severity} alert</p>
                <p style={{ color: '#fff', fontSize: 13, marginTop: 3 }}>{alert.message}</p>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      <GlassCard className="p-5">
        <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 700, marginBottom: 10 }}>Sprint Program</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
          <SprintStat label="Active Sprint Rooms" value={analytics.sprints.activeRooms} />
          <SprintStat label="Check-ins (7d)" value={analytics.sprints.checkIns} />
          <SprintStat label="Sprint Completions" value={analytics.sprints.completed} />
        </div>
      </GlassCard>
    </div>
  );
}

function Metric({ title, value, subtitle }: { title: string; value: string; subtitle: string }) {
  return (
    <GlassCard className="p-5">
      <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>{title}</p>
      <p style={{ color: '#fff', fontSize: 26, fontWeight: 800, marginTop: 4 }}>{value}</p>
      <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 11, marginTop: 2 }}>{subtitle}</p>
    </GlassCard>
  );
}

function SprintStat({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: 10 }}>
      <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>{label}</p>
      <p style={{ color: '#fff', fontSize: 20, fontWeight: 700, marginTop: 2 }}>{value.toLocaleString()}</p>
    </div>
  );
}
