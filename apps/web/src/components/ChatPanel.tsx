'use client';

/**
 * ChatPanel — Real-time community chat component.
 *
 * Features (Req 9.1, 9.2, 9.4, 9.5):
 *   - Socket.IO client connection with JWT auth
 *   - Animated message entrance (Framer Motion slide-in)
 *   - Typing indicators ("User is typing…")
 *   - Emoji picker (inline emoji grid)
 *   - Virtualized message history via react-window (FixedSizeList)
 *   - Loads last 50 messages from REST API on mount
 *   - Reconnection handled by the socket singleton (Req 9.7)
 *
 * Socket events consumed:
 *   channel:message  — new message broadcast from server
 *   channel:typing   — typing indicator from another user
 *
 * Socket events emitted:
 *   channel:join     — join the channel room on mount
 *   channel:leave    — leave the channel room on unmount
 *   channel:message  — send a new message
 *   typing:start     — user started typing
 *   typing:stop      — user stopped typing
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { FixedSizeList, type ListChildComponentProps } from 'react-window';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { getSocket } from '@/lib/socket';
import { getAccessToken } from '@/lib/api';
import api from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Message {
  id: string;
  channelId: string;
  content: string;
  senderId: string;
  senderName: string;
  createdAt: string;
}

interface ChatPanelProps {
  /** The channel ID to join and display messages for */
  channelId: string;
}

// ─── Emoji picker options ─────────────────────────────────────────────────────

const EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '💡', '✅', '🚀', '👏', '😊'];

// ─── Message row (virtualized) ────────────────────────────────────────────────

interface MessageRowData {
  messages: Message[];
  currentUserId: string | undefined;
}

/**
 * Renders a single message row inside the virtualized list.
 * Own messages are right-aligned; others are left-aligned.
 */
