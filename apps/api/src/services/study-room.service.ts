/**
 * Study Room Service — Business Logic
 * =====================================
 * Implements all study room operations for collaborative learning sessions (Task 31).
 *
 *   createStudyRoom(hostId, data)
 *     — Creates a new study room and adds the host as the first participant.
 *
 *   joinStudyRoom(roomId, userId)
 *     — Adds a user to a study room (creates a StudyRoomParticipant record).
 *
 *   leaveStudyRoom(roomId, userId)
 *     — Marks the user's participation as ended (sets leftAt timestamp).
 *
 *   listStudyRooms(filters)
 *     — Returns active study rooms, optionally filtered by courseId.
 *
 *   getStudyRoom(roomId)
 *     — Returns a single study room with its current participants.
 *
 * Real-time events (handled in socket.ts):
 *   room:join    — emitted when a user joins a room
 *   room:leave   — emitted when a user leaves a room
 *   room:message — emitted when a user sends a message in a room
 */

import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Custom error types
// ---------------------------------------------------------------------------

/** Thrown when the requested study room does not exist. */
export class StudyRoomNotFoundError extends Error {
  constructor(roomId: string) {
    super(`Study room not found: ${roomId}`);
    this.name = 'StudyRoomNotFoundError';
  }
}

/** Thrown when a user tries to join a room that is full. */
export class StudyRoomFullError extends Error {
  constructor() {
    super('Study room is full');
    this.name = 'StudyRoomFullError';
  }
}

/** Thrown when a user tries to join a room that is no longer active. */
export class StudyRoomInactiveError extends Error {
  constructor() {
    super('Study room is no longer active');
    this.name = 'StudyRoomInactiveError';
  }
}

// ---------------------------------------------------------------------------
// createStudyRoom
// ---------------------------------------------------------------------------

/**
 * Creates a new study room and adds the host as the first participant.
 *
 * @param hostId - The ID of the user creating the room
 * @param data   - Room configuration (name, description, courseId, maxParticipants)
 * @returns The created StudyRoom record with participants
 */
export async function createStudyRoom(
  hostId: string,
  data: {
    name: string;
    description?: string;
    courseId?: string;
    maxParticipants?: number;
  },
) {
  logger.info('Creating study room', { hostId, name: data.name });

  // Create the room and add the host as the first participant in a transaction
  const room = await prisma.$transaction(async (tx) => {
    // Create the study room
    const newRoom = await tx.studyRoom.create({
      data: {
        name: data.name,
        description: data.description,
        courseId: data.courseId,
        hostId,
        maxParticipants: data.maxParticipants ?? 10,
        isActive: true,
      },
    });

    // Add the host as the first participant
    await tx.studyRoomParticipant.create({
      data: {
        roomId: newRoom.id,
        userId: hostId,
      },
    });

    return newRoom;
  });

  logger.info('Study room created', { roomId: room.id, hostId });

  // Return the room with its participants
  return getStudyRoom(room.id);
}

// ---------------------------------------------------------------------------
// joinStudyRoom
// ---------------------------------------------------------------------------

/**
 * Adds a user to a study room.
 *
 * Validates that:
 *   - The room exists and is active
 *   - The room is not full (current active participants < maxParticipants)
 *
 * @param roomId - The ID of the study room to join
 * @param userId - The ID of the user joining
 * @returns The created StudyRoomParticipant record
 *
 * @throws StudyRoomNotFoundError  if the room does not exist
 * @throws StudyRoomInactiveError  if the room is no longer active
 * @throws StudyRoomFullError      if the room has reached its participant limit
 */
export async function joinStudyRoom(roomId: string, userId: string) {
  logger.info('User joining study room', { roomId, userId });

  // Fetch the room with current active participant count
  const room = await prisma.studyRoom.findUnique({
    where: { id: roomId },
    include: {
      // Count only participants who haven't left yet
      participants: {
        where: { leftAt: null },
        select: { id: true },
      },
    },
  });

  if (!room) {
    throw new StudyRoomNotFoundError(roomId);
  }

  if (!room.isActive) {
    throw new StudyRoomInactiveError();
  }

  // Check if the room is full
  if (room.participants.length >= room.maxParticipants) {
    throw new StudyRoomFullError();
  }

  // Create the participant record
  const participant = await prisma.studyRoomParticipant.create({
    data: {
      roomId,
      userId,
    },
  });

  logger.info('User joined study room', { roomId, userId, participantId: participant.id });

  return participant;
}

// ---------------------------------------------------------------------------
// leaveStudyRoom
// ---------------------------------------------------------------------------

/**
 * Marks a user's participation in a study room as ended.
 * Sets the `leftAt` timestamp on the most recent active participation record.
 *
 * @param roomId - The ID of the study room to leave
 * @param userId - The ID of the user leaving
 * @returns The updated StudyRoomParticipant record
 *
 * @throws StudyRoomNotFoundError if the room does not exist
 */
export async function leaveStudyRoom(roomId: string, userId: string) {
  logger.info('User leaving study room', { roomId, userId });

  // Verify the room exists
  const room = await prisma.studyRoom.findUnique({
    where: { id: roomId },
    select: { id: true },
  });

  if (!room) {
    throw new StudyRoomNotFoundError(roomId);
  }

  // Find the most recent active participation record for this user in this room
  const activeParticipation = await prisma.studyRoomParticipant.findFirst({
    where: {
      roomId,
      userId,
      leftAt: null, // Only active (not yet left) participations
    },
    orderBy: { joinedAt: 'desc' },
  });

  if (!activeParticipation) {
    // User is not currently in the room — return gracefully
    logger.warn('User tried to leave a room they are not in', { roomId, userId });
    return null;
  }

  // Mark the participation as ended
  const updated = await prisma.studyRoomParticipant.update({
    where: { id: activeParticipation.id },
    data: { leftAt: new Date() },
  });

  logger.info('User left study room', { roomId, userId });

  return updated;
}

// ---------------------------------------------------------------------------
// listStudyRooms
// ---------------------------------------------------------------------------

/**
 * Returns a list of active study rooms, optionally filtered by courseId.
 *
 * @param filters - Optional filters (courseId)
 * @returns Array of active study rooms with participant counts
 */
export async function listStudyRooms(filters?: { courseId?: string }) {
  const rooms = await prisma.studyRoom.findMany({
    where: {
      isActive: true,
      // Apply courseId filter if provided
      ...(filters?.courseId ? { courseId: filters.courseId } : {}),
    },
    include: {
      // Include only currently active participants (those who haven't left)
      participants: {
        where: { leftAt: null },
        select: { userId: true, joinedAt: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rooms;
}

// ---------------------------------------------------------------------------
// getStudyRoom
// ---------------------------------------------------------------------------

/**
 * Returns a single study room with its current active participants.
 *
 * @param roomId - The ID of the study room to retrieve
 * @returns The study room with participants, or null if not found
 */
export async function getStudyRoom(roomId: string) {
  const room = await prisma.studyRoom.findUnique({
    where: { id: roomId },
    include: {
      // Include all participants (both active and past)
      participants: {
        orderBy: { joinedAt: 'desc' },
        select: {
          id: true,
          userId: true,
          joinedAt: true,
          leftAt: true,
        },
      },
    },
  });

  return room;
}
