'use client';

/**
 * PageTransition — wraps page content with a Framer Motion fade+slide animation.
 *
 * Ensures client-side route transitions complete within 300ms (Req 10.4).
 * Used in route group layouts to animate page changes without re-mounting
 * the persistent NeuralBackground canvas.
 *
 * Usage:
 *   Wrap the {children} in a layout with <PageTransition>
 */

import { motion } from 'framer-motion';

interface PageTransitionProps {
  children: React.ReactNode;
}

/** Framer Motion variants for the page entrance animation */
const variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.25, ease: 'easeOut' }, // ≤300ms (Req 10.4)
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.15, ease: 'easeIn' },
  },
};

/**
 * PageTransition wraps page content with a smooth fade+slide entrance.
 * The animation completes in 250ms, well within the 300ms requirement (Req 10.4).
 */
export default function PageTransition({ children }: PageTransitionProps) {
  return (
    <motion.div
      variants={variants}
      initial="hidden"
      animate="visible"
      exit="exit"
    >
      {children}
    </motion.div>
  );
}
