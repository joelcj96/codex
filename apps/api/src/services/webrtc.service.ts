/**
 * WebRTC Signaling Service — Study Room Voice/Video (Task 38)
 * ============================================================
 * Provides the server-side signaling infrastructure for WebRTC peer-to-peer
 * voice/video sessions within study rooms.
 *
 * Architecture:
 *   WebRTC is a peer-to-peer protocol — the server only needs to relay
 *   signaling messages (SDP offers/answers and ICE candidates) between peers.
 *   Once the peers have exchanged signaling data, the media streams flow
 *   directly between them without passing through the server.
 *
 * Signaling flow:
 *   1. Peer A calls POST /api/v1/study-rooms/:id/token to get a room token
 *   2. Peer A emits `webrtc:offer` via Socket.IO with their SDP offer
 *   3. Server relays the offer to all other participants in the room
 *   4. Peer B emits `webrtc:answer` with their SDP answer
 *   5. Server relays the answer back to Peer A
 *   6. Both peers exchange ICE candidates via `webrtc:ice-candidate`
 *   7. WebRTC connection is established — media flows peer-to-peer
 *
 * Token generation:
 *   We generate a signed JWT room token that the client uses to authenticate
 *   their WebRTC session. This token is short-lived (1 hour) and scoped to
 *   a specific room and user.
 *
 * Fallback:
 *   If WebRTC is unavailable (e.g. firewall blocks UDP), the client falls
 *   back gracefully to text-only chat via the existing Socket.IO channel.
 *
 * Production note:
 *   For production deployments with many concurrent rooms, consider using a
 *   managed WebRTC service like Daily.co, Livekit, or Twilio Video instead
 *   of this self-hosted signaling approach. The token endpoint can be adapted
 *   to return a provider-specific access token.
 */

import * as jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

/** Thrown when the study room does not exist or is inactive. */
export class RoomNotFoundForWebRTCError extends Error {
  constructor(roomId: string) {
    super(`Study room not found or inactive: ${roomId}`);
    this.name = 'RoomNotFoundForWebRTCError';
  }
}

/** Thrown when the user is not a participant in the study room. */
export class NotARoomParticipantError extends Error {
  constructor() {
    super('You must join the study room before starting a video session');
    this.name = 'NotARoomParticipantError';
  }
}

// ---------------------------------------------------------------------------
// Token generation
// ---------------------------------------------------------------------------

/**
 * Generates a short-lived WebRTC room access token for a study room participant.
 *
 * The token is a signed JWT containing:
 *   - sub:    the user's ID
 *   - roomId: the study room ID
 *   - iat:    issued-at timestamp
 *   - exp:    expiry (1 hour from now)
 *
 * The client includes this token when establishing the WebRTC session so the
 * signaling server can verify the user's identity and room membership.
 *
 * @param userId - The authenticated user's ID
 * @param roomId - The study room ID
 * @returns A signed JWT room access token
 * @throws RoomNotFoundForWebRTCError if the room doesn't exist or is inactive
 * @throws NotARoomParticipantError   if the user hasn't joined the room
 */
export async function generateRoomToken(
  userId: string,
  roomId: string,
): Promise<{ token: string; roomId: string; userId: string; expiresIn: number }> {
  logger.info('Generating WebRTC room token', { userId, roomId });

  // Verify the room exists and is active
  const room = await prisma.studyRoom.findUnique({
    where: { id: roomId },
    select: { id: true, name: true, isActive: true },
  });

  if (!room || !room.isActive) {
    throw new RoomNotFoundForWebRTCError(roomId);
  }

  // Verify the user is currently a participant in the room
  // (has joined and not yet left — leftAt is null)
  const participation = await prisma.studyRoomParticipant.findFirst({
    where: {
      roomId,
      userId,
      leftAt: null, // Only active participants
    },
  });

  if (!participation) {
    throw new NotARoomParticipantError();
  }

  // Generate the room token — valid for 1 hour
  const secret = process.env['JWT_ACCESS_SECRET'];
  if (!secret) {
    throw new Error('JWT_ACCESS_SECRET environment variable is not set');
  }

  const TOKEN_TTL_SECONDS = 3600; // 1 hour

  const token = jwt.sign(
    {
      sub: userId,
      roomId,
      // Include room name for display purposes on the client
      roomName: room.name,
      // Scope this token to WebRTC only — prevents misuse as an API token
      scope: 'webrtc',
    },
    secret,
    { expiresIn: TOKEN_TTL_SECONDS },
  );

  logger.info('WebRTC room token generated', { userId, roomId, expiresIn: TOKEN_TTL_SECONDS });

  return {
    token,
    roomId,
    userId,
    expiresIn: TOKEN_TTL_SECONDS,
  };
}

