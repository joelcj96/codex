/**
 * Study Rooms Router
 * ==================
 * Handles collaborative study room endpoints (Task 31) and WebRTC
 * voice/video signaling token generation (Task 38).
 *
 *   POST /api/v1/study-rooms
 *     — Create a new study room. The creator becomes the host.
 *
 *   GET /api/v1/study-rooms
 *     — List active study rooms. Optionally filter by ?courseId=...
 *
 *   POST /api/v1/study-rooms/:id/join
 *     — Join a study room (adds the user as a participant).
 *
 *   POST /api/v1/study-rooms/:id/leave
 *     — Leave a study room (marks participation as ended).
 *
 *   POST /api/v1/study-rooms/:id/token
 *     — Generate a short-lived WebRTC room access token (Task 38).
 *       The client uses this token to authenticate their WebRTC session.
 *       Requires the user to be an active participant in the room.
 *
 * Socket.IO events (emitted by this router after DB operations):
 *   room:join            — broadcast to room when a user joins
 *   room:leave           — broadcast to room when a user leaves
 *   room:message         — handled directly by Socket.IO (not via HTTP)
 *   webrtc:offer         — WebRTC SDP offer relay (Task 38)
 *   webrtc:answer        — WebRTC SDP answer relay (Task 38)
 *   webrtc:ice-candidate — WebRTC ICE candidate relay (Task 38)
 *
 * Authentication:
 *   All routes require a valid JWT via the `authenticate` middleware.
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import {
  createStudyRoom,
  joinStudyRoom,
  leaveStudyRoom,
  listStudyRooms,
  getStudyRoom,
  StudyRoomNotFoundError,
  StudyRoomFullError,
  StudyRoomInactiveError,
} from '../services/study-room.service.js';
import {
  generateRoomToken,
  RoomNotFoundForWebRTCError,
  NotARoomParticipantError,
} from '../services/webrtc.service.js';
import { getIO } from '../lib/socket.js';
import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Router instance
// ---------------------------------------------------------------------------

/**
 * Express Router for study room endpoints.
 * Mounted at `/api/v1/study-rooms` in routes/index.ts.
 */
const studyRoomsRouter = Router();

// ---------------------------------------------------------------------------
// Zod validation schemas
// ---------------------------------------------------------------------------

/**
 * Validates the request body for creating a study room.
 */
const CreateStudyRoomSchema = z.object({
  /** Display name for the room (required) */
  name: z.string().min(1, 'Room name is required').max(100, 'Room name must be 100 characters or fewer'),
  /** Optional description of the room's purpose */
  description: z.string().max(500).optional(),
  /** Optional course ID to link this room to a specific course */
  courseId: z.string().optional(),
  /** Maximum number of participants (1–50, default: 10) */
  maxParticipants: z.number().int().min(1).max(50).optional(),
});

// ---------------------------------------------------------------------------
// POST /api/v1/study-rooms — Create a study room
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/study-rooms
 *
 * Creates a new study room. The authenticated user becomes the host and is
 * automatically added as the first participant.
 *
 * Request body:
 *   { name, description?, courseId?, maxParticipants? }
 *
 * Response 201:
 *   { data: { room: { id, name, description, courseId, hostId, isActive, participants, ... } } }
 */
studyRoomsRouter.post(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const hostId = req.user!.sub;

      // Validate the request body
      const data = CreateStudyRoomSchema.parse(req.body);

      logger.info('Creating study room', { hostId, name: data.name });

      const room = await createStudyRoom(hostId, data);

      // Emit a Socket.IO event so connected clients know a new room was created
      try {
        getIO().emit('room:created', { room });
      } catch {
        // Socket.IO may not be initialised in tests — ignore
      }

      res.status(201).json({ data: { room } });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(422).json({
          error: 'Validation failed',
          fields: Object.fromEntries(
            err.errors.map((e) => [e.path.join('.'), e.message]),
          ),
        });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/study-rooms — List active rooms
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/study-rooms?courseId=...
 *
 * Returns all active study rooms. Optionally filter by courseId.
 *
 * Query params:
 *   courseId — optional, filter rooms linked to a specific course
 *
 * Response 200:
 *   { data: { rooms: [...] } }
 */
studyRoomsRouter.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const courseId = req.query['courseId'] as string | undefined;

      const rooms = await listStudyRooms({ courseId });

      res.status(200).json({ data: { rooms } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// GET /api/v1/study-rooms/:id — Get a single study room
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/study-rooms/:id
 *
 * Returns details for a single study room including current participants.
 *
 * Response 200:
 *   { data: { room: { id, name, description, isActive, maxParticipants, participants, ... } } }
 *
 * Response 404:
 *   { error: "Study room not found" }
 */
studyRoomsRouter.get(
  '/:id',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const roomId = req.params['id']!;

      const room = await getStudyRoom(roomId);

      if (!room) {
        res.status(404).json({ error: 'Study room not found' });
        return;
      }

      res.status(200).json({ data: { room } });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/study-rooms/:id/join — Join a room
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/study-rooms/:id/join
 *
 * Adds the authenticated user to the study room as a participant.
 * Emits a `room:join` Socket.IO event to all connected clients in the room.
 *
 * Response 200:
 *   { data: { participant: { id, roomId, userId, joinedAt } } }
 *
 * Response 404:
 *   { error: "Study room not found" }
 *
 * Response 409:
 *   { error: "Study room is full" | "Study room is no longer active" }
 */
studyRoomsRouter.post(
  '/:id/join',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const roomId = req.params['id']!;
      const userId = req.user!.sub;

      const participant = await joinStudyRoom(roomId, userId);

      // Emit room:join event to all clients so they can update the participant list
      try {
        getIO().emit('room:join', { roomId, userId });
      } catch {
        // Socket.IO may not be initialised in tests — ignore
      }

      res.status(200).json({ data: { participant } });
    } catch (err) {
      if (err instanceof StudyRoomNotFoundError) {
        res.status(404).json({ error: 'Study room not found' });
        return;
      }
      if (err instanceof StudyRoomFullError) {
        res.status(409).json({ error: 'Study room is full' });
        return;
      }
      if (err instanceof StudyRoomInactiveError) {
        res.status(409).json({ error: 'Study room is no longer active' });
        return;
      }
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/v1/study-rooms/:id/leave — Leave a room
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/study-rooms/:id/leave
 *
 * Marks the authenticated user's participation as ended.
 * Emits a `room:leave` Socket.IO event to all connected clients in the room.
 *
 * Response 200:
 *   { data: { message: "Left room successfully" } }
 *
 * Response 404:
 *   { error: "Study room not found" }
 */
studyRoomsRouter.post(
  '/:id/leave',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const roomId = req.params['id']!;
      const userId = req.user!.sub;

      await leaveStudyRoom(roomId, userId);

      // Emit room:leave event to all clients so they can update the participant list
      try {
        getIO().emit('room:leave', { roomId, userId });
      } catch {
        // Socket.IO may not be initialised in tests — ignore
      }

      res.status(200).json({ data: { message: 'Left room successfully' } });
    } catch (err) {
      if (err instanceof StudyRoomNotFoundError) {
        res.status(404).json({ error: 'Study room not found' });
        return;
      }
      next(err);
    }
  },
);

export default studyRoomsRouter;
