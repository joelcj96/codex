'use client';

/**
 * LoadingSkeleton — animated loading skeleton for data fetches exceeding 200ms.
 *
 * Provides several preset variants:
 * - "card"    — glassmorphism card placeholder
 * - "text"    — one or more text line placeholders
 * - "avatar"  — circular avatar placeholder
 * - "course"  — course card with thumbnail + text lines
 *
 * The shimmer animation uses a CSS gradient sweep to indicate loading state.
 * Requirement 10.6: display a loading skeleton for any data fetch > 200ms.
 */

import { useMemo } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

type SkeletonVariant = 'card' | 'text' | 'avatar' | 'course';

interface LoadingSkeletonProps {
  /** Visual variant */
  variant?: SkeletonVariant;
  /** Number of items to render (for text lines or card grids) */
  count?: number;
  /** Additional Tailwind classes on the wrapper */
  className?: string;
}

// ─── Shimmer base ─────────────────────────────────────────────────────────────

/**
 * SkeletonBlock renders a single animated shimmer rectangle.
 * The shimmer is a CSS gradient that sweeps left-to-right.
 */
function SkeletonBlock({
  className = '',
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-lg ${className}`}
      style={{
        background: 'rgba(255,255,255,0.06)',
        ...style,
      }}
      aria-hidden="true"
    >
      {/* Shimmer sweep overlay */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.06) 50%, transparent 100%)',
          animation: 'skeleton-shimmer 1.6s ease-in-out infinite',
        }}
      />
    </div>
  );
}

// ─── Variant renderers ────────────────────────────────────────────────────────

/** Card skeleton — full glassmorphism card placeholder */
function CardSkeleton() {
  return (
    <div
      className="rounded-2xl p-6"
      style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.07)',
        backdropFilter: 'blur(20px)',
      }}
    >
      {/* Icon placeholder */}
      <SkeletonBlock className="mb-4 h-8 w-8 rounded-lg" />
      {/* Title */}
      <SkeletonBlock className="mb-2 h-4 w-3/4" />
      {/* Subtitle */}
      <SkeletonBlock className="h-3 w-1/2" />
      {/* Body lines */}
      <div className="mt-4 space-y-2">
        <SkeletonBlock className="h-3 w-full" />
        <SkeletonBlock className="h-3 w-5/6" />
        <SkeletonBlock className="h-3 w-4/6" />
      </div>
    </div>
  );
}

/** Text skeleton — one or more text line placeholders */
function TextSkeleton({ lines }: { lines: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonBlock
          key={i}
          className="h-4"
          // Vary line widths for a natural look
          style={{ width: `${100 - (i % 3) * 15}%` }}
        />
      ))}
    </div>
  );
}

/** Avatar skeleton — circular placeholder */
function AvatarSkeleton() {
  return <SkeletonBlock className="h-12 w-12 rounded-full" />;
}

/** Course card skeleton — thumbnail + text lines */
function CourseSkeleton() {
  return (
    <div>
      {/* Thumbnail placeholder */}
      <SkeletonBlock className="mb-3 h-40 w-full rounded-xl" />
      {/* Title */}
      <SkeletonBlock className="mb-2 h-4 w-4/5" />
      {/* Instructor */}
      <SkeletonBlock className="h-3 w-2/5" />
    </div>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────

/**
 * LoadingSkeleton renders animated placeholder UI for loading states.
 *
 * @example
 * // Show 4 course card skeletons while data loads
 * <LoadingSkeleton variant="course" count={4} />
 */
export default function LoadingSkeleton({
  variant = 'card',
  count = 1,
  className = '',
}: LoadingSkeletonProps) {
  // Memoize the items array to avoid re-creating on every render
  const items = useMemo(() => Array.from({ length: count }, (_, i) => i), [count]);

  const renderItem = (i: number) => {
    switch (variant) {
      case 'card':
        return <CardSkeleton key={i} />;
      case 'text':
        return <TextSkeleton key={i} lines={3} />;
      case 'avatar':
        return <AvatarSkeleton key={i} />;
      case 'course':
        return <CourseSkeleton key={i} />;
      default:
        return <CardSkeleton key={i} />;
    }
  };

  return (
    <>
      {/* Inject shimmer keyframe animation into the document */}
      <style>{`
        @keyframes skeleton-shimmer {
          0%   { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
      `}</style>

      <div
        className={className}
        role="status"
        aria-label="Loading content"
        aria-busy="true"
      >
        {items.map((i) => renderItem(i))}
      </div>
    </>
  );
}
