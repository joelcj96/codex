'use client';

/**
 * GlassCard — reusable glassmorphism card component.
 */

import { motion } from 'framer-motion';

type GlowColor = 'cyan' | 'violet' | 'emerald';

interface GlassCardProps {
  children: React.ReactNode;
  glowColor?: GlowColor;
  className?: string;
  onClick?: () => void;
  animationDelay?: number;
}

const GLOW_COLORS: Record<GlowColor, string> = {
  cyan: '#00f5ff',
  violet: '#8b5cf6',
  emerald: '#10b981',
};

const cardVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } },
};

export default function GlassCard({
  children,
  glowColor = 'cyan',
  className = '',
  onClick,
  animationDelay = 0,
}: GlassCardProps) {
  const hex = GLOW_COLORS[glowColor];

  return (
    <motion.div
      variants={cardVariants}
      initial="hidden"
      animate="visible"
      transition={{ delay: animationDelay }}
    >
      <div
        onClick={onClick}
        className={`relative rounded-2xl p-6 ${className}`}
        style={{
          background: 'rgba(255, 255, 255, 0.04)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: `1px solid ${hex}22`,
          boxShadow: `0 0 15px ${hex}10`,
          cursor: onClick ? 'pointer' : 'default',
        }}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px rounded-t-2xl"
          style={{ background: `linear-gradient(90deg, transparent, ${hex}40, transparent)` }}
          aria-hidden="true"
        />
        {children}
      </div>
    </motion.div>
  );
}
