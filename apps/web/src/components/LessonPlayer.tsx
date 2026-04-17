'use client';

/**
 * LessonPlayer — full-screen immersive HTML5 video player.
 *
 * Features:
 * - Custom neon progress bar (cyan gradient) with click-to-seek
 * - Play / pause, mute, fullscreen controls
 * - Resumes from `initialPosition` (last saved playback position) on mount
 * - Emits `onProgress(currentTime)` every second while playing so the parent
 *   page can auto-save checkpoints every 30 s
 * - Emits `onComplete()` when the video reaches the end
 * - Keyboard shortcuts: Space = play/pause, M = mute, F = fullscreen
 *
 * Requirements: 5.1, 5.2, 5.3, 5.6
 */

import {
  useRef,
  useState,
  useEffect,
  useCallback,
  type KeyboardEvent,
} from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface LessonPlayerProps {
  /** URL of the video to play */
  videoUrl: string;
  /** Lesson title shown in the top overlay */
  title: string;
  /** Playback position (seconds) to resume from on load — Req 5.3 */
  initialPosition?: number;
  /** Called every second with the current playback time (seconds) */
  onProgress?: (currentTime: number) => void;
  /** Called when the video ends — triggers lesson completion flow */
  onComplete?: () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Format seconds as mm:ss for the time display.
 * e.g. 125 → "2:05"
 */
function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * LessonPlayer renders a full-screen HTML5 video element with custom
 * neon-styled controls overlaid at the bottom.
 *
 * The native browser controls are hidden (`controls` attribute omitted).
 * All interaction goes through the custom overlay.
 */
export default function LessonPlayer({
  videoUrl,
  title,
  initialPosition = 0,
  onProgress,
  onComplete,
}: LessonPlayerProps) {
  // ── Refs ───────────────────────────────────────────────────────────────────

  /** Reference to the underlying <video> element */
  const videoRef = useRef<HTMLVideoElement>(null);

  /** Reference to the progress bar track element (for click-to-seek) */
  const progressBarRef = useRef<HTMLDivElement>(null);

  /** Reference to the outer container (for fullscreen API) */
  const containerRef = useRef<HTMLDivElement>(null);

  // ── State ──────────────────────────────────────────────────────────────────

  /** Whether the video is currently playing */
  const [isPlaying, setIsPlaying] = useState(false);

  /** Current playback time in seconds */
  const [currentTime, setCurrentTime] = useState(0);

  /** Total video duration in seconds */
  const [duration, setDuration] = useState(0);

  /** Whether the video is muted */
  const [isMuted, setIsMuted] = useState(false);

  /** Volume level 0–1 */
  const [volume, setVolume] = useState(1);

  /** Whether the browser is in fullscreen mode */
  const [isFullscreen, setIsFullscreen] = useState(false);

  /** Whether the controls overlay is visible */
  const [showControls, setShowControls] = useState(true);

  /** Timer ID for auto-hiding controls after 3 s of inactivity */
  const hideControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Resume from last position on load ─────────────────────────────────────

  /**
   * Once the video metadata is loaded (duration is known), seek to the
   * last saved playback position so the learner can resume where they left off.
   * Requirement 5.3: resume video from last recorded playback position.
   */
  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    setDuration(video.duration);

    // Seek to the saved position if it's within the video duration
    if (initialPosition > 0 && initialPosition < video.duration) {
      video.currentTime = initialPosition;
      setCurrentTime(initialPosition);
    }
  }, [initialPosition]);

  // ── Playback time update ───────────────────────────────────────────────────

  /**
   * Fires every ~250ms while the video is playing.
   * Updates the progress bar and calls onProgress for checkpoint saving.
   */
  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const time = video.currentTime;
    setCurrentTime(time);

    // Notify parent so it can auto-save every 30 s
    onProgress?.(time);
  }, [onProgress]);

  // ── Video ended ────────────────────────────────────────────────────────────

  /**
   * Called when the video reaches the end.
   * Requirement 5.2: mark lesson complete and award XP.
   */
  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    onComplete?.();
  }, [onComplete]);

  // ── Play / Pause ───────────────────────────────────────────────────────────

  /** Toggle play/pause state */
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      video.play().catch(() => {
        // Autoplay may be blocked by the browser — ignore silently
      });
    } else {
      video.pause();
    }
  }, []);

  // ── Mute / Volume ──────────────────────────────────────────────────────────

  /** Toggle mute state */
  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  /** Handle volume slider change */
  const handleVolumeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const video = videoRef.current;
      if (!video) return;

      const v = parseFloat(e.target.value);
      video.volume = v;
      video.muted = v === 0;
      setVolume(v);
      setIsMuted(v === 0);
    },
    []
  );

  // ── Seek via progress bar click ────────────────────────────────────────────

  /**
   * Seek to the position corresponding to where the user clicked on the
   * progress bar track.
   */
  const handleProgressClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const bar = progressBarRef.current;
      const video = videoRef.current;
      if (!bar || !video || !duration) return;

      const rect = bar.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;
      const seekTime = Math.max(0, Math.min(ratio * duration, duration));
      video.currentTime = seekTime;
      setCurrentTime(seekTime);
    },
    [duration]
  );

  // ── Fullscreen ─────────────────────────────────────────────────────────────

  /** Toggle browser fullscreen on the player container */
  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;

    try {
      if (!document.fullscreenElement) {
        await container.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen API may not be available in all environments
    }
  }, []);

  // ── Sync play/pause state from video events ────────────────────────────────

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onFullscreenChange = () =>
      setIsFullscreen(!!document.fullscreenElement);

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  // ── Auto-hide controls after 3 s of inactivity ────────────────────────────

  /**
   * Show controls and reset the auto-hide timer whenever the user moves
   * the mouse or touches the player.
   */
  const resetHideTimer = useCallback(() => {
    setShowControls(true);

    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
    }

    // Hide controls after 3 seconds of inactivity (only while playing)
    hideControlsTimerRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false);
      }
    }, 3000);
  }, []);

  // Always show controls when paused
  useEffect(() => {
    if (!isPlaying) setShowControls(true);
  }, [isPlaying]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, []);

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────

  /**
   * Handle keyboard shortcuts for accessibility and power users.
   * Space = play/pause, M = mute, F = fullscreen.
   */
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlay();
          break;
        case 'm':
        case 'M':
          toggleMute();
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case 'ArrowRight':
          // Skip forward 10 s
          if (videoRef.current) {
            videoRef.current.currentTime = Math.min(
              videoRef.current.currentTime + 10,
              duration
            );
          }
          break;
        case 'ArrowLeft':
          // Skip back 10 s
          if (videoRef.current) {
            videoRef.current.currentTime = Math.max(
              videoRef.current.currentTime - 10,
              0
            );
          }
          break;
      }
    },
    [togglePlay, toggleMute, toggleFullscreen, duration]
  );

  // ── Progress percentage for the neon bar ──────────────────────────────────

  /** 0–100 percentage of video watched */
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden bg-black"
      style={{
        /* Maintain 16:9 aspect ratio */
        aspectRatio: '16 / 9',
        borderRadius: isFullscreen ? 0 : '1rem',
        /* Neon cyan outer glow */
        boxShadow: '0 0 40px rgba(0,245,255,0.15), 0 0 80px rgba(0,245,255,0.05)',
      }}
      onMouseMove={resetHideTimer}
      onTouchStart={resetHideTimer}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="region"
      aria-label={`Lesson player: ${title}`}
    >
      {/* ── HTML5 video element ──────────────────────────────────────── */}
      {/*
       * No `controls` attribute — we use our own custom controls overlay.
       * `playsInline` prevents iOS from forcing fullscreen on play.
       */}
      <video
        ref={videoRef}
        src={videoUrl}
        className="h-full w-full object-contain"
        playsInline
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        aria-label={title}
      />

      {/* ── Top overlay: lesson title ────────────────────────────────── */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex items-start p-4"
        style={{
          /* Gradient fade from black at top to transparent */
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.7) 0%, transparent 100%)',
          opacity: showControls ? 1 : 0,
          transition: 'opacity 0.3s ease',
        }}
        aria-hidden="true"
      >
        <p
          className="text-sm font-semibold text-white/90 drop-shadow"
          style={{ fontFamily: 'Space Grotesk, system-ui, sans-serif' }}
        >
          {title}
        </p>
      </div>

      {/* ── Center play/pause click target ──────────────────────────── */}
      {/*
       * Clicking anywhere on the video (outside controls) toggles play/pause.
       * The button is invisible but accessible via keyboard.
       */}
      <button
        className="absolute inset-0 h-full w-full cursor-pointer bg-transparent"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause video' : 'Play video'}
        tabIndex={-1}
      />

      {/* ── Bottom controls overlay ──────────────────────────────────── */}
      <div
        className="absolute inset-x-0 bottom-0 flex flex-col gap-2 p-3"
        style={{
          /* Gradient fade from transparent to black at bottom */
          background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)',
          opacity: showControls ? 1 : 0,
          transition: 'opacity 0.3s ease',
          pointerEvents: showControls ? 'auto' : 'none',
        }}
      >
        {/* ── Neon progress bar ──────────────────────────────────────── */}
        {/*
         * Clickable track that shows the playback position.
         * The filled portion uses a neon cyan gradient (Req 5.3 visual).
         */}
        <div
          ref={progressBarRef}
          className="group relative h-1.5 w-full cursor-pointer rounded-full"
          style={{ background: 'rgba(255,255,255,0.15)' }}
          onClick={handleProgressClick}
          role="slider"
          aria-label="Video progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressPercent)}
          tabIndex={0}
          onKeyDown={(e) => {
            // Allow arrow key seeking on the progress bar
            if (e.key === 'ArrowRight') {
              e.stopPropagation();
              if (videoRef.current) videoRef.current.currentTime += 5;
            } else if (e.key === 'ArrowLeft') {
              e.stopPropagation();
              if (videoRef.current) videoRef.current.currentTime -= 5;
            }
          }}
        >
          {/* Filled neon cyan progress portion */}
          <div
            className="absolute left-0 top-0 h-full rounded-full transition-all duration-100"
            style={{
              width: `${progressPercent}%`,
              background: 'linear-gradient(90deg, #00f5ff, #8b5cf6)',
              /* Neon glow on the progress fill */
              boxShadow: '0 0 8px rgba(0,245,255,0.8)',
            }}
            aria-hidden="true"
          />

          {/* Scrubber thumb — visible on hover */}
          <div
            className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full opacity-0 transition-opacity group-hover:opacity-100"
            style={{
              left: `calc(${progressPercent}% - 7px)`,
              background: '#00f5ff',
              boxShadow: '0 0 6px rgba(0,245,255,0.9)',
            }}
            aria-hidden="true"
          />
        </div>

        {/* ── Control buttons row ────────────────────────────────────── */}
        <div className="flex items-center gap-3">
          {/* Play / Pause button */}
          <button
            onClick={togglePlay}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors hover:text-cyan-400"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            style={{ background: 'rgba(255,255,255,0.1)' }}
          >
            {isPlaying ? (
              /* Pause icon — two vertical bars */
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                <rect x="2" y="1" width="4" height="12" rx="1" />
                <rect x="8" y="1" width="4" height="12" rx="1" />
              </svg>
            ) : (
              /* Play icon — right-pointing triangle */
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                <polygon points="2,1 13,7 2,13" />
              </svg>
            )}
          </button>

          {/* Mute / Volume button */}
          <button
            onClick={toggleMute}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors hover:text-cyan-400"
            aria-label={isMuted ? 'Unmute' : 'Mute'}
            style={{ background: 'rgba(255,255,255,0.1)' }}
          >
            {isMuted ? (
              /* Muted speaker icon */
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                <path d="M1 5h3l4-3v10l-4-3H1V5z" />
                <line x1="10" y1="5" x2="13" y2="9" stroke="currentColor" strokeWidth="1.5" />
                <line x1="13" y1="5" x2="10" y2="9" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            ) : (
              /* Speaker with waves icon */
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                <path d="M1 5h3l4-3v10l-4-3H1V5z" />
                <path d="M10 4.5c1 .8 1.5 1.8 1.5 2.5s-.5 1.7-1.5 2.5" stroke="currentColor" strokeWidth="1.2" fill="none" />
              </svg>
            )}
          </button>

          {/* Volume slider */}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            onChange={handleVolumeChange}
            className="h-1 w-16 cursor-pointer accent-cyan-400"
            aria-label="Volume"
          />

          {/* Time display: current / total */}
          <span className="ml-1 text-xs tabular-nums text-white/60">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          {/* Spacer pushes fullscreen button to the right */}
          <div className="flex-1" />

          {/* Fullscreen button */}
          <button
            onClick={toggleFullscreen}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors hover:text-cyan-400"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            style={{ background: 'rgba(255,255,255,0.1)' }}
          >
            {isFullscreen ? (
              /* Compress icon */
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <polyline points="5,1 5,5 1,5" />
                <polyline points="9,1 9,5 13,5" />
                <polyline points="5,13 5,9 1,9" />
                <polyline points="9,13 9,9 13,9" />
              </svg>
            ) : (
              /* Expand icon */
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <polyline points="1,5 1,1 5,1" />
                <polyline points="9,1 13,1 13,5" />
                <polyline points="1,9 1,13 5,13" />
                <polyline points="13,9 13,13 9,13" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