function MessageRow({ index, style, data }: ListChildComponentProps<MessageRowData>) {
  const { messages, currentUserId } = data;
  const msg = messages[index];
  if (!msg) return null;

  const isOwn = msg.senderId === currentUserId;

  return (
    <div
      style={style}
      className={`flex items-end gap-2 px-4 py-1 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
    >
      {/* Avatar initial */}
      {!isOwn && (
        <div
          className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-dark-900"
          style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
        >
          {msg.senderName.charAt(0).toUpperCase()}
        </div>
      )}

      {/* Bubble */}
      <div
        className={`max-w-[70%] rounded-2xl px-3 py-2 text-sm ${
          isOwn
            ? 'rounded-br-sm text-dark-900'
            : 'rounded-bl-sm text-white'
        }`}
        style={{
          background: isOwn
            ? 'linear-gradient(135deg, #00f5ff, #8b5cf6)'
            : 'rgba(255,255,255,0.07)',
          border: isOwn ? 'none' : '1px solid rgba(255,255,255,0.08)',
        }}
      >
        {!isOwn && (
          <p className="mb-0.5 text-[10px] font-semibold" style={{ color: '#00f5ff' }}>
            {msg.senderName}
          </p>
        )}
        <p className="break-words leading-relaxed">{msg.content}</p>
        <p className={`mt-0.5 text-[10px] ${isOwn ? 'text-dark-900/60' : 'text-white/30'}`}>
          {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
    </div>
  );
}

// ─── ChatPanel ────────────────────────────────────────────────────────────────

/**
 * ChatPanel renders a full-height real-time chat interface for a channel.
 * It connects to the Socket.IO server, joins the channel, and handles
 * sending/receiving messages with typing indicators.
 */
export default function ChatPanel({ channelId }: ChatPanelProps) {
  const { user } = useAuth();

  // Message list state
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Input state
  const [inputValue, setInputValue] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  // Typing indicator state
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());

  // Refs
  const listRef = useRef<FixedSizeList>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);

  // ── Load message history on mount ────────────────────────────────────────

  useEffect(() => {
    api
      .get<{ data: { channel: { id: string; name: string; courseId: string | null }; messages: Message[] } }>(`/channels/${channelId}/messages?limit=50`)
      .then((res) => {
        setMessages(res.data.messages ?? []);
        setError(null);
      })
      .catch((err: unknown) => {
        setMessages([]);
        setError(err instanceof Error ? err.message : 'Could not load this channel yet.');
      })
      .finally(() => setLoading(false));
  }, [channelId]);

  // ── Socket.IO connection ──────────────────────────────────────────────────

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;

    const socket = getSocket(token);

    // Join the channel room
    socket.emit('channel:join', { channelId });

    // Handle incoming messages (Req 9.2)
    const handleMessage = (data: { message: Message }) => {
      const incoming = data?.message;
      if (!incoming) return;

      setMessages((prev) => {
        if (prev.some((message) => message.id === incoming.id)) {
          return prev;
        }
        return [...prev, incoming];
      });
    };

    // Handle typing indicators
    const handleTyping = (data: { userId: string; displayName?: string; isTyping: boolean }) => {
      if (data.userId === user?.sub) return; // ignore own typing events
      const label = data.displayName?.trim() || 'Member';
      setTypingUsers((prev) => {
        const next = new Set(prev);
        if (data.isTyping) {
          next.add(label);
        } else {
          next.delete(label);
        }
        return next;
      });
    };

    const handleSocketError = (data: { message?: string }) => {
      if (!data?.message) return;
      setError(data.message);
    };

    socket.on('channel:message', handleMessage);
    socket.on('channel:typing', handleTyping);
    socket.on('error', handleSocketError);

    // Leave the channel on unmount
    return () => {
      socket.emit('channel:leave', { channelId });
      socket.off('channel:message', handleMessage);
      socket.off('channel:typing', handleTyping);
      socket.off('error', handleSocketError);
    };
  }, [channelId, user?.sub]);

  // ── Scroll to bottom when messages load ──────────────────────────────────

  useEffect(() => {
    if (!loading && messages.length > 0) {
      listRef.current?.scrollToItem(messages.length - 1, 'end');
    }
  }, [loading, messages.length]);

  // ── Typing indicator logic ────────────────────────────────────────────────

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setInputValue(e.target.value);

      const token = getAccessToken();
      if (!token) return;
      const socket = getSocket(token);

      // Emit typing:start if not already typing
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        socket.emit('typing:start', { channelId });
      }

      // Reset the typing timeout — emit typing:stop after 2 s of inactivity
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        isTypingRef.current = false;
        socket.emit('typing:stop', { channelId });
      }, 2000);
    },
    [channelId]
  );

  // ── Send message ──────────────────────────────────────────────────────────

  const sendMessage = useCallback(() => {
    const content = inputValue.trim();
    if (!content) return;

    const token = getAccessToken();
    if (!token) return;
    const socket = getSocket(token);

    // Emit the message via Socket.IO (Req 9.2)
    socket.emit('channel:message', { channelId, content });

    // Clear input and stop typing indicator
    setInputValue('');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    isTypingRef.current = false;
    socket.emit('typing:stop', { channelId });
  }, [inputValue, channelId]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    },
    [sendMessage]
  );

  // ── Emoji insertion ───────────────────────────────────────────────────────

  const insertEmoji = useCallback((emoji: string) => {
    setInputValue((prev) => prev + emoji);
    setShowEmojiPicker(false);
  }, []);

  // ─────────────────────────────────────────────────────────────────────────

  const itemData: MessageRowData = {
    messages,
    currentUserId: user?.sub,
  };

  return (
    <div
      className="flex h-full flex-col"
      style={{
        background: 'rgba(5, 5, 16, 0.85)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: '1rem',
      }}
    >
      {/* ── Message list (virtualized) ─────────────────────────────────── */}
      <div className="flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <div
              className="h-8 w-8 animate-spin rounded-full border-2 border-transparent"
              style={{ borderTopColor: '#00f5ff' }}
              aria-label="Loading messages"
            />
          </div>
        ) : error ? (
          <div className="flex h-full items-center justify-center px-6 text-center">
            <p className="text-sm text-white/45">{error}</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-white/30">
              No messages yet. Be the first to say something! 👋
            </p>
          </div>
        ) : (
          <FixedSizeList
            ref={listRef}
            height={500}
            itemCount={messages.length}
            itemSize={72}
            itemData={itemData}
            width="100%"
            style={{ paddingTop: 8, paddingBottom: 8 }}
          >
            {MessageRow}
          </FixedSizeList>
        )}
      </div>

      {/* ── Typing indicator ───────────────────────────────────────────── */}
      <AnimatePresence>
        {typingUsers.size > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="px-4 py-1"
          >
            <p className="text-xs text-white/40">
              {Array.from(typingUsers).join(', ')}{' '}
              {typingUsers.size === 1 ? 'is' : 'are'} typing
              <span className="ml-1 animate-pulse">…</span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Input area ─────────────────────────────────────────────────── */}
      <div
        className="flex items-center gap-2 border-t border-white/5 px-4 py-3"
      >
        {/* Emoji picker toggle */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowEmojiPicker((v) => !v)}
            className="rounded-lg p-1.5 text-lg text-white/40 transition hover:text-white"
            aria-label="Open emoji picker"
          >
            😊
          </button>

          {/* Emoji grid */}
          <AnimatePresence>
            {showEmojiPicker && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 8 }}
                className="absolute bottom-10 left-0 z-50 grid grid-cols-5 gap-1 rounded-xl p-2 shadow-xl"
                style={{
                  background: 'rgba(10, 10, 26, 0.95)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(20px)',
                }}
              >
                {EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => insertEmoji(emoji)}
                    className="rounded-lg p-1.5 text-lg transition hover:bg-white/10"
                    aria-label={`Insert ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Text input */}
        <input
          type="text"
          value={inputValue}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder="Type a message…"
          className="flex-1 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none transition focus:bg-white/8 focus:ring-1"
          style={{ '--tw-ring-color': '#00f5ff40' } as React.CSSProperties}
          aria-label="Message input"
          maxLength={2000}
        />

        {/* Send button */}
        <button
          type="button"
          onClick={sendMessage}
          disabled={!inputValue.trim()}
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-dark-900 transition hover:opacity-90 disabled:opacity-30"
          style={{ background: 'linear-gradient(135deg, #00f5ff, #8b5cf6)' }}
          aria-label="Send message"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M3.105 2.289a.75.75 0 00-.826.95l1.414 4.925A1.5 1.5 0 005.135 9.25h6.115a.75.75 0 010 1.5H5.135a1.5 1.5 0 00-1.442 1.086l-1.414 4.926a.75.75 0 00.826.95 28.896 28.896 0 0015.293-7.154.75.75 0 000-1.115A28.897 28.897 0 003.105 2.289z" />
          </svg>
        </button>
      </div>
    </div>
  );
}
