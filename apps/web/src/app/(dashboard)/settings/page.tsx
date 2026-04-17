'use client';

/**
 * Notification Preferences — /settings
 * Allows users to toggle which notifications they receive.
 */

import { useEffect, useState } from 'react';
import api from '@/lib/api';

interface Prefs {
  emailNewFollower: boolean;
  emailCourseEnrollment: boolean;
  emailBadgeAward: boolean;
  emailNewMessage: boolean;
  emailAiRecommendation: boolean;
  pushEnabled: boolean;
}

const PREF_LABELS: { key: keyof Prefs; label: string; description: string }[] = [
  { key: 'pushEnabled', label: 'Push Notifications', description: 'Receive in-app real-time notifications' },
  { key: 'emailNewFollower', label: 'New Follower', description: 'Email when someone follows you' },
  { key: 'emailCourseEnrollment', label: 'Course Enrollment', description: 'Email when a learner enrolls in your course' },
  { key: 'emailBadgeAward', label: 'Badge Awards', description: 'Email when you earn a new badge' },
  { key: 'emailNewMessage', label: 'New Messages', description: 'Email when you receive a direct message' },
  { key: 'emailAiRecommendation', label: 'AI Recommendations', description: 'Email when AI suggests new courses for you' },
];

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get<any>('/users/me/notification-preferences')
      .then(res => {
        const d = res?.data ?? res;
        setPrefs(d?.preferences ?? null);
      })
      .catch(() => {});
  }, []);

  const toggle = async (key: keyof Prefs) => {
    if (!prefs) return;
    const updated = { ...prefs, [key]: !prefs[key] };
    setPrefs(updated);
    setSaving(true);
    setSaved(false);
    try {
      await api.put('/users/me/notification-preferences', { [key]: updated[key] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch { /* revert */ setPrefs(prefs); }
    setSaving(false);
  };

  const cardStyle: React.CSSProperties = {
    borderRadius: 16, padding: 24,
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.07)',
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>⚙️ Settings</h1>
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Manage your notification preferences</p>
      </div>

      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>Notification Preferences</h2>
          {saved && <span style={{ color: '#10b981', fontSize: 12 }}>✓ Saved</span>}
        </div>

        {!prefs ? (
          <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>Loading preferences...</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {PREF_LABELS.map(({ key, label, description }) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                <div>
                  <p style={{ color: '#fff', fontSize: 14, fontWeight: 600, marginBottom: 2 }}>{label}</p>
                  <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12 }}>{description}</p>
                </div>
                <button
                  onClick={() => toggle(key)}
                  disabled={saving}
                  aria-label={`Toggle ${label}`}
                  style={{
                    width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
                    background: prefs[key] ? '#00f5ff' : 'rgba(255,255,255,0.1)',
                    position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                  }}>
                  <span style={{
                    position: 'absolute', top: 2, left: prefs[key] ? 22 : 2,
                    width: 20, height: 20, borderRadius: '50%',
                    background: prefs[key] ? '#000' : 'rgba(255,255,255,0.5)',
                    transition: 'left 0.2s',
                  }} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
