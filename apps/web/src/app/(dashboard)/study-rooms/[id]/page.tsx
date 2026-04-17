'use client';

/**
 * Study Room Detail — /study-rooms/[id]
 * Shows room participants and a real-time chat panel.
 */

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ChatPanel from '@/components/ChatPanel';
import api from '@/lib/api';

interface Participant {
  userId: string;
  user?: { displayName: string; avatarUrl?: string };
  joinedAt: string;
}

interface Room {
  id: string;
  name: string;
  maxParticipants: number;
  isActive: boolean;
  participants?: Participant[];
}

export default function StudyRoomPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(true);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    api.get<any>(`/study-rooms/${id}`)
      .then(r => {
        setRoom(r.data?.room ?? r.data?.data?.room ?? null);
        setLoading(false);
      })
      .catch(() => { setLoading(false); });

    // Auto-join on mount
    api.post<any>(`/study-rooms/${id}/join`, {}).then(() => setJoined(true)).catch(() => {});

    // Leave on unmount
    return () => {
      api.post<any>(`/study-rooms/${id}/leave`, {}).catch(() => {});
    };
  }, [id]);

  if (loading) return <div style={{ color: 'rgba(255,255,255,0.4)', padding: 32 }}>Loading room...</div>;
  if (!room) return (
    <div style={{ padding: 32, textAlign: 'center' }}>
      <p style={{ color: 'rgba(255,255,255,0.4)', marginBottom: 16 }}>Room not found.</p>
      <button onClick={() => router.push('/study-rooms')} style={{ color: '#00f5ff', background: 'none', border: 'none', cursor: 'pointer', fontSize: 14 }}>← Back to rooms</button>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 96px)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <button onClick={() => router.push('/study-rooms')} style={{ color: 'rgba(255,255,255,0.4)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, marginBottom: 4, display: 'block' }}>← Back</button>
          <h1 style={{ color: '#fff', fontSize: 22, fontWeight: 800 }}>🏠 {room.name}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, padding: '4px 12px', borderRadius: 999, background: 'rgba(16,185,129,0.15)', color: '#10b981' }}>
            {joined ? 'Joined' : 'Joining...'}
          </span>
          <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>
            👥 {room.participants?.length ?? 0} / {room.maxParticipants}
          </span>
        </div>
      </div>

      {/* Participants + Chat */}
      <div style={{ display: 'flex', gap: 16, flex: 1, overflow: 'hidden' }}>
        {/* Participants sidebar */}
        <div style={{ width: 200, flexShrink: 0, borderRadius: 16, padding: 16, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', overflowY: 'auto' }}>
          <h3 style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 }}>Participants</h3>
          {(room.participants ?? []).map(p => (
            <div key={p.userId} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#000', flexShrink: 0 }}>
                {p.user?.displayName?.charAt(0)?.toUpperCase() ?? '?'}
              </div>
              <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {p.user?.displayName ?? 'User'}
              </span>
            </div>
          ))}
          {(room.participants ?? []).length === 0 && (
            <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 12 }}>No participants yet</p>
          )}
        </div>

        {/* Chat panel */}
        <div style={{ flex: 1, overflow: 'hidden', borderRadius: 16 }}>
          <ChatPanel channelId={`room-${id}`} />
        </div>
      </div>
    </div>
  );
}
