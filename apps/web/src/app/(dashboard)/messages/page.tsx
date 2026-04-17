'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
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
interface Conversation {
  userId: string;
  displayName: string;
  lastMessage: string;
  lastAt: string;
  unread: number;
  avatarUrl?: string | null;
}

export default function MessagesPage() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const requestedUserId = searchParams.get('userId');
  const requestedName = searchParams.get('name');
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get<any>('/messages').then(r => {
      // API returns { data: { conversations: [{ partner, lastMessage, unreadCount }] } }
      const raw: Array<{ partner: { id: string; displayName: string; avatarUrl?: string | null } | null; lastMessage: { content: string; createdAt: string } | null; unreadCount: number }> = r?.data?.conversations ?? [];
      setConversations(
        raw
          .filter(c => c.partner && c.lastMessage)
          .map(c => ({
            userId: c.partner!.id,
            displayName: c.partner!.displayName,
            lastMessage: c.lastMessage!.content,
            lastAt: c.lastMessage!.createdAt,
            unread: c.unreadCount,
            avatarUrl: c.partner!.avatarUrl ?? null,
          }))
      );
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!requestedUserId) return;

    setConversations((prev) => {
      if (prev.some((conversation) => conversation.userId === requestedUserId)) {
        return prev;
      }

      return [
        {
          userId: requestedUserId,
          displayName: requestedName?.trim() || 'New conversation',
          lastMessage: 'Start your conversation here.',
          lastAt: new Date().toISOString(),
          unread: 0,
        },
        ...prev,
      ];
    });

    setActiveUserId(requestedUserId);
  }, [requestedUserId, requestedName]);

  useEffect(() => {
    if (!activeUserId) return;
    api.get<any>('/messages/' + activeUserId).then(async r => {
      const loaded: DirectMessage[] = r.data?.messages ?? r.data?.data?.messages ?? [];
      setMessages(loaded);

      const unreadIncoming = loaded.filter((m) => m.senderId === activeUserId && m.recipientId === user?.sub && !m.read);
      if (unreadIncoming.length > 0) {
        await Promise.all(unreadIncoming.map((m) => api.patch(`/messages/${m.id}/read`).catch(() => null)));
        setConversations((prev) => prev.map((c) => (c.userId === activeUserId ? { ...c, unread: 0 } : c)));
      }
    }).catch(() => {});
  }, [activeUserId, user?.sub]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token || !user?.sub) return;

    const socket = getSocket(token);

    const handleIncomingDm = (data: { message?: DirectMessage }) => {
      const incoming = data?.message;
      if (!incoming) return;

      const otherUserId = incoming.senderId === user.sub ? incoming.recipientId : incoming.senderId;
      const senderName = incoming.sender?.displayName ?? 'Someone';

      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.userId === otherUserId);
        const updatedUnread = incoming.recipientId === user.sub && otherUserId !== activeUserId
          ? (idx >= 0 ? prev[idx]!.unread + 1 : 1)
          : (idx >= 0 ? prev[idx]!.unread : 0);

        const nextEntry: Conversation = {
          userId: otherUserId,
          displayName: idx >= 0 ? prev[idx]!.displayName : senderName,
          lastMessage: incoming.content,
          lastAt: incoming.createdAt,
          unread: updatedUnread,
        };

        const next = idx >= 0
          ? [nextEntry, ...prev.filter((c, i) => i !== idx)]
          : [nextEntry, ...prev];

        return next;
      });

      if (activeUserId === otherUserId) {
        setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
        if (incoming.recipientId === user.sub) {
          void api.patch(`/messages/${incoming.id}/read`).catch(() => null);
          setConversations((prev) => prev.map((c) => (c.userId === otherUserId ? { ...c, unread: 0 } : c)));
        }
        return;
      }

    };

    socket.on('dm:new', handleIncomingDm);

    return () => {
      socket.off('dm:new', handleIncomingDm);
    };
  }, [activeUserId, user?.sub]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const handleSend = useCallback(async () => {
    if (!newMessage.trim() || !activeUserId || sending) return;
    setSending(true);
    try {
      const res = await api.post<any>('/messages', { recipientId: activeUserId, content: newMessage.trim() });
      const msg = res.data?.message ?? res.data?.data?.message;
      if (msg) {
        setMessages(prev => [...prev, msg]);
        setConversations((prev) => {
          const existing = prev.find((conversation) => conversation.userId === activeUserId);
          const nextConversation: Conversation = {
            userId: activeUserId,
            displayName: existing?.displayName ?? requestedName?.trim() ?? 'New conversation',
            lastMessage: msg.content,
            lastAt: msg.createdAt,
            unread: 0,
            avatarUrl: existing?.avatarUrl ?? null,
          };

          return [nextConversation, ...prev.filter((conversation) => conversation.userId !== activeUserId)];
        });
      }
      setNewMessage('');
    } catch {
      // Keep UX simple for transient send failures.
    } finally { setSending(false); }
  }, [newMessage, activeUserId, requestedName, sending]);

  const s: React.CSSProperties = { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '10px 14px', color: '#fff', fontSize: 14, outline: 'none', width: '100%', boxSizing: 'border-box' };

  return (
    <div style={{ display: 'flex', height: isMobile ? 'calc(100vh - 136px)' : 'calc(100vh - 96px)', gap: 16 }}>
      <div style={{ width: isMobile ? '100%' : 280, flexShrink: 0, display: isMobile && activeUserId ? 'none' : 'flex', flexDirection: 'column', borderRadius: 16, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', overflow: 'hidden' }}>
        <div style={{ padding: '16px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}><h2 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>Messages</h2></div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
          {loading ? <p style={{ color: 'rgba(255,255,255,0.3)', padding: 12 }}>Loading...</p>
          : conversations.length === 0 ? <p style={{ color: 'rgba(255,255,255,0.3)', padding: 16, textAlign: 'center' }}>No conversations yet</p>
          : conversations.map(conv => (
            <button key={conv.userId} onClick={() => setActiveUserId(conv.userId)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, marginBottom: 2, cursor: 'pointer', textAlign: 'left', background: activeUserId === conv.userId ? 'rgba(0,245,255,0.08)' : 'transparent', border: '1px solid transparent' }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: '#000' }}>{conv.displayName.charAt(0).toUpperCase()}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#fff', fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{conv.displayName}</div>
                <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{conv.lastMessage}</div>
              </div>
              {conv.unread > 0 && (
                <span style={{ minWidth: 18, height: 18, borderRadius: 999, background: '#00f5ff', color: '#000', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' }}>
                  {conv.unread > 9 ? '9+' : conv.unread}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, display: isMobile && !activeUserId ? 'none' : 'flex', flexDirection: 'column', borderRadius: 16, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', overflow: 'hidden' }}>
        {!activeUserId ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 48 }}></div>
            <p style={{ color: 'rgba(255,255,255,0.4)' }}>Select a conversation to start messaging, or open a learner profile and tap Message.</p>
          </div>
        ) : (
          <>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 10 }}>
              {isMobile && (
                <button onClick={() => setActiveUserId(null)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', fontSize: 18, cursor: 'pointer', padding: '4px 8px', borderRadius: 6 }} aria-label="Back">←</button>
              )}
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#000', flexShrink: 0 }}>
                {(conversations.find(c => c.userId === activeUserId)?.displayName ?? '?').charAt(0).toUpperCase()}
              </div>
              <span style={{ color: '#fff', fontWeight: 600, fontSize: 14 }}>{conversations.find(c => c.userId === activeUserId)?.displayName ?? 'Chat'}</span>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {messages.map(msg => {
                const isOwn = msg.senderId === user?.sub;
                return (<div key={msg.id} style={{ display: 'flex', justifyContent: isOwn ? 'flex-end' : 'flex-start' }}><div style={{ maxWidth: '70%', padding: '8px 14px', borderRadius: 12, background: isOwn ? 'linear-gradient(135deg,#00f5ff,#8b5cf6)' : 'rgba(255,255,255,0.08)', color: isOwn ? '#000' : '#fff', fontSize: 14 }}>{msg.content}</div></div>);
              })}
              <div ref={messagesEndRef} />
            </div>
            <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', gap: 10 }}>
              <input value={newMessage} onChange={e => setNewMessage(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void handleSend(); } }} placeholder='Type a message...' style={{ ...s, flex: 1 }} />
              <button onClick={() => void handleSend()} disabled={!newMessage.trim() || sending} style={{ background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', padding: '10px 20px', borderRadius: 10, fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer' }}>{sending ? '...' : 'Send'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}