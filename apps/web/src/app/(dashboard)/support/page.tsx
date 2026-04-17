'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { usePopup } from '@/contexts/PopupContext';
import api from '@/lib/api';
import { getAccessToken } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  read: boolean;
  createdAt: string;
  sender?: { id: string; displayName: string; avatarUrl: string | null };
}

interface IncomingNotification {
  id: string;
  type: string;
  payload?: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

interface SupportConversation {
  partner: { id: string; displayName: string; avatarUrl: string | null } | null;
  lastMessage: { content: string; createdAt: string } | null;
  unreadCount: number;
}

export default function SupportPage() {
  const { user } = useAuth();
  const { notify } = usePopup();
  const [isMobile, setIsMobile] = useState(false);

  const [loadingThread, setLoadingThread] = useState(true);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');

  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);

  const isAdmin = useMemo(() => user?.role?.toUpperCase() === 'ADMIN', [user?.role]);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const loadAdminConversations = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await api.get<{ data: { conversations: SupportConversation[] } }>('/support/conversations');
      const items = res.data.conversations ?? [];
      setConversations(items);
      if (!activeUserId) {
        const first = items.find((c) => c.partner)?.partner?.id ?? null;
        setActiveUserId(first);
      }
    } catch {
      notify('Could not load support conversations.', 'error');
    }
  }, [isAdmin, activeUserId, notify]);

  const loadThread = useCallback(async (targetUserId?: string | null) => {
    setLoadingThread(true);
    try {
      const query = isAdmin && targetUserId ? `?userId=${encodeURIComponent(targetUserId)}` : '';
      const res = await api.get<{ data: { messages: DirectMessage[] } }>(`/support/thread${query}`);
      const loaded = res.data.messages ?? [];
      setMessages(loaded);

      const unreadIncoming = loaded.filter((m) => m.recipientId === user?.sub && !m.read);
      if (unreadIncoming.length > 0) {
        await Promise.all(unreadIncoming.map((m) => api.patch(`/messages/${m.id}/read`).catch(() => null)));
      }
    } catch {
      setMessages([]);
      notify('Could not load support thread.', 'error');
    } finally {
      setLoadingThread(false);
    }
  }, [isAdmin, notify, user?.sub]);

  useEffect(() => {
    if (isAdmin) {
      void loadAdminConversations();
      return;
    }

    void loadThread(null);
  }, [isAdmin, loadAdminConversations, loadThread]);

  useEffect(() => {
    if (!isAdmin) return;
    if (!activeUserId) {
      setMessages([]);
      setLoadingThread(false);
      return;
    }

    void loadThread(activeUserId);
  }, [isAdmin, activeUserId, loadThread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token || !user?.sub) return;

    const socket = getSocket(token);

    const handleIncomingSupportNotification = (data: { notification?: IncomingNotification }) => {
      const notification = data?.notification;
      if (!notification || notification.type !== 'NEW_MESSAGE') return;

      const context = typeof notification.payload?.['context'] === 'string'
        ? notification.payload?.['context']
        : 'dm';

      if (context !== 'support') return;

      if (isAdmin) {
        const senderId = typeof notification.payload?.['senderId'] === 'string'
          ? notification.payload?.['senderId']
          : null;

        void loadAdminConversations();

        if (senderId && activeUserId === senderId) {
          void loadThread(senderId);
        }
      } else {
        void loadThread(null);
      }
    };

    socket.on('notification:new', handleIncomingSupportNotification);

    return () => {
      socket.off('notification:new', handleIncomingSupportNotification);
    };
  }, [activeUserId, isAdmin, loadAdminConversations, loadThread, user?.sub]);

  const handleSend = useCallback(async () => {
    const content = newMessage.trim();
    if (!content || sending) return;

    if (isAdmin && !activeUserId) {
      notify('Select a support conversation first.', 'info');
      return;
    }

    setSending(true);
    try {
      const body: Record<string, string> = { content };
      if (isAdmin && activeUserId) {
        body['userId'] = activeUserId;
      }

      const res = await api.post<{ data: { message: DirectMessage } }>('/support/messages', body);
      const msg = res.data.message;
      setMessages((prev) => [...prev, msg]);
      setNewMessage('');
      if (isAdmin) {
        void loadAdminConversations();
      }
    } catch {
      notify('Could not send support message. Please try again.', 'error');
    } finally {
      setSending(false);
    }
  }, [newMessage, sending, isAdmin, activeUserId, notify, loadAdminConversations]);

  const panelStyle: React.CSSProperties = {
    borderRadius: 16,
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.07)',
    overflow: 'hidden',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <h1 style={{ color: '#fff', fontSize: 26, fontWeight: 800, marginBottom: 6 }}>Support</h1>
        <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13 }}>
          {isAdmin
            ? 'Reply to user reports and support requests.'
            : 'Report issues to admin and get replies here.'}
        </p>
      </div>

      <div style={{ display: 'flex', gap: 16, height: isMobile ? 'calc(100vh - 240px)' : 'calc(100vh - 220px)' }}>
        {isAdmin && (
          <div style={{ ...panelStyle, width: isMobile ? '100%' : 300, display: isMobile && activeUserId ? 'none' : 'flex', flexDirection: 'column' }}>
            <div style={{ padding: 14, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              <h2 style={{ color: '#fff', fontSize: 15, fontWeight: 700 }}>User Reports</h2>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
              {conversations.length === 0 ? (
                <p style={{ color: 'rgba(255,255,255,0.35)', textAlign: 'center', padding: 16, fontSize: 12 }}>No support messages yet.</p>
              ) : (
                conversations.map((c) => {
                  if (!c.partner || !c.lastMessage) return null;
                  const active = activeUserId === c.partner.id;
                  return (
                    <button
                      key={c.partner.id}
                      type="button"
                      onClick={() => setActiveUserId(c.partner!.id)}
                      style={{ width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 10, border: '1px solid transparent', background: active ? 'rgba(0,245,255,0.08)' : 'transparent', cursor: 'pointer', marginBottom: 4 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 30, height: 30, borderRadius: '50%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000', fontWeight: 700, fontSize: 12 }}>
                          {c.partner.displayName.charAt(0).toUpperCase()}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ color: '#fff', fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.partner.displayName}</div>
                          <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.lastMessage.content}</div>
                        </div>
                        {c.unreadCount > 0 && (
                          <span style={{ minWidth: 16, height: 16, borderRadius: 999, background: '#00f5ff', color: '#000', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' }}>{c.unreadCount > 9 ? '9+' : c.unreadCount}</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div style={{ ...panelStyle, flex: 1, display: isAdmin && isMobile && !activeUserId ? 'none' : 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 10 }}>
            {isAdmin && isMobile && activeUserId && (
              <button type="button" onClick={() => setActiveUserId(null)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.65)', fontSize: 18, cursor: 'pointer' }}>←</button>
            )}
            <h2 style={{ color: '#fff', fontSize: 14, fontWeight: 700 }}>
              {isAdmin
                ? activeUserId
                  ? `Conversation with ${conversations.find((c) => c.partner?.id === activeUserId)?.partner?.displayName ?? 'User'}`
                  : 'Select a user conversation'
                : 'Conversation with Support'}
            </h2>
          </div>

          {!isAdmin || activeUserId ? (
            <>
              <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {loadingThread ? (
                  <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12 }}>Loading messages...</p>
                ) : messages.length === 0 ? (
                  <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12 }}>No messages yet. Start by describing your issue.</p>
                ) : (
                  messages.map((msg) => {
                    const mine = msg.senderId === user?.sub;
                    return (
                      <div key={msg.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
                        <div style={{ maxWidth: '78%', borderRadius: 12, padding: '8px 12px', fontSize: 13, color: mine ? '#000' : '#fff', background: mine ? 'linear-gradient(135deg,#00f5ff,#8b5cf6)' : 'rgba(255,255,255,0.08)' }}>
                          {msg.content}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: 12, display: 'flex', gap: 8 }}>
                <input
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleSend(); } }}
                  placeholder={isAdmin ? 'Type a reply...' : 'Describe your issue...'}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13, outline: 'none' }}
                />
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!newMessage.trim() || sending}
                  style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: !newMessage.trim() || sending ? 0.5 : 1 }}
                >
                  {sending ? '...' : 'Send'}
                </button>
              </div>
            </>
          ) : (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.35)', fontSize: 12 }}>
              Select a conversation to reply.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
