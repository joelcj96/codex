'use client';

/**
 * Community Channel Page — `/community/[channelId]`
 *
 * Full-screen real-time chat room for a course community channel.
 * Uses the <ChatPanel /> component which handles:
 *   - Socket.IO connection and channel join/leave
 *   - Animated message entrance (Framer Motion)
 *   - Typing indicators
 *   - Emoji picker
 *   - Virtualized message history (react-window)
 *
 * Requirements: 8.7, 9.1, 9.2, 9.3, 9.4, 9.5
 */

import ChatPanel from '@/components/ChatPanel';

interface CommunityChannelPageProps {
  params: { channelId: string };
}

export default function CommunityChannelPage({ params }: CommunityChannelPageProps) {
  const { channelId } = params;

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      {/* Page header */}
      <div className="mb-4 flex items-center gap-3">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-xl text-lg"
          style={{
            background: 'rgba(0,245,255,0.1)',
            border: '1px solid rgba(0,245,255,0.2)',
          }}
        >
          💬
        </div>
        <div>
          <h1
            className="font-display text-lg font-semibold text-white"
            style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}
          >
            Community Chat
          </h1>
          <p className="text-xs text-white/40">
            Channel: {channelId}
          </p>
        </div>
      </div>

      {/* Chat panel fills remaining height */}
      <div className="flex-1 overflow-hidden rounded-2xl">
        <ChatPanel channelId={channelId} />
      </div>
    </div>
  );
}
