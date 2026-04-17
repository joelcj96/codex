'use client';

import { useEffect } from 'react';
import { getAccessToken } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { usePopup } from '@/contexts/PopupContext';

interface IncomingNotification {
  id: string;
  type: string;
  payload?: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

function getNotificationContent(notification: IncomingNotification): { title: string; message?: string; type: 'info' | 'success' | 'warning' | 'error' } {
  const payload = notification.payload ?? {};

  switch (notification.type) {
    case 'NEW_MESSAGE': {
      const sender = typeof payload['senderDisplayName'] === 'string' && payload['senderDisplayName'].trim()
        ? payload['senderDisplayName'] : 'Someone';
      const context = typeof payload['context'] === 'string' ? payload['context'] : 'dm';
      return context === 'support'
        ? { title: 'Support message', message: `${sender} sent a support message.`, type: 'info' }
        : { title: 'New message', message: `${sender} sent you a message.`, type: 'info' };
    }
    case 'NEW_FOLLOWER':
      return { title: 'New follower', message: 'Someone started following you.', type: 'info' };
    case 'BADGE_AWARD': {
      // Check if this is a free certificate grant from admin
      if (payload['type'] === 'FREE_CERTIFICATE') {
        const courseTitle = typeof payload['courseTitle'] === 'string' ? payload['courseTitle'] : 'your course';
        return {
          title: '🎓 Free Certificate Granted!',
          message: `An admin has granted you a free verified certificate for "${courseTitle}". Check your certificates page!`,
          type: 'success',
        };
      }
      return { title: '🏅 Badge earned!', message: 'You earned a new badge.', type: 'success' };
    }
    case 'LEVEL_UP':
      return { title: '⚡ Level up!', message: 'You reached a new level.', type: 'success' };
    case 'AI_RECOMMENDATION':
      return { title: 'AI Recommendations', message: 'New courses recommended for you.', type: 'info' };
    case 'COURSE_ENROLLMENT':
      return { title: 'New enrollment', message: 'A learner enrolled in your course.', type: 'success' };
    default:
      return { title: notification.type.replace(/_/g, ' '), type: 'info' };
  }
}

export default function RealtimeNotificationBridge() {
  const { notify } = usePopup();

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;

    const socket = getSocket(token);

    const handleNewNotification = (data: { notification?: IncomingNotification }) => {
      const notification = data?.notification;
      if (!notification) return;
      const { title, message, type } = getNotificationContent(notification);
      notify(title, type, message);
    };

    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [notify]);

  return null;
}
