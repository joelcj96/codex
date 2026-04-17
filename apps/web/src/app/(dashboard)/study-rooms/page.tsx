'use client';

/**
 * Study Rooms — /study-rooms
 * Lists active study rooms. Users can create or join rooms.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';

interface StudyRoom {
  id: string;
  name: string;
  hostId: string;
  maxParticipants: number;
  isActive: boolean;
  createdAt: string;
  _count?: { participants: number };
}

export default function StudyRoomsPage() {
  const [rooms, setRooms] = useState<StudyRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');

  const fetchRooms = () => {
    api.get<any>('/study-rooms')
      .then(r => setRooms(r.data?.rooms ?? r.data?.data?.rooms ?? []))
      .catch(() => setRooms([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchRooms(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await api.post<any>('/study-rooms', { name, maxParticipants: 10 });
      setName('');
      setShowForm(false);
      fetchRooms();
    } catch { /* ignore */ } finally {
      setCreating(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', borderRadius: 10, padding: '10px 14px',
    background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
    color: '#fff', fontSize: 14, outline: 'none', boxSizing: 'border-box',
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32 }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>🏠 Study Rooms</h1>
          <p style={{ color: 'rgba(255,255,255,0.4)' }}>Collaborate with other learners in real-time</p>
        </div>
        <button
          onClick={() => setShowForm(v => !v)}
          style={{ background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', padding: '10px 20px', borderRadius: 10, fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer' }}
        >
          {showForm ? 'Cancel' : '+ Create Room'}
        </button>
      </div>

      {showForm && (
        <div style={{ borderRadius: 16, padding: 24, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(0,245,255,0.2)', marginBottom: 24 }}>
          <h2 style={{ color: '#00f5ff', fontSize: 16, fontWeight: 700, marginBottom: 16 }}>New Study Room</h2>
          <form onSubmit={handleCreate} style={{ display: 'flex', gap: 12 }}>
            <input required value={name} onChange={e => setName(e.target.value)} placeholder="Room name..." style={{ ...inputStyle, flex: 1 }} />
            <button type="submit" disabled={creating} style={{ background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', padding: '10px 24px', borderRadius: 10, fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
              {creating ? 'Creating...' : 'Create'}
            </button>
          </form>
        </div>
      )}

      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading rooms...</p>
      ) : rooms.length === 0 ? (
        <div style={{ borderRadius: 16, padding: 48, textAlign: 'center', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🏠</div>
          <p style={{ color: 'rgba(255,255,255,0.4)' }}>No active study rooms. Create one to get started!</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 16 }}>
          {rooms.map(room => (
            <div key={room.id} style={{ borderRadius: 16, padding: 20, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{room.name}</h3>
                <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: 'rgba(16,185,129,0.15)', color: '#10b981' }}>Active</span>
              </div>
              <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, marginBottom: 16 }}>
                👥 {room._count?.participants ?? 0} / {room.maxParticipants} participants
              </div>
              <Link href={`/study-rooms/${room.id}`} style={{ display: 'block', textAlign: 'center', padding: '8px', borderRadius: 8, background: 'rgba(0,245,255,0.1)', color: '#00f5ff', border: '1px solid rgba(0,245,255,0.2)', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
                Join Room →
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
