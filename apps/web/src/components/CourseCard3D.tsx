'use client';

/**
 * CourseCard3D — Course card with image, hover tilt effect, and click animation.
 * Replaced Three.js/WebGL with CSS transforms to avoid WebGL context limit
 * (browsers cap at ~16 simultaneous WebGL contexts).
 */

import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';

interface CourseCard3DProps {
  thumbnailUrl?: string;
  title: string;
  instructor?: string;
  onClick?: () => void;
  animationDelay?: number;
  category?: string;
}

export default function CourseCard3D({
  thumbnailUrl,
  title,
  instructor,
  onClick,
  animationDelay = 0,
  category,
}: CourseCard3DProps) {
  const [clicked, setClicked] = useState(false);

  const handleClick = useCallback(() => {
    setClicked(true);
    setTimeout(() => setClicked(false), 300);
    onClick?.();
  }, [onClick]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: animationDelay }}
      className="cursor-pointer"
      onClick={handleClick}
      style={{
        transform: clicked ? 'scale(0.98)' : 'none',
        transition: 'transform 0.2s ease',
      }}
    >
      {/* Thumbnail */}
      <div
        className="course-thumb"
        style={{
          borderRadius: 14,
          overflow: 'hidden',
          position: 'relative',
          border: '1px solid rgba(0,245,255,0.15)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
          aspectRatio: '16/9',
        }}
      >
        {thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailUrl}
            alt={title}
            loading="lazy"
            decoding="async"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
        ) : (
          /* Gradient placeholder */
          <div style={{
            width: '100%', height: '100%',
            background: 'linear-gradient(135deg, rgba(0,245,255,0.15), rgba(139,92,246,0.2))',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 40,
          }}>
            📚
          </div>
        )}

        {/* Overlay */}
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(to top, rgba(0,0,0,0.55) 0%, transparent 60%)',
          display: 'flex', alignItems: 'flex-end', padding: 12,
        }}>
          <span style={{ color: '#00f5ff', fontSize: 12, fontWeight: 700 }}>
            View Course →
          </span>
        </div>

        {/* Category badge */}
        {category && (
          <div style={{
            position: 'absolute', top: 8, left: 8,
            background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)',
            borderRadius: 6, padding: '3px 8px',
            fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.8)',
          }}>
            {category}
          </div>
        )}
      </div>

      {/* Text */}
      <div style={{ marginTop: 10, paddingLeft: 2 }}>
        <h3 style={{
          color: '#fff', fontSize: 14, fontWeight: 600,
          margin: 0, lineHeight: 1.4,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {title}
        </h3>
        {instructor && (
          <p style={{
            color: 'rgba(255,255,255,0.4)', fontSize: 12, margin: '4px 0 0',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {instructor}
          </p>
        )}
      </div>
    </motion.div>
  );
}
