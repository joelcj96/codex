'use client';

/**
 * Community Index — /community
 * Lists all available channels. Clicking one opens /community/[channelId].
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';

interface Channel {
  id: string;
  name: string;
  description?: string;
  courseId?: string;
  course?: { id: string; title: string };
  _count?: { messages: number };
}

export default function CommunityPage() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<any>('/channels')
      .then(r => setChannels(r.data?.channels ?? r.data?.data?.channels ?? []))
      .catch(() => setChannels([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>💬 Community</h1>
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Join channels and chat with fellow learners</p>
      </div>

      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading channels...</p>
      ) : channels.length === 0 ? (
        <div style={{ borderRadius: 16, padding: 48, textAlign: 'center', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>💬</div>
          <p style={{ color: 'rgba(255,255,255,0.4)' }}>No channels yet. Enroll in a course to join its community channel.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 16 }}>
          {channels.map(ch => (
            <Link key={ch.id} href={`/community/${ch.id}`} style={{ textDecoration: 'none' }}>
              <div style={{ borderRadius: 16, padding: 20, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', cursor: 'pointer', transition: 'border-color 0.2s' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(0,245,255,0.1)', border: '1px solid rgba(0,245,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>💬</div>
                  <div>
                    <div style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{ch.name}</div>
                    <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12 }}>{ch._count?.messages ?? 0} messages{ch.course?.title ? ` • ${ch.course.title}` : ''}</div>
                  </div>
                </div>
                {(ch.description || ch.course?.title) && (
                  <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13, lineHeight: 1.5 }}>
                    {ch.description ? `${ch.description.slice(0, 80)}${ch.description.length > 80 ? '...' : ''}` : `Open the learner group for ${ch.course?.title}.`}
                  </p>
                )}
                <div style={{ marginTop: 12, color: '#00f5ff', fontSize: 13, fontWeight: 600 }}>Join Channel →</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