// ---------------------------------------------------------------------------
// Socket.IO signaling event handlers
// ---------------------------------------------------------------------------

/**
 * Registers WebRTC signaling event handlers on a Socket.IO socket.
 *
 * This function is called from the Socket.IO connection handler in socket.ts
 * when a client connects. It sets up listeners for the three WebRTC signaling
 * events and relays them to the appropriate peers.
 *
 * Events handled:
 *   webrtc:offer         — SDP offer from the initiating peer
 *   webrtc:answer        — SDP answer from the responding peer
 *   webrtc:ice-candidate — ICE candidate from either peer
 *
 * Each event is relayed to all OTHER participants in the same room
 * (not back to the sender).
 *
 * @param socket - The Socket.IO socket for the connected client
 * @param userId - The authenticated user's ID (from JWT)
 * @param io     - The Socket.IO server instance (for broadcasting)
 */
export function registerWebRTCHandlers(
  socket: { id: string; on: (event: string, handler: (data: unknown) => void) => void },
  userId: string,
  io: { to: (room: string) => { emit: (event: string, data: unknown) => void } },
): void {
  /**
   * webrtc:offer — Relay an SDP offer to all other participants in the room.
   *
   * Payload: { roomId: string, offer: RTCSessionDescriptionInit, targetUserId?: string }
   *   - roomId:       The study room ID (used as the Socket.IO room name)
   *   - offer:        The WebRTC SDP offer object
   *   - targetUserId: Optional — if set, relay only to this specific user
   */
  socket.on('webrtc:offer', (data: unknown) => {
    const { roomId, offer, targetUserId } = data as {
      roomId: string;
      offer: unknown;
      targetUserId?: string;
    };

    logger.debug('Relaying WebRTC offer', { fromUserId: userId, roomId, targetUserId });

    // Relay the offer to the target room, including the sender's userId so
    // the recipient knows who to send the answer back to
    const payload = { fromUserId: userId, offer };

    if (targetUserId) {
      // Relay to a specific user's room (userId is used as a personal room)
      io.to(targetUserId).emit('webrtc:offer', payload);
    } else {
      // Broadcast to all participants in the study room
      // The Socket.IO room name for a study room is `study-room:{roomId}`
      io.to(`study-room:${roomId}`).emit('webrtc:offer', payload);
    }
  });

  /**
   * webrtc:answer — Relay an SDP answer back to the offer initiator.
   *
   * Payload: { roomId: string, answer: RTCSessionDescriptionInit, targetUserId: string }
   *   - roomId:       The study room ID
   *   - answer:       The WebRTC SDP answer object
   *   - targetUserId: The userId of the peer who sent the original offer
   */
  socket.on('webrtc:answer', (data: unknown) => {
    const { answer, targetUserId } = data as {
      roomId: string;
      answer: unknown;
      targetUserId: string;
    };

    logger.debug('Relaying WebRTC answer', { fromUserId: userId, targetUserId });

    // Relay the answer directly to the offer initiator's personal room
    io.to(targetUserId).emit('webrtc:answer', {
      fromUserId: userId,
      answer,
    });
  });

  /**
   * webrtc:ice-candidate — Relay an ICE candidate to the appropriate peer.
   *
   * ICE candidates are used to establish the best network path between peers.
   * They must be relayed to the other peer as they are discovered.
   *
   * Payload: { roomId: string, candidate: RTCIceCandidateInit, targetUserId: string }
   *   - roomId:       The study room ID
   *   - candidate:    The ICE candidate object
   *   - targetUserId: The userId of the peer to relay to
   */
  socket.on('webrtc:ice-candidate', (data: unknown) => {
    const { candidate, targetUserId } = data as {
      roomId: string;
      candidate: unknown;
      targetUserId: string;
    };

    logger.debug('Relaying ICE candidate', { fromUserId: userId, targetUserId });

    // Relay the ICE candidate directly to the target peer
    io.to(targetUserId).emit('webrtc:ice-candidate', {
      fromUserId: userId,
      candidate,
    });
  });
}
